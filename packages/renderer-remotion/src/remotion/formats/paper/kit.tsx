// Paper's drawing kit: fonts, motion curves, the scene context every block
// gets, and the small shared pieces (rich text with the accent word, the
// highlighter, type-on, source lines, tags, the hatch pattern). Ported from
// videos/vox-kit and made size-aware: every block draws in the layout's boxes.

import React, { createContext, useContext, useState } from "react";
import { continueRender, delayRender } from "remotion";
import { paperStyle as pp } from "@studio/formats";
import type { DataTable } from "@studio/assets";
import { PAPER_FONT_FILES } from "./font-data";

// ---------------------------------------------------------------------------
// Fonts: Inter Tight, Source Serif 4, IBM Plex Mono, bundled (OFL).

let loading: Promise<void> | null = null;
const loadFonts = () =>
  (loading ??= Promise.all(
    PAPER_FONT_FILES.map(async (f) => {
      const face = new FontFace(f.family, `url(data:font/woff2;base64,${f.data}) format("woff2")`, { weight: f.weight, style: f.style });
      await face.load();
      (document.fonts as unknown as { add: (x: FontFace) => void }).add(face);
    }),
  ).then(() => undefined));

/** Holds the first frame until the bundled faces are in. */
export const usePaperFonts = () => {
  useState(() => {
    const h = delayRender("paper: fonts");
    loadFonts()
      .then(() => continueRender(h))
      .catch((e) => {
        console.error(e);
        continueRender(h);
      });
    return h;
  });
};

export const F = pp.FONT_FAMILY;

// ---------------------------------------------------------------------------
// Motion: easeInOutCubic for objects, easeOutQuart for text. No bounce.

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const inOut = (x: number) => {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
export const outQuart = (x: number) => 1 - Math.pow(1 - clamp01(x), 4);
export const outCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export const mixHex = (a: string, b: string, k: number) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const kk = clamp01(k);
  return "#" + pa.map((v, i) => Math.round(v + (pb[i]! - v) * kk).toString(16).padStart(2, "0")).join("");
};

// ---------------------------------------------------------------------------
// Scene context

export type Loaded = { tables: Record<string, DataTable>; svgs: Record<string, string> };

export type SceneCtx = {
  frame: number;
  fps: number;
  L: pp.PaperLayout;
  R: pp.FitRules;
  accent: pp.AccentName;
  mode: pp.PaperMode;
  ink: ReturnType<typeof pp.inks>;
  sched: pp.SceneSchedule;
  loaded: Loaded;
  src: (ref: string) => string;
};

const Ctx = createContext<SceneCtx | null>(null);
export const SceneProvider = Ctx.Provider;
export const useScene = () => useContext(Ctx)!;

/** 0 → 1 as an element comes in at frame `at` (easeOutQuart over `seconds`). */
export const appear = (c: Pick<SceneCtx, "frame" | "fps">, at: number | undefined, seconds = 0.45, ease = outQuart) =>
  at === undefined ? 0 : seconds <= 0 ? (c.frame >= at ? 1 : 0) : ease((c.frame - at) / (seconds * c.fps));

/** 0 → 1 over a span of frames with the object easing. */
export const progress = (frame: number, from: number, to: number, ease = inOut) => (to <= from ? (frame >= from ? 1 : 0) : ease((frame - from) / (to - from)));

export const accentOf = (c: Pick<SceneCtx, "accent">) => pp.ACCENTS[c.accent];
export const toneOf = (c: Pick<SceneCtx, "accent" | "mode">, tone: pp.Tone | undefined, fallback: pp.Tone = "accent") => pp.toneColor(tone ?? fallback, c.accent, c.mode);

// ---------------------------------------------------------------------------
// Text pieces

/** Text with *one accent word* drawn in the accent colour. */
export const Rich: React.FC<{ text: string; accent: string }> = ({ text, accent }) => (
  <>
    {text.split(/(\*[^*]+\*)/).map((part, i) =>
      part.startsWith("*") && part.endsWith("*") && part.length > 2 ? (
        <span key={i} style={{ color: accent }}>
          {part.slice(1, -1)}
        </span>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      ),
    )}
  </>
);

/**
 * Text with one highlighted phrase: the yellow highlighter wipes left to
 * right over it, word by word so it wraps line by line, and the words under it
 * turn black. `p` is the wipe's progress 0..1.
 */
export const Highlighted: React.FC<{ text: string; phrase?: string; p: number; color: string; ink?: string; padX?: number }> = ({ text, phrase, p, color, ink = "#111111", padX = 8 }) => {
  if (!phrase) return <>{text}</>;
  const i = text.indexOf(phrase);
  if (i < 0) return <>{text}</>;
  const before = text.slice(0, i);
  const after = text.slice(i + phrase.length);
  const words = phrase.split(" ");
  const total = phrase.length;
  let pos = 0;
  return (
    <>
      {before}
      {words.map((w, k) => {
        const piece = k < words.length - 1 ? `${w} ` : w;
        const a = pos / total;
        const b = (pos + piece.length) / total;
        pos += piece.length;
        const local = clamp01((p - a) / Math.max(1e-6, b - a));
        return (
          <span
            key={k}
            style={{
              backgroundImage: `linear-gradient(${pp.PALETTE.highlighter}, ${pp.PALETTE.highlighter})`,
              backgroundRepeat: "no-repeat",
              backgroundSize: `${local * 100}% 100%`,
              color: local > 0.35 ? ink : color,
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

/** Characters of `text` shown `seconds` after `at` at `cps` characters a second (type-on). */
export const typed = (c: Pick<SceneCtx, "frame" | "fps">, text: string, at: number, cps = 32) => {
  if (c.frame < at) return { shown: "", hidden: text };
  const n = Math.min(text.length, Math.floor(((c.frame - at) / c.fps) * cps) + 1);
  return { shown: text.slice(0, n), hidden: text.slice(n) };
};

/** Mono caps typed on, the full width reserved so the line does not grow. */
export const MonoTyped: React.FC<{ text: string; at: number; size: number; color: string; cps?: number; style?: React.CSSProperties }> = ({ text, at, size, color, cps = 34, style }) => {
  const c = useScene();
  const t = typed(c, text, at, cps);
  return (
    <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: size, letterSpacing: size * 0.08, color, whiteSpace: "pre", ...style }}>
      <span>{t.shown}</span>
      <span style={{ visibility: "hidden" }}>{t.hidden}</span>
    </div>
  );
};

/** The small grey "Source: …" line every number carries. */
export const SourceLine: React.FC<{ text?: string; at: number; style?: React.CSSProperties; width?: number }> = ({ text, at, style, width }) => {
  const c = useScene();
  if (!text) return null;
  const a = appear(c, at, 0.5);
  const s = c.R.chart.source;
  const f = pp.fit(`Source: ${text}`, { ...s, width: width ?? s.width });
  return (
    <div style={{ fontFamily: F.grotesk, fontWeight: 500, fontSize: f.size, lineHeight: 1.3, color: c.ink.dim, opacity: a, width: width ?? s.width, ...style }}>
      {text.startsWith("Source") ? text : `Source: ${text}`}
    </div>
  );
};

/** A boxed mono tag: ESTIMATE, ILLUSTRATIVE. */
export const Tag: React.FC<{ text: string; at: number; dashed?: boolean; style?: React.CSSProperties; color?: string }> = ({ text, at, dashed = true, style, color }) => {
  const c = useScene();
  const a = appear(c, at, 0.35);
  if (a <= 0) return null;
  const size = c.L.type.sub - 4;
  const col = color ?? c.ink.head;
  return (
    <div
      style={{
        fontFamily: F.mono,
        fontWeight: 500,
        fontSize: size,
        letterSpacing: size * 0.14,
        color: col,
        border: `2px ${dashed ? "dashed" : "solid"} ${col}`,
        padding: "4px 12px 3px",
        whiteSpace: "nowrap",
        background: c.mode === "dark" ? "rgba(20,20,20,0.6)" : "rgba(255,255,255,0.7)",
        opacity: a,
        transform: `scale(${0.92 + 0.08 * a})`,
        transformOrigin: "left center",
        ...style,
      }}
    >
      {text}
    </div>
  );
};

/** <defs> with a diagonal hatch in `color`; fill with `url(#hatch-<id>)`. */
export const hatchId = (color: string) => `hatch-${color.replace(/[^a-zA-Z0-9]/g, "")}`;
export const HatchDefs: React.FC<{ color: string; gap?: number; width?: number }> = ({ color, gap = 14, width = 4 }) => (
  <defs>
    <pattern id={hatchId(color)} patternUnits="userSpaceOnUse" width={gap} height={gap} patternTransform="rotate(45)">
      <line x1={0} y1={0} x2={0} y2={gap} stroke={color} strokeWidth={width} />
    </pattern>
  </defs>
);

/** A path that draws itself on (pathLength 1), optionally dashed through a mask. */
export const DrawPath: React.FC<{ d: string; p: number; stroke: string; width?: number; dash?: string; opacity?: number; cap?: "round" | "butt" }> = ({ d, p, stroke, width = 3, dash, opacity = 1, cap = "round" }) => {
  if (p <= 0) return null;
  if (dash) {
    const id = `m${Math.abs(hashString(d))}`;
    return (
      <g opacity={opacity}>
        <mask id={id} maskUnits="userSpaceOnUse">
          <path d={d} pathLength={1} stroke="#fff" strokeWidth={width + 8} fill="none" strokeDasharray="1 1" strokeDashoffset={1 - p} />
        </mask>
        <path d={d} stroke={stroke} strokeWidth={width} fill="none" strokeDasharray={dash} strokeLinecap={cap} mask={`url(#${id})`} />
      </g>
    );
  }
  return <path d={d} pathLength={1} stroke={stroke} strokeWidth={width} fill="none" strokeDasharray="1 1" strokeDashoffset={1 - p} strokeLinecap={cap} strokeLinejoin="round" opacity={opacity} />;
};

export const hashString = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
};

/** Absolute box helper. */
export const at = (b: { x: number; y: number; w?: number; h?: number }, extra?: React.CSSProperties): React.CSSProperties => ({
  position: "absolute",
  left: b.x,
  top: b.y,
  ...(b.w !== undefined ? { width: b.w } : {}),
  ...(b.h !== undefined ? { height: b.h } : {}),
  ...extra,
});
