import type { Caption } from "@remotion/captions";
import type { Content, Line, Scene, SideKey } from "./types";

// Anything with timing meta and scenes that carry script lines.
type TimedContent<S> = { meta: Content["meta"]; scenes: S[] };
type SceneLike = { type: string; lines: Line[]; holdSeconds?: number };

// Turns a content file into frame timings. All timing is derived from the
// script text: each line lasts as long as it takes to say it at
// meta.wordsPerSecond, so subtitles read as if narrated.

export const lineText = (l: Line) => (typeof l === "string" ? l : l.text);
export const lineCue = (l: Line) => (typeof l === "string" ? undefined : l.cue);

// Words as they would be spoken: a year like 2018 is two spoken words.
export const spokenWords = (text: string) =>
  text
    .replace(/\*/g, "")
    .split(/[\s\u00a0]+/)
    .filter(Boolean)
    .reduce((n, w) => n + (/^\d{4}\W*$/.test(w) ? 2 : 1), 0);

export type TimedLine = {
  text: string;
  cue?: string;
  start: number; // frame, relative to the scene
  end: number; // frame the line stops being spoken (excl. pause)
  words: Caption[]; // per-word timings, ms relative to the video start
};

export type TimedScene<S = Scene> = {
  scene: S;
  index: number;
  from: number; // global frame
  duration: number;
  lines: TimedLine[];
};

export type Timeline<S = Scene> = {
  fps: number;
  total: number;
  scenes: TimedScene<S>[];
  // Global frames at which each round's point is awarded.
  points: { frame: number; winner: SideKey }[];
};

const LEAD_IN_S = 0.2; // gap before the first line of a scene (not the first scene)

export const buildTimeline = <S extends SceneLike = Scene>(c: TimedContent<S>): Timeline<S> => {
  const { fps, wordsPerSecond, minLineSeconds, linePauseSeconds, endHoldSeconds } = c.meta;
  const scenes: TimedScene<S>[] = [];
  const points: Timeline["points"] = [];
  let cursor = 0;

  c.scenes.forEach((scene, index) => {
    const isLast = index === c.scenes.length - 1;
    let t = index === 0 ? 0 : Math.round(LEAD_IN_S * fps);
    const lines: TimedLine[] = scene.lines.map((l) => {
      const text = lineText(l);
      const seconds = Math.max(minLineSeconds, spokenWords(text) / wordsPerSecond);
      const len = Math.round(seconds * fps);
      const start = t;
      const end = t + len;
      t = end + Math.round(linePauseSeconds * fps);

      // Spread the line's duration over its words, weighted by length.
      // Split on plain spaces only: a non-breaking space keeps a name together.
      const tokens = text.split(/ +/).filter(Boolean);
      const weights = tokens.map((w) => w.replace(/\W/g, "").length + 2);
      const sum = weights.reduce((a, b) => a + b, 0);
      let acc = 0;
      const words: Caption[] = tokens.map((w, i) => {
        const s = start + (acc / sum) * len;
        acc += weights[i];
        const e = start + (acc / sum) * len;
        return {
          text: (i === 0 ? "" : " ") + w,
          startMs: ((cursor + s) / fps) * 1000,
          endMs: ((cursor + e) / fps) * 1000,
          timestampMs: null,
          confidence: null,
        };
      });
      return { text, cue: lineCue(l), start, end, words };
    });
    const hold = scene.holdSeconds ?? (isLast ? endHoldSeconds : 0.15);
    const duration = t + Math.round(hold * fps);
    scenes.push({ scene, index, from: cursor, duration, lines });

    if (scene.type === "round") {
      const last = lines[lines.length - 1];
      points.push({ frame: cursor + last.start, winner: (scene as unknown as { winner: SideKey }).winner });
    }
    cursor += duration;
  });

  return { fps, total: cursor, scenes, points };
};

// A later beat that would land on the same line as an earlier one starts
// halfway through that line instead, so the two never collide.
export const afterBeat = (lines: TimedLine[], earlier: number, later: number) => {
  if (later > earlier) return later;
  const l = lines.find((x) => x.start === earlier) ?? lines[lines.length - 1];
  return earlier + Math.round((l.end - l.start) / 2);
};

// Frame (relative to the scene) at which a visual beat starts: the line with a
// matching cue, else the line at `fallbackIndex` (clamped).
export const beatFrame = (lines: TimedLine[], cue: string, fallbackIndex: number) => {
  const byCue = lines.find((l) => l.cue === cue);
  if (byCue) return byCue.start;
  const i = Math.max(0, Math.min(lines.length - 1, fallbackIndex < 0 ? lines.length + fallbackIndex : fallbackIndex));
  return lines[i].start;
};
