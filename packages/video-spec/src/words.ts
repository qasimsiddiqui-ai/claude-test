// Spoken words of a line and their timings. A voice clip carries one
// {word, startMs, endMs} per spoken word (times relative to the clip). These
// pure functions turn a line's text into its words, line up timings a voice
// model produced with those words, and estimate timings at reading pace when a
// line has no clip (or a clip without timings), so every style can place a
// visual on a word whether the voice exists yet or not.

import { z } from "zod";
import { plainText } from "./text";

export const WordTimingSchema = z.object({
  /** The word as spoken, punctuation trimmed ("twenty-one", "wasn't"). */
  word: z.string(),
  /** Milliseconds from the start of the line's clip. */
  startMs: z.number().min(0),
  endMs: z.number().min(0),
});
export type WordTiming = z.infer<typeof WordTimingSchema>;

/** A word of a line as written: `raw` keeps its punctuation ("twenty-one,"), `word` does not. */
export type LineToken = { raw: string; word: string };

const LEAD = /^[^\p{L}\p{N}$£€%']+/u;
const TRAIL = /[^\p{L}\p{N}%']+$/u;

/**
 * The spoken words of a line, in order: the whitespace-separated tokens of its
 * plain text (markup removed, non-breaking spaces as spaces) with punctuation
 * trimmed from both ends. A token of punctuation only (a dash) is not a word.
 * Word anchors count words in this order (1 = the first).
 */
export const lineTokens = (text: string): LineToken[] =>
  plainText(text)
    .split(" ")
    .map((raw) => ({ raw, word: raw.replace(LEAD, "").replace(TRAIL, "") }))
    .filter((t) => t.word.length > 0);

/** Just the words of lineTokens. */
export const lineWords = (text: string): string[] => lineTokens(text).map((t) => t.word);

/** Form used to match words: lower case, letters, digits and inner apostrophes only, accents removed. */
export const normWord = (w: string) =>
  w
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[^\p{L}\p{N}']/gu, "")
    .replace(/^'+|'+$/g, "");

const letters = (w: string) => w.replace(/[^\p{L}\p{N}]/gu, "").length;

/**
 * Plausible timings for a line spoken over `durationMs` when nothing measured
 * them: each word takes time in proportion to its length, and a comma or a
 * full stop adds a short pause after it. Used by the fake voice and as the
 * fallback when a clip has no timings, so anchors and captions always work.
 */
export const estimateWordTimings = (text: string, durationMs: number): WordTiming[] => {
  const tokens = lineTokens(text);
  if (tokens.length === 0 || !(durationMs > 0)) return tokens.map((t) => ({ word: t.word, startMs: 0, endMs: 0 }));
  const spans = tokens.map((t) => Math.max(2, letters(t.word)) + 1);
  const pauses = tokens.map((t, i): number => (i === tokens.length - 1 ? 0 : /[.!?…]["”’)]*$/.test(t.raw) ? 4 : /[,;:—–-]["”’)]*$/.test(t.raw) ? 2 : 0));
  const total = spans.reduce((a, b) => a + b, 0) + pauses.reduce((a, b) => a + b, 0);
  const unit = durationMs / total;
  let t = 0;
  return tokens.map((tok, i) => {
    const startMs = Math.round(t);
    t += spans[i]! * unit;
    const endMs = Math.round(t);
    t += pauses[i]! * unit;
    return { word: tok.word, startMs, endMs };
  });
};

/** Longest common subsequence of two word lists: pairs of matching indexes, in order. */
export const matchWords = (a: string[], b: string[]): [number, number][] => {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i]![j] = a[i] === b[j] && a[i] !== "" ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] === b[j] && a[i] !== "") {
      out.push([i, j]);
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) i++;
    else j++;
  }
  return out;
};

/**
 * One timing per spoken word of `text`, from what a voice model reported.
 * Models split words their own way (and some drop or merge one), so the
 * reported words are matched to the line's words; words with no match share
 * the time of the unmatched reported words around them (or of the gap between
 * their matched neighbours). With nothing usable it is
 * estimateWordTimings. Times are clamped to the clip and never go backwards.
 */
export const alignWordTimings = (text: string, timings: readonly WordTiming[] | undefined, durationMs: number): WordTiming[] => {
  const tokens = lineTokens(text);
  const usable = (timings ?? []).filter((w) => Number.isFinite(w.startMs) && Number.isFinite(w.endMs));
  if (tokens.length === 0) return [];
  if (usable.length === 0) return estimateWordTimings(text, durationMs);
  const end = durationMs > 0 ? durationMs : Math.max(...usable.map((w) => w.endMs));

  const times: [number, number][] = new Array(tokens.length);
  const matches = matchWords(
    tokens.map((t) => normWord(t.word)),
    usable.map((w) => normWord(w.word)),
  );
  for (const [i, j] of matches) times[i] = [usable[j]!.startMs, usable[j]!.endMs];

  // Runs between matches: as many reported words as line words are taken in
  // order (a word spelled differently); otherwise the line words share the
  // reported run's time (or, with none, the time between the neighbours) in
  // proportion to their length.
  const bounds: [number, number][] = [[-1, -1], ...matches, [tokens.length, usable.length]];
  for (let k = 0; k + 1 < bounds.length; k++) {
    const [i0, j0] = bounds[k]!;
    const [i1, j1] = bounds[k + 1]!;
    const n = i1 - i0 - 1;
    const m = j1 - j0 - 1;
    if (n <= 0) continue;
    if (n === m) {
      for (let d = 1; d <= n; d++) times[i0 + d] = [usable[j0 + d]!.startMs, usable[j0 + d]!.endMs];
      continue;
    }
    const lo = m > 0 ? usable[j0 + 1]!.startMs : i0 >= 0 ? times[i0]![1] : 0;
    const hi = m > 0 ? usable[j1 - 1]!.endMs : i1 < tokens.length ? times[i1]![0] : end;
    const weights = tokens.slice(i0 + 1, i1).map((t) => Math.max(2, letters(t.word)));
    const sum = weights.reduce((a, b) => a + b, 0);
    let t = lo;
    for (let d = 0; d < n; d++) {
      const len = (Math.max(hi - lo, 0) * weights[d]!) / sum;
      times[i0 + 1 + d] = [t, t + len];
      t += len;
    }
  }

  let prev = 0;
  return tokens.map((tok, i) => {
    const [s, e] = times[i]!;
    const startMs = Math.round(Math.min(Math.max(s, prev), end));
    const endMs = Math.round(Math.min(Math.max(e, startMs), end));
    prev = startMs;
    return { word: tok.word, startMs, endMs };
  });
};
