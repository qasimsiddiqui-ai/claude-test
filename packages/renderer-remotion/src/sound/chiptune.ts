// Generates a style's soundtrack from its sound recipe (data) and the video's
// schedule: a chiptune bed and the effects on their cue frames. No samples:
// every sound is synthesised here. The buffer is circular (tails wrap to the
// start), so a video that is a whole number of bars loops its sound like its
// picture. Ported from videos/rsa-engineered/scripts/audio.ts. Pure: no Node
// APIs; the adapter writes the WAV and mixes it into the render.

import { pixelMachineStyle as pm } from "@studio/formats";

export const SAMPLE_RATE = 44100;

export type Soundtrack = { left: Float32Array; right: Float32Array; sampleRate: number };

/** Which parts of the soundtrack to generate, and at what gain. */
export type ChiptuneParts = {
  /** The music bed: bass, arpeggio, drums, lead and the motor hum (default true). */
  bed?: boolean;
  /** Which effect cues to synthesise (default all). */
  effects?: (kind: pm.SfxKind) => boolean;
  /** A fixed output gain instead of normalising the peak to 0.89 (so stems of one recipe keep their balance). */
  gain?: number;
};

/** The gain chiptune() applies to the whole recipe's mix: stems generated apart use it to keep the balance. */
export function chiptuneGain(recipe: pm.SoundRecipe, s: pm.VideoSchedule): number {
  return chiptune(recipe, s).gain;
}

/** A deterministic generator: the same recipe and schedule always give the same samples. */
export function chiptune(recipe: pm.SoundRecipe, s: pm.VideoSchedule, parts: ChiptuneParts = {}): Soundtrack & { gain: number } {
  const withBed = parts.bed !== false;
  const wantFx = parts.effects ?? (() => true);
  const SR = SAMPLE_RATE;
  const duration = s.total / s.fps;
  const LEN = Math.max(1, Math.round(duration * SR));
  const L = new Float32Array(LEN);
  const R = new Float32Array(LEN);

  let seed = 1234567;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const noise = () => rnd() * 2 - 1;
  const add = (t: number, v: number, pan = 0) => {
    const i = ((Math.round(t * SR) % LEN) + LEN) % LEN;
    L[i] += v * (1 - Math.max(0, pan));
    R[i] += v * (1 + Math.min(0, pan));
  };
  const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
  const square = (ph: number, duty = 0.5) => (ph % 1 < duty ? 1 : -1);
  const tri = (ph: number) => 4 * Math.abs((ph % 1) - 0.5) - 1;
  const voice = (t0: number, dur: number, fn: (lt: number) => number, pan = 0) => {
    const n = Math.round(dur * SR);
    for (let i = 0; i < n; i++) add(t0 + i / SR, fn(i / SR), pan);
  };
  const env = (lt: number, a: number, d: number) => (lt < a ? lt / a : Math.exp(-(lt - a) / d));

  // ---------------------------------------------------------------- bed
  const beat = 60 / recipe.bpm;
  const bar = beat * 4;
  const bars = Math.max(1, Math.ceil(duration / bar - 0.01));
  const chordFor = (b: number) => (b === bars - 1 && bars > 1 ? recipe.turnaround : recipe.progression[b % recipe.progression.length]!);
  const quiet = (t: number) => s.quiet.some(([a, b]) => t * s.fps >= a && t * s.fps < b);

  for (let b = 0; b < (withBed ? bars : 0); b++) {
    const ch = chordFor(b);
    for (let st = 0; st < 16; st++) {
      const t = b * bar + st * (beat / 4);
      if (t >= duration) break;
      const bd = quiet(t);
      if (st % 2 === 0 && !bd) {
        const f = midi(ch[0]! - 24 + (st % 8 === 6 ? 12 : 0));
        voice(t, beat / 2, (lt) => square(lt * f, recipe.bass.duty) * recipe.bass.gain * env(lt, 0.003, 0.12));
      }
      {
        const f = midi(ch[st % 3]! + 12 + (st % 6 >= 3 ? 12 : 0));
        const vol = bd ? recipe.arp.quietGain : recipe.arp.gain;
        voice(t, beat / 4, (lt) => square(lt * f, recipe.arp.duty) * vol * env(lt, 0.002, 0.05), st % 2 ? 0.3 : -0.3);
      }
      if (bd) continue;
      if (st === 0 || st === 8 || st === 10) voice(t, 0.18, (lt) => Math.sin(2 * Math.PI * (55 * lt + (90 * (1 - Math.exp(-lt * 30))) / 30)) * recipe.drums.kick * env(lt, 0.001, 0.07));
      if (st === 4 || st === 12) voice(t, 0.15, (lt) => (noise() * 0.6 + tri(lt * 190) * 0.4) * recipe.drums.snare * env(lt, 0.001, 0.045));
      if (st % 2 === 0) voice(t, 0.04, (lt) => noise() * recipe.drums.hat * env(lt, 0.0005, 0.012), 0.4);
    }
    if (b >= 2 && b < bars - 1 && b % 2 === 0) {
      recipe.lead.motif.forEach((m, i) => {
        const f = midi(ch[(((m + 3) % 3) + 3) % 3]! + 24 + (m < 0 ? -12 : 0));
        const t = b * bar + i * beat * 0.75;
        voice(t, beat * 0.6, (lt) => square(lt * f * (1 + 0.004 * Math.sin(lt * 30)), recipe.lead.duty) * recipe.lead.gain * env(lt, 0.005, 0.25), 0.1);
      });
    }
  }

  // The motor hum follows the HUD gauge: a step down per slowdown, up per ×2.
  if (withBed) {
    let ph = 0;
    for (let i = 0; i < LEN; i++) {
      const frame = (i / SR) * s.fps;
      const g = pm.hudAt(s.hud, frame).gauge;
      const f = recipe.drone.baseHz * Math.pow(2, (recipe.drone.semitonesPerGaugeStep * (g - 12)) / 12);
      ph += f / SR;
      const v = (((ph % 1) * 2 - 1) * 0.5 + tri(ph * 2) * 0.5) * recipe.drone.gain;
      L[i] += v;
      R[i] += v;
    }
  }

  // ---------------------------------------------------------------- effects
  const blipUp = (t: number, f0: number, f1: number, dur: number, vol: number, duty = 0.5) =>
    voice(t, dur, (lt) => square(lt * (f0 + (f1 - f0) * (lt / dur)), duty) * vol * env(lt, 0.002, dur / 3));
  const sweepNoise = (t: number, dur: number, vol: number, rising: boolean) => {
    let y = 0;
    voice(t, dur, (lt) => {
      const u = lt / dur;
      const cutoff = rising ? 0.02 + 0.5 * u : 0.5 - 0.45 * u;
      y += cutoff * (noise() - y);
      return y * vol * Math.sin(Math.PI * u);
    });
  };

  for (const c of s.sfx) {
    if (!wantFx(c.kind)) continue;
    const t = c.frame / s.fps;
    switch (c.kind) {
      case "card":
        blipUp(t, 523, 1046, 0.09, 0.09, 0.25);
        blipUp(t + 0.07, 784, 1568, 0.09, 0.07, 0.25);
        break;
      case "ribbon":
        blipUp(t, 660, 990, 0.07, 0.07, 0.5);
        break;
      case "label":
        blipUp(t, 1320, 1320, 0.04, 0.05, 0.25);
        blipUp(t + 0.04, 1760, 1760, 0.04, 0.04, 0.25);
        break;
      case "stepdown": {
        const k = Math.pow(Math.max(0.05, c.value ?? 0.5), 0.3);
        blipUp(t, 880 * k, 440 * k, 0.12, 0.08, 0.5);
        break;
      }
      case "blip":
        blipUp(t, 440, 660, 0.1, 0.07);
        break;
      case "powerup":
        [0, 4, 7, 12].forEach((iv, k) => blipUp(t + k * 0.045, midi(72 + iv), midi(72 + iv), 0.06, 0.08, 0.25));
        break;
      case "whoosh":
        sweepNoise(t, 0.5, 0.5, true);
        break;
      case "slide":
        sweepNoise(t, 0.6, 0.35, false);
        break;
      case "tick":
        voice(t, 0.03, (lt) => square(lt * (1200 + (c.value ?? 0) * 40), 0.5) * 0.05 * env(lt, 0.001, 0.008));
        break;
      case "ding":
        voice(t, 0.6, (lt) => (Math.sin(2 * Math.PI * 1568 * lt) + 0.5 * Math.sin(2 * Math.PI * 2352 * lt)) * 0.08 * env(lt, 0.002, 0.18));
        break;
      case "buzz":
        voice(t, 0.45, (lt) => square(lt * 110, 0.5) * 0.1 * (Math.floor(lt * 12) % 2 ? 0.4 : 1) * env(lt, 0.002, 0.3));
        break;
      case "clunk":
        voice(t, 0.2, (lt) => (Math.sin(2 * Math.PI * (90 * lt + (200 * (1 - Math.exp(-lt * 40))) / 40)) * 0.3 + noise() * 0.15 * Math.exp(-lt * 60)) * env(lt, 0.001, 0.06));
        blipUp(t + 0.02, 1800, 1800, 0.03, 0.05, 0.25);
        break;
      case "unclunk":
        voice(t, 0.12, (lt) => noise() * 0.12 * env(lt, 0.001, 0.02));
        blipUp(t + 0.03, 600, 1200, 0.1, 0.06, 0.5);
        break;
      case "rattle":
        for (let k = 0; k < 6; k++) voice(t + k * 0.08, 0.05, (lt) => noise() * 0.12 * env(lt, 0.001, 0.01) * (1 - k / 7));
        break;
      case "keyin":
        sweepNoise(t, 0.4, 0.25, false);
        voice(t + 0.55, 0.05, (lt) => noise() * 0.15 * env(lt, 0.001, 0.01));
        break;
      case "ratchet":
        for (let k = 0; k < 4; k++) voice(t + k * 0.04, 0.03, (lt) => (noise() * 0.5 + square(lt * 2000)) * 0.08 * env(lt, 0.001, 0.006));
        break;
      case "drop":
        blipUp(t, 900, 200, 0.25, 0.08, 0.5);
        break;
      case "whirr": {
        const dur = c.seconds ?? 2;
        let ph = 0;
        voice(t, dur, (lt) => {
          const u = lt / dur;
          const sp = Math.sin(Math.PI * u);
          ph += (80 + 900 * sp) / SR;
          return square(ph, 0.3) * 0.05 * sp;
        });
        break;
      }
      case "slam":
        voice(t, 0.5, (lt) => (Math.sin(2 * Math.PI * (45 * lt + (160 * (1 - Math.exp(-lt * 25))) / 25)) * 0.45 + noise() * 0.25 * Math.exp(-lt * 25)) * env(lt, 0.001, 0.15));
        [0, 4, 7, 12, 16].forEach((iv, k) => blipUp(t + 0.05 + k * 0.05, midi(69 + iv), midi(69 + iv), 0.07, 0.07, 0.25));
        break;
      case "zap":
        voice(t, 0.25, (lt) => (noise() * 0.5 * (Math.floor(lt * 60) % 2) + square(lt * (1400 - lt * 4000), 0.5) * 0.5) * 0.08 * env(lt, 0.001, 0.08));
        break;
    }
  }

  let peak = 0;
  for (let i = 0; i < LEN; i++) peak = Math.max(peak, Math.abs(L[i]!), Math.abs(R[i]!));
  const gain = parts.gain ?? (peak > 0 ? 0.89 / peak : 1);
  for (let i = 0; i < LEN; i++) {
    L[i] = L[i]! * gain;
    R[i] = R[i]! * gain;
  }
  return { left: L, right: R, sampleRate: SR, gain };
}

/** 16-bit stereo PCM WAV bytes. */
export function encodeWav(t: Soundtrack): Uint8Array {
  const n = t.left.length;
  const buf = new ArrayBuffer(44 + n * 4);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n * 4, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 2, true);
  v.setUint32(24, t.sampleRate, true);
  v.setUint32(28, t.sampleRate * 4, true);
  v.setUint16(32, 4, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    v.setInt16(44 + i * 4, Math.round(Math.max(-1, Math.min(1, t.left[i]!)) * 32767), true);
    v.setInt16(46 + i * 4, Math.round(Math.max(-1, Math.min(1, t.right[i]!)) * 32767), true);
  }
  return new Uint8Array(buf);
}
