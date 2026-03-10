"""Streaming z-score normalizer for RED metrics.

Used by both the batch pipeline (process_metrics.py) and the live
WebSocket server (server.py). Accumulates values during a configurable
baseline window, then emits z-scores clamped to [-3, 3].
"""

import numpy as np


class StreamNormalizer:
    """Per-signal streaming z-score normalizer.

    Usage:
        norm = StreamNormalizer(baseline_seconds=180)
        for timestamp, value in incoming_values:
            z = norm.push(timestamp, value)
            # z is None during baseline, float after
    """

    def __init__(self, baseline_seconds=180):
        self.baseline_seconds = baseline_seconds
        self._start_time = None
        self._baseline_values = []
        self._mean = None
        self._std = None

    @property
    def ready(self):
        return self._mean is not None

    def push(self, timestamp, value):
        """Push a new value. Returns z-score (float) or None during baseline."""
        if value is None:
            return 0.0 if self.ready else None

        if self._start_time is None:
            self._start_time = timestamp

        elapsed = timestamp - self._start_time

        if not self.ready:
            self._baseline_values.append(value)
            if elapsed >= self.baseline_seconds and len(self._baseline_values) >= 2:
                self._finalize_baseline()
                return self._zscore(value)
            return None

        return self._zscore(value)

    def force_ready(self):
        """Force baseline computation with whatever values we have."""
        if not self.ready and self._baseline_values:
            self._finalize_baseline()

    def _finalize_baseline(self):
        arr = np.array(self._baseline_values, dtype=float)
        self._mean = float(np.mean(arr))
        raw_std = float(np.std(arr))
        # Floor the std at 5% of the mean (or 1.0 if mean is near zero).
        # Without this, near-constant signals (e.g. error_rate ≈ 0 during
        # baseline) produce huge z-scores from normal jitter.
        min_std = max(abs(self._mean) * 0.05, 1e-6) if abs(self._mean) > 1e-9 else 1.0
        self._std = max(raw_std, min_std)
        self._baseline_values = []  # free memory

    def _zscore(self, value):
        z = (value - self._mean) / self._std
        return float(max(-3.0, min(3.0, z)))

    def to_dict(self):
        return {"mean": self._mean, "std": self._std}


def extract_values(series):
    """Extract (timestamp, value) pairs from Prometheus-format result."""
    if not series:
        return []
    return [
        (float(t), float(v) if v != "NaN" else None)
        for t, v in series[0]["values"]
    ]


def compute_baseline(values, baseline_minutes):
    """Mean and std of the first N minutes."""
    if not values:
        return 0, 1
    cutoff = values[0][0] + baseline_minutes * 60
    bl = [v for t, v in values if t <= cutoff and v is not None]
    if not bl:
        return 0, 1
    mean = float(np.mean(bl))
    raw_std = float(np.std(bl))
    min_std = max(abs(mean) * 0.05, 1e-6) if abs(mean) > 1e-9 else 1.0
    return mean, max(raw_std, min_std)


def normalise(values, mean, std):
    """Z-score normalise, clamped to [-3, 3]."""
    return [
        (t, float(max(-3, min(3, (v - mean) / std))) if v is not None else 0.0)
        for t, v in values
    ]
