// Data-graphic components in the two-party palette (steel blue vs lavender
// pink, neutral grey). Every chart carries a bold title top-left and a tiny
// grey "Source: ..." line. All SVG/HTML, animated from local time `t` (s).

import React from "react";
import { C, FONT, easeInOutCubic, easeOutQuart, ramp } from "./tokens";
import { DrawPath } from "./LineArt";

/** Bold grotesk chart title (top-left) + tiny source line. */
export const ChartTitle: React.FC<{ title: string; source?: string; x?: number; y?: number; t: number; at?: number; light?: boolean; width?: number }> = ({
  title,
  source,
  x = 90,
  y = 300,
  t,
  at = 0,
  light = false,
  width = 900,
}) => {
  const a = ramp(t, at, 0.5, easeOutQuart);
  return (
    <div style={{ position: "absolute", left: x, top: y, width, opacity: a, transform: `translateY(${(1 - a) * 16}px)` }}>
      <div style={{ fontFamily: FONT.grotesk, fontWeight: 700, fontSize: 56, lineHeight: 1.12, color: light ? "#2A2A2A" : C.white, letterSpacing: -0.5 }}>{title}</div>
      {source ? <SourceText text={source} light={light} /> : null}
    </div>
  );
};

export const SourceText: React.FC<{ text: string; light?: boolean; size?: number }> = ({ text, light, size = 22 }) => (
  <div style={{ fontFamily: FONT.grotesk, fontWeight: 500, fontSize: size, color: light ? "#8A8A8A" : "#8E8E8E", marginTop: 12, letterSpacing: 0.2 }}>
    {text.startsWith("Source") ? text : `Source: ${text}`}
  </div>
);

/** A "Source: ..." line positioned on its own. */
export const SourceLine: React.FC<{ text: string; x?: number; y: number; t: number; at?: number; out?: number; light?: boolean; align?: "left" | "center" }> = ({
  text,
  x = 90,
  y,
  t,
  at = 0,
  out,
  light,
  align = "left",
}) => {
  const a = ramp(t, at, 0.4) * (out === undefined ? 1 : 1 - ramp(t, out, 0.3));
  if (a <= 0) return null;
  return (
    <div style={{ position: "absolute", left: align === "center" ? 0 : x, width: align === "center" ? 1080 : undefined, textAlign: align, top: y, opacity: a }}>
      <SourceText text={text} light={light} />
    </div>
  );
};

export type Series = { name: string; color: string; points: [number, number][]; width?: number; at: number; dur?: number };

/**
 * Line chart sketch: thin axes, series that draw themselves on, mono labels at
 * the line ends. Data space: x 0..1, y 0..1 (pass normalised points).
 * `tag` adds a small boxed mono note (e.g. "ILLUSTRATIVE").
 */
export const LineSketch: React.FC<{
  series: Series[];
  x: number;
  y: number;
  w: number;
  h: number;
  t: number;
  axisAt?: number;
  xLabel?: string;
  yLabel?: string;
  tag?: string;
}> = ({ series, x, y, w, h, t, axisAt = 0, xLabel, yLabel, tag }) => {
  const ax = ramp(t, axisAt, 0.6);
  const toPath = (pts: [number, number][]) => pts.map(([px, py], i) => `${i ? "L" : "M"} ${(px * w).toFixed(1)} ${((1 - py) * h).toFixed(1)}`).join(" ");
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h }}>
      <svg width={w} height={h} style={{ overflow: "visible", position: "absolute" }}>
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1={0} x2={w * ax} y1={h * g} y2={h * g} stroke="rgba(255,255,255,0.08)" strokeWidth={2} />
        ))}
        <line x1={0} x2={0} y1={h} y2={h - h * ax} stroke="rgba(255,255,255,0.5)" strokeWidth={3} />
        <line x1={0} x2={w * ax} y1={h} y2={h} stroke="rgba(255,255,255,0.5)" strokeWidth={3} />
        {series.map((s) => (
          <DrawPath key={s.name} d={toPath(s.points)} t={t} at={s.at} dur={s.dur ?? 1.6} stroke={s.color} width={s.width ?? 7} />
        ))}
      </svg>
      {series.map((s) => {
        const last = s.points[s.points.length - 1];
        const a = ramp(t, s.at + (s.dur ?? 1.6) * 0.9, 0.4, easeOutQuart);
        return (
          <div
            key={s.name}
            style={{
              position: "absolute",
              left: last[0] * w - 10,
              top: (1 - last[1]) * h,
              transform: "translate(-100%, -150%)",
              opacity: a,
              fontFamily: FONT.mono,
              fontWeight: 500,
              fontSize: 30,
              letterSpacing: 3,
              color: s.color,
              whiteSpace: "nowrap",
            }}
          >
            {s.name}
          </div>
        );
      })}
      {xLabel ? <div style={{ position: "absolute", left: w / 2, top: h + 18, transform: "translateX(-50%)", fontFamily: FONT.grotesk, fontWeight: 600, fontSize: 28, color: C.greyText, opacity: ax }}>{xLabel}</div> : null}
      {yLabel ? (
        <div style={{ position: "absolute", left: -24, top: h / 2, transform: "translate(-100%, -50%) rotate(-90deg)", transformOrigin: "center", fontFamily: FONT.grotesk, fontWeight: 600, fontSize: 28, color: C.greyText, opacity: ax, whiteSpace: "nowrap" }}>
          {yLabel}
        </div>
      ) : null}
      {tag ? (
        <div style={{ position: "absolute", right: 0, top: -64, fontFamily: FONT.mono, fontSize: 22, letterSpacing: 3, color: C.greyText, border: `2px solid ${C.neutral}`, padding: "4px 10px", opacity: ax }}>{tag}</div>
      ) : null}
    </div>
  );
};

export type BarRow = { label: string; a: number; b?: number };

/** Horizontal paired bars (A blue, B pink) growing from the left, one row at a time. */
export const HBars: React.FC<{
  rows: BarRow[];
  max: number;
  x: number;
  y: number;
  w: number;
  rowH?: number;
  t: number;
  at?: number;
  stagger?: number;
  format?: (v: number) => string;
  colorA?: string;
  colorB?: string;
}> = ({ rows, max, x, y, w, rowH = 110, t, at = 0, stagger = 0.35, format = (v) => v.toLocaleString("en-US"), colorA = C.blue, colorB = C.pink }) => (
  <div style={{ position: "absolute", left: x, top: y, width: w }}>
    {rows.map((r, i) => {
      const k = ramp(t, at + i * stagger, 0.7, easeInOutCubic);
      const labelW = 150;
      const bar = (v: number, color: string, top: number) => (
        <div style={{ position: "absolute", left: labelW, top, height: rowH * 0.32, width: ((w - labelW - 160) * v * k) / max, background: color }}>
          <div style={{ position: "absolute", left: "100%", marginLeft: 14, top: "50%", transform: "translateY(-50%)", fontFamily: FONT.grotesk, fontWeight: 600, fontSize: 30, color: C.body, opacity: ramp(t, at + i * stagger + 0.5, 0.3), whiteSpace: "nowrap" }}>
            {format(v)}
          </div>
        </div>
      );
      return (
        <div key={r.label} style={{ position: "relative", height: rowH, opacity: ramp(t, at + i * stagger, 0.3) }}>
          <div style={{ position: "absolute", left: 0, top: rowH * 0.18, fontFamily: FONT.grotesk, fontWeight: 700, fontSize: 36, color: C.white }}>{r.label}</div>
          {bar(r.a, colorA, r.b === undefined ? rowH * 0.2 : rowH * 0.04)}
          {r.b !== undefined ? bar(r.b, colorB, rowH * 0.4) : null}
        </div>
      );
    })}
  </div>
);

/** Flat pie that sweeps on clockwise. Values are shares (any units). */
export const Pie: React.FC<{ slices: { value: number; color: string; label?: string }[]; cx: number; cy: number; r: number; t: number; at?: number }> = ({ slices, cx, cy, r, t, at = 0 }) => {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const sweep = ramp(t, at, 1.1, easeInOutCubic) * Math.PI * 2;
  let a0 = -Math.PI / 2;
  return (
    <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
      {slices.map((s, i) => {
        const span = (s.value / total) * Math.PI * 2;
        const start = a0;
        a0 += span;
        const end = Math.min(start + span, -Math.PI / 2 + sweep);
        if (end <= start) return null;
        const large = end - start > Math.PI ? 1 : 0;
        const d = `M ${cx} ${cy} L ${cx + r * Math.cos(start)} ${cy + r * Math.sin(start)} A ${r} ${r} 0 ${large} 1 ${cx + r * Math.cos(end)} ${cy + r * Math.sin(end)} Z`;
        return <path key={i} d={d} fill={s.color} />;
      })}
    </svg>
  );
};

/** A dark circular magnifier lens at (x, y) radius r; children are drawn inside (clipped). */
export const Magnifier: React.FC<{ x: number; y: number; r: number; t: number; at?: number; out?: number; children: React.ReactNode; handle?: boolean }> = ({
  x,
  y,
  r,
  t,
  at = 0,
  out,
  children,
  handle = true,
}) => {
  const a = ramp(t, at, 0.6, easeOutQuart) * (out === undefined ? 1 : 1 - ramp(t, out, 0.3));
  if (a <= 0) return null;
  const s = 0.7 + 0.3 * a;
  return (
    <div style={{ position: "absolute", left: x - r, top: y - r, width: r * 2, height: r * 2, opacity: a, transform: `scale(${s})` }}>
      {handle ? <div style={{ position: "absolute", left: r * 1.62, top: r * 1.62, width: r * 0.75, height: 22, background: "#1A1A1A", border: "3px solid #fff", borderRadius: 11, transform: "rotate(45deg)", transformOrigin: "0 50%" }} /> : null}
      <div style={{ position: "absolute", inset: 0, borderRadius: "50%", overflow: "hidden", background: C.paperDeep, border: "6px solid #fff", boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>{children}</div>
    </div>
  );
};
