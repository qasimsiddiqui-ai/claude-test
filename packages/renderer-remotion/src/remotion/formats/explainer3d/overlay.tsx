// HTML layer of the explainer3d format, drawn over the 3D canvas: extruded
// display type, scene titles, captions, fact chips and 3D-anchored labels.
// Type stays HTML (crisp at any size, real fonts, no font files to ship).

import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../shared/anim";
import { bodyStyle, displayStyle, fitDisplay, Kicker, panelStyle, Rich, SIDE, STAGE_TOP } from "../news/ui";
import type { E3Theme } from "./types";

/**
 * Solid extrusion for display type: `depth` stacked text shadows stepping
 * down-right, shading from the accent-tinted edge to the deep colour, then a
 * soft drop shadow. Reads as thick 3D letters lit from the upper left.
 */
const extrusion = (t: E3Theme, depth: number, step = 1) => {
  const layers = Array.from({ length: depth }, (_, i) => {
    const k = i / Math.max(1, depth - 1);
    return `${((i + 1) * step * 0.55).toFixed(2)}px ${((i + 1) * step).toFixed(2)}px 0 color-mix(in srgb, ${t.accent} ${Math.round(55 - 45 * k)}%, ${t.bg})`;
  });
  return [...layers, `${(depth * step * 0.55 + 6).toFixed(1)}px ${(depth * step + 16).toFixed(1)}px 30px rgba(0,0,0,0.6)`].join(", ");
};

/**
 * Big title lines that tip up from the floor into place (rotateX in
 * perspective) one after another, with a thick extrusion.
 */
const ExtrudedTitle: React.FC<{ text: string; t: E3Theme; width?: number; max: number; delay?: number; depth?: number; align?: "left" | "center" }> = ({
  text,
  t,
  width = 940,
  max,
  delay = 0,
  depth = 14,
  align = "left",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div style={{ perspective: 1400, perspectiveOrigin: "50% 100%", textAlign: align }}>
      {text.split("\n").map((ln, i) => {
        const size = fitDisplay(ln, width, max);
        const p = pop(frame, fps, delay + i * 4, 15, 0.8);
        return (
          <div
            key={i}
            style={{
              ...displayStyle(size),
              lineHeight: 1.0,
              transformOrigin: "50% 100%",
              transform: `rotateX(${interpolate(p, [0, 1], [-82, 0])}deg) translateZ(${interpolate(p, [0, 1], [-120, 0])}px)`,
              opacity: interpolate(p, [0, 0.25], [0, 1], clamp),
              textShadow: extrusion(t, Math.round(depth * (size / max)) + 2, Math.max(0.8, size / 160)),
            }}
          >
            <Rich text={ln} color={t.accent} />
          </div>
        );
      })}
    </div>
  );
};

const TITLE_MAX = 124;
const KICKER_H = 70;
const CAPTION_BOTTOM = 1430;

/** Frame row just under a title of `max`-px display type starting at the top of the stage (with a kicker above it). */
export const titleBottom = (text: string, max: number, kicker?: string) =>
  STAGE_TOP + 20 + (kicker ? KICKER_H : 0) + text.split("\n").reduce((h, ln) => h + fitDisplay(ln, 940, max), 0);

/** Frame row just under a SceneTitle (and its small label). */
export const sceneTitleBottom = (text: string, sub?: string) => titleBottom(text, TITLE_MAX) + (sub ? 56 : 0);

/** Frame row where a CaptionBlock's content starts (it is bottom-aligned at the bottom of the stage band). */
export const captionTop = (caption?: string, facts?: unknown[]) =>
  CAPTION_BOTTOM - (caption ? Math.ceil(caption.length / 46) * 50 : 0) - (facts?.length ? 96 + (caption ? 20 : 0) : 0);

/** The hook's and the outro's big title: a kicker, then huge extruded lines. `delay` in frames (may be negative: already moving on frame 0). */
export const BigTitle: React.FC<{ text: string; t: E3Theme; max: number; kicker?: string; kickerColor?: string; depth: number; delay: number }> = ({
  text,
  t,
  max,
  kicker,
  kickerColor,
  depth,
  delay,
}) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", top: STAGE_TOP + 20, left: SIDE, right: SIDE }}>
      {kicker ? <Kicker text={kicker} progress={ramp(frame, delay - 2, 14)} color={kickerColor} /> : null}
      <div style={{ marginTop: 22 }}>
        <ExtrudedTitle text={text} t={t} max={max} depth={depth} delay={delay} />
      </div>
    </div>
  );
};

/** Scene title at the top of the stage, with an optional small label under it. */
export const SceneTitle: React.FC<{ text: string; t: E3Theme; sub?: string }> = ({ text, t, sub }) => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", top: STAGE_TOP + 20, left: SIDE, right: SIDE }}>
      <ExtrudedTitle text={text} t={t} max={TITLE_MAX} depth={9} />
      {sub ? (
        <div style={{ ...bodyStyle(28, 800), marginTop: 14, letterSpacing: "0.18em", textTransform: "uppercase", color: t.accent, opacity: ramp(frame, 8, 10) }}>{sub}</div>
      ) : null}
    </div>
  );
};

/** Caption and fact chips under the 3D object; the chips come first, the caption on its beat. */
export const CaptionBlock: React.FC<{ t: E3Theme; caption?: string; facts?: { label: string; value: string }[]; at: number; top: number }> = ({
  t,
  caption,
  facts = [],
  at,
  top,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const c = ramp(frame, at, 12);
  return (
    <div style={{ position: "absolute", left: SIDE, right: SIDE, top, height: CAPTION_BOTTOM - top, display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 20 }}>
      {caption ? (
        <div style={{ ...bodyStyle(40, 700), lineHeight: 1.22, opacity: c, translate: `0px ${interpolate(c, [0, 1], [24, 0])}px`, textShadow: "0 6px 20px rgba(0,0,0,0.6)" }}>{caption}</div>
      ) : null}
      {facts.length ? (
        <div style={{ display: "flex", gap: 16 }}>
          {facts.map((f, i) => {
            const p = pop(frame, fps, at + 4 + i * 4, 15);
            return (
              <div
                key={i}
                style={{
                  ...panelStyle(t),
                  borderRadius: 22,
                  flex: 1,
                  padding: "14px 20px",
                  opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                  translate: `0px ${interpolate(p, [0, 1], [30, 0])}px`,
                }}
              >
                <div style={{ ...bodyStyle(20, 800), letterSpacing: "0.14em", color: t.accent, textTransform: "uppercase" }}>{f.label}</div>
                <div style={{ ...bodyStyle(32, 800), marginTop: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{f.value}</div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

/** The CSS backdrop behind the transparent 3D canvas: a lit void with a horizon glow. */
export const Void: React.FC<{ t: E3Theme; glowY?: number; glow?: string }> = ({ t, glowY = 62, glow }) => (
  <div
    style={{
      position: "absolute",
      inset: 0,
      background: [
        `radial-gradient(70% 34% at 50% ${glowY}%, ${glow ?? t.accent}2e 0%, transparent 70%)`,
        `radial-gradient(120% 60% at 50% 0%, ${t.deep} 0%, transparent 70%)`,
        `linear-gradient(180deg, ${t.bg} 0%, color-mix(in srgb, ${t.deep} 45%, ${t.bg}) 55%, ${t.bg} 100%)`,
      ].join(", "),
    }}
  />
);
