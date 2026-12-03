// Soundtrack: VO lines at their timeline slots (normalised to -16 LUFS), the
// generated ambient bed ducked under the voice and swelling at act changes,
// and sparse SFX keyed to the same words the picture uses.
// Usage: npx tsx scripts/audio.ts out/audio.wav   (run under the render lock)

import { resolve } from "node:path";
import { mixSoundtrack } from "../../vox-kit/audio/mix";
import type { Sfx } from "../../vox-kit/audio/synth";
import { ACT_TIMES, SOURCES_AT, T, scene } from "../src/timeline";

const out = resolve(process.argv[2] ?? "out/audio.wav");
const w = T.w;

const sfx: Sfx[] = [];
const whoosh = (t: number, gain = 1, pan = 0) => sfx.push({ t, kind: "whoosh", gain, pan });
const tick = (t: number, gain = 1, pan = 0) => sfx.push({ t, kind: "tick", gain, pan });
const thump = (t: number, gain = 1) => sfx.push({ t, kind: "thump", gain });
const shimmer = (t: number, gain = 1) => sfx.push({ t, kind: "shimmer", gain });

// act changes (the swoosh)
ACT_TIMES.forEach((t) => whoosh(t - 0.15, 1));

// L1-2: price drop, 26 bars landing (a light tick per few bars)
thump(w(1, "fell"), 0.8);
const d0 = w(2, "made");
const d1 = T.wEnd(2, "years") + 0.2;
for (let k = 0; k < 9; k++) tick(d0 + ((d1 - d0) * k) / 8, 0.45, -0.3 + k * 0.075);
shimmer(w(3, "Why") - 0.1, 0.5);
tick(w(3, "Rewind"), 0.8);

// L4-5: map, padlock shuts
whoosh(scene("freeze").t0 - 0.05, 0.4);
thump(w(4, "froze") + 0.15, 1);
tick(w(4, "three"), 0.7);
thump(w(5, "frozen"), 0.6);
shimmer(w(5, "Gold"), 0.6);

// L6: bars
[0.1, 0.4, 0.7].forEach((d, i) => tick(scene("cbBars").t0 + d, 0.6, -0.2 + i * 0.2));
tick(w(6, "double"), 0.8);

// L7-8: record dot, today dot, card + highlight
tick(w(7, "peaked"), 0.9);
tick(w(8, "three"), 0.7);
whoosh(w(8, "sixty") - 0.15, 0.4);
tick(w(8, "down"), 1.0);

// L9: staircase
for (let k = 0; k < 6; k++) tick(w(9, "kept") + k * 0.35, 0.35, -0.2 + k * 0.08);

// L10-12: the stack
const s0 = scene("stack").t0;
const s1 = T.wEnd(10, "tonnes") + 0.25;
for (let k = 0; k < 12; k++) tick(s0 + ((s1 - s0) * k) / 11, 0.4, -0.3 + k * 0.05);
tick(w(10, "Only"), 0.8);
tick(w(11, "unreported"), 0.8);
shimmer(w(12, "estimated"), 0.6);
tick(w(12, "five"), 0.8);

// L13-14: map, card, ranking
thump(w(13, "Poland"), 0.6);
whoosh(w(13, "its") - 0.35, 0.4);
tick(w(13, "no"), 1.0);
whoosh(T.line(14).t0 - 0.4, 0.6);
[w(14, "Kazakhstan"), w(14, "Uzbekistan"), w(14, "Czech")].forEach((t, i) => tick(t, 0.55, -0.2 + i * 0.2));
thump(w(14, "Russia"), 0.5);

// L15-16: shares, Fed card, re-valued
tick(w(15, "outweighed"), 0.7);
whoosh(T.line(16).t0 - 0.3, 0.4);
tick(w(16, "misleading") - 0.1, 1.0);
whoosh(w(16, "price") - 0.2, 0.3);

// L17 and the sources card
tick(w(17, "freeze"), 0.8);
shimmer(w(17, "China"), 0.6);
shimmer(SOURCES_AT + 0.1, 0.8);

const { voMeasured } = mixSoundtrack({
  timeline: T,
  voDir: resolve("public/vo"),
  out,
  workDir: resolve("out/audio-work"),
  sfx,
  bed: { swells: ACT_TIMES, level: 0.55, duckTo: 0.3, bpm: 88 },
  voLufs: -16,
});
console.log(`VO before normalising: ${voMeasured.input_i} LUFS, ${voMeasured.input_tp} dBTP -> ${out}`);
