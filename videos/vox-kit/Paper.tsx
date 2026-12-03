// The "paper" background: flat charcoal or off-white with huge, low-contrast
// layered shapes (bands, a quarter circle, a wedge) that drift slowly and
// rearrange between scenes, plus a faint grain. Pure CSS/SVG; cheap to render.

import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { C } from "./tokens";

export type PaperMode = "dark" | "light";

type Layout = { bandY: number; bandH: number; lowY: number; circleX: number; circleY: number; circleR: number; wedge: number };

/** A handful of arrangements; pick a different one per scene so the paper "re-arranges". */
export const PAPER_LAYOUTS: Layout[] = [
  { bandY: 0.34, bandH: 0.22, lowY: 0.7, circleX: -0.15, circleY: 0.92, circleR: 0.62, wedge: 0.18 },
  { bandY: 0.46, bandH: 0.18, lowY: 0.76, circleX: 1.1, circleY: 0.08, circleR: 0.5, wedge: -0.12 },
  { bandY: 0.26, bandH: 0.3, lowY: 0.64, circleX: 1.05, circleY: 0.95, circleR: 0.7, wedge: 0.25 },
  { bandY: 0.52, bandH: 0.14, lowY: 0.8, circleX: -0.2, circleY: 0.12, circleR: 0.55, wedge: -0.2 },
];

let grainUrl: string | null = null;
const grain = () => {
  if (grainUrl || typeof document === "undefined") return grainUrl;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(256, 256);
  let s = 987654321;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const v = s >>> 24;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  grainUrl = c.toDataURL();
  return grainUrl;
};

export const Paper: React.FC<{
  mode?: PaperMode;
  /** Index into PAPER_LAYOUTS. */
  layout?: number;
  /** Seconds since the scene started (drives the slow drift). */
  t: number;
  width?: number;
  height?: number;
  children?: React.ReactNode;
}> = ({ mode = "dark", layout = 0, t, width = 1080, height = 1920, children }) => {
  const L = PAPER_LAYOUTS[((layout % PAPER_LAYOUTS.length) + PAPER_LAYOUTS.length) % PAPER_LAYOUTS.length];
  const dark = mode === "dark";
  const base = dark ? C.paper : C.light;
  const hi = dark ? "rgba(255,255,255,0.035)" : "rgba(255,255,255,0.75)";
  const lo = dark ? "rgba(0,0,0,0.16)" : "rgba(0,0,0,0.035)";
  const drift = t * 3.2; // px per second
  const grainSrc = useMemo(grain, []);
  const cx = L.circleX * width + Math.sin(t * 0.1) * 12;
  const cy = L.circleY * height - drift * 0.6;
  const r = L.circleR * width;
  return (
    <AbsoluteFill style={{ backgroundColor: base, overflow: "hidden" }}>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        {/* light band across the middle third */}
        <rect x={-40} y={L.bandY * height - drift * 0.5} width={width + 80} height={L.bandH * height} fill={hi} />
        {/* darker band below */}
        <rect x={-40} y={L.lowY * height + drift * 0.3} width={width + 80} height={height} fill={lo} />
        {/* huge circle bleeding off an edge */}
        <circle cx={cx} cy={cy} r={r} fill={dark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.028)"} />
        {/* diagonal wedge from the top */}
        <polygon
          points={`${width * (0.55 + L.wedge) + drift},0 ${width + 40},0 ${width + 40},${height * 0.42}`}
          fill={dark ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.6)"}
        />
      </svg>
      {grainSrc ? (
        <AbsoluteFill style={{ backgroundImage: `url(${grainSrc})`, opacity: dark ? 0.022 : 0.016, mixBlendMode: dark ? "screen" : "multiply" }} />
      ) : null}
      {children}
    </AbsoluteFill>
  );
};
