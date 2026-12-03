// Soundtrack: VO lines at their timeline slots (normalised to -16 LUFS), a
// generated ambient bed ducked under the voice and swelling at act changes,
// and sparse SFX keyed to the same words the picture uses.
// Usage: npx tsx scripts/audio.ts out/audio.wav   (run under the render lock)

import { resolve } from "node:path";
import { mixSoundtrack } from "../../vox-kit/audio/mix";
import type { Sfx } from "../../vox-kit/audio/synth";
import { ACT_TIMES, T, scene } from "../src/timeline";

const out = resolve(process.argv[2] ?? "out/audio.wav");
const w = T.w;

const sfx: Sfx[] = [];
const whoosh = (t: number, gain = 1, pan = 0) => sfx.push({ t, kind: "whoosh", gain, pan });
const tick = (t: number, gain = 1, pan = 0) => sfx.push({ t, kind: "tick", gain, pan });
const thump = (t: number, gain = 1) => sfx.push({ t, kind: "thump", gain });
const shimmer = (t: number, gain = 1) => sfx.push({ t, kind: "shimmer", gain });

// act changes (the pink swoosh)
ACT_TIMES.forEach((t) => whoosh(t - 0.15, 1));
// cards slide in
const hookCard = w(1, "headline") - 0.2;
[hookCard, scene("cardA").t0, scene("cardD").t0, scene("cardE").t0, scene("quoteF").t0, scene("cardH").t0, scene("quoteG").t0].forEach((t) => whoosh(t - 0.15, 0.4));
// highlighter wipes
[hookCard + 0.5, w(2, "largest") - 0.05, w(10, "some"), w(12, "general"), w(16, "My"), w(19, "continues"), w(20, "There")].forEach((t) => tick(t, 1.1));
// 3D map: counter ticks, states rising
const c0 = w(7, "two");
const c1 = T.wEnd(7, "acres");
for (let k = 0; k < 7; k++) tick(c0 + ((c1 - c0) * k) / 6, 0.55, -0.2 + k * 0.07);
const la = w(8, "manages") - 0.1;
[la, la + 0.35, la + 0.7, w(9, "North")].forEach((t, i) => tick(t + 0.1, 0.8, [0.2, 0.1, -0.2, -0.1][i]));
// crops
[w(8, "soybeans"), w(8, "rice"), w(8, "potatoes")].forEach((t, i) => tick(t - 0.1, 0.5, [-0.4, 0, 0.4][i]));
// org chart boxes
for (let k = 0; k < 12; k += 3) tick(w(6, "dozens") + k * 0.07, 0.45, -0.3 + k * 0.05);
// ND: barrier drop, lease arrow
thump(w(11, "corporations") + 0.45, 1);
whoosh(w(12, "leased") - 0.1, 0.35, 0.3);
// zoom out, grid rises, turns blue, pink squares, lens
whoosh(T.line(12).t1 + 0.1, 0.8);
shimmer(T.line(12).t1 + 0.9, 0.9);
shimmer(w(14, "eight") - 0.2, 0.6);
tick(w(15, "share"), 0.9);
whoosh(w(15, "three") - 0.3, 0.3);
// L17: the level marker, certificates sliding off the stack
tick(w(17, "hold") - 0.1, 0.6);
for (let k = 0; k < 4; k++) tick(w(17, "stocks") + 0.35 + k * 0.09, 0.35, -0.3);
thump(w(17, "stocks") + 0.6, 0.45);
// L18: the scale assembles, stock restacks, land lifts on and levels it
whoosh(T.line(18).t0 - 0.2, 0.35);
for (let k = 0; k < 4; k++) tick(w(18, "fortune") + k * 0.08, 0.4, -0.3);
thump(w(18, "that's") + 0.5, 0.6);
// Washington: tags and pivot circles
tick(w(19, "paid"), 0.7);
for (let k = 0; k < 8; k++) tick(w(19, 16) - 0.05 + k * 0.17, 0.45, -0.3 + k * 0.08);
// paper trail, end card
[0, 1, 2, 3].forEach((k) => tick(w(21, "paper") + k * 0.18, 0.4));
shimmer(T.line(21).t1 + 0.9, 0.8);

const { voMeasured } = mixSoundtrack({
  timeline: T,
  voDir: resolve("public/vo"),
  out,
  workDir: resolve("out/audio-work"),
  sfx,
  bed: { swells: ACT_TIMES, level: 0.55, duckTo: 0.3, bpm: 92 },
  voLufs: -16,
});
console.log(`VO before normalising: ${voMeasured.input_i} LUFS, ${voMeasured.input_tp} dBTP -> ${out}`);
