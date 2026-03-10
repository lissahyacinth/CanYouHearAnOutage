#!/usr/bin/env python3
"""Phase 2: Baseline-normalise raw metrics into z-scores.

Reads metrics.json, computes per-signal mean/std from the first 3 minutes,
and writes z-score normalised data to processed.json.

Usage:
    python process_metrics.py
    # -> processed.json
"""

import json

from stream_normalizer import extract_values, compute_baseline, normalise

BASELINE_MINUTES = 3


def main():
    with open("metrics.json") as f:
        raw = json.load(f)

    processed = {}
    for service, signals in raw["services"].items():
        processed[service] = {}
        # Pass histogram data through unprocessed (it's already rate-based)
        if "histogram" in signals:
            processed[service]["histogram"] = signals["histogram"]

        for signal in ["rate", "error_rate", "p95"]:
            values = extract_values(signals.get(signal, []))
            if not values:
                continue
            mean, std = compute_baseline(values, BASELINE_MINUTES)
            processed[service][signal] = {
                "raw": values,
                "normalised": normalise(values, mean, std),
                "baseline_mean": mean,
                "baseline_std": std,
            }

    with open("processed.json", "w") as f:
        json.dump(processed, f)

    total_signals = sum(len(s) for s in processed.values())
    print(f"Processed {len(processed)} services, {total_signals} signals")
    for svc, sigs in processed.items():
        for sig_name, sig in sigs.items():
            vals = [v for _, v in sig["normalised"]]
            peak = max(abs(v) for v in vals) if vals else 0
            print(f"  {svc}/{sig_name}: baseline={sig['baseline_mean']:.3f} "
                  f"std={sig['baseline_std']:.3f} peak_z={peak:.2f}")


if __name__ == "__main__":
    main()
