// The gold timeline: VO line placement (from the TTS timings) and the scene
// list. Every scene and sound cue is keyed to a spoken word via T.w(line, word).

import timings from "../public/vo/timings.json";
import { buildTimeline, type TimingLine } from "../../vox-kit/timeline";

export const FPS = 24;
/** Acts: cold open 1-3 | backstory 4-8 | China 9-12 | others 13-14 | meaning 15-17. */
export const ACT_BREAKS_AFTER = [3, 8, 12, 14];

export const T = buildTimeline(timings as TimingLine[], {
  fps: FPS,
  leadIn: 0.3,
  gapAfter: (i) => (ACT_BREAKS_AFTER.includes(i) ? 0.45 : 0.12),
  tail: 3.3,
});

/** Act-change moments (s): the bed swells here and a swoosh plays. */
export const ACT_TIMES = ACT_BREAKS_AFTER.map((i) => T.line(i + 1).t0 - 0.3);

export type SceneId = "open" | "freeze" | "abroad" | "cbBars" | "price" | "stairs" | "stack" | "buyers" | "ecb" | "end" | "sources";
export type Scene = { id: SceneId; t0: number; t1: number };

const L = (i: number) => T.line(i);
/** When the sources card replaces the last scene. */
export const SOURCES_AT = L(17).t1 + 0.35;

const starts: [SceneId, number][] = [
  ["open", 0],
  ["freeze", L(4).t0 - 0.1],
  ["abroad", L(5).t0 - 0.06],
  ["cbBars", L(6).t0 - 0.06],
  ["price", L(7).t0 - 0.06],
  ["stairs", L(9).t0 - 0.1],
  ["stack", L(10).t0 - 0.06],
  ["buyers", L(13).t0 - 0.1],
  ["ecb", L(15).t0 - 0.1],
  ["end", L(17).t0 - 0.06],
  ["sources", SOURCES_AT],
];

export const SCENES: Scene[] = starts.map(([id, t0], k) => ({ id, t0, t1: k + 1 < starts.length ? starts[k + 1][1] : T.total }));
export const scene = (id: SceneId) => SCENES.find((s) => s.id === id)!;
