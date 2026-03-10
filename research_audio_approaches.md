# Research: Audio Approaches for Monitoring Sonification

Compiled from research across four domains: academic auditory display, music/sound design,
existing tools & products, and specific alternative ambient techniques.

---

## Table of Contents

1. [Academic Foundations](#1-academic-foundations)
2. [Music & Sound Design Techniques](#2-music--sound-design-techniques)
3. [Existing Tools & Products](#3-existing-tools--products)
4. [Alternative Ambient Modes](#4-alternative-ambient-modes)
5. [Comparative Summary](#5-comparative-summary)
6. [References](#6-references)

---

## 1. Academic Foundations

### 1.1 Key Institutions and Researchers

The **International Community for Auditory Display (ICAD)** has been the primary academic venue
since 1992. The foundational reference is **"The Sonification Handbook"** (Hermann, Hunt, &
Neuhoff, eds., 2011), freely available at sonification.de.

Key researchers:
- **Gregory Kramer** -- Founded ICAD (1992); first major volume on auditory display
- **Thomas Hermann** -- Bielefeld; model-based sonification, co-edited The Sonification Handbook
- **Bruce Walker** -- Georgia Tech Sonification Lab; parameter mapping, auditory graphs
- **Paul Vickers** -- Northumbria; SonNet (network monitoring), program auralization
- **Stephen Barrass** -- TaDa (Task-oriented Design for Auditory display) framework
- **Judy Edworthy** -- Alarm/warning sound design, psychoacoustics of urgency

### 1.2 Parameter Mapping Sonification (PMSon)

Empirically validated mappings ranked by effectiveness:

| Auditory Dimension | Best For | Notes |
|-|-|-|
| **Pitch** | Continuous quantitative values (latency, load) | Highest resolution. Use log scale. 200-5000 Hz effective range. Polarity varies by person (Walker 2002) |
| **Tempo / Rhythm** | Rate-based data (req/s, throughput) | Effective for trend detection (Flowers & Hauer 1995). Practical range: 1-10 events/sec |
| **Timbre** | Categorical distinctions (service identity) | Good for categories, poor for ordered data (Brewster et al. 1993) |
| **Spatial position** | Source identity, multi-stream separation | Improves identification speed (Begault 1994). Leverages pre-attentive processing |
| **Loudness** | Urgency/alert modifier only | Nonlinear, unreliable as primary carrier (Walker & Nees 2011). Avoid as main encoding |

**Known pitfalls:**
- Polarity confusion: not everyone agrees "up = more" -- test with users
- Scaling: pitch perception is logarithmic; linear mapping sounds wrong
- Dimensional interference: changing pitch affects perceived loudness (Neuhoff 2004)
- Max 3-4 simultaneous parameter mappings before degradation (Flowers 2005)
- Max 2-3 concurrent earcons before identification accuracy drops (McGookin & Brewster 2004)

### 1.3 Earcons vs Auditory Icons

**Earcons** (Blattner et al. 1989): Structured abstract musical motifs.
- Require 20-30 min training for competency (Brewster et al. 1993)
- More information can be encoded systematically via compound earcons
- Higher fatigue and annoyance over time (Edworthy & Hellier 2006)

**Auditory icons** (Gaver 1986): Naturalistic/metaphorical sounds.
- Learned faster via existing mental models (Keller & Stevens 2004)
- Less annoying in longitudinal studies
- Less precise for structured information

**Recommendation:** Auditory icons for ambient status, earcons for structured alerts.
Hybrid approaches consistently outperform either alone (Brazil & Fernstrom 2011).

### 1.4 Combating Habituation ("Wallpaper Effect")

Listeners habituate to static sonification within 15-30 minutes (Vickers & Hogg 2006).
Research-backed countermeasures:

1. **Subtle organic variation** -- non-data-driven micro-randomness prevents perfect
   repetition. Natural environments (forests, rivers) maintain attention via fractal
   variability (Vickers 2011)
2. **Change-based encoding** -- encode deviations from baseline rather than absolute values.
   Sound is minimal at normal; activates on shifts (Hermann 2011)
3. **Multi-layer soundscapes** -- composite texture shifts as underlying data changes even
   when individual layers habituate (Barrass 2003)
4. **Attentional "poke"** -- threshold crossings introduce perceptually salient changes
   (new timbre, spatial shift, rhythmic disruption) that trigger pre-attentive pop-out
   (Bregman 1990)
5. **Intermittent sonification** -- periodic "check-in" sounds rather than continuous stream.
   Reduces fatigue while maintaining awareness (Hildebrandt & Rinderle-Ma 2015)

### 1.5 Psychoacoustic Guidelines

**Frequency ranges:**
- Optimal discrimination: 500-4000 Hz (0.5% difference detectable, Zwicker & Fastl 1999)
- Avoid <200 Hz (poor discrimination, laptop speakers can't reproduce)
- Avoid >8000 Hz (fatiguing, age-related hearing loss)
- Sweet spot for ambient monitoring: **300-2000 Hz** (Edworthy et al. 1991)

**Timbre:**
- Pure sine waves are fatiguing and unnatural -- avoid for sustained listening
- Rich natural timbres (complex harmonic spectra) rated more pleasant for long duration
- For alerts: harmonically rich with some inharmonicity (metallic bell) -- attention-grabbing
  and less prone to masking (Patterson 1982)

**Temporal patterns:**
- Continuous drones are maximally fatiguing -- always add temporal structure
- Slight rhythmic variability keeps auditory system engaged without demanding attention
- Alert pulse intervals: 150-300ms = urgent, >1s = informational (Patterson & Mayfield 1990,
  adopted in IEC 60601-1-8 medical alarm standard)

**Fatigue causes and mitigations:**
- Sustained sounds above 70 dB SPL fatigue within 1-2 hours. Target: **45-55 dB SPL**
- Energy concentrated at 2-4 kHz (ear canal resonance) perceived as harsh
- Sudden onset transients cause startle. Use ramped onsets: **20-50ms minimum fade-in**
- Headphones increase fatigue vs speakers for long sessions

**Alert urgency encoding** (Patterson 1982, Edworthy et al. 1991 -- the gold standard):
- Perceived urgency driven by (in order): **speed > pitch > harmonic content**
- Three-tier design:
  - Tier 1 (info): gentle, slow, tonal -- subtle shift within ambient
  - Tier 2 (warning): moderate tempo, distinct timbre, breaks ambient pattern
  - Tier 3 (critical): fast pulse, high pitch, inharmonic, spatial shift

---

## 2. Music & Sound Design Techniques

### 2.1 Generative Ambient Music

**Brian Eno's structural principles:**
- **Phase-shifting loops**: Loops of coprime lengths (17s, 23s, 29s, 31s) rarely align the
  same way twice, producing ever-evolving texture from finite material. Directly applicable:
  different data streams with different polling intervals naturally create this effect.
- **Rule-based constraints**: Simple rules constrain but don't fully determine output. Set up
  conditions and let them unfold.
- **Apps (Bloom, Reflection)**: Use weighted random selection within pentatonic/modal frameworks.

**Algorithmic composition approaches:**
- **Markov chains**: Data modulates transition probabilities between notes/events
- **L-systems**: Self-similar recursive structures; data parameterizes rewriting rules
- **Stochastic processes (Xenakis)**: Data distributions directly feed probability distributions
  for musical parameters
- **Process music (Steve Reich)**: Gradual phase shifting creates emergent patterns

**Key takeaway:** Constrain pitch to pleasant scales (pentatonic) so random variation always
sounds acceptable. Use data to modulate density, rate, and register rather than raw pitch.

### 2.2 Game Audio: Adaptive Systems

The game audio industry has solved the "data-driven ambient sound" problem extensively:

**Vertical remixing (layering)** -- the single most applicable technique:
- Pre-compose a multi-layer ambient piece
- Add/remove layers based on system state
- Bass drone = healthy baseline. Add rhythmic layer = elevated load. Add dissonant strings =
  error state.

**RTPC (Real-Time Parameter Controls)** from Wwise/FMOD:
- Game parameters map to audio parameters via custom curves (linear, log, S-curve)
- Directly analogous to mapping z-scores to synthesis parameters

**Other transferable patterns:**
- **Horizontal re-sequencing**: Different musical sections re-ordered based on state
- **Stingers**: Short musical phrases triggered by discrete events (alert fires, deploy)
- **Parameter smoothing**: Values interpolated over 100ms-2s to prevent jarring changes.
  Never jump audio parameters instantly.
- **Ducking/sidechaining**: When critical alert plays, ambient background ducks in volume
- **Random containers**: Multiple sound variants played randomly to prevent repetition fatigue
- **Blend containers**: Multiple layers crossfade based on parameter value

**Architecture recommendation:** Model monitoring states as a finite state machine with defined
audio behaviors per state and transition rules between them.

### 2.3 UX Notification Sound Design

**Google Material Sound principles:**
- Informative, not intrusive; calm technology at attention periphery
- Hierarchical: low urgency = soft, consonant, short; high urgency = louder, complex, longer
- Consistent timbral family across all sounds in a system
- Pure tones are easy to ignore; richer harmonics grab more attention -- use as severity dial

**Cross-industry principles:**
- Notification sounds should be **under 1.5 seconds** for non-critical alerts
- **Micro-variation** (+/- 5-20 cents pitch, slight timing jitter) prevents fatigue
- **Attack time encodes urgency**: fast = urgent (percussive), slow = informational (swelling)
- **Pitch contour encodes valence**: rising = attention, falling = completion, flat = ongoing

### 2.4 Spatial Audio for Data

- **HRTF spatialization** via Web Audio API `PannerNode` with `panningModel: 'HRTF'` can
  position sources in 3D space. Adds 2-3 information channels without increasing cognitive
  load because spatial processing is largely pre-attentive.
- **Distance/proximity as urgency**: Critical issues "come closer" (louder, more direct signal);
  normal = distant (more reverb, high-frequency rolloff)
- **Binaural beats**: Two slightly different frequencies per ear create a perceived "beat" that
  could encode system pulse rate. Speculative but interesting.
- Available tools: Web Audio API PannerNode (built-in), Google Resonance Audio, JSAmbisonics

### 2.5 Synthesis Techniques Ranked for Monitoring

| Technique | Expressiveness | CPU Cost | "Healthy-to-Ugly" Range | Web Audio Support |
|-|-|-|-|-|
| **FM synthesis** | Excellent | Very low | Best: mod index = consonance-to-dissonance | OscillatorNode + gain feedback |
| **Wavetable morphing** | Good | Low | Designer-controlled timbral trajectory | PeriodicWave API |
| **Granular synthesis** | Excellent | Moderate | Sparse/tonal to dense/noisy | Manual grain scheduling |
| **Additive synthesis** | Precise | Moderate | Per-partial control | Multiple OscillatorNodes |
| **Subtractive (filtered noise)** | Good | Low | Filter sweep: warm to harsh | BiquadFilterNode |
| **Spectral cross-synthesis** | Excellent | High | Morph between any two sounds | Requires AudioWorklet |

**FM synthesis** offers the best ratio of expressiveness to cost. Two parameters (carrier
frequency + modulation index) create an intuitive healthy-to-unhealthy timbral arc.

### 2.6 Scale and Harmony Choices

**The "pleasant baseline, ugly anomaly" problem** = the consonance-dissonance continuum.

**Scale selection for severity gradient:**
1. **Pentatonic major** (C D E G A) -- safest baseline. Any random combination sounds consonant.
2. **Full major / Ionian** -- slightly more tension available (4th, 7th degree)
3. **Mixolydian** -- slightly unresolved (flat 7th). Mildly elevated state.
4. **Dorian** -- minor but not sad. Warning state.
5. **Phrygian** -- dark, tense. Serious warning.
6. **Chromatic saturation** -- all 12 notes. Maximum dissonance. Critical.

**Consonance-dissonance as data encoding strategies:**
- **Harmonic series alignment**: Healthy = integer-ratio overtones. Unhealthy = inharmonic
  ratios. Roughness is perceived without training.
- **Chord voicing density**: Healthy = open voicings. Unhealthy = clustered notes in narrow range.
- **Rhythmic consonance**: Healthy = simple ratios (4/4, on-beat). Unhealthy = polyrhythmic,
  syncopated, irregular. Underutilized encoding dimension.
- **Just intonation drift**: Healthy = just-intoned intervals. Anomalous = drift toward
  irrational frequency ratios.

**Recommended architecture (5-layer model):**

| Layer | Purpose | Technique |
|-|-|-|
| 1. Ambient drone | Always-on base | FM synthesis / wavetable, pentatonic, mod index from error rate |
| 2. Granular texture | Activity indicator | Grain density = throughput, pitch scatter = latency variance |
| 3. Spatial positioning | Multi-service awareness | Fixed stereo/HRTF position per service |
| 4. Melodic events | Discrete notifications | Short earcons: pentatonic for positive, tritone for negative |
| 5. Rhythmic encoding | System pulse | Tempo from heartbeat metric; irregular = anomalous |

---

## 3. Existing Tools & Products

### 3.1 Monitoring Sonification Systems

**Peep (The Network Auralizer)** -- Gilfix & Couch, Tufts University, ~2000
- Mapped network events to natural sounds (birds = normal, breaking glass = packet loss)
- Key finding: sysadmins detected anomalies faster peripherally than with visual dashboards
  when multitasking
- Pre-recorded samples, not synthesis-based

**SonNet** -- Debashi & Vickers, Northumbria, 2018
- Network traffic features mapped to audio parameters
- Participants detected port scans and DoS attacks via sound with reasonable accuracy
  even without formal training

**Pulse oximeter** -- the most successful sonification in history
- One metric mapped to one parameter: SpO2 -> pitch
- Works because: (a) encodes a critical metric, (b) mapping is simple and learnable,
  (c) listeners have extended exposure

**Notable gap:** No major observability vendor (Datadog, New Relic, Splunk, Dynatrace,
Grafana Labs) has shipped a sonification feature. No Grafana audio plugin exists.
No cloud provider (AWS, Google, Azure) has released monitoring sonification tools.

### 3.2 Sonification Libraries and Tools

| Tool | Data Format | Mapping | Audio Engine | Strengths | Limitations |
|-|-|-|-|-|-|
| **TwoTone** (Google News Initiative) | CSV/spreadsheet | Column -> instrument pitch | Tone.js / Web Audio | Best browser-based UI | Batch only, no real-time |
| **Highcharts Sonification Module** | Chart data series | Series -> audio track | Web Audio API | Clean architecture, accessibility focus | Tied to Highcharts |
| **SonicVisualiser** (Queen Mary London) | CSV time-series | PMSon + audification | Qt/libsndfile | Mature, good visualization | Desktop only, not real-time |
| **Sonification Sandbox** (Georgia Tech) | CSV time-series | Pitch/volume/tempo/pan/timbre | MIDI output | Research-grounded | Java desktop, aging |
| **xSonify** (NASA) | CDF space physics | Sophisticated scaling | Java Sound/MIDI | Multi-dimensional data | CDF-specific format |
| **Astronify** (STScI) | Light curves | Pitch mapping (log scale) | Python pyo/thinkdsp | Clean Python API | Single-channel only |

### 3.3 Web Audio API Architectural Patterns

Common patterns found across browser-based sonification projects:

1. **Scheduled traversal**: Full dataset loaded, audio scheduler walks through at configurable
   rate (what our project does with pre-rendered WAVs)
2. **Audio graph per stream**: One OscillatorNode + GainNode + StereoPannerNode per data stream,
   all connected to single destination
3. **Offline rendering**: `OfflineAudioContext` for faster-than-realtime rendering
4. **Parameter smoothing**: `AudioParam.setTargetAtTime(value, startTime, timeConstant)` for
   exponential approach to target values -- the idiomatic Web Audio way

### 3.4 Real-Time Streaming Strategies

For future live-data mode:
- **Interpolation**: Hold current value, smoothly transition to next on arrival
- **Exponential smoothing**: `new = alpha * data + (1 - alpha) * current`, alpha 0.1-0.3
- **AudioParam automation**: `setTargetAtTime()` provides built-in exponential smoothing
- **Windowed granular**: Generate 50-200ms audio grains per data window, overlap-add
- Monitoring latency tolerance: up to 1-2 seconds acceptable (unlike musical performance <10ms)

### 3.5 Novel/Experimental Approaches (2023-2025)

- **Neural audio synthesis (RAVE, DDSP, MusicGen)**: Feed time-series features into generative
  models' latent spaces. More "musical" output but less controllable.
- **Latent space sonification**: Autoencoders learn compressed "normal" behavior; latent
  deviations produce sound deviations. Elegant but requires training data.
- **DDSP (Google Magenta)**: Neural networks control synthesizer parameters in a differentiable
  way. Loss function can include perceptual clarity of sonification.
- **HRTF 3D spatial audio**: Moving beyond stereo to full 3D positioning via Web Audio API
  PannerNode. Significantly increases distinguishable simultaneous streams.

---

## 4. Alternative Ambient Modes

Detailed analysis of seven specific techniques, assessed for: (a) background ambient quality,
(b) anomaly salience, (c) implementation complexity in numpy/Web Audio.

### 4.1 Nature Soundscape

Map system health to a virtual weather/ecosystem.

| Metric | Healthy | Degraded | Critical |
|-|-|-|-|
| Request rate | Light rain (sparse noise grains) | Heavier rain density | Downpour |
| Error rate | Calm (no thunder) | Distant thunder rumbles | Close thunder cracks |
| P95 latency | Calm air | Rising wind (swept brown noise) | Howling wind |
| Overall deviation | Birds chirping (FM chirps) | Birds go quiet | Silence then storm |

**Implementation:** Rain = bandpass-filtered noise grains at 2-8kHz, density from rate_z.
Wind = brown noise with swept bandpass filter, center freq from p95_z.
Thunder = low-freq noise bursts (40-150 Hz) with exponential decay, triggered by error_z.
Birds = short FM sine sweeps (1-4 kHz, 50-200ms), fade out with rising deviation.

**Research basis:** Humans have deep evolutionary attunement to weather transitions -- the shift
from calm to approaching storm triggers pre-attentive processing (Vickers & Hogg 2006,
"Sonification Concrete"). Green noise / nature soundscapes are proven non-fatiguing for
extended listening. The "negative space" of disappearing birdsong is a powerful early warning
signal.

- **Ambient quality: 5/5** -- Gold standard for non-fatiguing background audio
- **Anomaly salience: 4/5** -- Thunder is extremely salient (startle/orienting response)
- **Complexity: ~250 LOC** -- Making rain/wind convincing with pure synthesis is the challenge
- **Web Audio:** Very feasible (AudioBufferSourceNode for grains, BiquadFilterNode, ConvolverNode)

### 4.2 Granular Synthesis

Cloud of tiny audio fragments whose statistical properties encode data.

| Parameter | Grain Property | Range |
|-|-|-|
| Request rate | Grain density | 5-10/sec (baseline) to 50-100/sec (spike) |
| Error rate | Pitch scatter | Clustered around base_freq (healthy) to wide random (chaotic) |
| P95 latency | Grain duration | 5-20ms (crisp, responsive) to 50-100ms (smeared, sluggish) |
| Combined deviation | Source waveform | Sine grains (healthy) to noise grains (critical) |

**Implementation:** Overlap-add synthesis. Poisson scheduling for grain onsets. Each grain:
generate waveform, apply Gaussian/Tukey window, add to output buffer. Normalize amplitude
proportional to sqrt(density) to prevent spikes.

**Research basis:** Roads (2001 "Microsound"), Grond & Hermann (2014). Granular synthesis
naturally ranges from smooth pads to harsh glitchy noise by adjusting few parameters.
Stochastic timing avoids periodic patterns that cause fatigue.

- **Ambient quality: 4/5** -- Sparse grain clouds resemble wind chimes or gentle pointillism
- **Anomaly salience: 4/5** -- Density + pitch scatter transition is very noticeable
- **Complexity: ~175 LOC** -- Surprisingly straightforward overlap-add loop
- **Web Audio:** Tone.js GrainPlayer or manual AudioBufferSourceNode scheduling

### 4.3 Formant/Vowel Synthesis

Vowel-like sounds shift between "ooo" (healthy) and "eee" (critical).

| Metric | Formant Effect |
|-|-|
| Overall health | Vowel position: /u/ (F1=300, F2=870) -> /a/ (F1=730, F2=1090) -> /i/ (F1=270, F2=2290) |
| Error rate | Formant jitter speed: smooth (baseline) to rapid (errors = "gargling") |
| P95 latency | Fundamental frequency rise (tension) |
| Request rate | Aspiration noise (breathiness): pure voicing -> breathy |

**Implementation:** Source-filter model. Pulse train or glottal excitation at fundamental
frequency. Parallel bandpass biquad filters at F1, F2, F3. Interpolate formant frequencies
over time based on composite z-score.

**Research basis:** Humans have dedicated neural circuitry for formant processing (Fitch &
Giedd 1999). Sanderson et al. (2009) showed clinicians detected changes faster with vocal
sonification than traditional alarms in anesthesia monitoring. Formant changes are detected
with ~5% frequency shift precision.

- **Ambient quality: 3.5/5** -- Can be uncanny; mitigate with low fundamental (60-100 Hz)
- **Anomaly salience: 5/5** -- Highest of any approach. Leverages speech processing circuitry
- **Complexity: ~225 LOC** -- Time-varying IIR biquad filters need careful implementation
- **Web Audio:** BiquadFilterNode with automated frequency parameters -- very natural fit

### 4.4 Stochastic/Particle

Each data event spawns a short sonic "particle" (10-200ms). Stream statistics encode data.

| Metric | Particle Property |
|-|-|
| Request rate | Spawn rate (direct mapping): higher rate = denser texture |
| Error rate | Timbre: soft sine pings (healthy) -> harsh noise bursts (errors) |
| P95 latency | Decay time: fast = short click (10ms), slow = longer tail (100-200ms). Pitch: low latency = high ping, high latency = low thud |

**Implementation:** Poisson process for onset scheduling (`np.random.exponential`). Each
particle: windowed sine or noise burst with attack-decay envelope. Overlap-add. Optional global
reverb for smoothness.

**Research basis:** Xenakis (1971 "Formalized Music"). The Peep system (Gilfix & Couch 2000)
used exactly this approach for network packets. Poisson timing avoids periodic fatigue patterns.

- **Ambient quality: 4/5** -- Like rain-on-glass or distant wind chimes at baseline
- **Anomaly salience: 4/5** -- 5 pings/sec to 50/sec = dripping to pouring. Very intuitive.
- **Complexity: ~150 LOC** -- Simplest from-scratch implementation
- **Web Audio:** Schedule short AudioBufferSourceNodes at computed times. Lightweight.

### 4.5 Harmonic Overtone Manipulation

Data-driven overtone structure. Healthy = natural harmonic series. Anomaly = inharmonic.

| Metric | Overtone Effect |
|-|-|
| Error rate | Inharmonicity: integer ratios (2.0, 3.0) -> stretched (2.1, 2.87, 4.3) -> random |
| P95 latency | Roll-off: gentle 1/n (warm) -> boosted upper partials (bright, harsh) |
| Request rate | Active overtone count: 3-4 (simple) -> 8-12 (rich, complex) |

**Implementation:** Multiple phase-accumulator oscillators per service with data-driven
frequency ratios and amplitude scaling. Direct evolution of current ambient mode.

- **Ambient quality: 4.5/5** -- Rich warm organ/string tones at baseline
- **Anomaly salience: 3/5** -- Subtle; best for slow-developing anomalies
- **Complexity: ~160 LOC** -- Smallest refactor from existing ambient mode
- **Web Audio:** Multiple OscillatorNodes per service with frequency automation

### 4.6 Filtered Noise (Subtractive)

Broadband noise sculpted by data-driven resonant filters.

| Metric | Filter Parameter |
|-|-|
| P95 latency | Center frequency: low latency = warm rumble, high = hiss/whine |
| Error rate | Q/resonance: broad (smooth wash) -> narrow resonant peak (harsh, whistling) |
| Request rate | Bandwidth + modulation speed of filter sweep |
| Combined deviation | Noise color: brown/pink (warm, healthy) -> white (harsh, critical) |

**Implementation:** Generate noise (white/brown/pink). Apply time-varying biquad bandpass with
per-sample or per-block coefficient updates. High-Q makes noise "sing" at a pitch.

**Research basis:** Pauletto & Hunt (2006), Polli (2005 "Atmospherics/Weather Works"). Pink
noise is already used therapeutically for focus. Shaped noise is the most comfortable background.

- **Ambient quality: 5/5** -- Best pure background audio ("8 hours of listening" champion)
- **Anomaly salience: 2.5/5** -- Changes are smooth and gradual, not startling
- **Complexity: ~200 LOC** -- Time-varying IIR needs care for stability
- **Web Audio:** BiquadFilterNode with automated parameters -- the most "Web Audio native" approach

### 4.7 Delay/Reverb-Based

Encode data into spatial/temporal effects. Healthy = dry, clear. Degraded = washed, echoing.

| Metric | Effect Parameter |
|-|-|
| P95 latency | Delay time: 10-30ms (subtle) -> 200-500ms (distinct echoes). Feedback: more repeats = system "can't let go" |
| Error rate | Reverb decay: 0.2s (clear) -> 2-5s (confused, washed out) |
| Request rate | Echo density / tap count. Modulation for chorus effect |
| Combined deviation | Wet/dry mix: mostly dry (clear) -> mostly wet (murky) |

**Research basis:** Blauert (1997 "Spatial Hearing"). Reverb conveys "distance" -- responsive
system feels close/clear, struggling system feels distant/muddled. Eno's Music for Airports
established the artistic precedent.

- **Ambient quality: 4/5** -- Reverb-washed tones are inherently ambient
- **Anomaly salience: 2.5/5** -- Environmental rather than event-based perception
- **Complexity: ~300 LOC** -- Time-varying delay lines, Schroeder/FDN reverb
- **Web Audio:** DelayNode exists but limited automation. Full FDN requires AudioWorklet.

---

## 5. Comparative Summary

### Mode Rankings

| Approach | Ambient Quality | Anomaly Salience | Complexity | Best Use Case |
|-|-|-|-|-|
| Nature Soundscape | 5/5 | 4/5 | ~250 LOC | Primary mode. Strongest all-day listening |
| Granular Synthesis | 4/5 | 4/5 | ~175 LOC | Best balance of all criteria |
| Formant/Vowel | 3.5/5 | 5/5 | ~225 LOC | Maximum anomaly detection |
| Stochastic/Particle | 4/5 | 4/5 | ~150 LOC | Simplest to implement |
| Harmonic Overtone | 4.5/5 | 3/5 | ~160 LOC | Natural extension of current Ambient mode |
| Filtered Noise | 5/5 | 2.5/5 | ~200 LOC | Best pure background; needs alert layer on top |
| Delay/Reverb | 4/5 | 2.5/5 | ~300 LOC | Best as secondary effect, not standalone |

### Recommended Implementation Priority

**Tier 1 -- Best standalone ambient alternatives:**
1. **Nature Soundscape** -- Highest overall score. Intuitive ecological metaphor with zero
   training. Thunder provides built-in alerting.
2. **Granular Synthesis** -- Best balance. Abstract but expressive. Degrades gracefully.
3. **Formant/Vowel** -- Highest anomaly detection. Slightly less comfortable as background.

**Tier 2 -- Best as layers or extensions:**
4. **Stochastic/Particle** -- Simplest from-scratch. Good quick experiment.
5. **Filtered Noise** -- Excellent background layer; pair with transient pings for alerts.

**Tier 3 -- Best as modifications to existing:**
6. **Harmonic Overtone** -- Upgrade existing Ambient mode; smallest change.
7. **Delay/Reverb** -- Apply as post-processing effect on another mode.

### Hybrid Worth Exploring

**Nature + Formant**: Background is nature soundscape (rain/wind). Each service adds a quiet
formant drone. Baseline: rain + warm "ooo" hum. Anomaly: storm + shift toward "eee".
Combines best ambient quality (nature) with best anomaly salience (formants).

### Key Design Principles (Cross-Cutting)

1. **Pentatonic major** for pitch material -- any random combination sounds consonant
2. **FM synthesis modulation index** is the single most efficient consonance-to-dissonance knob
3. **Parameter smoothing** on all mappings (100ms-2s interpolation) -- never jump instantly
4. **Micro-variation** to prevent habituation -- slight random pitch/timing offsets
5. **Change-based encoding** -- sound responds to deviations, not absolute values
6. **Three-tier severity**: ambient shift -> distinct break -> impossible to ignore
7. **Max 4-6 concurrent streams** for monitoring (research limit). 10 services may need grouping.
8. **Target 45-55 dB SPL** for sustained monitoring comfort
9. **20-50ms attack ramps** on non-critical sounds to prevent startle
10. The pulse oximeter model: the most successful sonification uses **one metric, one parameter**

---

## 6. References

### Academic / Sonification
- Barrass, S. (2003). Sonification design patterns. ICAD Proceedings.
- Begault, D.R. (1994). 3-D Sound for Virtual Reality and Multimedia. Academic Press.
- Blattner, M., Sumikawa, D., & Greenberg, R. (1989). Earcons and icons. HCI, 4(1), 11-44.
- Brazil, E. & Fernstrom, M. (2011). Auditory icons. In The Sonification Handbook.
- Bregman, A.S. (1990). Auditory Scene Analysis. MIT Press.
- Brewster, S.A., Wright, P.C., & Edwards, A.D.N. (1993). Evaluation of earcons. INTERCHI '93.
- Debashi, M. & Vickers, P. (2018). Sonification of network traffic. IEEE Access, 6.
- Edworthy, J., Loxley, S., & Dennis, I. (1991). Improving auditory warning design. Ergonomics.
- Edworthy, J. & Hellier, E. (2006). Alarms and human behaviour. British J. of Anaesthesia.
- Flowers, J.H. & Hauer, T.A. (1995). Musical vs visual graphs. J. Experimental Psychology.
- Flowers, J.H. (2005). Thirteen years of reflection on auditory graphing. ICAD.
- Gaver, W.W. (1986). Auditory icons. Human-Computer Interaction, 2(2), 167-177.
- Gilfix, M. & Couch, A. (2000). Peep: The network auralizer. LISA Conference.
- Grond, F. & Berger, J. (2011). Parameter mapping sonification. In The Sonification Handbook.
- Hermann, T., Hunt, A., & Neuhoff, J.G. (Eds.) (2011). The Sonification Handbook. Logos Verlag.
- Hildebrandt, T. & Rinderle-Ma, S. (2015). Sonification of business process monitoring. CAISE.
- Keller, P.E. & Stevens, C.J. (2004). Meaning from environmental sounds. JNMR, 33(2).
- McGookin, D.K. & Brewster, S.A. (2004). Understanding concurrent earcons. ICAD.
- Mynatt, E.D. et al. (1998). Audio Aura. CHI '98 Proceedings.
- Neuhoff, J.G. (2004). Ecological Psychoacoustics. Academic Press.
- Patterson, R.D. (1982). Guidelines for auditory warning systems. CAA Paper 82017.
- Sanderson, P.M. et al. (2009). Monitoring anesthesia with auditory icons.
- Vickers, P. & Hogg, B. (2006). Sonification abstraite / sonification concrete. ICAD.
- Walker, B.N. (2002). Magnitude estimation of conceptual data dimensions. J. Exp. Psych.
- Walker, B.N. & Nees, M.A. (2011). Theory of sonification. In The Sonification Handbook.
- Zwicker, E. & Fastl, H. (1999). Psychoacoustics: Facts and Models. Springer.

### Music / Sound Design / Tools
- Eno, B. (1978). Ambient 1: Music for Airports. [Album/generative principles]
- Jot, J.M. & Chaigne, A. (1991). Digital delay networks for artificial reverberators.
- Klatt, D. (1980). Software for cascade/parallel formant synthesizer. JASA.
- Krause, B. (2012). The Great Animal Orchestra. Little, Brown.
- Roads, C. (2001). Microsound. MIT Press.
- Schroeder, M. (1962). Natural sounding artificial reverberation. JASA.
- Serra, X. & Smith, J.O. (1990). Spectral modeling synthesis. Computer Music Journal.
- Terhardt, E. (1974). Pitch, consonance, and harmony. JASA.
- Xenakis, I. (1971). Formalized Music. Indiana University Press.
