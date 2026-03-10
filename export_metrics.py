#!/usr/bin/env python3
"""Phase 1: Export RED metrics from Prometheus (OTel demo) to metrics.json.

Requires the OTel demo running with Prometheus at localhost:9090.

Usage:
    python export_metrics.py                          # last 20 minutes
    python export_metrics.py --minutes 30             # last 30 minutes
    python export_metrics.py --prometheus http://host:9090
    python export_metrics.py --discover               # auto-discover service names

Outputs: metrics.json
"""

import argparse
import json
import time
from datetime import datetime, timedelta

import requests

DEFAULT_PROMETHEUS = "http://localhost:9090"
DEFAULT_SERVICES = [
    "frontend", "cart", "checkout", "product-catalog",
    "recommendation", "shipping", "email",
    "payment", "currency", "ad",
    "image-provider", "frontend-proxy",
]
STEP = "5s"


def query_range(base_url, promql, start, end, step):
    """Query Prometheus range API."""
    resp = requests.get(
        f"{base_url}/api/v1/query_range",
        params={
            "query": promql,
            "start": start.timestamp(),
            "end": end.timestamp(),
            "step": step,
        },
    )
    resp.raise_for_status()
    return resp.json()["data"]["result"]


def discover_services(base_url):
    """Auto-discover service names from OTel span metrics."""
    resp = requests.get(
        f"{base_url}/api/v1/query",
        params={"query": "group by (service_name) (traces_span_metrics_calls_total)"},
    )
    resp.raise_for_status()
    results = resp.json()["data"]["result"]
    return [r["metric"]["service_name"] for r in results]



def main():
    parser = argparse.ArgumentParser(description="Export RED metrics from Prometheus")
    parser.add_argument("--prometheus", default=DEFAULT_PROMETHEUS, help="Prometheus URL")
    parser.add_argument("--minutes", type=int, default=20, help="Minutes of data to export")
    parser.add_argument("--discover", action="store_true", help="Auto-discover service names")
    parser.add_argument("--output", default="metrics.json", help="Output file path")
    args = parser.parse_args()

    end = datetime.utcnow()
    start = end - timedelta(minutes=args.minutes)

    # Discover or use default service list
    if args.discover:
        print(f"Discovering services from {args.prometheus}...")
        services = discover_services(args.prometheus)
        print(f"Found {len(services)} services: {', '.join(services)}")
    else:
        services = DEFAULT_SERVICES

    data = {
        "start": start.isoformat(),
        "end": end.isoformat(),
        "services": {},
    }

    for service in services:
        print(f"Querying {service}...")
        try:
            data["services"][service] = {
                "rate": query_range(
                    args.prometheus,
                    f'sum(rate(traces_span_metrics_calls_total{{service_name="{service}"}}[15s]))',
                    start, end, STEP,
                ),
                "error_rate": query_range(
                    args.prometheus,
                    f'sum(rate(traces_span_metrics_calls_total{{service_name="{service}",status_code="STATUS_CODE_ERROR"}}[15s]))'
                    f' / sum(rate(traces_span_metrics_calls_total{{service_name="{service}"}}[15s]))',
                    start, end, STEP,
                ),
                "p95": query_range(
                    args.prometheus,
                    f'max(histogram_quantile(0.95, sum by (le, span_name) '
                    f'(rate(traces_span_metrics_duration_milliseconds_bucket{{service_name="{service}"}}[15s]))))',
                    start, end, STEP,
                ),
                "histogram": query_range(
                    args.prometheus,
                    f'sum by (le)(rate(traces_span_metrics_duration_milliseconds_bucket'
                    f'{{service_name="{service}"}}[15s]))',
                    start, end, STEP,
                ),
            }
        except Exception as e:
            print(f"  Warning: failed to query {service}: {e}")
            data["services"][service] = {"rate": [], "error_rate": [], "p95": [], "histogram": []}

    with open(args.output, "w") as f:
        json.dump(data, f, indent=2)

    n_services = len([s for s in data["services"].values() if s.get("rate")])
    print(f"Exported {n_services} services to {args.output}")


if __name__ == "__main__":
    main()
