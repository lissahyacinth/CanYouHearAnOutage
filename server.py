#!/usr/bin/env python3
"""WebSocket server that streams RED metrics to the live dashboard.

Two modes:
  --replay processed.json   Stream pre-recorded data at configurable speed
  --live                    Poll Prometheus and stream real-time z-scores

Usage:
    python server.py --replay processed.json --speed 5
    python server.py --live --prometheus http://localhost:9090

The server serves static files AND provides a WebSocket endpoint at /ws.
"""

import argparse
import asyncio
import json
import os
import time

try:
    import websockets
    from websockets.asyncio.server import serve
except ImportError:
    print("Install websockets: pip install websockets")
    raise

try:
    import aiohttp
    from aiohttp import web
    HAS_AIOHTTP = True
except ImportError:
    HAS_AIOHTTP = False

from stream_normalizer import StreamNormalizer

# Same service list and layout as the rest of the project
SERVICES = [
    "frontend", "cart", "checkout", "product-catalog",
    "recommendation", "shipping", "email",
    "payment", "currency", "ad",
    "image-provider", "frontend-proxy",
]

SIGNALS = ["rate", "error_rate", "p95"]


def build_init_message(services, grafana_url=None):
    """Build the initial handshake message."""
    msg = {
        "type": "init",
        "services": services,
    }
    if grafana_url:
        msg["grafana_url"] = grafana_url
    return msg


async def poll_flagd(flagd_url):
    """Query flagd OFREP bulk API for active feature flags. Returns list of active flag names."""
    try:
        async with aiohttp.ClientSession() as session:
            async with session.post(
                f"{flagd_url}/ofrep/v1/evaluate/flags",
                json={"context": {}},
                timeout=aiohttp.ClientTimeout(total=3),
            ) as resp:
                if resp.status == 200:
                    data = await resp.json()
                    return [f["key"] for f in data.get("flags", []) if f.get("value") is True]
    except Exception:
        pass
    return []


# ---------------------------------------------------------------------------
# Replay mode
# ---------------------------------------------------------------------------

def load_replay_data(path):
    """Load processed.json and return (services, frames) sorted by time."""
    with open(path) as f:
        data = json.load(f)

    services = list(data.keys())

    # Gather all unique timestamps across all services/signals
    timestamps = set()
    for svc in services:
        for sig in SIGNALS:
            for t, _v in data[svc].get(sig, {}).get("normalised", []):
                timestamps.add(t)

    timestamps = sorted(timestamps)
    if not timestamps:
        raise ValueError("No data in processed.json")

    # Build per-timestamp frames
    # Pre-index: service -> signal -> {timestamp: z_score}
    lookup = {}
    raw_lookup = {}
    for svc in services:
        lookup[svc] = {}
        raw_lookup[svc] = {}
        for sig in SIGNALS:
            lookup[svc][sig] = {}
            raw_lookup[svc][sig] = {}
            for t, v in data[svc].get(sig, {}).get("normalised", []):
                lookup[svc][sig][t] = v
            for t, v in data[svc].get(sig, {}).get("raw", []):
                raw_lookup[svc][sig][t] = v

    frames = []
    for ts in timestamps:
        frame = {"type": "metrics", "timestamp": ts, "services": {}}
        for svc in services:
            svc_data = {
                "rate_z": lookup[svc].get("rate", {}).get(ts, 0.0),
                "error_z": lookup[svc].get("error_rate", {}).get(ts, 0.0),
                "p95_z": lookup[svc].get("p95", {}).get(ts, 0.0),
            }
            p95_raw = raw_lookup[svc].get("p95", {}).get(ts)
            if p95_raw is not None:
                svc_data["p95_raw"] = p95_raw
            frame["services"][svc] = svc_data
        frames.append(frame)

    return services, frames, timestamps[0], timestamps[-1]


async def replay_stream(ws, frames, speed, start_time, end_time):
    """Stream replay frames to a single WebSocket client."""
    if not frames:
        return

    t0 = frames[0]["timestamp"]
    wall_start = time.monotonic()

    for frame in frames:
        # Calculate when this frame should be sent
        metric_elapsed = frame["timestamp"] - t0
        wall_target = wall_start + metric_elapsed / speed
        now = time.monotonic()
        if wall_target > now:
            await asyncio.sleep(wall_target - now)

        # Add playback metadata
        msg = dict(frame)
        msg["playback"] = {
            "elapsed": frame["timestamp"] - t0,
            "duration": end_time - start_time,
            "speed": speed,
        }
        try:
            await ws.send(json.dumps(msg))
        except websockets.ConnectionClosed:
            return

    # Send end-of-stream
    try:
        await ws.send(json.dumps({"type": "end"}))
    except websockets.ConnectionClosed:
        pass


# ---------------------------------------------------------------------------
# Live mode
# ---------------------------------------------------------------------------

async def query_prometheus(session, base_url, promql, time_val):
    """Query Prometheus instant endpoint."""
    try:
        async with session.get(
            f"{base_url}/api/v1/query",
            params={"query": promql, "time": str(time_val)},
        ) as resp:
            data = await resp.json()
            if data.get("status") == "success" and data["data"]["result"]:
                # Return the first result's value
                val = data["data"]["result"][0]["value"][1]
                return float(val) if val != "NaN" else None
            return None
    except Exception:
        return None


async def query_prometheus_histogram(session, base_url, service, time_val):
    """Query full histogram bucket distribution for a service."""
    promql = (
        f'sum by (le)(rate(traces_span_metrics_duration_milliseconds_bucket'
        f'{{service_name="{service}"}}[15s]))'
    )
    try:
        async with session.get(
            f"{base_url}/api/v1/query",
            params={"query": promql, "time": str(time_val)},
        ) as resp:
            data = await resp.json()
            status = data.get("status")
            results = data.get("data", {}).get("result", [])

            # One-time diagnostic per service
            diag_key = f'_hist_diag_{service}'
            if not hasattr(query_prometheus_histogram, diag_key):
                setattr(query_prometheus_histogram, diag_key, True)
                print(f"[Hist debug] {service}: status={status}, resultCount={len(results)}")
                if not results and status == "success":
                    print(f"[Hist debug] {service}: query returned empty. PromQL: {promql}")
                elif results:
                    sample = results[0]
                    print(f"[Hist debug] {service}: sample metric={sample.get('metric')}, value={sample.get('value')}")

            if status == "success" and results:
                # Parse le labels and cumulative values
                raw_buckets = []
                for result in results:
                    le = result["metric"]["le"]
                    val = float(result["value"][1]) if result["value"][1] != "NaN" else 0.0
                    if le == "+Inf":
                        raw_buckets.append((float('inf'), val))
                    else:
                        raw_buckets.append((float(le), val))
                raw_buckets.sort(key=lambda x: x[0])

                # De-cumulate: convert cumulative histogram to per-bucket rates
                boundaries = []
                rates = []
                prev = 0.0
                for le, cumulative in raw_buckets:
                    rate = max(0.0, cumulative - prev)
                    if le != float('inf'):
                        boundaries.append(le)
                    rates.append(rate)
                    prev = cumulative

                return {"boundaries": boundaries, "rates": rates}
    except Exception as e:
        print(f"Histogram query failed for {service}: {e}")
    return None


async def poll_prometheus(base_url, normalizers, services):
    """Poll Prometheus once and return a metrics frame."""
    import aiohttp as _aiohttp
    async with _aiohttp.ClientSession() as session:
        now = time.time()
        frame = {"type": "metrics", "timestamp": now, "services": {}}

        for svc in services:
            queries = {
                "rate": f'sum(rate(traces_span_metrics_calls_total{{service_name="{svc}"}}[15s]))',
                "error_rate": (
                    f'sum(rate(traces_span_metrics_calls_total{{service_name="{svc}",status_code="STATUS_CODE_ERROR"}}[15s]))'
                    f' / sum(rate(traces_span_metrics_calls_total{{service_name="{svc}"}}[15s]))'
                ),
                "p95": (
                    f'max(histogram_quantile(0.95, sum by (le, span_name) '
                    f'(rate(traces_span_metrics_duration_milliseconds_bucket{{service_name="{svc}"}}[15s]))))'
                ),
            }

            zscores = {}
            raw_p95 = None
            for sig, promql in queries.items():
                raw = await query_prometheus(session, base_url, promql, now)
                if sig == "p95" and raw is not None:
                    raw_p95 = raw
                norm = normalizers[svc][sig]
                z = norm.push(now, raw)
                sig_key = {"rate": "rate_z", "error_rate": "error_z", "p95": "p95_z"}[sig]
                zscores[sig_key] = z if z is not None else 0.0

            if raw_p95 is not None:
                zscores["p95_raw"] = raw_p95

            # Query full histogram distribution
            hist = await query_prometheus_histogram(session, base_url, svc, now)
            if hist:
                zscores["histogram"] = hist

            frame["services"][svc] = zscores

        # One-time diagnostic
        hist_count = sum(1 for s in frame["services"].values() if "histogram" in s)
        if not hasattr(poll_prometheus, '_diag_done'):
            poll_prometheus._diag_done = True
            print(f"[Histogram] {hist_count}/{len(services)} services have histogram data")

        # Check if all normalizers are ready
        all_ready = all(
            normalizers[svc][sig].ready
            for svc in services for sig in SIGNALS
        )
        frame["baseline_ready"] = all_ready

        return frame


# ---------------------------------------------------------------------------
# HTTP static file server + WebSocket
# ---------------------------------------------------------------------------

connected_clients = set()


async def ws_handler_replay(ws, frames, speed, start_time, end_time, services, grafana_url=None):
    """Handle a single WebSocket connection in replay mode."""
    connected_clients.add(ws)
    try:
        # Send init
        init_msg = build_init_message(services, grafana_url=grafana_url)
        init_msg["mode"] = "replay"
        init_msg["duration"] = end_time - start_time
        await ws.send(json.dumps(init_msg))

        # Wait for client to send "start" or just begin streaming
        try:
            msg = await asyncio.wait_for(ws.recv(), timeout=5.0)
            cmd = json.loads(msg)
        except (asyncio.TimeoutError, json.JSONDecodeError):
            cmd = {"command": "start"}

        if cmd.get("command") == "start":
            req_speed = cmd.get("speed", speed)
            await replay_stream(ws, frames, req_speed, start_time, end_time)

        # Keep connection open for potential restart commands
        async for msg in ws:
            try:
                cmd = json.loads(msg)
                if cmd.get("command") == "start":
                    req_speed = cmd.get("speed", speed)
                    await replay_stream(ws, frames, req_speed, start_time, end_time)
            except json.JSONDecodeError:
                pass
    except websockets.ConnectionClosed:
        pass
    finally:
        connected_clients.discard(ws)


async def live_broadcast(base_url, services, poll_interval, flagd_url=None):
    """Continuously poll Prometheus and broadcast to all clients."""
    normalizers = {
        svc: {sig: StreamNormalizer(baseline_seconds=180) for sig in SIGNALS}
        for svc in services
    }

    while True:
        if connected_clients:
            try:
                frame = await poll_prometheus(base_url, normalizers, services)
                # Poll flagd for active feature flags
                if flagd_url:
                    frame["active_flags"] = await poll_flagd(flagd_url)
                msg = json.dumps(frame)
                # Broadcast to all connected clients
                disconnected = set()
                for ws in connected_clients:
                    try:
                        await ws.send(msg)
                    except websockets.ConnectionClosed:
                        disconnected.add(ws)
                connected_clients.difference_update(disconnected)
            except Exception as e:
                print(f"Poll error: {e}")
        await asyncio.sleep(poll_interval)


async def ws_handler_live(ws, services, grafana_url=None):
    """Handle a single WebSocket connection in live mode."""
    connected_clients.add(ws)
    try:
        init_msg = build_init_message(services, grafana_url=grafana_url)
        init_msg["mode"] = "live"
        await ws.send(json.dumps(init_msg))
        # Keep alive — live_broadcast handles pushing data
        async for _msg in ws:
            pass
    except websockets.ConnectionClosed:
        pass
    finally:
        connected_clients.discard(ws)


# ---------------------------------------------------------------------------
# Simple HTTP server for static files
# ---------------------------------------------------------------------------

def get_content_type(path):
    ext = os.path.splitext(path)[1].lower()
    return {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".json": "application/json",
        ".wav": "audio/wav",
        ".png": "image/png",
        ".svg": "image/svg+xml",
    }.get(ext, "application/octet-stream")


async def main():
    parser = argparse.ArgumentParser(description="CanYouHearAnOutage live server")
    parser.add_argument("--replay", metavar="FILE", help="Replay a processed.json file")
    parser.add_argument("--speed", type=float, default=5.0, help="Replay speed multiplier")
    parser.add_argument("--live", action="store_true", help="Live mode: poll Prometheus")
    parser.add_argument("--prometheus", default="http://localhost:9090", help="Prometheus URL")
    parser.add_argument("--poll-interval", type=float, default=3.0, help="Seconds between polls")
    parser.add_argument("--port", type=int, default=8765, help="Server port")
    parser.add_argument("--host", default="localhost", help="Server host")
    parser.add_argument("--grafana", default="http://localhost:8080/grafana/", help="Grafana URL for embedded dashboard")
    parser.add_argument("--flagd", default="http://localhost:8016", help="flagd OFREP URL for feature flag status")
    args = parser.parse_args()

    if not args.replay and not args.live:
        parser.error("Specify --replay FILE or --live")

    base_dir = os.path.dirname(os.path.abspath(__file__))

    if args.replay:
        services, frames, start_time, end_time = load_replay_data(args.replay)
        print(f"Loaded {len(frames)} frames spanning {end_time - start_time:.0f}s")
        print(f"Services: {', '.join(services)}")
        print(f"Replay speed: {args.speed}x")

        async def handler(ws):
            await ws_handler_replay(ws, frames, args.speed, start_time, end_time, services, grafana_url=args.grafana)

    else:  # live mode
        if not HAS_AIOHTTP:
            print("Live mode requires aiohttp: pip install aiohttp")
            return

        services = SERVICES
        print(f"Live mode: polling {args.prometheus} every {args.poll_interval}s")
        print(f"Flagd: {args.flagd}")

        # Start the broadcast loop
        asyncio.create_task(live_broadcast(args.prometheus, services, args.poll_interval, flagd_url=args.flagd))

        async def handler(ws):
            await ws_handler_live(ws, services, grafana_url=args.grafana)

    # Use aiohttp for combined HTTP + WebSocket if available, otherwise websockets only
    if HAS_AIOHTTP:
        app = web.Application()

        async def aiohttp_ws_handler(request):
            ws = web.WebSocketResponse()
            await ws.prepare(request)

            # Create a websockets-compatible wrapper
            class AioWSAdapter:
                def __init__(self, ws):
                    self._ws = ws
                async def send(self, data):
                    await self._ws.send_str(data)
                async def recv(self):
                    msg = await self._ws.receive()
                    if msg.type == aiohttp.WSMsgType.TEXT:
                        return msg.data
                    raise websockets.ConnectionClosed(None, None)
                def __aiter__(self):
                    return self
                async def __anext__(self):
                    try:
                        msg = await self._ws.receive()
                        if msg.type == aiohttp.WSMsgType.TEXT:
                            return msg.data
                        raise StopAsyncIteration
                    except Exception:
                        raise StopAsyncIteration

            adapter = AioWSAdapter(ws)
            connected_clients.add(adapter)
            try:
                if args.replay:
                    await ws_handler_replay(adapter, frames, args.speed, start_time, end_time, services, grafana_url=args.grafana)
                else:
                    await ws_handler_live(adapter, services, grafana_url=args.grafana)
            finally:
                connected_clients.discard(adapter)
            return ws

        async def static_handler(request):
            path = request.match_info.get("path", "dashboard.html")
            if not path or path == "/":
                path = "dashboard.html"
            file_path = os.path.join(base_dir, path)
            if not os.path.isfile(file_path):
                return web.Response(status=404, text="Not found")
            content_type = get_content_type(file_path)
            if content_type.startswith("audio/"):
                return web.FileResponse(file_path)
            with open(file_path, "rb") as f:
                data = f.read()
            return web.Response(body=data, content_type=content_type)

        app.router.add_get("/ws", aiohttp_ws_handler)
        app.router.add_get("/", static_handler)
        app.router.add_get("/{path:.*}", static_handler)

        runner = web.AppRunner(app)
        await runner.setup()
        site = web.TCPSite(runner, args.host, args.port)
        await site.start()
        print(f"Dashboard: http://{args.host}:{args.port}/")
        print(f"WebSocket: ws://{args.host}:{args.port}/ws")
        await asyncio.Event().wait()  # run forever
    else:
        # websockets-only mode (no static file serving)
        print(f"WebSocket server on ws://{args.host}:{args.port}")
        print("(Install aiohttp for built-in static file serving)")
        async with serve(handler, args.host, args.port):
            await asyncio.Future()  # run forever


if __name__ == "__main__":
    asyncio.run(main())
