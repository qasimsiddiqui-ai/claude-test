// Word anchors: "at word N of line L", "at the word 'gold' in line L", or at a
// line's start or end, with an optional shift in seconds. A style puts
// AnchorSchema wherever a scene says when something happens; resolveAnchor
// turns it into a frame of the timeline, from the clip's word timings when
// the voice exists and from reading pace before. checkAnchors validates every
// anchor of a script against the words of its lines, at save.

import { z } from "zod";
import type { Issue, LineTiming, Timeline, VideoSpec } from "./types";
import { lineWords, normWord } from "./words";

export const AnchorSchema = z
  .strictObject({
    line: z.string().min(1).describe("Id of the script line"),
    word: z
      .union([z.number().int().min(1), z.string().min(1)])
      .optional()
      .describe(
        'Which spoken word of the line: its number (1 = the first word) or its text ("gold", or several words "Bill Gates" to pick one place). Text ignores case and punctuation, and a word that starts with it matches when none is equal ("Russia" finds "Russia\'s"). Leave out to anchor on the line itself',
      ),
    nth: z.number().int().min(1).max(20).optional().describe("With word text: which match, when the word occurs more than once in the line (default 1)"),
    edge: z.enum(["start", "end"]).optional().describe("start (default): when the word (or line) begins to be spoken; end: when it ends"),
    offsetSeconds: z.number().min(-2).max(2).optional().describe("Shift from that moment in seconds, e.g. -0.1 to cut just before the word"),
  })
  .describe("A moment in the narration: a word of a line (by number or text), or a line's start or end");
export type Anchor = z.infer<typeof AnchorSchema>;

const ANCHOR_KEYS = new Set(["line", "word", "nth", "edge", "offsetSeconds"]);

/** Does this value have the shape of an anchor (used to find anchors anywhere in a script)? */
export const isAnchorLike = (v: unknown): v is Anchor =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v) && typeof (v as { line?: unknown }).line === "string" && Object.keys(v as object).every((k) => ANCHOR_KEYS.has(k));

/**
 * Index (0-based) of the anchor's word among `words`, or null when it is not
 * there. A number is 1-based; text matches whole words first, then a word that
 * starts with it; several words match a run of words (the last may be a prefix).
 */
export const findWord = (words: readonly string[], word: number | string, nth = 1): number | null => {
  if (typeof word === "number") return word >= 1 && word <= words.length ? word - 1 : null;
  const want = word.split(/[\s ]+/).map(normWord).filter(Boolean);
  if (want.length === 0) return null;
  const have = words.map(normWord);
  const hits = (prefixLast: boolean) => {
    const out: number[] = [];
    for (let i = 0; i + want.length <= have.length; i++) {
      const ok = want.every((w, k) => (k === want.length - 1 && prefixLast ? have[i + k]!.startsWith(w) : have[i + k] === w));
      if (ok) out.push(i);
    }
    return out;
  };
  const exact = hits(false);
  const list = exact.length ? exact : hits(true);
  return list[nth - 1] ?? null;
};

export type AnchorResolution = {
  frame: number;
  lineId: string;
  /** The word's index in the line (0-based); null for a line anchor or a word that was not found. */
  wordIndex: number | null;
  /** False when the word was not found and the line's start (or end) stood in. */
  exact: boolean;
};

const findLine = (timeline: Timeline, lineId: string): LineTiming | undefined => {
  for (const s of timeline.scenes) for (const l of s.lines) if (l.lineId === lineId) return l;
  return undefined;
};

/**
 * The frame an anchor points at. Word frames come from the clip's timings, or
 * from reading pace when the line has no clip yet, so this always answers for
 * a line that exists; a word that is not in the line falls back to the line's
 * start (or end) with `exact: false` (checkAnchors reports it at save). Null
 * only when the line does not exist. Clamped to the video.
 */
export const resolveAnchor = (timeline: Timeline, anchor: Anchor): AnchorResolution | null => {
  const line = findLine(timeline, anchor.line);
  if (!line) return null;
  const end = anchor.edge === "end";
  let frame = end ? line.endFrame : line.startFrame;
  let wordIndex: number | null = null;
  let exact = true;
  if (anchor.word !== undefined) {
    wordIndex = findWord(
      line.words.map((w) => w.word),
      anchor.word,
      anchor.nth,
    );
    if (wordIndex === null) exact = false;
    else {
      const w = line.words[wordIndex]!;
      frame = end ? w.endFrame : w.startFrame;
    }
  }
  frame += Math.round((anchor.offsetSeconds ?? 0) * timeline.fps);
  return { frame: Math.max(0, Math.min(Math.max(timeline.totalFrames - 1, 0), frame)), lineId: line.lineId, wordIndex, exact };
};

/** resolveAnchor's frame, or `fallback` when the anchor is missing or names no line. */
export const anchorFrame = (timeline: Timeline, anchor: Anchor | undefined, fallback: number): number =>
  (anchor && resolveAnchor(timeline, anchor)?.frame) ?? fallback;

/** Frame where a word of a line starts (by number from 1, or text), or null when there is no such word. */
export const wordFrame = (timeline: Timeline, lineId: string, word: number | string, nth?: number): number | null => {
  const r = resolveAnchor(timeline, { line: lineId, word, nth });
  return r && r.exact ? r.frame : null;
};

// ---------------------------------------------------------------------------
// Checks at save

type Found = { anchor: Anchor; path: (string | number)[]; sceneIndex: number };

/** Every anchor-shaped object in the scenes, with its path. */
export const findAnchors = (spec: Pick<VideoSpec, "scenes">): Found[] => {
  const out: Found[] = [];
  const walk = (v: unknown, path: (string | number)[], sceneIndex: number) => {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i], sceneIndex));
    else if (v && typeof v === "object") {
      if (isAnchorLike(v)) out.push({ anchor: v, path, sceneIndex });
      else for (const [k, x] of Object.entries(v)) if (k !== "lines") walk(x, [...path, k], sceneIndex);
    }
  };
  spec.scenes.forEach((s, i) => walk(s, ["scenes", i], i));
  return out;
};

/**
 * Anchors in a script that cannot resolve: an unknown line, a word number past
 * the end of the line, a word text the line does not contain (the message lists
 * the line's words), or an nth match that does not exist. Scene `start`
 * anchors must point into the scene's own lines or the previous scene's, after
 * the previous scene's start: picture cuts stay in narration order.
 */
export const checkAnchors = (spec: Pick<VideoSpec, "scenes">): Issue[] => {
  const issues: Issue[] = [];
  const lines = spec.scenes.flatMap((s, si) => s.lines.map((l, li) => ({ id: l.id, text: l.text, sceneIndex: si, lineIndex: li, words: lineWords(l.text) })));
  const byId = new Map(lines.map((l, order) => [l.id, { ...l, order }]));
  // Position in narration order of a resolvable anchor: [line order, word index or -1/Infinity].
  const position = (a: Anchor): [number, number] | null => {
    const l = byId.get(a.line);
    if (!l) return null;
    if (a.word === undefined) return [l.order, a.edge === "end" ? Infinity : -1];
    const i = findWord(l.words, a.word, a.nth);
    return i === null ? null : [l.order, i];
  };

  for (const { anchor: a, path, sceneIndex } of findAnchors(spec)) {
    const sceneId = spec.scenes[sceneIndex]?.id;
    const at = { path, sceneId };
    const l = byId.get(a.line);
    if (!l) {
      issues.push({ severity: "error", code: "anchor.line_unknown", message: `The anchor names line "${a.line}", which is not in the script. Use the id of a line.`, ...at });
      continue;
    }
    if (a.word === undefined) continue;
    if (findWord(l.words, a.word, a.nth) !== null) continue;
    const list = l.words.map((w, i) => `${i + 1} ${w}`).join(", ");
    if (typeof a.word === "number")
      issues.push({ severity: "error", code: "anchor.word_unknown", message: `Line "${a.line}" has ${l.words.length} spoken words, so it has no word ${a.word}. Its words: ${list}.`, ...at, lineId: a.line });
    else {
      const any = findWord(l.words, a.word, 1) !== null;
      issues.push({
        severity: "error",
        code: "anchor.word_unknown",
        message: any
          ? `"${a.word}" does not occur ${a.nth} times in line "${a.line}". Its words: ${list}.`
          : `Line "${a.line}" does not say "${a.word}". Anchor on one of its words (by text or number): ${list}.`,
        ...at,
        lineId: a.line,
      });
    }
  }

  // Scene starts.
  let prevStart: [number, number] | null = null;
  spec.scenes.forEach((scene, si) => {
    const start = (scene as { start?: unknown }).start;
    const first = byId.get(scene.lines[0]?.id ?? "");
    const natural: [number, number] | null = first ? [first.order, -1] : null;
    if (start === undefined || !isAnchorLike(start)) {
      prevStart = natural;
      return;
    }
    const at = { path: ["scenes", si, "start"], sceneId: scene.id };
    if (si === 0) {
      issues.push({ severity: "error", code: "anchor.first_scene_start", message: "The first scene starts the video: remove its `start`.", ...at });
      prevStart = natural;
      return;
    }
    const l = byId.get(start.line);
    if (l && l.sceneIndex !== si && l.sceneIndex !== si - 1)
      issues.push({
        severity: "error",
        code: "anchor.scene_start_range",
        message: `Scene "${scene.id}" starts on line "${start.line}" of scene "${spec.scenes[l.sceneIndex]!.id}". A scene's start anchors on one of its own lines or the previous scene's.`,
        ...at,
      });
    const pos = position(start);
    if (pos && prevStart && (pos[0] < prevStart[0] || (pos[0] === prevStart[0] && pos[1] <= prevStart[1])))
      issues.push({
        severity: "error",
        code: "anchor.scene_start_order",
        message: `Scene "${scene.id}" would start before the previous scene does. Move its start anchor later in the narration.`,
        ...at,
      });
    prevStart = pos ?? natural;
  });
  return issues;
};
