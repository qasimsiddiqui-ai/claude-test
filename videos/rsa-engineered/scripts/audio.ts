// Generates the soundtrack: a 120 BPM chiptune bed plus SFX on the cues from
// src/timeline.ts. No samples: every sound is synthesised here. The buffer is
// circular (tails wrap to the start), so the track loops like the picture.
// Usage: npx tsx scripts/audio.ts out/audio.wav

import { writeFileSync } from "node:fs";
import { BPM, DURATION, KEY_STEPS, cues, keyIndexAt } from "../src/timeline";

const SR = 44100;
const LEN = Math.round(DURATION * SR);
const L = new Float32Array(LEN);
const R = new Float32Array(LEN);

// deterministic noise
let seed = 1234567;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const noise = () => rnd() * 2 - 1;

const add = (t: number, s: number, pan = 0) => {
  const i = ((Math.round(t * SR) % LEN) + LEN) % LEN;
  L[i] += s * (1 - Math.max(0, pan));
  R[i] += s * (1 + Math.min(0, pan));
};

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
const square = (ph: number, duty = 0.5) => (ph % 1 < duty ? 1 : -1);
const tri = (ph: number) => 4 * Math.abs((ph % 1) - 0.5) - 1;

/** Render a voice from t0 for dur seconds: fn(localTime) -> sample. */
const voice = (t0: number, dur: number, fn: (lt: number) => number, pan = 0) => {
  const n = Math.round(dur * SR);
  for (let i = 0; i < n; i++) add(t0 + i / SR, fn(i / SR), pan);
};

const env = (lt: number, a: number, d: number) => (lt < a ? lt / a : Math.exp(-(lt - a) / d));

// ------------------------------------------------------------------ music bed

const beat = 60 / BPM;
const bar = beat * 4;
const bars = Math.round(DURATION / bar);
// A minor: Am F C G ..., last bar E (leads back into Am at the loop)
const PROG = [
  [57, 60, 64],
  [53, 57, 60],
  [48, 52, 55],
  [55, 59, 62],
];
const chordFor = (b: number) => (b === bars - 1 ? [52, 56, 59] : PROG[b % 4]);

const breakdown = (t: number) => (t >= 2.0 && t < 4.4) || (t >= 34.4 && t < 35.9);

for (let b = 0; b < bars; b++) {
  const ch = chordFor(b);
  for (let s = 0; s < 16; s++) {
    const t = b * bar + s * (beat / 4);
    const bd = breakdown(t);
    // bass: eighth notes, root with octave jumps
    if (s % 2 === 0 && !bd) {
      const n = ch[0] - 24 + (s % 8 === 6 ? 12 : 0);
      const f = midi(n);
      voice(t, beat / 2, (lt) => square(lt * f, 0.5) * 0.12 * env(lt, 0.003, 0.12));
    }
    // arp: 16ths, pulse 25%
    {
      const n = ch[s % 3] + 12 + (s % 6 >= 3 ? 12 : 0);
      const f = midi(n);
      const vol = bd ? 0.03 : 0.045;
      voice(t, beat / 4, (lt) => square(lt * f, 0.25) * vol * env(lt, 0.002, 0.05), s % 2 ? 0.3 : -0.3);
    }
    if (bd) continue;
    // drums
    if (s === 0 || s === 8 || s === 10) voice(t, 0.18, (lt) => Math.sin(2 * Math.PI * (55 * lt + 90 * (1 - Math.exp(-lt * 30)) / 30)) * 0.32 * env(lt, 0.001, 0.07));
    if (s === 4 || s === 12) voice(t, 0.15, (lt) => (noise() * 0.6 + tri(lt * 190) * 0.4) * 0.16 * env(lt, 0.001, 0.045));
    if (s % 2 === 0) voice(t, 0.04, (lt) => noise() * 0.035 * env(lt, 0.0005, 0.012), 0.4);
  }
  // lead melody on bars 4..19 (simple motif, square 50%)
  if (b >= 2 && b < bars - 1 && b % 2 === 0) {
    const motif = [0, 2, 1, 2, 0, -1];
    motif.forEach((m, i) => {
      const n = ch[(m + 3) % 3] + 24 + (m < 0 ? -12 : 0);
      const f = midi(n);
      const t = b * bar + i * beat * 0.75;
      voice(t, beat * 0.6, (lt) => square(lt * f * (1 + 0.004 * Math.sin(lt * 30)), 0.5) * 0.028 * env(lt, 0.005, 0.25), 0.1);
    });
  }
}

// drone ("motor hum"): pitch follows key size, 2 semitones per doubling
{
  const n = LEN;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const bits = KEY_STEPS[keyIndexAt(t)].bits;
    const semis = 2 * Math.log2(bits / 2048);
    const f = 55 * Math.pow(2, semis / 12);
    ph += f / SR;
    const s = (((ph % 1) * 2 - 1) * 0.5 + tri(ph * 2) * 0.5) * 0.035;
    L[i] += s;
    R[i] += s;
  }
}

// ------------------------------------------------------------------ SFX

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

for (const c of cues()) {
  switch (c.kind) {
    case "card":
      blipUp(c.t, 523, 1046, 0.09, 0.09, 0.25);
      blipUp(c.t + 0.07, 784, 1568, 0.09, 0.07, 0.25);
      break;
    case "ribbon":
      blipUp(c.t, 660, 990, 0.07, 0.07, 0.5);
      break;
    case "label":
      blipUp(c.t, 1320, 1320, 0.04, 0.05, 0.25);
      blipUp(c.t + 0.04, 1760, 1760, 0.04, 0.04, 0.25);
      break;
    case "stepdown":
      blipUp(c.t, 880 * Math.pow(c.v! / 2048, 0.12), 440 * Math.pow(c.v! / 2048, 0.12), 0.12, 0.08, 0.5);
      break;
    case "blip":
      blipUp(c.t, 440, 660, 0.1, 0.07);
      break;
    case "powerup":
      [0, 4, 7, 12].forEach((iv, k) => blipUp(c.t + k * 0.045, midi(72 + iv), midi(72 + iv), 0.06, 0.08, 0.25));
      break;
    case "whoosh":
      sweepNoise(c.t, 0.5, 0.5, true);
      break;
    case "slide":
      sweepNoise(c.t, 0.6, 0.35, false);
      break;
    case "tick":
      voice(c.t, 0.03, (lt) => square(lt * (1200 + (c.v ?? 0) * 40), 0.5) * 0.05 * env(lt, 0.001, 0.008));
      break;
    case "ding":
      voice(c.t, 0.6, (lt) => (Math.sin(2 * Math.PI * 1568 * lt) + 0.5 * Math.sin(2 * Math.PI * 2352 * lt)) * 0.08 * env(lt, 0.002, 0.18));
      break;
    case "buzz":
      voice(c.t, 0.45, (lt) => square(lt * 110, 0.5) * 0.1 * (Math.floor(lt * 12) % 2 ? 0.4 : 1) * env(lt, 0.002, 0.3));
      break;
    case "clunk":
      voice(c.t, 0.2, (lt) => (Math.sin(2 * Math.PI * (90 * lt + 200 * (1 - Math.exp(-lt * 40)) / 40)) * 0.3 + noise() * 0.15 * Math.exp(-lt * 60)) * env(lt, 0.001, 0.06));
      blipUp(c.t + 0.02, 1800, 1800, 0.03, 0.05, 0.25);
      break;
    case "unclunk":
      voice(c.t, 0.12, (lt) => noise() * 0.12 * env(lt, 0.001, 0.02));
      blipUp(c.t + 0.03, 600, 1200, 0.1, 0.06, 0.5);
      break;
    case "rattle":
      for (let k = 0; k < 6; k++) voice(c.t + k * 0.08, 0.05, (lt) => noise() * 0.12 * env(lt, 0.001, 0.01) * (1 - k / 7));
      break;
    case "keyin":
      sweepNoise(c.t, 0.4, 0.25, false);
      voice(c.t + 0.55, 0.05, (lt) => noise() * 0.15 * env(lt, 0.001, 0.01));
      break;
    case "ratchet":
      for (let k = 0; k < 4; k++) voice(c.t + k * 0.04, 0.03, (lt) => (noise() * 0.5 + square(lt * 2000)) * 0.08 * env(lt, 0.001, 0.006));
      break;
    case "drop":
      blipUp(c.t, 900, 200, 0.25, 0.08, 0.5);
      break;
    case "whirr": {
      const dur = c.v ?? 2;
      let ph = 0;
      voice(c.t, dur, (lt) => {
        const u = lt / dur;
        const sp = Math.sin(Math.PI * u);
        ph += (80 + 900 * sp) / SR;
        return square(ph, 0.3) * 0.05 * sp;
      });
      break;
    }
    case "slam":
      voice(c.t, 0.5, (lt) => (Math.sin(2 * Math.PI * (45 * lt + 160 * (1 - Math.exp(-lt * 25)) / 25)) * 0.45 + noise() * 0.25 * Math.exp(-lt * 25)) * env(lt, 0.001, 0.15));
      [0, 4, 7, 12, 16].forEach((iv, k) => blipUp(c.t + 0.05 + k * 0.05, midi(69 + iv), midi(69 + iv), 0.07, 0.07, 0.25));
      break;
  }
}

// ------------------------------------------------------------------ write

let peak = 0;
for (let i = 0; i < LEN; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const gain = 0.89 / peak;
const buf = Buffer.alloc(44 + LEN * 4);
buf.write("RIFF", 0);
buf.writeUInt32LE(36 + LEN * 4, 4);
buf.write("WAVE", 8);
buf.write("fmt ", 12);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);
buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28);
buf.writeUInt16LE(4, 32);
buf.writeUInt16LE(16, 34);
buf.write("data", 36);
buf.writeUInt32LE(LEN * 4, 40);
for (let i = 0; i < LEN; i++) {
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * gain)) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * gain)) * 32767), 46 + i * 4);
}
const out = process.argv[2] ?? "out/audio.wav";
writeFileSync(out, buf);
console.log(`wrote ${out}: ${DURATION}s, peak gain ${gain.toFixed(2)}`);
