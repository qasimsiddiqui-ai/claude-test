// Burned-in, word-synced subtitles in the lower-middle safe zone. Words are
// grouped into short phrases (break on a pause or a length limit); the phrase
// on screen shows each word brightening as it is spoken.

import React from "react";
import { FONT } from "./tokens";
import type { Line, Timeline } from "./timeline";

export type CaptionOverride = {
  /** 1-based VO line index. */
  line: number;
  /** First word index and how many words to replace (e.g. "twenty twenty-one," -> "2021,"). */
  from: number;
  count: number;
  text: string;
};

type Token = { text: string; t0: number; t1: number };
type Chunk = { tokens: Token[]; t0: number; t1: number };

const tokensFor = (line: Line, overrides: CaptionOverride[]): Token[] => {
  const out: Token[] = [];
  const mine = overrides.filter((o) => o.line === line.index);
  for (let i = 0; i < line.words.length; i++) {
    const o = mine.find((m) => m.from === i);
    if (o) {
      const last = line.words[i + o.count - 1];
      out.push({ text: o.text, t0: line.words[i].t0, t1: last.t1 });
      i += o.count - 1;
    } else out.push({ text: line.words[i].word, t0: line.words[i].t0, t1: line.words[i].t1 });
  }
  return out;
};

/** Split every line into caption chunks: at most `maxChars`, breaking after punctuation or pauses. */
export const buildCaptionChunks = (tl: Timeline, overrides: CaptionOverride[] = [], maxChars = 26): Chunk[] => {
  const chunks: Chunk[] = [];
  for (const line of tl.lines) {
    const toks = tokensFor(line, overrides);
    let cur: Token[] = [];
    const flush = () => {
      if (cur.length) chunks.push({ tokens: cur, t0: cur[0].t0, t1: cur[cur.length - 1].t1 });
      cur = [];
    };
    toks.forEach((tok, i) => {
      const len = cur.reduce((n, x) => n + x.text.length + 1, 0) + tok.text.length;
      if (cur.length && len > maxChars) flush();
      cur.push(tok);
      const next = toks[i + 1];
      const punct = /[,.;:?!"]$/.test(tok.text);
      const pause = next ? next.t0 - tok.t1 > 0.28 : true;
      const soFar = cur.reduce((n, x) => n + x.text.length + 1, 0);
      if ((punct || pause) && soFar > 9) flush();
    });
    flush();
  }
  return chunks;
};

export const Captions: React.FC<{
  chunks: Chunk[];
  /** Absolute time (s). */
  time: number;
  y?: number;
  size?: number;
  /** Hide captions in these absolute time ranges (e.g. under a card that already shows the quote). */
  hidden?: [number, number][];
}> = ({ chunks, time, y = 1400, size = 58, hidden = [] }) => {
  if (hidden.some(([a, b]) => time >= a && time < b)) return null;
  // show the chunk whose span (extended to the next chunk's start, max 0.6 s) contains `time`
  let current: Chunk | null = null;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const next = chunks[i + 1];
    const end = Math.min(next ? next.t0 : Infinity, c.t1 + 0.6);
    if (time >= c.t0 - 0.05 && time < end) current = c;
  }
  if (!current) return null;
  const c = current;
  const age = time - c.t0;
  const a = Math.min(1, Math.max(0, (age + 0.05) / 0.12));
  return (
    <div style={{ position: "absolute", left: 60, right: 60, top: y, display: "flex", justifyContent: "center", opacity: a }}>
      <div
        style={{
          fontFamily: FONT.grotesk,
          fontWeight: 700,
          fontSize: size,
          lineHeight: 1.22,
          textAlign: "center",
          padding: "14px 30px 16px",
          borderRadius: 18,
          background: "rgba(22,22,22,0.78)",
          letterSpacing: -0.3,
          maxWidth: 900,
        }}
      >
        {c.tokens.map((tok, i) => {
          const spoken = time >= tok.t0 - 0.03;
          return (
            <span key={i} style={{ color: spoken ? "#FFFFFF" : "rgba(255,255,255,0.42)" }}>
              {tok.text}
              {i < c.tokens.length - 1 ? " " : ""}
            </span>
          );
        })}
      </div>
    </div>
  );
};
