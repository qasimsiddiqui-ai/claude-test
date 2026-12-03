// The Gates timeline: VO line placement (from the TTS timings) and the scene
// list. Every scene and sound cue is keyed to a spoken word, via T.w(line, word).

import timings from "../public/vo/timings.json";
import { buildTimeline, type TimingLine } from "../../vox-kit/timeline";

export const FPS = 24;
export const ACT_BREAKS_AFTER = [4, 8, 12, 18];

/**
 * VO line 13 ("Now, zoom out.") is voiced but left out of the cut: the camera
 * pull-back after line 12 says it on its own. Line numbers stay as in
 * vo-lines.txt, so T.line(13) does not exist.
 */
export const DROPPED_LINES = [13];

export const T = buildTimeline(
  (timings as TimingLine[]).filter((l) => !DROPPED_LINES.includes(l.index)),
  {
    fps: FPS,
    leadIn: 0.45,
    // after line 12 the camera zooms out to the grid: give it room
    gapAfter: (i) => (i === 12 ? 1.5 : ACT_BREAKS_AFTER.includes(i) ? 0.6 : 0.18),
    tail: 3.2,
  },
);

/** Act-change moments (s): the bed swells here and a swoosh plays. */
export const ACT_TIMES = ACT_BREAKS_AFTER.map((i) => T.lines[T.lines.findIndex((l) => l.index === i) + 1].t0 - 0.35);

/** Pre-roll: scenes cut in this long before their first cue, so nothing enters on an empty frame. */
export const pre = (s0: number) => s0 - 0.45;

export type SceneId =
  | "hook"
  | "cardA"
  | "mapClaim"
  | "deed"
  | "org"
  | "mapHoldings"
  | "cardD"
  | "parcel"
  | "cardE"
  | "lease"
  | "quoteF"
  | "hedge"
  | "cardH"
  | "wa"
  | "quoteG"
  | "outro";

export type Scene = { id: SceneId; t0: number; t1: number };

const L = (i: number) => T.line(i);

/** Scene boundaries in absolute seconds. Each scene runs until the next starts. */
const starts: [SceneId, number][] = [
  ["hook", 0],
  ["cardA", L(2).t0 - 0.12],
  ["mapClaim", L(3).t0 - 0.12],
  ["deed", L(5).t0 - 0.3],
  ["org", L(6).t0 - 0.12],
  ["mapHoldings", L(7).t0 - 0.12],
  ["cardD", L(10).t0 - 0.12],
  ["parcel", L(11).t0 - 0.12],
  ["cardE", L(12).t0 - 0.12],
  ["lease", T.w(12, "because") - 0.2],
  ["quoteF", L(16).t0 - 0.12],
  ["hedge", L(17).t0 - 0.12],
  ["cardH", L(19).t0 - 0.12],
  ["wa", T.w(19, 7) - 0.3],
  ["quoteG", L(20).t0 - 0.12],
  ["outro", L(21).t0 - 0.12],
];

export const SCENES: Scene[] = starts.map(([id, t0], k) => ({ id, t0, t1: k + 1 < starts.length ? starts[k + 1][1] : T.total }));
export const scene = (id: SceneId) => SCENES.find((s) => s.id === id)!;
