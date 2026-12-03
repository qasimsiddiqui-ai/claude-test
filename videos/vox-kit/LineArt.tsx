// 2D line-art and label helpers (SVG/HTML): self-drawing paths, serif labels
// that appear when the noun is spoken, type-on monospace tags, the pink arc
// swoosh, curved motion arrows, and a counting number.

import React from "react";
import { C, FONT, easeInOutCubic, easeOutQuart, ramp } from "./tokens";

/** An SVG path that draws itself on (0 -> 1 over `dur` from `at`). Put it inside an <svg>. */
export const DrawPath: React.FC<{
  d: string;
  t: number;
  at?: number;
  dur?: number;
  stroke?: string;
  width?: number;
  fill?: string;
  fillAt?: number; // fill fades in after the stroke
  dash?: string; // e.g. "10 8" for a dashed look (drawn on through a mask)
  opacity?: number;
  linecap?: "round" | "butt" | "square";
}> = ({ d, t, at = 0, dur = 0.8, stroke = C.white, width = 3, fill = "none", fillAt, dash, opacity = 1, linecap = "round" }) => {
  const p = ramp(t, at, dur, easeInOutCubic);
  const fillO = fill === "none" ? 0 : ramp(t, fillAt ?? at + dur * 0.7, 0.4);
  if (p <= 0) return null;
  if (dash) {
    const id = `m${Math.abs(hash(d))}`;
    return (
      <g opacity={opacity}>
        <mask id={id} maskUnits="userSpaceOnUse">
          <path d={d} pathLength={1} stroke="#fff" strokeWidth={width + 6} fill="none" strokeDasharray="1 1" strokeDashoffset={1 - p} />
        </mask>
        {fill !== "none" ? <path d={d} fill={fill} opacity={fillO} /> : null}
        <path d={d} stroke={stroke} strokeWidth={width} fill="none" strokeDasharray={dash} strokeLinecap={linecap} mask={`url(#${id})`} />
      </g>
    );
  }
  return (
    <g opacity={opacity}>
      {fill !== "none" ? <path d={d} fill={fill} opacity={fillO} /> : null}
      <path d={d} pathLength={1} stroke={stroke} strokeWidth={width} fill="none" strokeDasharray="1 1" strokeDashoffset={1 - p} strokeLinecap={linecap} strokeLinejoin="round" />
    </g>
  );
};

const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
};

/** Serif label (diagram/map style). Fades and rises in at `at`. Positioned by its anchor point. */
export const SerifLabel: React.FC<{
  text: React.ReactNode;
  x: number;
  y: number;
  t: number;
  at?: number;
  out?: number;
  size?: number;
  color?: string;
  italic?: boolean;
  align?: "left" | "center" | "right";
  shadow?: boolean;
  weight?: number;
}> = ({ text, x, y, t, at = 0, out, size = 52, color = C.white, italic = false, align = "center", shadow = true, weight = 500 }) => {
  const a = ramp(t, at, 0.45, easeOutQuart) * (out === undefined ? 1 : 1 - ramp(t, out, 0.3));
  if (a <= 0) return null;
  const tx = align === "center" ? "-50%" : align === "right" ? "-100%" : "0";
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(${tx}, calc(-50% + ${(1 - a) * 14}px))`,
        opacity: a,
        fontFamily: FONT.serif,
        fontStyle: italic ? "italic" : "normal",
        fontWeight: weight,
        fontSize: size,
        color,
        whiteSpace: "nowrap",
        textShadow: shadow ? "0 2px 10px rgba(0,0,0,0.45)" : undefined,
        textAlign: align,
      }}
    >
      {text}
    </div>
  );
};

/** Monospace caps tag, typed on character by character. `boxed` draws a thin frame. */
export const MonoTag: React.FC<{
  text: string;
  x: number;
  y: number;
  t: number;
  at?: number;
  out?: number;
  cps?: number; // characters per second
  size?: number;
  color?: string;
  boxed?: boolean;
  bg?: string;
  align?: "left" | "center" | "right";
}> = ({ text, x, y, t, at = 0, out, cps = 40, size = 26, color = C.body, boxed = false, bg, align = "left" }) => {
  if (t < at) return null;
  const n = Math.min(text.length, Math.floor((t - at) * cps) + 1);
  const o = out === undefined ? 1 : 1 - ramp(t, out, 0.3);
  if (o <= 0) return null;
  const tx = align === "center" ? "-50%" : align === "right" ? "-100%" : "0";
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(${tx}, -50%)`,
        opacity: o,
        fontFamily: FONT.mono,
        fontWeight: 500,
        fontSize: size,
        letterSpacing: size * 0.08,
        color,
        whiteSpace: "pre",
        padding: boxed || bg ? "6px 12px" : 0,
        border: boxed ? `2px solid ${color}` : undefined,
        background: bg,
      }}
    >
      {/* reserve the full width so the box does not grow while typing */}
      <span>{text.slice(0, n)}</span>
      <span style={{ visibility: "hidden" }}>{text.slice(n)}</span>
    </div>
  );
};

/** The pink-to-white arc swoosh (colours overridable): draws on, then fades. Use as a beat accent / act break. */
export const Swoosh: React.FC<{ t: number; at: number; x?: number; y?: number; w?: number; flip?: boolean; colorA?: string; colorB?: string }> = ({ t, at, x = 540, y = 330, w = 620, flip = false, colorA = C.swooshA, colorB = C.swooshB }) => {
  const draw = ramp(t, at, 0.55, easeOutQuart);
  const fade = 1 - ramp(t, at + 0.7, 0.5);
  if (draw <= 0 || fade <= 0) return null;
  const id = `sw${Math.round(at * 100)}`;
  const h = w * 0.22;
  const d = flip ? `M ${w} ${h} Q ${w * 0.5} ${-h * 0.7} 0 ${h * 0.6}` : `M 0 ${h} Q ${w * 0.5} ${-h * 0.7} ${w} ${h * 0.6}`;
  // the tail erases behind the head for a "flying" stroke
  const tail = ramp(t, at + 0.25, 0.7, easeInOutCubic);
  return (
    <svg width={w + 40} height={h + 40} style={{ position: "absolute", left: x - w / 2 - 20, top: y - h / 2 - 20, opacity: fade, overflow: "visible" }}>
      <defs>
        <linearGradient id={id} x1={flip ? 1 : 0} x2={flip ? 0 : 1} y1={0} y2={0}>
          <stop offset="0" stopColor={colorA} />
          <stop offset="1" stopColor={colorB} />
        </linearGradient>
      </defs>
      <g transform="translate(20,20)">
        <path d={d} pathLength={1} fill="none" stroke={`url(#${id})`} strokeWidth={10} strokeLinecap="round" strokeDasharray={`${Math.max(0, draw - tail * 0.85)} 2`} strokeDashoffset={-tail * 0.85} />
      </g>
    </svg>
  );
};

/** A curved arrow from (x1,y1) to (x2,y2) bulging by `bend` px, drawn on. Coordinates in the parent SVG. */
export const CurvedArrow: React.FC<{
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  bend?: number;
  t: number;
  at?: number;
  dur?: number;
  color?: string;
  width?: number;
}> = ({ x1, y1, x2, y2, bend = -120, t, at = 0, dur = 0.8, color = C.motion, width = 6 }) => {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const L = Math.hypot(dx, dy) || 1;
  const cx = mx + (-dy / L) * bend;
  const cy = my + (dx / L) * bend;
  const d = `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
  const p = ramp(t, at, dur, easeInOutCubic);
  // arrowhead direction = tangent at the end
  const tx = x2 - cx;
  const ty = y2 - cy;
  const tl = Math.hypot(tx, ty) || 1;
  const ux = tx / tl;
  const uy = ty / tl;
  const s = width * 4;
  const head = `M ${x2 - ux * s - uy * s * 0.6} ${y2 - uy * s + ux * s * 0.6} L ${x2} ${y2} L ${x2 - ux * s + uy * s * 0.6} ${y2 - uy * s - ux * s * 0.6}`;
  const headO = ramp(t, at + dur * 0.85, 0.2);
  return (
    <g>
      <DrawPath d={d} t={t} at={at} dur={dur} stroke={color} width={width} />
      <path d={head} stroke={color} strokeWidth={width} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={headO} />
    </g>
  );
};

/** Count-up number: formats with thousands separators. */
export const countUp = (t: number, at: number, dur: number, to: number, from = 0) => {
  const k = ramp(t, at, dur, easeOutQuart);
  return Math.round(from + (to - from) * k).toLocaleString("en-US");
};

/** A big statistic: number (grotesk, bold) with a unit and an optional mono sub-label. */
export const BigStat: React.FC<{
  value: string;
  unit?: string;
  sub?: string;
  x: number;
  y: number;
  t: number;
  at?: number;
  out?: number;
  size?: number;
  color?: string;
  align?: "left" | "center";
}> = ({ value, unit, sub, x, y, t, at = 0, out, size = 150, color = C.white, align = "center" }) => {
  const a = ramp(t, at, 0.5, easeOutQuart) * (out === undefined ? 1 : 1 - ramp(t, out, 0.3));
  if (a <= 0) return null;
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translate(${align === "center" ? "-50%" : "0"}, calc(-50% + ${(1 - a) * 20}px))`, opacity: a, textAlign: align }}>
      <div style={{ fontFamily: FONT.grotesk, fontWeight: 800, fontSize: size, color, letterSpacing: -size * 0.03, lineHeight: 1, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
        {value}
        {unit ? <span style={{ fontWeight: 500, fontSize: size * 0.36, marginLeft: size * 0.1, letterSpacing: 0 }}>{unit}</span> : null}
      </div>
      {sub ? <div style={{ fontFamily: FONT.mono, fontSize: 26, color: C.greyText, marginTop: 18, letterSpacing: 2 }}>{sub}</div> : null}
    </div>
  );
};
