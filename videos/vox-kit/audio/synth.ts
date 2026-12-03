// Procedural soundtrack for explainers, no samples: a low, pulsing ambient
// electronic bed (sub drone, gated filtered-saw pulse, soft pad, airy noise,
// a quiet heartbeat kick), ducked under the voice and swelling at act changes,
// plus sparse SFX (soft whoosh, subtle tick, low thump). Deterministic.

export type BedOptions = {
  sr: number;
  duration: number; // s
  bpm?: number;
  /** Chord roots (MIDI) cycled every `barsPerChord` bars; each gets a minor or major triad. */
  progression?: { root: number; minor: boolean }[];
  barsPerChord?: number;
  /** Times (s) of act changes: the bed swells briefly around each. */
  swells?: number[];
  /** VO spans [t0, t1] (s) to duck under. */
  voice?: [number, number][];
  /** Linear gain of the bed under voice (default 0.3 = -10.5 dB). */
  duckTo?: number;
  /** Overall bed level. */
  level?: number;
  /** Fade-in / fade-out lengths (s). */
  fadeIn?: number;
  fadeOut?: number;
  /** Bed silent from this time (e.g. the black end card), with a release. */
  stopAt?: number;
};

export type Stereo = [Float32Array, Float32Array];

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Deterministic noise. */
export const makeNoise = (seed = 12345) => {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
};

const smoothstep = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Gain envelope 0..1 that is 1 while any span is active, with attack/release (s). */
export const activity = (spans: [number, number][], t: number, attack = 0.12, release = 0.45) => {
  let v = 0;
  for (const [a, b] of spans) {
    if (t < a - attack || t > b + release) continue;
    const up = smoothstep((t - (a - attack)) / attack);
    const down = 1 - smoothstep((t - b) / release);
    v = Math.max(v, Math.min(up, down));
  }
  return v;
};

export const synthBed = (o: BedOptions): Stereo => {
  const sr = o.sr;
  const n = Math.ceil(o.duration * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const bpm = o.bpm ?? 92;
  const beat = 60 / bpm;
  const bar = beat * 4;
  const prog = o.progression ?? [
    { root: 50, minor: true }, // D minor
    { root: 46, minor: false }, // Bb
    { root: 53, minor: false }, // F
    { root: 48, minor: false }, // C
  ];
  const bpc = o.barsPerChord ?? 2;
  const swells = o.swells ?? [];
  const voice = o.voice ?? [];
  const duckTo = o.duckTo ?? 0.3;
  const level = o.level ?? 0.5;
  const fadeIn = o.fadeIn ?? 1.5;
  const fadeOut = o.fadeOut ?? 2.5;
  const stopAt = o.stopAt ?? o.duration;
  const noise = makeNoise(777);

  // filter states
  let lpBass = 0, lpBass2 = 0, lpPadL = 0, lpPadR = 0, lpAir = 0, hpAir = 0;
  const phases = new Float64Array(16);

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const chordIdx = Math.floor(t / (bar * bpc)) % prog.length;
    const ch = prog[chordIdx];
    const tInChord = t % (bar * bpc);
    // a short crossfade at chord changes avoids clicks in the pad
    const chordFade = Math.min(1, tInChord / 0.25, (bar * bpc - tInChord) / 0.25);
    const third = ch.minor ? 3 : 4;

    // --- sub drone: root an octave down + fifth, slow breathing
    const rootF = midi(ch.root - 12);
    phases[0] += rootF / sr;
    phases[1] += (rootF * 1.5) / sr;
    const breathe = 0.75 + 0.25 * Math.sin(2 * Math.PI * t * 0.07);
    const sub = (Math.sin(2 * Math.PI * phases[0]) * 0.55 + Math.sin(2 * Math.PI * phases[1]) * 0.18) * breathe;

    // --- pulse: saw on the root, gated in 8ths, lowpassed with a moving cutoff
    phases[2] += midi(ch.root) / sr;
    const saw = 2 * (phases[2] % 1) - 1;
    const eighth = beat / 2;
    const te = t % eighth;
    const gate = Math.exp(-te / 0.11) * Math.min(1, te / 0.004);
    const cutoff = 260 + 220 * (0.5 + 0.5 * Math.sin(2 * Math.PI * t / (bar * 4)));
    const a = 1 - Math.exp((-2 * Math.PI * cutoff) / sr);
    lpBass += a * (saw - lpBass);
    lpBass2 += a * (lpBass - lpBass2);
    const pulse = lpBass2 * gate * 0.9;

    // --- pad: triad (root, third, fifth) + octave, detuned saws, heavy lowpass
    const notes = [ch.root + 12, ch.root + 12 + third, ch.root + 19, ch.root + 24];
    let padL = 0, padR = 0;
    notes.forEach((m, k) => {
      const f = midi(m);
      phases[3 + k * 2] += (f * 1.003) / sr;
      phases[4 + k * 2] += (f * 0.997) / sr;
      padL += 2 * (phases[3 + k * 2] % 1) - 1;
      padR += 2 * (phases[4 + k * 2] % 1) - 1;
    });
    const pa = 1 - Math.exp((-2 * Math.PI * 700) / sr);
    lpPadL += pa * (padL * 0.25 - lpPadL);
    lpPadR += pa * (padR * 0.25 - lpPadR);
    const padAmp = 0.22 * chordFade;

    // --- air: highpassed noise, slow swell
    const nz = noise();
    lpAir += 0.08 * (nz - lpAir);
    hpAir = nz - lpAir;
    const air = hpAir * 0.012 * (0.6 + 0.4 * Math.sin(2 * Math.PI * t * 0.05));

    // --- heartbeat kick on beats 1 and 3, very soft
    const tb = t % (beat * 2);
    const kick = tb < 0.25 ? Math.sin(2 * Math.PI * (45 * tb + 60 * (1 - Math.exp(-tb * 25)) / 25)) * Math.exp(-tb / 0.09) * 0.5 : 0;

    // --- dynamics: duck under voice, swell at act changes, fades
    const duck = 1 - (1 - duckTo) * activity(voice, t);
    let swell = 0;
    for (const s of swells) {
      const d = t - s;
      if (d > -1.6 && d < 1.8) swell = Math.max(swell, d < 0 ? smoothstep((d + 1.6) / 1.6) : 1 - smoothstep(d / 1.8));
    }
    const fades = Math.min(1, t / fadeIn, Math.max(0, (o.duration - t) / fadeOut)) * (t < stopAt ? 1 : Math.max(0, 1 - (t - stopAt) / 1.2));
    const g = level * fades * duck * (1 + 0.9 * swell);

    const mono = sub * 0.5 + pulse * 0.42 + kick * 0.35;
    L[i] = g * (mono + lpPadL * padAmp + air);
    R[i] = g * (mono + lpPadR * padAmp + air * 0.9);
  }
  return [L, R];
};

// ---------------------------------------------------------------- SFX

export type Sfx = { t: number; kind: "whoosh" | "tick" | "thump" | "shimmer"; gain?: number; pan?: number };

export const renderSfx = (sr: number, duration: number, cues: Sfx[]): Stereo => {
  const n = Math.ceil(duration * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const noise = makeNoise(4242);
  const put = (i: number, v: number, pan: number) => {
    if (i < 0 || i >= n) return;
    L[i] += v * (1 - Math.max(0, pan));
    R[i] += v * (1 + Math.min(0, pan));
  };
  for (const c of cues) {
    const g = c.gain ?? 1;
    const i0 = Math.round(c.t * sr);
    if (c.kind === "whoosh") {
      // bandpassed noise sweeping up then down, panning across
      const len = Math.round(0.9 * sr);
      let low = 0, band = 0;
      for (let k = 0; k < len; k++) {
        const x = k / len;
        const f = 300 + 2600 * Math.sin(Math.PI * x) ** 2;
        const q = 0.6;
        const fc = 2 * Math.sin((Math.PI * f) / sr);
        const high = noise() - low - q * band;
        band += fc * high;
        low += fc * band;
        const env = Math.sin(Math.PI * Math.min(1, x * 1.25)) ** 2 * (x < 0.8 ? 1 : (1 - x) / 0.2);
        put(i0 + k, band * env * 0.12 * g, (c.pan ?? 0) + (x - 0.5) * 0.8);
      }
    } else if (c.kind === "tick") {
      const len = Math.round(0.06 * sr);
      for (let k = 0; k < len; k++) {
        const tt = k / sr;
        const v = (Math.sin(2 * Math.PI * 2100 * tt) * 0.6 + Math.sin(2 * Math.PI * 3400 * tt) * 0.25) * Math.exp(-tt / 0.012);
        put(i0 + k, v * 0.09 * g, c.pan ?? 0);
      }
    } else if (c.kind === "thump") {
      const len = Math.round(0.35 * sr);
      for (let k = 0; k < len; k++) {
        const tt = k / sr;
        const v = Math.sin(2 * Math.PI * (55 * tt + 70 * (1 - Math.exp(-tt * 18)) / 18)) * Math.exp(-tt / 0.1);
        put(i0 + k, v * 0.22 * g, c.pan ?? 0);
      }
    } else if (c.kind === "shimmer") {
      const len = Math.round(1.4 * sr);
      const fs = [1318.5, 1760, 2637];
      for (let k = 0; k < len; k++) {
        const tt = k / sr;
        let v = 0;
        fs.forEach((f, j) => (v += Math.sin(2 * Math.PI * f * tt + j) * Math.exp(-tt / (0.35 + j * 0.1))));
        put(i0 + k, v * 0.018 * g * Math.min(1, tt / 0.01), (c.pan ?? 0) + Math.sin(tt * 5) * 0.3);
      }
    }
  }
  return [L, R];
};

/** Soft limiter: transparent below `knee`, tanh above, never exceeds `ceiling`. */
export const softLimit = (x: Float32Array, ceiling = 0.89, knee = 0.7) => {
  const span = ceiling - knee;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const a = Math.abs(v);
    if (a > knee) x[i] = Math.sign(v) * (knee + span * Math.tanh((a - knee) / span));
  }
  return x;
};
