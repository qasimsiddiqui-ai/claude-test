// Word-synced captions: each line's subtitle cut into pages of at most two
// lines of about 32 characters, every word timed so the word being spoken can
// light up. The text shown is the line's `display` when it has one (figures for
// numbers said as words) and its `text` otherwise; shown words are matched to
// spoken words, so "2022" lasts as long as "twenty twenty-two" is being said.
// Pure: styles call captionPages once per timeline and captionAt every frame.

import type { LineTiming, Timeline } from "./types";
import { breakSubtitle, SUB_MAX_CHARS, SUB_MAX_LINES } from "./text";
import { matchWords, normWord } from "./words";

/** A word as shown: `key` is the line's *highlighted* word. Frames are absolute, end exclusive. */
export type CaptionWord = { text: string; key: boolean; startFrame: number; endFrame: number };

export type CaptionPage = {
  lineId: string;
  sceneId: string;
  /** First frame the page is on screen. */
  startFrame: number;
  /** First frame it is gone (the next page's start, or a short hold after its last word). */
  endFrame: number;
  words: CaptionWord[];
  /** The page broken into subtitle lines (at most maxLines), as breakSubtitle breaks it. */
  rows: CaptionWord[][];
};

export type CaptionOptions = {
  /** Characters per subtitle line. Default 32. */
  maxChars?: number;
  /** Subtitle lines per page. Default 2. */
  maxLines?: number;
  /** Start a new page after a sentence ends mid-line ("?" "." "!") when both pages keep two words. Default true. */
  breakAtSentences?: boolean;
  /** A pause at least this long between two words starts a new page (when both keep three words). Default 0.45 s. */
  pauseSeconds?: number;
  /** How long the last page of a line stays after its last word when the next line is later. Default 0.6 s. */
  holdSeconds?: number;
};

type Token = { text: string; key: boolean; breakBefore: boolean; parts: string[] };

/** The shown text as words: plain spaces separate them, a non-breaking space keeps a name or number with its unit as one. */
const displayTokens = (s: string): Token[] => {
  const out: Token[] = [];
  s.split("\n").forEach((row, r) => {
    row
      .split(/ +/)
      .filter(Boolean)
      .forEach((raw, i) => {
        const key = /\*/.test(raw) && /\*[^*]+\*/.test(raw);
        const text = raw.replace(/\*/g, "");
        if (!text) return;
        out.push({ text, key, breakBefore: r > 0 && i === 0, parts: text.split(" ").filter(Boolean) });
      });
  });
  return out;
};

/**
 * Times every shown word from the spoken words: matched words take their
 * spoken word's frames; a run of shown words between matches shares the
 * spoken run's time in proportion to its length ("7%" lasts "seven percent");
 * spoken words with nothing shown stretch the word before; shown words that
 * are not spoken last zero frames at their place.
 */
export const timeDisplayWords = (line: Pick<LineTiming, "text" | "display" | "words" | "startFrame" | "endFrame">): CaptionWord[] => {
  const tokens = displayTokens(line.display ?? line.text);
  const units = tokens.flatMap((t, ti) => t.parts.map((p) => ({ ti, norm: normWord(p), len: Math.max(1, p.length) })));
  const spoken = line.words;
  const span: [number, number][] = units.map(() => [NaN, NaN]);
  const matches = matchWords(
    units.map((u) => u.norm),
    spoken.map((w) => normWord(w.word)),
  );
  for (const [u, s] of matches) span[u] = [spoken[s]!.startFrame, spoken[s]!.endFrame];

  // Gaps between matches (and before the first, after the last).
  const anchors: [number, number][] = [[-1, -1], ...matches, [units.length, spoken.length]];
  for (let k = 0; k + 1 < anchors.length; k++) {
    const [u0, s0] = anchors[k]!;
    const [u1, s1] = anchors[k + 1]!;
    const us = u1 - u0 - 1;
    const ss = s1 - s0 - 1;
    if (us > 0 && ss > 0) {
      const from = spoken[s0 + 1]!.startFrame;
      const to = spoken[s1 - 1]!.endFrame;
      const total = units.slice(u0 + 1, u1).reduce((n, u) => n + u.len, 0);
      let t = from;
      for (let u = u0 + 1; u < u1; u++) {
        const len = ((to - from) * units[u]!.len) / total;
        span[u] = [t, t + len];
        t += len;
      }
    } else if (us > 0) {
      // Shown, not spoken: a zero-length word where it stands.
      const at = u0 >= 0 ? span[u0]![1] : s1 < spoken.length ? spoken[s1]!.startFrame : line.startFrame;
      for (let u = u0 + 1; u < u1; u++) span[u] = [at, at];
    } else if (ss > 0) {
      // Spoken, not shown: the shown word before keeps going (or the next one starts early).
      if (u0 >= 0) span[u0]![1] = Math.max(span[u0]![1], spoken[s1 - 1]!.endFrame);
      else if (u1 < units.length) span[u1]![0] = Math.min(span[u1]![0], spoken[s0 + 1]!.startFrame);
    }
  }

  return tokens.map((t, ti) => {
    const mine = units.map((u, i) => (u.ti === ti ? span[i]! : null)).filter((x): x is [number, number] => x !== null && !Number.isNaN(x[0]));
    const s = mine.length ? Math.min(...mine.map((m) => m[0])) : line.startFrame;
    const e = mine.length ? Math.max(...mine.map((m) => m[1])) : s;
    return { text: t.text, key: t.key, startFrame: Math.round(s), endFrame: Math.max(Math.round(s), Math.round(e)) };
  });
};

const join = (tokens: Token[]) => tokens.map((t, i) => (i === 0 ? "" : t.breakBefore ? "\n" : " ") + t.text).join("");

/**
 * Caption pages for the whole timeline, in order. A page never spans two
 * script lines. Within a line, words fill a page while it fits `maxLines`
 * lines of `maxChars` (breakSubtitle's rules: breaks at plain spaces only,
 * "\n" forces one); a sentence end or a long pause starts a new page early.
 */
export const captionPages = (timeline: Timeline, opts: CaptionOptions = {}): CaptionPage[] => {
  const maxChars = opts.maxChars ?? SUB_MAX_CHARS;
  const maxLines = opts.maxLines ?? SUB_MAX_LINES;
  const sentences = opts.breakAtSentences ?? true;
  const pauseFrames = Math.round((opts.pauseSeconds ?? 0.45) * timeline.fps);
  const holdFrames = Math.round((opts.holdSeconds ?? 0.6) * timeline.fps);
  const fits = (tokens: Token[]) => {
    const r = breakSubtitle(join(tokens), maxChars);
    return r.ok && r.lines.length <= maxLines;
  };

  const lines = timeline.scenes.flatMap((s) => s.lines);
  const pages: CaptionPage[] = [];
  lines.forEach((line, li) => {
    const tokens = displayTokens(line.display ?? line.text);
    const timed = timeDisplayWords(line);
    const groups: number[][] = [];
    let cur: number[] = [];
    tokens.forEach((tok, i) => {
      if (cur.length && !fits([...cur, i].map((k) => tokens[k]!))) {
        groups.push(cur);
        cur = [];
      }
      cur.push(i);
      const rest = tokens.length - 1 - i;
      const sentenceEnd = sentences && /[.!?…]["”’)]*$/.test(tok.text) && cur.length >= 2 && rest >= 2;
      const next = timed[i + 1];
      const paused = next !== undefined && next.startFrame - timed[i]!.endFrame >= pauseFrames && cur.length >= 3 && rest >= 3;
      if (sentenceEnd || paused) {
        groups.push(cur);
        cur = [];
      }
    });
    if (cur.length) groups.push(cur);

    const nextLineStart = lines[li + 1]?.startFrame ?? timeline.totalFrames;
    groups.forEach((g, gi) => {
      const words = g.map((k) => timed[k]!);
      const startFrame = gi === 0 ? line.startFrame : Math.max(line.startFrame, words[0]!.startFrame);
      const nextGroup = groups[gi + 1];
      const endFrame = nextGroup
        ? Math.max(startFrame + 1, timed[nextGroup[0]!]!.startFrame)
        : Math.max(startFrame + 1, Math.min(nextLineStart, Math.max(line.endFrame, words[words.length - 1]!.endFrame) + holdFrames));
      const { lines: rowsText } = breakSubtitle(join(g.map((k) => tokens[k]!)), maxChars);
      const rows: CaptionWord[][] = [];
      let at = 0;
      for (const r of rowsText) {
        const n = r.split(/ +/).filter(Boolean).length;
        rows.push(words.slice(at, at + n));
        at += n;
      }
      if (at < words.length) rows.push(words.slice(at));
      pages.push({ lineId: line.lineId, sceneId: line.sceneId, startFrame, endFrame, words, rows });
    });
  });
  return pages;
};

/**
 * The page on screen at `frame` and the word being spoken: `current` is the
 * index of the last word that has started (-1 before the first), so words
 * before it are spoken, it is lit, and later ones are still to come.
 */
export const captionAt = (pages: readonly CaptionPage[], frame: number): { page: CaptionPage; current: number } | null => {
  let page: CaptionPage | undefined;
  for (const p of pages) if (frame >= p.startFrame && frame < p.endFrame) page = p;
  if (!page) return null;
  let current = -1;
  page.words.forEach((w, i) => {
    if (frame >= w.startFrame) current = i;
  });
  return { page, current };
};
