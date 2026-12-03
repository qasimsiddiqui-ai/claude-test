// Builds the whole video timeline from the TTS tool's timings.json:
// each VO line is placed after the previous one with a short pause, and every
// word gets an absolute time. Scenes, captions, SFX cues and the audio mixer
// all read from the same object, so picture and sound cannot drift apart.

export type TimingWord = { word: string; startMs: number; endMs: number };
export type TimingLine = { index: number; text: string; file: string; durationMs: number; words: TimingWord[] };

export type Word = { word: string; t0: number; t1: number };
export type Line = {
  index: number; // 1-based, as in timings.json
  text: string;
  file: string;
  t0: number; // seconds, absolute
  t1: number;
  dur: number;
  words: Word[];
};

export type TimelineOptions = {
  fps: number;
  /** Silence before the first line (s). */
  leadIn?: number;
  /** Pause after line i (1-based) before the next one (s). Default 0.25. */
  gapAfter?: (index: number) => number;
  /** Time after the last line (s): the end card. */
  tail?: number;
};

export type Timeline = {
  fps: number;
  lines: Line[];
  total: number; // seconds
  totalFrames: number;
  /** Line by 1-based index. */
  line: (index: number) => Line;
  /** Absolute start (s) of a word in a line: by word index, or by the first word that starts with `match` (case-insensitive, punctuation ignored). `nth` picks a later match. */
  w: (index: number, match: string | number, nth?: number) => number;
  /** Absolute end (s) of that word. */
  wEnd: (index: number, match: string | number, nth?: number) => number;
  f: (seconds: number) => number;
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9'-]/g, "");

export const buildTimeline = (timings: TimingLine[], opts: TimelineOptions): Timeline => {
  const { fps, leadIn = 0.5, gapAfter = () => 0.25, tail = 2 } = opts;
  let t = leadIn;
  const lines: Line[] = timings.map((tl) => {
    const dur = tl.durationMs / 1000;
    const line: Line = {
      index: tl.index,
      text: tl.text,
      file: tl.file,
      t0: t,
      t1: t + dur,
      dur,
      words: tl.words.map((w) => ({ word: w.word, t0: t + w.startMs / 1000, t1: t + w.endMs / 1000 })),
    };
    t += dur + gapAfter(tl.index);
    return line;
  });
  const last = lines[lines.length - 1];
  const total = last.t1 + tail;
  const line = (index: number) => {
    const l = lines.find((x) => x.index === index);
    if (!l) throw new Error(`no VO line ${index}`);
    return l;
  };
  const find = (index: number, match: string | number, nth = 0) => {
    const l = line(index);
    if (typeof match === "number") {
      const w = l.words[match];
      if (!w) throw new Error(`line ${index} has no word ${match}`);
      return w;
    }
    const m = norm(match);
    const hits = l.words.filter((w) => norm(w.word).startsWith(m));
    if (!hits[nth]) throw new Error(`line ${index}: no word "${match}" (#${nth}) in "${l.text}"`);
    return hits[nth];
  };
  return {
    fps,
    lines,
    total,
    totalFrames: Math.ceil(total * fps),
    line,
    w: (i, m, n) => find(i, m, n).t0,
    wEnd: (i, m, n) => find(i, m, n).t1,
    f: (s) => Math.round(s * fps),
  };
};
