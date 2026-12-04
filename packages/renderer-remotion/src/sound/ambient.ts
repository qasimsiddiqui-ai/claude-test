// Paper's generated sound, ported from videos/vox-kit/audio/synth.ts: a low,
// pulsing ambient bed (sub drone, gated low-passed saw pulse, a soft detuned
// pad, airy noise, a quiet heartbeat kick) that swells at act changes, and
// sparse effects on the schedule's cues (soft whoosh, subtle tick, low thump,
// shimmer). Driven by the style's sound recipe (ambientFromRecipe). Ducking
// under the voice happens in the mix (duckUnder). Deterministic, no samples.

import type { paperStyle } from "@studio/formats";
import { silence, type Stereo } from "./mix";

type AmbientRecipe = paperStyle.AmbientRecipe;

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
const smoothstep = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Deterministic noise. */
const makeNoise = (seed = 12345) => {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
};

export type BedOptions = {
  samples: number;
  sampleRate: number;
  /** Seconds of act changes: the bed swells around each. */
  swells?: number[];
  /** Seconds from which the bed fades out (the closing fade). */
  stopAt?: number;
};

/** The ambient bed, `samples` long. */
export function ambientBed(r: AmbientRecipe, o: BedOptions): Stereo {
  const sr = o.sampleRate;
  const n = o.samples;
  const out = silence(n, sr);
  const L = out.left;
  const R = out.right;
  const duration = n / sr;
  const beat = 60 / r.bpm;
  const bar = beat * 4;
  const prog = r.progression.length ? r.progression : [{ root: 50, minor: true }];
  const bpc = r.barsPerChord;
  const swells = o.swells ?? [];
  const stopAt = o.stopAt ?? duration;
  const noise = makeNoise(777);
  const g = r.gains;
  let lpBass = 0;
  let lpBass2 = 0;
  let lpPadL = 0;
  let lpPadR = 0;
  let lpAir = 0;
  const phases = new Float64Array(16);
  const pa = 1 - Math.exp((-2 * Math.PI * 700) / sr);

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const ch = prog[Math.floor(t / (bar * bpc)) % prog.length]!;
    const tInChord = t % (bar * bpc);
    const chordFade = Math.min(1, tInChord / 0.25, (bar * bpc - tInChord) / 0.25);
    const third = ch.minor ? 3 : 4;

    // Sub drone: the root an octave down and its fifth, breathing slowly.
    const rootF = midi(ch.root - 12);
    phases[0]! += rootF / sr;
    phases[1]! += (rootF * 1.5) / sr;
    const breathe = 0.75 + 0.25 * Math.sin(2 * Math.PI * t * 0.07);
    const sub = (Math.sin(2 * Math.PI * phases[0]!) * 0.55 + Math.sin(2 * Math.PI * phases[1]!) * 0.18) * breathe;

    // Pulse: a saw on the root gated in eighths, low-passed with a slow sweep.
    phases[2]! += midi(ch.root) / sr;
    const saw = 2 * (phases[2]! % 1) - 1;
    const te = t % (beat / 2);
    const gate = Math.exp(-te / 0.11) * Math.min(1, te / 0.004);
    const cutoff = 260 + 220 * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / (bar * 4)));
    const a = 1 - Math.exp((-2 * Math.PI * cutoff) / sr);
    lpBass += a * (saw - lpBass);
    lpBass2 += a * (lpBass - lpBass2);
    const pulse = lpBass2 * gate * 0.9;

    // Pad: triad and octave, detuned saws, heavy low-pass.
    const notes = [ch.root + 12, ch.root + 12 + third, ch.root + 19, ch.root + 24];
    let padL = 0;
    let padR = 0;
    for (let k = 0; k < notes.length; k++) {
      const f = midi(notes[k]!);
      phases[3 + k * 2]! += (f * 1.003) / sr;
      phases[4 + k * 2]! += (f * 0.997) / sr;
      padL += 2 * (phases[3 + k * 2]! % 1) - 1;
      padR += 2 * (phases[4 + k * 2]! % 1) - 1;
    }
    lpPadL += pa * (padL * 0.25 - lpPadL);
    lpPadR += pa * (padR * 0.25 - lpPadR);
    const padAmp = chordFade;

    // Air: high-passed noise, slow swell.
    const nz = noise();
    lpAir += 0.08 * (nz - lpAir);
    const air = (nz - lpAir) * (0.6 + 0.4 * Math.sin(2 * Math.PI * t * 0.05));

    // Heartbeat kick on beats 1 and 3.
    const tb = t % (beat * 2);
    const kick = tb < 0.25 ? Math.sin(2 * Math.PI * (45 * tb + (60 * (1 - Math.exp(-tb * 25))) / 25)) * Math.exp(-tb / 0.09) * 0.5 : 0;

    let swell = 0;
    for (const s of swells) {
      const d = t - s;
      if (d > -1.6 && d < 1.8) swell = Math.max(swell, d < 0 ? smoothstep((d + 1.6) / 1.6) : 1 - smoothstep(d / 1.8));
    }
    const fades = Math.min(1, t / 1.5, Math.max(0, (duration - t) / 2.5)) * (t < stopAt ? 1 : Math.max(0, 1 - (t - stopAt) / 1.2));
    const level = 0.5 * fades * (1 + 0.9 * swell);
    const mono = sub * g.sub + pulse * g.pulse + kick * g.kick;
    L[i] = level * (mono + lpPadL * padAmp * g.pad + air * g.air);
    R[i] = level * (mono + lpPadR * padAmp * g.pad + air * g.air * 0.9);
  }
  return out;
}

export type EffectCue = { kind: string; seconds: number; gain: number; pan?: number };

/** One effect, alone, at full gain: what the mix places at its cues. */
export function ambientEffect(kind: string, sampleRate: number): Stereo {
  const len = Math.round((kind === "whoosh" ? 0.9 : kind === "shimmer" ? 1.4 : kind === "thump" ? 0.35 : 0.06) * sampleRate);
  const out = silence(len, sampleRate);
  const noise = makeNoise(4242);
  let low = 0;
  let band = 0;
  for (let k = 0; k < len; k++) {
    const tt = k / sampleRate;
    let v = 0;
    let pan = 0;
    if (kind === "whoosh") {
      const x = k / len;
      const f = 300 + 2600 * Math.sin(Math.PI * x) ** 2;
      const fc = 2 * Math.sin((Math.PI * f) / sampleRate);
      const high = noise() - low - 0.6 * band;
      band += fc * high;
      low += fc * band;
      const env = Math.sin(Math.PI * Math.min(1, x * 1.25)) ** 2 * (x < 0.8 ? 1 : (1 - x) / 0.2);
      v = band * env * 0.12;
      pan = (x - 0.5) * 0.8;
    } else if (kind === "tick") {
      v = (Math.sin(2 * Math.PI * 2100 * tt) * 0.6 + Math.sin(2 * Math.PI * 3400 * tt) * 0.25) * Math.exp(-tt / 0.012) * 0.09;
    } else if (kind === "thump") {
      v = Math.sin(2 * Math.PI * (55 * tt + (70 * (1 - Math.exp(-tt * 18))) / 18)) * Math.exp(-tt / 0.1) * 0.22;
    } else if (kind === "shimmer") {
      const fs = [1318.5, 1760, 2637];
      for (let j = 0; j < fs.length; j++) v += Math.sin(2 * Math.PI * fs[j]! * tt + j) * Math.exp(-tt / (0.35 + j * 0.1));
      v *= 0.018 * Math.min(1, tt / 0.01);
      pan = Math.sin(tt * 5) * 0.3;
    }
    out.left[k] = v * (1 - Math.max(0, pan));
    out.right[k] = v * (1 + Math.min(0, pan));
  }
  return out;
}

/** Every generated effect at its cue, `samples` long. `only` limits it to some kinds (the rest are files). */
export function ambientEffects(cues: EffectCue[], samples: number, sampleRate: number, only: (kind: string) => boolean = () => true): Stereo {
  const out = silence(samples, sampleRate);
  const cache = new Map<string, Stereo>();
  for (const c of cues) {
    if (!only(c.kind)) continue;
    let fx = cache.get(c.kind);
    if (!fx) cache.set(c.kind, (fx = ambientEffect(c.kind, sampleRate)));
    const at = Math.round(c.seconds * sampleRate);
    for (let i = 0; i < fx.left.length && at + i < samples; i++) {
      if (at + i < 0) continue;
      out.left[at + i]! += fx.left[i]! * c.gain;
      out.right[at + i]! += fx.right[i]! * c.gain;
    }
  }
  return out;
}
