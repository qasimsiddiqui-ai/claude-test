// The demo's Library music: a 16-second, 120 BPM synth loop (8 bars) made
// with a few oscillators, deliberately unlike the style's chiptune (saw pads,
// a sine bass, a soft kick), so it is plain in the final which music played.
// It is shorter than the video, so the render has to loop it.
//
//   npx tsx videos/pilots/pixel-machine/demo-assets/make-test-track.ts out.wav
//   ffmpeg -i out.wav -b:a 192k synth-loop-120.mp3

import { writeFileSync } from "node:fs";

const SR = 44100;
const BPM = 120;
const beat = 60 / BPM;
const bars = 8;
const n = Math.round(bars * 4 * beat * SR);
const L = new Float32Array(n);
const R = new Float32Array(n);
const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
// Dm  Bb  F  C, twice.
const chords = [
  [62, 65, 69],
  [58, 62, 65],
  [57, 60, 65],
  [55, 60, 64],
];
const saw = (ph: number) => 2 * (ph % 1) - 1;
for (let i = 0; i < n; i++) {
  const t = i / SR;
  const b = Math.floor(t / (4 * beat));
  const ch = chords[b % 4]!;
  const inBar = t - b * 4 * beat;
  // Pad: detuned saws, swelling in each bar.
  let pad = 0;
  for (const m of ch) pad += saw(t * midi(m) * 1.003) + saw(t * midi(m) * 0.997);
  pad *= 0.035 * (0.6 + 0.4 * Math.min(1, inBar / 0.6));
  // Bass: a sine on the root, eighth notes.
  const e = (t % (beat / 2)) / (beat / 2);
  const bass = Math.sin(2 * Math.PI * midi(ch[0]! - 24) * t) * 0.22 * Math.exp(-e * 3);
  // Kick on every beat, a soft hat on the off-beats.
  const kb = t % beat;
  const kick = Math.sin(2 * Math.PI * (50 * kb + 60 * (1 - Math.exp(-kb * 25)))) * 0.5 * Math.exp(-kb * 9);
  const hb = (t + beat / 2) % beat;
  const hat = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.04 * Math.exp(-hb * 60);
  L[i] = pad + bass + kick + hat * 0.8;
  R[i] = pad * 0.9 + bass + kick + hat;
}
const buf = new ArrayBuffer(44 + n * 4);
const v = new DataView(buf);
const str = (o: number, s: string) => [...s].forEach((c, k) => v.setUint8(o + k, c.charCodeAt(0)));
str(0, "RIFF");
v.setUint32(4, 36 + n * 4, true);
str(8, "WAVE");
str(12, "fmt ");
v.setUint32(16, 16, true);
v.setUint16(20, 1, true);
v.setUint16(22, 2, true);
v.setUint32(24, SR, true);
v.setUint32(28, SR * 4, true);
v.setUint16(32, 4, true);
v.setUint16(34, 16, true);
str(36, "data");
v.setUint32(40, n * 4, true);
for (let i = 0; i < n; i++) {
  v.setInt16(44 + i * 4, Math.round(Math.max(-1, Math.min(1, L[i]!)) * 32767), true);
  v.setInt16(46 + i * 4, Math.round(Math.max(-1, Math.min(1, R[i]!)) * 32767), true);
}
writeFileSync(process.argv[2] ?? "synth-loop-120.wav", new Uint8Array(buf));
