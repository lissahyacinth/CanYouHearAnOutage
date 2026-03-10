// audio-engine.js — Standalone HRTF spatial audio engine for p95 duration sonification
// Zero DOM dependencies. Loaded via <script> tag.

// ═══════════════════════════════════════════════════════════════════════════
// Rolling Auto-Scaler
// ═══════════════════════════════════════════════════════════════════════════

class RollingNormalizer {
  constructor(windowSeconds = 60) {
    this.windowMs = windowSeconds * 1000;
    this.samples = [];      // { time, value }
    this.smoothMin = null;
    this.smoothMax = null;
    this._firstWindowDone = false;
  }

  push(value, now = Date.now()) {
    this.samples.push({ time: now, value });
    // Evict old samples
    const cutoff = now - this.windowMs;
    while (this.samples.length > 0 && this.samples[0].time < cutoff) {
      this.samples.shift();
    }
    if (!this._firstWindowDone && this.samples.length > 0) {
      const oldest = this.samples[0].time;
      if (now - oldest >= this.windowMs) this._firstWindowDone = true;
    }
    this._recompute();
  }

  normalize(value) {
    if (this.smoothMin === null || this.smoothMax === null) return 0.5;
    const range = this.smoothMax - this.smoothMin;
    if (range < 1e-9) return 0.5;
    let n = (value - this.smoothMin) / range;
    if (!this._firstWindowDone) {
      // Narrow band during warmup to avoid erratic extremes
      n = 0.3 + n * 0.4;
    }
    return Math.max(0, Math.min(1, n));
  }

  _recompute() {
    if (this.samples.length === 0) return;
    let min = Infinity, max = -Infinity;
    for (const s of this.samples) {
      if (s.value < min) min = s.value;
      if (s.value > max) max = s.value;
    }
    // Smooth towards new min/max
    const alpha = 0.15;
    if (this.smoothMin === null) {
      this.smoothMin = min;
      this.smoothMax = max;
    } else {
      this.smoothMin += alpha * (min - this.smoothMin);
      this.smoothMax += alpha * (max - this.smoothMax);
    }
  }
}


// ═══════════════════════════════════════════════════════════════════════════
// Pentatonic Frequency Assignment
// ═══════════════════════════════════════════════════════════════════════════

const PENTATONIC = [
  220.0, 261.6, 293.7, 349.2, 392.0,
  440.0, 523.3, 587.3, 698.5, 784.0,
];


// ═══════════════════════════════════════════════════════════════════════════
// Spatial Helpers
// ═══════════════════════════════════════════════════════════════════════════

const CARDINAL_NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const CARDINAL_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

function nearestCardinalLabel(degrees) {
  let best = 0, bestDist = 360;
  for (let i = 0; i < CARDINAL_ANGLES.length; i++) {
    let d = Math.abs(degrees - CARDINAL_ANGLES[i]);
    if (d > 180) d = 360 - d;
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return bestDist <= 22.5 ? CARDINAL_NAMES[best] : Math.round(degrees) + '\u00B0';
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}


// ═══════════════════════════════════════════════════════════════════════════
// Synthesis Modes
// ═══════════════════════════════════════════════════════════════════════════

// ── Shared: create white noise buffer source ──
function _makeNoise(ctx) {
  const bufferSize = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.start();
  return src;
}

// ── Shared: percussive hit on the envelope gain node ──
function _triggerEnvelope(envGain, ctx, intensity) {
  const now = ctx.currentTime;
  const peak = 0.15 + Math.min(intensity, 1) * 0.45;
  const decay = lerp(1.2, 0.4, Math.min(intensity, 1));
  envGain.gain.cancelScheduledValues(now);
  envGain.gain.setValueAtTime(envGain.gain.value, now);
  envGain.gain.linearRampToValueAtTime(peak, now + 0.02);
  envGain.gain.setTargetAtTime(peak * 0.12, now + 0.02, decay * 0.3);
}

// ── Shared: detect if histogram data actually changed ──
function _histChanged(rates, prev) {
  if (!prev || prev.length !== rates.length) return true;
  let diff = 0;
  for (let i = 0; i < rates.length; i++) diff += Math.abs(rates[i] - prev[i]);
  return diff > 0.001;
}


// ═══════════════════════════════════════════════════════════════════════════
// PULSE — Rhythmic sine clicks, one per histogram bucket. Tempo = request rate.
// Each bucket gets a short pitched ping. Busier = faster ticking.
// ═══════════════════════════════════════════════════════════════════════════

const PULSE = {
  label: 'Pulse',
  description: 'Rhythmic clicks pitched by latency bucket. Tempo tracks request rate.',
  build(voice, ctx) {
    const envGain = ctx.createGain();
    envGain.gain.value = 0;
    envGain.connect(voice.output);
    voice.nodes = { envGain, bands: null, bandCount: 0 };
    voice._prevRates = null;
    voice._active = true;
    voice._pulseTimer = null;
    voice._pulseIOI = 500;
    voice._bucketAmps = [];
  },
  updateHistogram(voice, histData, ctx, smoothing) {
    const { boundaries, rates } = histData;
    const bandCount = rates.length;
    const now = ctx.currentTime;

    // Lazily create sine oscillator bank
    if (!voice.nodes.bands || voice.nodes.bandCount !== bandCount) {
      if (voice.nodes.bands) {
        for (const b of voice.nodes.bands) {
          try { b.osc.stop(); } catch {}
          try { b.osc.disconnect(); } catch {}
          try { b.gain.disconnect(); } catch {}
        }
      }
      const bands = [];
      for (let i = 0; i < bandCount; i++) {
        const freq = bucketIndexToFreq(i, bandCount);
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        osc.connect(gain);
        gain.connect(voice.nodes.envGain);
        osc.start();
        bands.push({ osc, gain, freq });
      }
      voice.nodes.bands = bands;
      voice.nodes.bandCount = bandCount;

      // Start pulse loop
      if (voice._pulseTimer) clearTimeout(voice._pulseTimer);
      const tick = () => {
        if (!voice._active) return;
        const t = ctx.currentTime;
        // Ping each band proportional to its amplitude
        for (let i = 0; i < voice.nodes.bands.length; i++) {
          const amp = voice._bucketAmps[i] || 0;
          if (amp < 0.01) continue;
          const g = voice.nodes.bands[i].gain;
          g.gain.cancelScheduledValues(t);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(amp * 0.4, t + 0.003);
          g.gain.linearRampToValueAtTime(amp * 0.4, t + 0.008);
          g.gain.linearRampToValueAtTime(0, t + 0.025);
        }
        voice._pulseTimer = setTimeout(tick, voice._pulseIOI);
      };
      tick();
    }

    // Update bucket amplitudes
    const totalRate = rates.reduce((a, b) => a + b, 0);
    voice._bucketAmps = rates.map(r => totalRate > 0 ? Math.sqrt(r / totalRate) : 0);
    // Tempo: higher rate = faster pulses
    voice._pulseIOI = totalRate > 0 ? lerp(800, 80, Math.min(totalRate / 80, 1)) : 500;

    if (_histChanged(rates, voice._prevRates) && totalRate > 0) {
      _triggerEnvelope(voice.nodes.envGain, ctx, totalRate / 50);
    }
    voice._prevRates = [...rates];
  },
  update(voice, v, ctx, smoothing) { /* scalar fallback handled by AudioEngine */ },
  teardown(voice) {
    voice._active = false;
    if (voice._pulseTimer) clearTimeout(voice._pulseTimer);
    if (voice.nodes.bands) {
      for (const b of voice.nodes.bands) {
        try { b.osc.stop(); } catch {}
        try { b.osc.disconnect(); } catch {}
        try { b.gain.disconnect(); } catch {}
      }
    }
    try { voice.nodes.envGain.disconnect(); } catch {}
  },
};


// ═══════════════════════════════════════════════════════════════════════════
// GRANULAR — Cloud of micro-grains. Each grain picks a random bucket
// weighted by the histogram, pitched accordingly. Density = request rate.
// ═══════════════════════════════════════════════════════════════════════════

const GRANULAR = {
  label: 'Granular',
  description: 'Grain cloud. Each grain pitched to a random histogram bucket.',
  build(voice, ctx) {
    const envGain = ctx.createGain();
    envGain.gain.value = 0;
    envGain.connect(voice.output);
    voice.nodes = { envGain, oscs: [] };
    voice._active = true;
    voice._grainTimer = null;
    voice._grainFreqs = [];     // frequency per bucket
    voice._grainWeights = [];   // cumulative weights for weighted random
    voice._grainDensity = 10;
    voice._prevRates = null;

    // Pre-create a pool of reusable oscillators (lightweight)
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 440;
      const g = ctx.createGain();
      g.gain.value = 0;
      osc.connect(g);
      g.connect(envGain);
      osc.start();
      voice.nodes.oscs.push({ osc, gain: g });
    }

    // Grain scheduler
    let grainIdx = 0;
    const scheduleGrain = () => {
      if (!voice._active) return;
      const t = ctx.currentTime;
      if (voice._grainWeights.length > 0) {
        // Weighted random bucket selection
        const r = Math.random();
        let bucketIdx = voice._grainWeights.length - 1;
        for (let i = 0; i < voice._grainWeights.length; i++) {
          if (r <= voice._grainWeights[i]) { bucketIdx = i; break; }
        }
        const freq = voice._grainFreqs[bucketIdx] || 440;
        const slot = voice.nodes.oscs[grainIdx % voice.nodes.oscs.length];
        grainIdx++;
        slot.osc.frequency.setValueAtTime(freq, t);
        const dur = 0.015 + Math.random() * 0.04;
        slot.gain.gain.cancelScheduledValues(t);
        slot.gain.gain.setValueAtTime(0, t);
        slot.gain.gain.linearRampToValueAtTime(0.3, t + dur * 0.2);
        slot.gain.gain.linearRampToValueAtTime(0.3, t + dur * 0.6);
        slot.gain.gain.linearRampToValueAtTime(0, t + dur);
      }
      const interval = 1000 / Math.max(voice._grainDensity, 1);
      const nextMs = -interval * Math.log(1 - Math.random());
      voice._grainTimer = setTimeout(scheduleGrain, Math.max(nextMs, 8));
    };
    scheduleGrain();
  },
  updateHistogram(voice, histData, ctx, smoothing) {
    const { boundaries, rates } = histData;
    const totalRate = rates.reduce((a, b) => a + b, 0);

    // Build frequency list and cumulative weights
    voice._grainFreqs = rates.map((_, i) => bucketIndexToFreq(i, rates.length));
    let cum = 0;
    voice._grainWeights = rates.map(r => {
      cum += totalRate > 0 ? r / totalRate : 0;
      return cum;
    });
    // Density tracks request rate
    voice._grainDensity = totalRate > 0 ? lerp(5, 60, Math.min(totalRate / 60, 1)) : 5;

    if (_histChanged(rates, voice._prevRates) && totalRate > 0) {
      _triggerEnvelope(voice.nodes.envGain, ctx, totalRate / 50);
    }
    voice._prevRates = [...rates];
  },
  update(voice, v, ctx, smoothing) { },
  teardown(voice) {
    voice._active = false;
    if (voice._grainTimer) clearTimeout(voice._grainTimer);
    for (const o of voice.nodes.oscs) {
      try { o.osc.stop(); } catch {}
      try { o.osc.disconnect(); } catch {}
      try { o.gain.disconnect(); } catch {}
    }
    try { voice.nodes.envGain.disconnect(); } catch {}
  },
};


// ═══════════════════════════════════════════════════════════════════════════
// RESONANT — Sharp resonant filter peaks (more metallic/industrial than Spectral).
// Higher Q, narrower bands, with a rhythmic amplitude wobble.
// ═══════════════════════════════════════════════════════════════════════════

const RESONANT = {
  label: 'Resonant',
  description: 'Sharp metallic filter peaks shaped by histogram.',
  build(voice, ctx) {
    const noiseSrc = _makeNoise(ctx);
    const envGain = ctx.createGain();
    envGain.gain.value = 0;
    envGain.connect(voice.output);
    // Wobble LFO — rhythmic amplitude modulation
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 1.5 + Math.random() * 1.5;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.15;
    lfo.connect(lfoGain);
    lfoGain.connect(envGain.gain);
    lfo.start();
    voice.nodes = { noiseSrc, envGain, lfo, lfoGain, bands: null, bandCount: 0 };
    voice._prevRates = null;
  },
  updateHistogram(voice, histData, ctx, smoothing) {
    const { boundaries, rates } = histData;
    const bandCount = rates.length;
    const now = ctx.currentTime;

    if (!voice.nodes.bands || voice.nodes.bandCount !== bandCount) {
      if (voice.nodes.bands) {
        for (const b of voice.nodes.bands) {
          try { b.filter.disconnect(); } catch {}
          try { b.gain.disconnect(); } catch {}
        }
      }
      const bands = [];
      for (let i = 0; i < bandCount; i++) {
        const freq = bucketIndexToFreq(i, bandCount);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = freq;
        filter.Q.value = 15;  // Much sharper than Spectral's Q=5
        const gain = ctx.createGain();
        gain.gain.value = 0;
        voice.nodes.noiseSrc.connect(filter);
        filter.connect(gain);
        gain.connect(voice.nodes.envGain);
        bands.push({ filter, gain, freq });
      }
      voice.nodes.bands = bands;
      voice.nodes.bandCount = bandCount;
    }

    const totalRate = rates.reduce((a, b) => a + b, 0);
    for (let i = 0; i < bandCount; i++) {
      const fraction = totalRate > 0 ? rates[i] / totalRate : 0;
      const amplitude = Math.sqrt(fraction) * 0.3;
      voice.nodes.bands[i].gain.gain.setTargetAtTime(amplitude, now, smoothing * 0.3);
    }
    // Wobble speed tracks request rate
    const wobbleHz = totalRate > 0 ? lerp(0.8, 6, Math.min(totalRate / 60, 1)) : 1;
    voice.nodes.lfo.frequency.setTargetAtTime(wobbleHz, now, smoothing);

    if (_histChanged(rates, voice._prevRates) && totalRate > 0) {
      _triggerEnvelope(voice.nodes.envGain, ctx, totalRate / 50);
    }
    voice._prevRates = [...rates];
  },
  update(voice, v, ctx, smoothing) { },
  teardown(voice) {
    try { voice.nodes.noiseSrc.stop(); } catch {}
    try { voice.nodes.noiseSrc.disconnect(); } catch {}
    try { voice.nodes.lfo.stop(); } catch {}
    try { voice.nodes.lfo.disconnect(); } catch {}
    try { voice.nodes.lfoGain.disconnect(); } catch {}
    try { voice.nodes.envGain.disconnect(); } catch {}
    if (voice.nodes.bands) {
      for (const b of voice.nodes.bands) {
        try { b.filter.disconnect(); } catch {}
        try { b.gain.disconnect(); } catch {}
      }
    }
  },
};


// ═══════════════════════════════════════════════════════════════════════════
// TONAL — Clean additive sine waves. One oscillator per bucket.
// Warm, bell-like. The pure-tone counterpart to Spectral's noise bands.
// ═══════════════════════════════════════════════════════════════════════════

const TONAL = {
  label: 'Tonal',
  description: 'Clean sine tones per histogram bucket. Bell-like and warm.',
  build(voice, ctx) {
    const envGain = ctx.createGain();
    envGain.gain.value = 0;
    envGain.connect(voice.output);
    voice.nodes = { envGain, bands: null, bandCount: 0 };
    voice._prevRates = null;
  },
  updateHistogram(voice, histData, ctx, smoothing) {
    const { boundaries, rates } = histData;
    const bandCount = rates.length;
    const now = ctx.currentTime;

    if (!voice.nodes.bands || voice.nodes.bandCount !== bandCount) {
      if (voice.nodes.bands) {
        for (const b of voice.nodes.bands) {
          try { b.osc.stop(); } catch {}
          try { b.osc.disconnect(); } catch {}
          try { b.gain.disconnect(); } catch {}
        }
      }
      const bands = [];
      for (let i = 0; i < bandCount; i++) {
        const freq = bucketIndexToFreq(i, bandCount);
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        osc.connect(gain);
        gain.connect(voice.nodes.envGain);
        osc.start();
        bands.push({ osc, gain, freq });
      }
      voice.nodes.bands = bands;
      voice.nodes.bandCount = bandCount;
    }

    const totalRate = rates.reduce((a, b) => a + b, 0);
    for (let i = 0; i < bandCount; i++) {
      const fraction = totalRate > 0 ? rates[i] / totalRate : 0;
      const amplitude = Math.sqrt(fraction) * 0.15;
      voice.nodes.bands[i].gain.gain.setTargetAtTime(amplitude, now, smoothing);
    }

    if (_histChanged(rates, voice._prevRates) && totalRate > 0) {
      _triggerEnvelope(voice.nodes.envGain, ctx, totalRate / 50);
    }
    voice._prevRates = [...rates];
  },
  update(voice, v, ctx, smoothing) { },
  teardown(voice) {
    if (voice.nodes.bands) {
      for (const b of voice.nodes.bands) {
        try { b.osc.stop(); } catch {}
        try { b.osc.disconnect(); } catch {}
        try { b.gain.disconnect(); } catch {}
      }
    }
    try { voice.nodes.envGain.disconnect(); } catch {}
  },
};


// ═══════════════════════════════════════════════════════════════════════════
// FORMANT — Histogram's center-of-mass controls vowel shape.
// Sawtooth through formant filters. Percussive vocal bursts.
// ═══════════════════════════════════════════════════════════════════════════

const VOWELS = {
  u: [300, 870],
  o: [500, 1000],
  a: [700, 1220],
  e: [440, 2200],
  i: [270, 2900],
};
const VOWEL_ORDER = ['u', 'o', 'a', 'e', 'i'];

function interpolateFormants(v) {
  const idx = v * (VOWEL_ORDER.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(lo + 1, VOWEL_ORDER.length - 1);
  const t = idx - lo;
  const vLo = VOWELS[VOWEL_ORDER[lo]];
  const vHi = VOWELS[VOWEL_ORDER[hi]];
  return [lerp(vLo[0], vHi[0], t), lerp(vLo[1], vHi[1], t)];
}

const FORMANT = {
  label: 'Formant',
  description: 'Vocal bursts. Histogram center-of-mass picks the vowel.',
  build(voice, ctx) {
    const src = ctx.createOscillator();
    src.type = 'sawtooth';
    src.frequency.value = voice.freq;
    const srcGain = ctx.createGain();
    srcGain.gain.value = 0.12;
    src.connect(srcGain);

    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass'; f1.frequency.value = 300; f1.Q.value = 8;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass'; f2.frequency.value = 870; f2.Q.value = 8;

    const envGain = ctx.createGain();
    envGain.gain.value = 0;

    srcGain.connect(f1); f1.connect(envGain);
    srcGain.connect(f2); f2.connect(envGain);
    envGain.connect(voice.output);
    src.start();

    voice.nodes = { src, srcGain, f1, f2, envGain };
    voice._prevRates = null;
  },
  updateHistogram(voice, histData, ctx, smoothing) {
    const { boundaries, rates } = histData;
    const totalRate = rates.reduce((a, b) => a + b, 0);
    const now = ctx.currentTime;

    // Compute center-of-mass as fraction 0..1 (fast..slow)
    let weightedSum = 0;
    for (let i = 0; i < rates.length; i++) {
      weightedSum += rates[i] * (i / Math.max(rates.length - 1, 1));
    }
    const com = totalRate > 0 ? weightedSum / totalRate : 0.5;

    // Map center-of-mass to vowel: fast traffic = "i" (bright), slow = "u" (dark)
    const [f1freq, f2freq] = interpolateFormants(com);
    voice.nodes.f1.frequency.setTargetAtTime(f1freq, now, smoothing * 0.5);
    voice.nodes.f2.frequency.setTargetAtTime(f2freq, now, smoothing * 0.5);

    if (_histChanged(rates, voice._prevRates) && totalRate > 0) {
      _triggerEnvelope(voice.nodes.envGain, ctx, totalRate / 50);
    }
    voice._prevRates = [...rates];
  },
  update(voice, v, ctx, smoothing) { },
  teardown(voice) {
    try { voice.nodes.src.stop(); } catch {}
    for (const n of Object.values(voice.nodes)) {
      try { n.disconnect(); } catch {}
    }
  },
};


// ═══════════════════════════════════════════════════════════════════════════
// SPECTRAL Mode — Histogram-based oscillator bank
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Map bucket index to frequency. Evenly distributes across the audible range
 * so the full pitch space is always used regardless of actual latency values.
 * Index 0 (fastest bucket) = highest freq, last index (slowest) = lowest freq.
 */
function bucketIndexToFreq(index, bucketCount, minFreq = 80, maxFreq = 1800) {
  if (bucketCount <= 1) return (minFreq + maxFreq) / 2;
  const t = index / (bucketCount - 1);  // 0=fast, 1=slow
  // Exponential spacing sounds more natural than linear
  return maxFreq * Math.pow(minFreq / maxFreq, t);
}

/**
 * Compute a representative midpoint latency for each bucket.
 * Bucket 0: [0, boundaries[0]] -> midpoint = boundaries[0] / 2
 * Bucket i (1..N-2): [boundaries[i-1], boundaries[i]] -> geometric mean
 * Bucket N-1 (+Inf): [boundaries[N-2], +Inf] -> lastBoundary * 2
 */
function bucketMidpoints(boundaries) {
  const midpoints = [];
  const n = boundaries.length + 1; // total buckets
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      midpoints.push((boundaries[0] || 1) / 2);
    } else if (i < boundaries.length) {
      midpoints.push(Math.sqrt(boundaries[i - 1] * boundaries[i]));
    } else {
      // +Inf bucket
      midpoints.push((boundaries[boundaries.length - 1] || 10000) * 2);
    }
  }
  return midpoints;
}

const SPECTRAL = {
  label: 'Spectral',
  description: 'Pulsing noise bands shaped by latency distribution. Each data update triggers a percussive hit.',
  build(voice, ctx) {
    // Shared white noise source per voice
    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = buffer;
    noiseSrc.loop = true;
    noiseSrc.start();

    // Envelope gain — controls the percussive hit shape
    const envGain = ctx.createGain();
    envGain.gain.value = 0;
    envGain.connect(voice.output);

    voice.nodes = { noiseSrc, envGain, bands: null, bandCount: 0 };
    voice._lastTotalRate = 0;
    voice._prevRates = null;  // track changes between frames
  },
  updateHistogram(voice, histData, ctx, smoothing) {
    const { boundaries, rates } = histData;
    const bandCount = rates.length;
    const now = ctx.currentTime;

    // Lazily create or recreate filter bank if bucket count changed
    if (!voice.nodes.bands || voice.nodes.bandCount !== bandCount) {
      if (voice.nodes.bands) {
        for (const b of voice.nodes.bands) {
          try { b.filter.disconnect(); } catch {}
          try { b.gain.disconnect(); } catch {}
        }
      }
      const bands = [];
      for (let i = 0; i < bandCount; i++) {
        const freq = bucketIndexToFreq(i, bandCount);
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = freq;
        filter.Q.value = 5;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        voice.nodes.noiseSrc.connect(filter);
        filter.connect(gain);
        gain.connect(voice.nodes.envGain);
        bands.push({ filter, gain, freq });
      }
      voice.nodes.bands = bands;
      voice.nodes.bandCount = bandCount;
    }

    // Update band amplitudes from bucket rates (spectral shape)
    const totalRate = rates.reduce((a, b) => a + b, 0);
    for (let i = 0; i < bandCount; i++) {
      const fraction = totalRate > 0 ? rates[i] / totalRate : 0;
      const amplitude = Math.sqrt(fraction) * 0.35;
      voice.nodes.bands[i].gain.gain.setTargetAtTime(amplitude, now, smoothing * 0.5);
    }

    // Detect change from previous frame — trigger a percussive envelope
    let changed = false;
    if (voice._prevRates === null || voice._prevRates.length !== rates.length) {
      changed = true;
    } else {
      // Check if the data actually changed (not just a re-poll of same values)
      let diff = 0;
      for (let i = 0; i < rates.length; i++) {
        diff += Math.abs(rates[i] - voice._prevRates[i]);
      }
      changed = diff > 0.001;
    }
    voice._prevRates = [...rates];

    if (changed && totalRate > 0) {
      // Percussive hit: fast attack, medium decay
      // Intensity scales with total request rate (busier = louder hit)
      const intensity = Math.min(totalRate / 50, 1);  // normalize assuming ~50 req/s is "full"
      const peakGain = 0.15 + intensity * 0.45;
      const decayTime = lerp(0.8, 2.5, 1 - intensity);  // busier = snappier decay

      voice.nodes.envGain.gain.cancelScheduledValues(now);
      voice.nodes.envGain.gain.setValueAtTime(voice.nodes.envGain.gain.value, now);
      // Fast attack
      voice.nodes.envGain.gain.linearRampToValueAtTime(peakGain, now + 0.02);
      // Decay to sustain level (not zero — keeps a quiet bed)
      const sustainLevel = peakGain * 0.15;
      voice.nodes.envGain.gain.setTargetAtTime(sustainLevel, now + 0.02, decayTime * 0.3);
    }

    voice._lastTotalRate = totalRate;
  },
  update(voice, v, ctx, smoothing) {
    // Scalar fallback: no-op. updateDuration synthesizes a histogram
    // via _scalarToHistogram and calls updateHistogram instead.
  },
  teardown(voice) {
    if (voice.nodes) {
      try { voice.nodes.noiseSrc.stop(); } catch {}
      try { voice.nodes.noiseSrc.disconnect(); } catch {}
      try { voice.nodes.envGain.disconnect(); } catch {}
      if (voice.nodes.bands) {
        for (const b of voice.nodes.bands) {
          try { b.filter.disconnect(); } catch {}
          try { b.gain.disconnect(); } catch {}
        }
      }
    }
  },
};


const MODE_MAP = {
  spectral: SPECTRAL,
  pulse: PULSE,
  granular: GRANULAR,
  resonant: RESONANT,
  tonal: TONAL,
  formant: FORMANT,
};


// ═══════════════════════════════════════════════════════════════════════════
// AudioEngine
// ═══════════════════════════════════════════════════════════════════════════

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.listener = null;
    this._mode = 'spectral';
    this._smoothing = 0.3;
    this._voices = {};        // svc -> voice
    this._normalizers = {};   // svc -> RollingNormalizer
    this._serviceNames = [];
    this._serviceLayout = {}; // svc -> { angle, label, x, y, z, freq }
    this._running = false;
  }

  init(serviceNames) {
    if (this.ctx) {
      this.stop();
      this.ctx.close();
    }
    this.ctx = new AudioContext();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.7;
    this.masterGain.connect(this.ctx.destination);

    // Configure HRTF listener: at origin, facing north (-z), up is +y
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = 0; l.positionY.value = 0; l.positionZ.value = 0;
      l.forwardX.value = 0; l.forwardY.value = 0; l.forwardZ.value = -1;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else {
      l.setPosition(0, 0, 0);
      l.setOrientation(0, 0, -1, 0, 1, 0);
    }

    this._serviceNames = [...serviceNames];
    this._serviceLayout = {};
    this._normalizers = {};
    this._voices = {};
    const n = serviceNames.length;

    for (let i = 0; i < n; i++) {
      const svc = serviceNames[i];
      const angle = (2 * Math.PI * i) / n;  // 0 = North, clockwise
      const degrees = (angle * 180 / Math.PI) % 360;
      const x = Math.sin(angle);
      const z = -Math.cos(angle);
      const freq = PENTATONIC[i % PENTATONIC.length];
      this._serviceLayout[svc] = {
        angle: degrees,
        label: nearestCardinalLabel(degrees),
        x, y: 0, z, freq,
      };
      this._normalizers[svc] = new RollingNormalizer(60);
    }
  }

  start() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this._buildVoices();
    this._running = true;
  }

  stop() {
    this._running = false;
    this._teardownVoices();
  }

  dispose() {
    this.stop();
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
    }
  }

  // --- Duration input ---

  updateDuration(serviceMap) {
    // serviceMap: { serviceName: p95_ms_value }
    if (!this._running) return;
    const now = Date.now();
    for (const [svc, rawValue] of Object.entries(serviceMap)) {
      const norm = this._normalizers[svc];
      if (!norm) continue;
      norm.push(rawValue, now);
      const v = norm.normalize(rawValue);
      const voice = this._voices[svc];
      if (!voice) continue;
      const mode = MODE_MAP[this._mode];
      if (mode && mode.updateHistogram) {
        // Current mode wants histogram data — synthesize one from scalar p95
        const synth = this._scalarToHistogram(rawValue);
        mode.updateHistogram(voice, synth, this.ctx, this._smoothing);
        voice.lastHistogram = synth;
      } else if (mode && mode.update) {
        mode.update(voice, v, this.ctx, this._smoothing);
      }
      voice.lastNormalized = v;
    }
  }

  // Synthesize a histogram from a scalar p95 value so SPECTRAL mode works
  // even when only scalar data is available (replay mode / Prometheus errors)
  _scalarToHistogram(p95_ms) {
    const boundaries = [5, 10, 25, 50, 75, 100, 250, 500, 750, 1000, 2500, 5000, 7500, 10000];
    const rates = new Array(boundaries.length + 1).fill(0);
    // Find which bucket the p95 value falls into
    let idx = boundaries.length; // default: +Inf bucket
    for (let i = 0; i < boundaries.length; i++) {
      if (p95_ms <= boundaries[i]) { idx = i; break; }
    }
    // Concentrate traffic in the target bucket with some spread to neighbors
    rates[idx] = 1.0;
    if (idx > 0) rates[idx - 1] = 0.3;
    if (idx < rates.length - 1) rates[idx + 1] = 0.15;
    return { boundaries, rates };
  }

  // --- Histogram input ---

  updateHistogram(serviceMap) {
    // serviceMap: { svc: { boundaries: [...], rates: [...] } }
    if (!this._running) return;
    for (const [svc, histData] of Object.entries(serviceMap)) {
      if (!histData) continue;
      const voice = this._voices[svc];
      if (!voice) continue;

      // Always store latest histogram on voice for mode switches
      voice.lastHistogram = histData;

      const mode = MODE_MAP[this._mode];
      if (mode && mode.updateHistogram) {
        // SPECTRAL mode: use histogram directly
        mode.updateHistogram(voice, histData, this.ctx, this._smoothing);
      } else if (mode && mode.update) {
        // Other modes: compute scalar severity from histogram, use existing update
        const v = this._histogramToScalar(histData, svc);
        mode.update(voice, v, this.ctx, this._smoothing);
        voice.lastNormalized = v;
      }
    }
  }

  // --- Scalar fallback for non-SPECTRAL modes ---

  _histogramToScalar(histData, svc) {
    const { boundaries, rates } = histData;
    const totalRate = rates.reduce((a, b) => a + b, 0);
    if (totalRate === 0) return 0.5;

    // Compute weighted average latency using bucket midpoints
    let weightedSum = 0;
    for (let i = 0; i < rates.length; i++) {
      let midpoint;
      if (i === 0) midpoint = (boundaries[0] || 1) / 2;
      else if (i < boundaries.length) midpoint = Math.sqrt(boundaries[i - 1] * boundaries[i]);
      else midpoint = (boundaries[boundaries.length - 1] || 10000) * 2; // +Inf bucket
      weightedSum += rates[i] * midpoint;
    }
    const avgLatency = weightedSum / totalRate;

    // Push through normalizer
    const norm = this._normalizers[svc];
    if (!norm) return 0.5;
    const now = Date.now();
    norm.push(avgLatency, now);
    return norm.normalize(avgLatency);
  }

  // --- Mode ---

  setMode(name) {
    if (!MODE_MAP[name] || this._mode === name) return;
    this._mode = name;
    if (this._running) {
      // Cross-fade: teardown old, build new
      this._teardownVoices();
      this._buildVoices();
      // Re-apply last known values
      for (const [svc, voice] of Object.entries(this._voices)) {
        const mode = MODE_MAP[this._mode];
        if (mode && mode.updateHistogram && voice.lastHistogram) {
          // SPECTRAL mode: re-apply stored histogram
          mode.updateHistogram(voice, voice.lastHistogram, this.ctx, 0.05);
        } else if (voice.lastNormalized !== undefined) {
          if (mode && mode.update) {
            mode.update(voice, voice.lastNormalized, this.ctx, 0.05);
          }
        }
      }
    }
  }

  getMode() { return this._mode; }

  getModes() {
    const result = {};
    for (const [key, mode] of Object.entries(MODE_MAP)) {
      result[key] = { label: mode.label, description: mode.description };
    }
    return result;
  }

  // --- Volume / Mute / Solo ---

  setMasterVolume(v) {
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
    }
  }

  setServiceVolume(svc, v) {
    const voice = this._voices[svc];
    if (voice) {
      voice.volume = v;
      this._updateVoiceGain(svc);
    }
  }

  muteService(svc, muted) {
    const voice = this._voices[svc];
    if (voice) {
      voice.muted = muted;
      this._updateVoiceGain(svc);
    }
  }

  soloService(svc, solo) {
    const voice = this._voices[svc];
    if (voice) {
      voice.solo = solo;
      for (const s of Object.keys(this._voices)) this._updateVoiceGain(s);
    }
  }

  setSmoothing(seconds) {
    this._smoothing = seconds;
  }

  // --- Info ---

  getServiceInfo() {
    const result = {};
    for (const [svc, layout] of Object.entries(this._serviceLayout)) {
      result[svc] = { ...layout };
    }
    return result;
  }

  // --- Internal ---

  _buildVoices() {
    const mode = MODE_MAP[this._mode];
    if (!mode) return;
    for (const svc of this._serviceNames) {
      const layout = this._serviceLayout[svc];
      // Channel gain
      const channelGain = this.ctx.createGain();
      channelGain.gain.value = 1.0;
      // HRTF panner
      const panner = this.ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1;
      panner.maxDistance = 10;
      panner.rolloffFactor = 1;
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 0;
      panner.coneOuterGain = 0;
      panner.positionX.value = layout.x;
      panner.positionY.value = layout.y;
      panner.positionZ.value = layout.z;

      channelGain.connect(panner);
      panner.connect(this.masterGain);

      const voice = {
        svc,
        freq: layout.freq,
        output: channelGain,  // modes connect to this
        channelGain,
        panner,
        muted: false,
        solo: false,
        volume: 1.0,
        lastNormalized: 0.5,
        lastHistogram: null,
        nodes: {},
        _active: false,
      };

      // Preserve mute/solo/volume from previous voice if exists
      const prev = this._voices[svc];
      if (prev) {
        voice.muted = prev.muted;
        voice.solo = prev.solo;
        voice.volume = prev.volume;
        voice.lastNormalized = prev.lastNormalized;
        voice.lastHistogram = prev.lastHistogram;
      }

      mode.build(voice, this.ctx);
      this._voices[svc] = voice;
      this._updateVoiceGain(svc);
    }
  }

  _teardownVoices() {
    // _buildVoices reads muted/solo/volume/lastNormalized from existing
    // voice entries, so we leave this._voices intact for state preservation.
    for (const voice of Object.values(this._voices)) {
      for (const m of Object.values(MODE_MAP)) {
        try { m.teardown(voice); } catch {}
      }
      try { voice.channelGain.disconnect(); } catch {}
      try { voice.panner.disconnect(); } catch {}
    }
  }

  _updateVoiceGain(svc) {
    const voice = this._voices[svc];
    if (!voice || !voice.channelGain) return;
    const anySolo = Object.values(this._voices).some(v => v.solo);
    let gain = voice.volume;
    if (voice.muted) gain = 0;
    if (anySolo && !voice.solo) gain = 0;
    voice.channelGain.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.05);
  }
}
