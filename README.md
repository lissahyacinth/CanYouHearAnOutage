# Can You Hear An Outage?

Sonification of microservice RED metrics (Rate, Errors, Duration) into
spatialized audio for ambient anomaly detection.

The hypothesis: humans can develop pre-attentive awareness of system health
through sound, noticing faults the way you'd notice a change in background
music — without actively watching a dashboard.

## Quick start

Requires [uv](https://docs.astral.sh/uv/), Python 3.10+, and Docker.

```bash
uv sync
```

### 1. Run the OTel Demo

Clone the [OpenTelemetry Demo](https://github.com/open-telemetry/opentelemetry-demo)
and apply the included patch to reduce metric intervals from 60s to 5s
(needed for real-time sonification) and enable Grafana iframe embedding:

```bash
git clone https://github.com/open-telemetry/opentelemetry-demo
cd opentelemetry-demo
git checkout 2b76725                      # tested base commit
git apply ../opentelemetry-demo.patch     # 5s intervals + Grafana embedding + flagd port
docker compose up
```

Prometheus will be at http://localhost:9090, the demo UI at http://localhost:8080.
Wait ~5 minutes for metrics to populate.

### 2. Start the dashboard

```bash
uv run python server.py --live --prometheus http://localhost:9090
```

Open **http://localhost:8765/** and click **Play**.

### 3. Inject a fault

The OTel demo has feature flags at http://localhost:8080/feature.
Enable `productCatalogFailure` or `recommendationServiceFailure`,
let it run for 3–5 minutes, then disable. Listen for the change.

### Saving a snapshot for later replay

Export a recording window, normalize, and replay at accelerated speed:

```bash
uv run python export_metrics.py --minutes 20    # -> metrics.json
uv run python process_metrics.py                 # -> processed.json
uv run python server.py --replay processed.json --speed 5
```

Use `--discover` to auto-detect service names from the running OTel demo
instead of using the default list.

---

## The live dashboard

`dashboard.html` is a mixing console for tuning sonification in real time.
The server (`server.py`) handles Prometheus queries and z-score normalization,
pushing metric frames over WebSocket. All audio synthesis happens in the
browser via Web Audio API.

### Sonification modes

| Mode | Sound | Encoding |
|------|-------|----------|
| **Spectral** | Pulsing noise bands | Bandpass filters shaped by latency histogram. Each data update triggers a percussive hit. |
| **Pulse** | Rhythmic clicks | Clicks pitched by latency bucket. Tempo tracks request rate. |
| **Granular** | Grain cloud | Micro-grains pitched to random histogram buckets. |
| **Resonant** | Metallic filter peaks | Sharp resonant filters shaped by histogram. Industrial texture. |
| **Tonal** | Bell-like sine tones | Clean sine per histogram bucket. Warm and melodic. |
| **Formant** | Vocal bursts | Sawtooth through formant filters. Histogram center-of-mass picks the vowel. |

### Mixer controls

- **Per-service**: mute, solo, volume — focus on specific services
- **Sensitivity sliders**: scale how strongly rate/errors/latency affect the sound (0–2x)
- **Smoothing**: control how quickly sound reacts to metric changes (50ms–2s)
- **Master volume**: global output level

### RED dashboard

The dashboard embeds a Grafana iframe — paste any Grafana dashboard URL and
it loads in kiosk mode alongside the audio mixer. The OTel Demo ships Grafana
at http://localhost:8080 with pre-provisioned RED dashboards.

### Feature flag status

The server polls the OTel Demo's flagd service (OFREP API) and displays which
feature flags are currently active. This tells you exactly what faults are
injected so you can correlate what you hear with what's happening.

---

## Architecture

```
                    [Prometheus]          [flagd]           [Grafana]
                         |                  |                  |
                     server.py ---- WebSocket ----> dashboard.html
                    (normalize)         (flags)    (Web Audio synth)
                    (z-scores)                     (mixer controls)
                                                   (Grafana iframe)
```

### Data pipeline

1. **Collect** — `export_metrics.py` queries Prometheus for RED metrics per service
2. **Normalize** — `server.py` computes streaming z-scores from a 3-minute baseline
   (via `stream_normalizer.py`), or `process_metrics.py` does this in batch
3. **Sonify** — Browser-side `AudioEngine` (Web Audio API) maps histogram data and z-scores to audio
   parameters in real time
4. **Visualize** — Embedded Grafana RED dashboard, active feature flag display, per-service meters

### Key files

| File | Purpose |
|------|---------|
| `server.py` | WebSocket server — replay or live Prometheus polling |
| `dashboard.html` | Live mixing console (synth engine + dashboard + mixer) |
| `audio-engine.js` | AudioEngine class — HRTF spatial audio, 6 synthesis modes |
| `stream_normalizer.py` | Streaming z-score normalization (shared module) |
| `export_metrics.py` | One-shot Prometheus export with service auto-discovery |
| `process_metrics.py` | Batch z-score normalization |

### Audio design

- 44.1 kHz stereo, A-minor pentatonic scale (110–392 Hz)
- 10 services panned left-to-right across the stereo field
- Z-score encoding: baseline sounds neutral, deviation introduces audible change
- Parameter smoothing via `AudioParam.setTargetAtTime()` prevents clicks
- Psychoacoustic range: 300–2000 Hz sweet spot, equal-power panning

---

## Server options

```
uv run python server.py --help
```

| Flag | Default | Description |
|------|---------|-------------|
| `--replay FILE` | — | Stream a processed.json file |
| `--live` | — | Poll Prometheus in real time |
| `--speed N` | 5.0 | Replay speed multiplier |
| `--prometheus URL` | http://localhost:9090 | Prometheus endpoint |
| `--poll-interval N` | 15.0 | Seconds between live polls |
| `--port N` | 8765 | HTTP + WebSocket port |
| `--host HOST` | localhost | Bind address |
| `--grafana URL` | http://localhost:8080 | Grafana URL for embedded dashboard |
| `--flagd URL` | http://localhost:8016 | flagd OFREP URL for feature flag status |

## Export options

```
uv run python export_metrics.py --help
```

| Flag | Default | Description |
|------|---------|-------------|
| `--prometheus URL` | http://localhost:9090 | Prometheus endpoint |
| `--minutes N` | 20 | Minutes of history to export |
| `--discover` | — | Auto-discover service names from OTel metrics |
| `--output FILE` | metrics.json | Output path |
