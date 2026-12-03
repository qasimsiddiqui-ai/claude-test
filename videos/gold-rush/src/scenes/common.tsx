// Shared pieces for the gold scenes: props, backdrop, the world map geometry
// and country ids, the stack layouts, pinned labels and two line-art icons.

import React from "react";
import { Paper } from "../../../vox-kit/Paper";
import { makeWorldGeom } from "../../../vox-kit/three/WorldMap3D";
import { project, type Rig, type Vec3 } from "../../../vox-kit/three/Stage";
import type { StackLayout } from "../../../vox-kit/three/GoldBars3D";
import { C, FONT, easeOutQuart, ramp } from "../../../vox-kit/tokens";

export type SceneProps = { time: number; s0: number; s1: number };

export const Backdrop: React.FC<{ layout?: number; t: number; children?: React.ReactNode }> = ({ layout = 0, t, children }) => (
  <Paper mode="dark" layout={layout} t={t}>
    {children}
  </Paper>
);

/** One projection for both map scenes: Europe to China. */
export const WGEOM = makeWorldGeom(55, 47, 0.1);
export const MAP_BBOX: [number, number, number, number] = [-30, 0, 165, 82];

export const ID = {
  RU: "643",
  PL: "616",
  CZ: "203",
  KZ: "398",
  UZ: "860",
  CN: "156",
  UA: "804",
} as const;
/** Where the money is held: shown as "the West" (Western Europe; the US is off-map). */
export const WEST = ["250", "276", "826", "056", "528", "380", "724", "040", "756", "442", "208", "620", "372"];

export const BASE_FILL = "#3B3B3B";
export const BASE_H = 0.035;

/** 12 bars a layer, 3 wide and 4 deep: a compact, tall stack for a vertical frame. */
export const STACK: StackLayout = { cols: 3, rows: 4, gap: 0.07 };

export const mixHex = (a: string, b: string, k: number) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const kk = Math.max(0, Math.min(1, k));
  return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * kk).toString(16).padStart(2, "0")).join("");
};

/** A serif name + optional mono value in a dark tab with a gold edge, pinned above a 3D point. */
export const PinLabel: React.FC<{
  rig: Rig;
  at3: Vec3;
  name: string;
  sub?: string;
  t: number;
  at: number;
  out?: number;
  dx?: number;
  dy?: number;
  align?: "left" | "center" | "right";
  accent?: string;
  size?: number;
}> = ({ rig, at3, name, sub, t, at, out, dx = 0, dy = -40, align = "center", accent = C.gold, size = 42 }) => {
  const p = project(rig, at3);
  const a = ramp(t, at, 0.4, easeOutQuart) * (out === undefined ? 1 : 1 - ramp(t, out, 0.3));
  if (a <= 0 || p.behind) return null;
  const tx = align === "center" ? "-50%" : align === "right" ? "-100%" : "0";
  return (
    <div style={{ position: "absolute", left: p.x + dx, top: p.y + dy, transform: `translate(${tx}, calc(-100% + ${(1 - a) * 12}px))`, opacity: a, whiteSpace: "nowrap" }}>
      <div style={{ display: "inline-block", background: "rgba(26,26,26,0.82)", padding: "6px 14px 8px", borderLeft: `5px solid ${accent}` }}>
        <div style={{ fontFamily: FONT.serif, fontWeight: 600, fontSize: size, color: C.white, lineHeight: 1.1 }}>{name}</div>
        {sub ? <div style={{ fontFamily: FONT.mono, fontWeight: 500, fontSize: 22, letterSpacing: 2, color: accent, marginTop: 3 }}>{sub}</div> : null}
      </div>
    </div>
  );
};

/** Line-art padlock: shackle drops shut at `lockAt`; `struck` draws a slash through it. */
export const Padlock: React.FC<{ x: number; y: number; s?: number; t: number; at: number; lockAt?: number; color?: string; struck?: number; out?: number }> = ({
  x,
  y,
  s = 1,
  t,
  at,
  lockAt,
  color = C.white,
  struck = 0,
  out,
}) => {
  const a = ramp(t, at, 0.4, easeOutQuart) * (out === undefined ? 1 : 1 - ramp(t, out, 0.3));
  if (a <= 0) return null;
  const shut = lockAt === undefined ? 1 : ramp(t, lockAt, 0.25, easeOutQuart);
  const lift = (1 - shut) * 34;
  return (
    <svg width={180 * s} height={220 * s} viewBox="-90 -120 180 220" style={{ position: "absolute", left: x - 90 * s, top: y - 120 * s, opacity: a, overflow: "visible" }}>
      <path d={`M -42 ${-10 - lift} L -42 ${-50 - lift} A 42 42 0 0 1 42 ${-50 - lift} L 42 ${-10 - lift * (shut < 1 ? 1.8 : 1)}`} fill="none" stroke={color} strokeWidth={12} strokeLinecap="round" />
      <rect x={-66} y={-14} width={132} height={104} rx={12} fill="rgba(30,30,30,0.9)" stroke={color} strokeWidth={8} />
      <circle cx={0} cy={28} r={11} fill={color} />
      <rect x={-4} y={30} width={8} height={26} fill={color} />
      {struck > 0 ? <line x1={-86} y1={86} x2={-86 + 172 * struck} y2={86 - 196 * struck} stroke={C.gold} strokeWidth={12} strokeLinecap="round" /> : null}
    </svg>
  );
};

/** Line-art stack of documents (bonds, deposits): three offset sheets with text rules. */
export const DocStack: React.FC<{ x: number; y: number; s?: number; t: number; at: number; color?: string; out?: number }> = ({ x, y, s = 1, t, at, color = "#BDBDBD", out }) => {
  const a = ramp(t, at, 0.45, easeOutQuart) * (out === undefined ? 1 : 1 - ramp(t, out, 0.3));
  if (a <= 0) return null;
  const sheet = (dx: number, dy: number, k: number) => (
    <g key={k} transform={`translate(${dx} ${dy})`}>
      <rect x={-110} y={-140} width={220} height={280} fill="#2F2F2F" stroke={color} strokeWidth={5} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <line key={i} x1={-80} x2={i === 0 ? 20 : 80 - (i % 2) * 30} y1={-100 + i * 36} y2={-100 + i * 36} stroke={color} strokeWidth={i === 0 ? 9 : 5} opacity={i === 0 ? 1 : 0.7} />
      ))}
      <text x={-80} y={118} fill={color} fontFamily="IBM Plex Mono, monospace" fontSize={26} letterSpacing={3}>
        {k === 2 ? "RESERVES" : ""}
      </text>
    </g>
  );
  return (
    <svg width={400 * s} height={400 * s} viewBox="-200 -200 400 400" style={{ position: "absolute", left: x - 200 * s, top: y - 200 * s, opacity: a, transform: `translateY(${(1 - a) * 20}px)` }}>
      {sheet(-40, -24, 0)}
      {sheet(-20, -12, 1)}
      {sheet(0, 0, 2)}
    </svg>
  );
};

/** Scene-wide fade so cuts never land on an empty frame: content is up at s0 already. */
export const pre = (s0: number) => s0 - 0.45;
