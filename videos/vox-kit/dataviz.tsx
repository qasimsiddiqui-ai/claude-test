// Real-data chart pieces (SVG/HTML), for series taken from a story's research
// file rather than sketched: a line/step chart with true axes and annotated
// points, vertical bars with reference lines, a ranked horizontal bar list that
// handles negatives, a single stacked bar, a donut, and the ESTIMATE tag.
// Estimates are drawn hatched (`hatch: true`) and should carry <EstimateTag>.
// Colours are passed in, so any one-accent palette works. Animated from `t` (s).

import React from "react";
import { C, FONT, easeInOutCubic, easeOutQuart, ramp } from "./tokens";
import { DrawPath } from "./LineArt";

const hatchId = (color: string) => `hatch-${color.replace(/[^a-zA-Z0-9]/g, "")}`;

/** <defs> with a diagonal hatch pattern in `color`; reference it as fill={`url(#${hatchId(color)})`}. */
export const HatchDefs: React.FC<{ color: string; bg?: string; gap?: number; width?: number }> = ({ color, bg = "none", gap = 14, width = 4 }) => (
  <defs>
    <pattern id={hatchId(color)} patternUnits="userSpaceOnUse" width={gap} height={gap} patternTransform="rotate(45)">
      {bg !== "none" ? <rect width={gap} height={gap} fill={bg} /> : null}
      <line x1={0} y1={0} x2={0} y2={gap} stroke={color} strokeWidth={width} />
    </pattern>
  </defs>
);
export const hatchFill = (color: string) => `url(#${hatchId(color)})`;

/** Boxed mono "ESTIMATE" (or any) tag. */
export const EstimateTag: React.FC<{ x: number; y: number; t: number; at?: number; out?: number; text?: string; color?: string; size?: number; align?: "left" | "center" | "right" }> = ({
  x,
  y,
  t,
  at = 0,
  out,
  text = "ESTIMATE",
  color = C.white,
  size = 24,
  align = "left",
}) => {
  const a = ramp(t, at, 0.35, easeOutQuart) * (out === undefined ? 1 : 1 - ramp(t, out, 0.3));
  if (a <= 0) return null;
  const tx = align === "center" ? "-50%" : align === "right" ? "-100%" : "0";
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(${tx}, -50%) scale(${0.9 + 0.1 * a})`,
        opacity: a,
        fontFamily: FONT.mono,
        fontWeight: 500,
        fontSize: size,
        letterSpacing: size * 0.14,
        color,
        border: `2px dashed ${color}`,
        padding: "5px 12px 4px",
        whiteSpace: "nowrap",
        background: "rgba(20,20,20,0.55)",
      }}
    >
      {text}
    </div>
  );
};

export type LineSeries = {
  points: [number, number][];
  color: string;
  width?: number;
  at: number;
  dur?: number;
  /** Draw as a staircase (horizontal then vertical). */
  step?: boolean;
  dashed?: boolean;
  /** Fill the area under the line (fades in after the stroke). */
  area?: string;
};

export type Scale = { sx: (v: number) => number; sy: (v: number) => number };

/**
 * A line (or step) chart on real axes. Coordinates are data values; the chart
 * occupies (x, y, w, h) in frame px. `overlay` draws extra SVG (brackets,
 * markers) with the same scales; `labels` draws HTML with them.
 */
export const DataLine: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  xDomain: [number, number];
  yDomain: [number, number];
  series: LineSeries[];
  t: number;
  axisAt?: number;
  yTicks?: number[];
  yFormat?: (v: number) => string;
  xTicks?: { v: number; label: string }[];
  /** Small unit caption above the y axis, e.g. "US$ per troy ounce". */
  yUnit?: string;
  overlay?: (s: Scale) => React.ReactNode;
  labels?: (s: Scale) => React.ReactNode;
  grid?: string;
  ink?: string;
}> = ({ x, y, w, h, xDomain, yDomain, series, t, axisAt = 0, yTicks = [], yFormat = (v) => v.toLocaleString("en-US"), xTicks = [], yUnit, overlay, labels, grid = "rgba(255,255,255,0.09)", ink = C.greyText }) => {
  const sx = (v: number) => ((v - xDomain[0]) / (xDomain[1] - xDomain[0])) * w;
  const sy = (v: number) => h - ((v - yDomain[0]) / (yDomain[1] - yDomain[0])) * h;
  const ax = ramp(t, axisAt, 0.6);
  const path = (s: LineSeries) =>
    s.points
      .map(([px, py], i) => {
        if (i === 0) return `M ${sx(px).toFixed(1)} ${sy(py).toFixed(1)}`;
        if (s.step) return `H ${sx(px).toFixed(1)} V ${sy(py).toFixed(1)}`;
        return `L ${sx(px).toFixed(1)} ${sy(py).toFixed(1)}`;
      })
      .join(" ");
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h }}>
      <svg width={w} height={h} style={{ position: "absolute", overflow: "visible" }}>
        {yTicks.map((v) => (
          <line key={v} x1={0} x2={w * ax} y1={sy(v)} y2={sy(v)} stroke={grid} strokeWidth={2} />
        ))}
        <line x1={0} x2={w * ax} y1={h} y2={h} stroke="rgba(255,255,255,0.45)" strokeWidth={3} />
        {series.map((s, i) => {
          const p = ramp(t, s.at + (s.dur ?? 1.6) * 0.6, 0.6);
          const pts = s.points;
          const areaD = s.area && pts.length > 1 ? `${path(s)} L ${sx(pts[pts.length - 1][0])} ${h} L ${sx(pts[0][0])} ${h} Z` : null;
          return (
            <g key={i}>
              {areaD ? <path d={areaD} fill={s.area} opacity={p} /> : null}
              <DrawPath d={path(s)} t={t} at={s.at} dur={s.dur ?? 1.6} stroke={s.color} width={s.width ?? 6} dash={s.dashed ? "12 10" : undefined} />
            </g>
          );
        })}
        {overlay ? overlay({ sx, sy }) : null}
      </svg>
      {yTicks.map((v) => (
        <div key={v} style={{ position: "absolute", left: -16, top: sy(v), transform: "translate(-100%, -50%)", fontFamily: FONT.grotesk, fontWeight: 600, fontSize: 26, color: ink, opacity: ax, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
          {yFormat(v)}
        </div>
      ))}
      {xTicks.map((tk) => (
        <div key={tk.label} style={{ position: "absolute", left: sx(tk.v), top: h + 16, transform: "translateX(-50%)", fontFamily: FONT.grotesk, fontWeight: 600, fontSize: 26, color: ink, opacity: ax, whiteSpace: "nowrap" }}>
          {tk.label}
        </div>
      ))}
      {yUnit ? <div style={{ position: "absolute", left: 0, top: -52, fontFamily: FONT.mono, fontSize: 22, letterSpacing: 2, color: ink, opacity: ax, whiteSpace: "nowrap" }}>{yUnit}</div> : null}
      {labels ? labels({ sx, sy }) : null}
    </div>
  );
};

/** A dot on a DataLine overlay that pops in at `at`. */
export const Dot: React.FC<{ cx: number; cy: number; t: number; at: number; r?: number; color: string; ring?: boolean }> = ({ cx, cy, t, at, r = 12, color, ring = true }) => {
  const a = ramp(t, at, 0.35, easeOutQuart);
  if (a <= 0) return null;
  return (
    <g opacity={a}>
      {ring ? <circle cx={cx} cy={cy} r={r * (1.2 + 0.8 * a)} fill="none" stroke={color} strokeWidth={3} opacity={0.5} /> : null}
      <circle cx={cx} cy={cy} r={r * a} fill={color} />
    </g>
  );
};

/** A two-line HTML annotation (value + mono sub) pinned at (x, y) in chart px. */
export const Annotation: React.FC<{ x: number; y: number; value: string; sub?: string; t: number; at: number; out?: number; color?: string; align?: "left" | "center" | "right"; size?: number; anchor?: "above" | "below" }> = ({
  x,
  y,
  value,
  sub,
  t,
  at,
  out,
  color = C.white,
  align = "center",
  size = 48,
  anchor = "above",
}) => {
  const a = ramp(t, at, 0.4, easeOutQuart) * (out === undefined ? 1 : 1 - ramp(t, out, 0.3));
  if (a <= 0) return null;
  const tx = align === "center" ? "-50%" : align === "right" ? "-100%" : "0";
  const ty = anchor === "above" ? "-100%" : "0";
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translate(${tx}, ${ty}) translateY(${(1 - a) * 12}px)`, opacity: a, textAlign: align, whiteSpace: "nowrap" }}>
      <div style={{ fontFamily: FONT.grotesk, fontWeight: 800, fontSize: size, color, letterSpacing: -1, lineHeight: 1.05, fontVariantNumeric: "tabular-nums" }}>{value}</div>
      {sub ? <div style={{ fontFamily: FONT.mono, fontWeight: 500, fontSize: 22, letterSpacing: 2, color: C.greyText, marginTop: 6 }}>{sub}</div> : null}
    </div>
  );
};

export type VBar = { label: string; value: number; at: number; color?: string; hatch?: boolean; outline?: boolean; valueLabel?: string; sub?: string };

/** Vertical bars growing from the baseline, value on top, label below; optional dashed reference lines. */
export const VBars: React.FC<{
  bars: VBar[];
  max: number;
  x: number;
  y: number;
  w: number;
  h: number;
  t: number;
  color?: string;
  refLines?: { value: number; label: string; at: number; color?: string }[];
  format?: (v: number) => string;
  gapRatio?: number;
  dim?: (i: number) => number; // 0..1 dim factor per bar
}> = ({ bars, max, x, y, w, h, t, color = C.gold, refLines = [], format = (v) => v.toLocaleString("en-US"), gapRatio = 0.32, dim }) => {
  const slot = w / bars.length;
  const bw = slot * (1 - gapRatio);
  const sy = (v: number) => h - (v / max) * h;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h }}>
      <svg width={w} height={h} style={{ position: "absolute", overflow: "visible" }}>
        {bars.map((b) => (b.hatch ? <HatchDefs key={b.label} color={b.color ?? color} /> : null))}
        <line x1={0} x2={w} y1={h} y2={h} stroke="rgba(255,255,255,0.45)" strokeWidth={3} />
        {bars.map((b, i) => {
          const k = ramp(t, b.at, 0.7, easeInOutCubic);
          if (k <= 0) return null;
          const c = b.color ?? color;
          const bh = (b.value / max) * h * k;
          const bx = i * slot + (slot - bw) / 2;
          const o = dim ? 1 - 0.6 * dim(i) : 1;
          return (
            <g key={b.label} opacity={o}>
              <rect x={bx} y={h - bh} width={bw} height={bh} fill={b.outline ? "none" : b.hatch ? hatchFill(c) : c} stroke={b.outline || b.hatch ? c : "none"} strokeWidth={b.outline || b.hatch ? 4 : 0} strokeDasharray={b.outline ? "12 8" : undefined} />
            </g>
          );
        })}
        {refLines.map((r) => {
          const k = ramp(t, r.at, 0.8, easeInOutCubic);
          return k > 0 ? <line key={r.label} x1={-10} x2={-10 + (w + 20) * k} y1={sy(r.value)} y2={sy(r.value)} stroke={r.color ?? C.white} strokeWidth={4} strokeDasharray="14 10" /> : null;
        })}
      </svg>
      {bars.map((b, i) => {
        const bx = i * slot + slot / 2;
        const k = ramp(t, b.at, 0.7, easeInOutCubic);
        const la = ramp(t, b.at, 0.3);
        const va = ramp(t, b.at + 0.45, 0.3);
        const o = dim ? 1 - 0.6 * dim(i) : 1;
        return (
          <React.Fragment key={b.label}>
            <div style={{ position: "absolute", left: bx, top: h + 14, transform: "translateX(-50%)", textAlign: "center", opacity: la * o, whiteSpace: "nowrap" }}>
              <div style={{ fontFamily: FONT.grotesk, fontWeight: 700, fontSize: 30, color: C.white }}>{b.label}</div>
              {b.sub ? <div style={{ fontFamily: FONT.mono, fontSize: 20, letterSpacing: 1.5, color: C.greyText, marginTop: 2 }}>{b.sub}</div> : null}
            </div>
            <div style={{ position: "absolute", left: bx, top: sy(b.value * k) - 10, transform: "translate(-50%, -100%)", opacity: va * o, fontFamily: FONT.grotesk, fontWeight: 700, fontSize: 32, color: C.white, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
              {b.valueLabel ?? format(b.value)}
            </div>
          </React.Fragment>
        );
      })}
      {refLines.map((r) => {
        const a = ramp(t, r.at + 0.5, 0.4, easeOutQuart);
        return a > 0 ? (
          <div key={r.label} style={{ position: "absolute", right: 0, top: sy(r.value) - 14, transform: "translateY(-100%)", opacity: a, fontFamily: FONT.mono, fontWeight: 500, fontSize: 22, letterSpacing: 1.5, color: r.color ?? C.white, background: "rgba(30,30,30,0.8)", padding: "3px 8px", whiteSpace: "nowrap" }}>
            {r.label}
          </div>
        ) : null;
      })}
    </div>
  );
};

export type RankRow = { label: string; value: number; at: number; color?: string; hatch?: boolean; valueLabel?: string; dim?: boolean };

/** Ranked horizontal bars around a zero line (negatives grow left). */
export const RankBars: React.FC<{
  rows: RankRow[];
  min: number;
  max: number;
  x: number;
  y: number;
  w: number;
  rowH?: number;
  labelW?: number;
  t: number;
  color?: string;
  negColor?: string;
  format?: (v: number) => string;
  size?: number;
}> = ({ rows, min, max, x, y, w, rowH = 76, labelW = 260, t, color = C.gold, negColor = "#9A9A9A", format = (v) => `${v > 0 ? "+" : ""}${v.toLocaleString("en-US")}`, size = 34 }) => {
  const plotW = w - labelW - 120;
  const sx = (v: number) => labelW + ((v - min) / (max - min)) * plotW;
  const zero = sx(0);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: rows.length * rowH }}>
      <svg width={w} height={rows.length * rowH} style={{ position: "absolute", overflow: "visible" }}>
        {rows.map((r) => (r.hatch ? <HatchDefs key={r.label} color={r.color ?? color} /> : null))}
        <line x1={zero} x2={zero} y1={-8} y2={rows.length * rowH + 8} stroke="rgba(255,255,255,0.5)" strokeWidth={3} />
        {rows.map((r, i) => {
          const k = ramp(t, r.at, 0.6, easeInOutCubic);
          if (k <= 0) return null;
          const c = r.color ?? (r.value < 0 ? negColor : color);
          const x1 = sx(Math.min(0, r.value * k));
          const x2 = sx(Math.max(0, r.value * k));
          return (
            <rect key={r.label} x={x1} y={i * rowH + rowH * 0.2} width={Math.max(0, x2 - x1)} height={rowH * 0.6} fill={r.hatch ? hatchFill(c) : c} stroke={r.hatch ? c : "none"} strokeWidth={r.hatch ? 3 : 0} opacity={r.dim ? 0.45 : 1} />
          );
        })}
      </svg>
      {rows.map((r, i) => {
        const a = ramp(t, r.at, 0.3);
        const va = ramp(t, r.at + 0.4, 0.3);
        const vx = r.value < 0 ? sx(r.value) - 12 : sx(r.value) + 12;
        return (
          <React.Fragment key={r.label}>
            <div style={{ position: "absolute", left: 0, top: i * rowH + rowH / 2, transform: "translateY(-50%)", opacity: a * (r.dim ? 0.6 : 1), fontFamily: FONT.grotesk, fontWeight: 700, fontSize: size, color: C.white, whiteSpace: "nowrap" }}>{r.label}</div>
            <div
              style={{
                position: "absolute",
                left: vx,
                top: i * rowH + rowH / 2,
                transform: `translate(${r.value < 0 ? "-100%" : "0"}, -50%)`,
                opacity: va,
                fontFamily: FONT.grotesk,
                fontWeight: 700,
                fontSize: size - 4,
                color: C.body,
                whiteSpace: "nowrap",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {r.valueLabel ?? format(r.value)}
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};

/** One horizontal stacked bar: segments grow left to right in turn; labels under each segment. */
export const StackedBar: React.FC<{
  segments: { value: number; color: string; hatch?: boolean; label: string; sub?: string; at: number }[];
  total: number;
  x: number;
  y: number;
  w: number;
  h?: number;
  t: number;
}> = ({ segments, total, x, y, w, h = 90, t }) => {
  let acc = 0;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h }}>
      <svg width={w} height={h} style={{ position: "absolute", overflow: "visible" }}>
        {segments.map((s) => (s.hatch ? <HatchDefs key={s.label} color={s.color} /> : null))}
        {segments.map((s) => {
          const x0 = (acc / total) * w;
          acc += s.value;
          const k = ramp(t, s.at, 0.7, easeInOutCubic);
          const sw = (s.value / total) * w * k;
          return k > 0 ? <rect key={s.label} x={x0} y={0} width={sw} height={h} fill={s.hatch ? hatchFill(s.color) : s.color} stroke={s.hatch ? s.color : "none"} strokeWidth={s.hatch ? 4 : 0} /> : null;
        })}
      </svg>
      {(() => {
        let a2 = 0;
        return segments.map((s) => {
          const x0 = (a2 / total) * w;
          a2 += s.value;
          const a = ramp(t, s.at + 0.4, 0.35, easeOutQuart);
          return (
            <div key={s.label} style={{ position: "absolute", left: x0, top: h + 16, opacity: a, whiteSpace: "nowrap" }}>
              <div style={{ fontFamily: FONT.grotesk, fontWeight: 800, fontSize: 44, color: s.hatch ? s.color : C.white, letterSpacing: -0.5 }}>{s.label}</div>
              {s.sub ? <div style={{ fontFamily: FONT.mono, fontSize: 22, letterSpacing: 2, color: C.greyText, marginTop: 4 }}>{s.sub}</div> : null}
            </div>
          );
        });
      })()}
    </div>
  );
};

/** Flat donut: `share` (0..1) of the ring in `color` sweeps on; centre label. */
export const Donut: React.FC<{ share: number; cx: number; cy: number; r: number; thick?: number; color: string; rest?: string; t: number; at: number; label?: string; sub?: string; out?: number }> = ({
  share,
  cx,
  cy,
  r,
  thick = 34,
  color,
  rest = "#4A4A4A",
  t,
  at,
  label,
  sub,
  out,
}) => {
  const a = ramp(t, at, 0.3) * (out === undefined ? 1 : 1 - ramp(t, out, 0.3));
  if (a <= 0) return null;
  const restK = ramp(t, at, 0.5, easeInOutCubic);
  const k = ramp(t, at + 0.35, 0.9, easeInOutCubic);
  const circ = 2 * Math.PI * r;
  return (
    <div style={{ position: "absolute", left: cx - r - thick, top: cy - r - thick, width: 2 * (r + thick), height: 2 * (r + thick), opacity: a }}>
      <svg width={2 * (r + thick)} height={2 * (r + thick)} style={{ position: "absolute" }}>
        <g transform={`translate(${r + thick} ${r + thick}) rotate(-90)`}>
          <circle r={r} fill="none" stroke={rest} strokeWidth={thick} strokeDasharray={`${circ * restK} ${circ}`} />
          <circle r={r} fill="none" stroke={color} strokeWidth={thick + 2} strokeDasharray={`${circ * share * k} ${circ}`} />
        </g>
      </svg>
      {label ? (
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <div style={{ fontFamily: FONT.grotesk, fontWeight: 800, fontSize: r * 0.55, color: C.white, letterSpacing: -1, lineHeight: 1 }}>{label}</div>
          {sub ? <div style={{ fontFamily: FONT.mono, fontSize: 20, letterSpacing: 1.5, color: C.greyText, marginTop: 8, textAlign: "center", maxWidth: r * 1.5 }}>{sub}</div> : null}
        </div>
      ) : null}
    </div>
  );
};
