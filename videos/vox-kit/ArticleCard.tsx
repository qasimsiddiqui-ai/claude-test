// News-article cards: neutral re-typesets of a real headline with a small
// "Outlet · date" line (never a masthead, logo or the outlet's fonts), and the
// yellow highlighter that wipes left to right behind the key phrase, word by
// word, so it wraps line by line. Text under the highlighter turns black.

import React from "react";
import { C, FONT, easeOutQuart, ramp } from "./tokens";

const WIPE = 0.6; // seconds for the whole phrase

/**
 * Text with one highlighted phrase. `t` and `at` are seconds; the wipe starts
 * at `at` and takes `dur`. Words outside the phrase use `color`.
 */
export const Highlighted: React.FC<{
  text: string;
  phrase?: string;
  t: number;
  at: number;
  dur?: number;
  color: string;
  dimColor?: string; // colour of the phrase before the wipe reaches it
  inkColor?: string; // colour under the highlighter
  padX?: number;
}> = ({ text, phrase, t, at, dur = WIPE, color, dimColor, inkColor = "#111", padX = 6 }) => {
  if (!phrase) return <>{text}</>;
  const i = text.indexOf(phrase);
  if (i < 0) throw new Error(`highlight phrase "${phrase}" not in "${text}"`);
  const before = text.slice(0, i);
  const after = text.slice(i + phrase.length);
  const words = phrase.split(" ");
  const total = phrase.length;
  let pos = 0;
  const p = ramp(t, at, dur, easeOutQuart);
  return (
    <>
      {before}
      {words.map((w, k) => {
        const piece = k < words.length - 1 ? w + " " : w;
        const a = pos / total;
        const b = (pos + piece.length) / total;
        pos += piece.length;
        const local = b > a ? Math.max(0, Math.min(1, (p - a) / (b - a))) : 0;
        return (
          <span
            key={k}
            style={{
              backgroundImage: `linear-gradient(${C.highlighter}, ${C.highlighter})`,
              backgroundRepeat: "no-repeat",
              backgroundSize: `${local * 100}% 100%`,
              color: local > 0.4 ? inkColor : (dimColor ?? color),
              boxDecorationBreak: "clone",
              WebkitBoxDecorationBreak: "clone",
              padding: `0 ${k === words.length - 1 ? padX : 0}px 0 ${k === 0 ? padX : 0}px`,
              margin: `0 ${k === words.length - 1 ? -padX : 0}px 0 ${k === 0 ? -padX : 0}px`,
            }}
          >
            {piece}
          </span>
        );
      })}
      {after}
    </>
  );
};

export type CardProps = {
  headline: string;
  outlet: string; // e.g. "GeekWire"
  date: string; // e.g. "Jan 15, 2021"
  /** Phrase of the headline to highlight (5-8 words max). */
  highlight?: string;
  /** Seconds (local) when the highlight starts. */
  highlightAt?: number;
  /** Optional pull-quote paragraph and its highlight. */
  quote?: string;
  quoteHighlight?: string;
  quoteHighlightAt?: number;
  /** Local time in seconds; the card enters at 0. */
  t: number;
  /** Seconds at which the card leaves (fades and lifts); omit to stay. */
  exitAt?: number;
  variant?: "dark" | "light";
  width?: number;
  /** Vertical centre in px. */
  y?: number;
  headlineSize?: number;
  /** Extra line under the outlet line (e.g. "Source: Agweek, Jun 9, 2022"). */
  note?: string;
  /** Dark variant: colour of the band behind the card (default a faint lighter band; pass an opaque colour over busy backgrounds). */
  band?: string;
};

export const ArticleCard: React.FC<CardProps> = ({
  headline,
  outlet,
  date,
  highlight,
  highlightAt = 0.6,
  quote,
  quoteHighlight,
  quoteHighlightAt = 1,
  t,
  exitAt,
  variant = "dark",
  width = 900,
  y = 760,
  headlineSize,
  note,
  band = "rgba(255,255,255,0.045)",
}) => {
  const enter = ramp(t, 0, 0.55, easeOutQuart);
  const exit = exitAt === undefined ? 0 : ramp(t, exitAt, 0.35);
  const opacity = enter * (1 - exit);
  const dy = (1 - enter) * 60 - exit * 30;
  const light = variant === "light";
  const hs = headlineSize ?? (headline.length > 70 ? 58 : headline.length > 40 ? 68 : 96);
  const meta = (
    <div style={{ fontFamily: FONT.grotesk, fontSize: 28, fontWeight: 500, color: light ? "#7A7A7A" : C.greyText, letterSpacing: 0.2, marginTop: 22 }}>
      {outlet} <span style={{ opacity: 0.6, margin: "0 8px" }}>·</span> {date}
      {note ? <div style={{ fontFamily: FONT.mono, fontSize: 22, marginTop: 10, opacity: 0.85 }}>{note}</div> : null}
    </div>
  );
  if (light) {
    return (
      <div style={{ position: "absolute", left: (1080 - width) / 2, width, top: y, transform: `translateY(calc(-50% + ${dy}px))`, opacity }}>
        {quote ? (
          <div style={{ display: "flex", gap: 30 }}>
            <div style={{ width: 8, background: C.highlighter, flexShrink: 0, transformOrigin: "top", transform: `scaleY(${ramp(t, 0.15, 0.5)})` }} />
            <div style={{ fontFamily: FONT.grotesk, fontSize: 64, lineHeight: 1.3, fontWeight: 450, color: C.bodyOnLight }}>
              <Highlighted text={quote} phrase={quoteHighlight} t={t} at={quoteHighlightAt} color={C.bodyOnLight} />
            </div>
          </div>
        ) : null}
        <div style={{ marginTop: quote ? 56 : 0, textAlign: quote ? "right" : "left" }}>
          <div style={{ fontFamily: FONT.grotesk, fontSize: quote ? 34 : hs, fontWeight: 700, color: "#2A2A2A", lineHeight: 1.18, letterSpacing: -0.3 }}>
            <Highlighted text={headline} phrase={highlight} t={t} at={highlightAt} color="#2A2A2A" />
          </div>
          {meta}
        </div>
      </div>
    );
  }
  return (
    <div style={{ position: "absolute", left: 0, width: 1080, top: y, transform: `translateY(calc(-50% + ${dy}px))`, opacity }}>
      {/* the slightly lighter translucent band the card sits on */}
      <div style={{ position: "absolute", left: 0, right: 0, top: -70, bottom: -70, background: band }} />
      <div style={{ position: "relative", marginLeft: (1080 - width) / 2, width }}>
        <div style={{ fontFamily: FONT.grotesk, fontSize: hs, fontWeight: 700, color: C.white, lineHeight: 1.16, letterSpacing: -0.5 }}>
          <Highlighted text={headline} phrase={highlight} t={t} at={highlightAt} color={C.white} />
        </div>
        {meta}
        {quote ? (
          <div style={{ fontFamily: FONT.grotesk, fontSize: 40, lineHeight: 1.4, color: C.greyText, marginTop: 36 }}>
            <Highlighted text={quote} phrase={quoteHighlight} t={t} at={quoteHighlightAt} color={C.greyText} />
          </div>
        ) : null}
      </div>
    </div>
  );
};
