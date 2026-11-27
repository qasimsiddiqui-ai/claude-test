import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import { BODY, DISPLAY, FONTS } from "../../../shared/fonts";
import { Motif } from "../graphics";
import { beatFrame, type TimedLine } from "../../../shared/timeline";
import type { Content, IntroScene, Side, SideKey } from "../types";

const Card: React.FC<{ side: Side; k: SideKey; at: number; top: number }> = ({ side, k, at, top }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = pop(frame, fps, at, 15);
  const dir = k === "a" ? -1 : 1;
  const f = FONTS[side.font];
  // Size the full title so its longest word fits the text column.
  const words = side.name.toUpperCase().split(/\s+/);
  const longest = Math.max(...words.map((w) => w.length));
  const nameSize = Math.min(58, Math.floor(540 / (longest * (f.charWidth + 0.02))));
  const year = side.year ?? 0;
  const shownYear = Math.round(interpolate(frame, [at, at + 22], [year - 25, year], clamp));
  return (
    <div
      style={{
        position: "absolute",
        left: 60,
        right: 60,
        top,
        height: 430,
        borderRadius: 34,
        overflow: "hidden",
        background: `linear-gradient(${k === "a" ? 120 : 240}deg, ${side.colors.deep} 30%, ${side.colors.primary}88 130%)`,
        border: `3px solid ${side.colors.primary}`,
        opacity: interpolate(p, [0, 0.4], [0, 1], clamp),
        translate: `${interpolate(p, [0, 1], [dir * 700, 0])}px 0px`,
        rotate: `${interpolate(p, [0, 1], [dir * -6, 0])}deg`,
      }}
    >
      <Motif
        kind={side.motif}
        side={side}
        progress={ramp(frame, at + 4, 26)}
        t={frame}
        size={460}
        style={{ position: "absolute", right: -90, top: -10, opacity: 0.7 }}
      />
      <div style={{ position: "absolute", left: 48, top: 40, width: 560 }}>
        <div
          style={{
            fontFamily: f.family,
            fontWeight: f.weight,
            fontSize: nameSize,
            lineHeight: 1.05,
            color: side.colors.secondary,
            letterSpacing: "0.02em",
          }}
        >
          {side.name.toUpperCase()}
        </div>
      </div>
      <div style={{ position: "absolute", left: 48, bottom: 40, display: "flex", alignItems: "flex-end", gap: 28 }}>
        <div style={{ fontFamily: DISPLAY, fontSize: 132, lineHeight: 0.9, color: "#fff" }}>{year ? shownYear : ""}</div>
        <div
          style={{
            fontFamily: BODY,
            fontWeight: 800,
            fontSize: 34,
            letterSpacing: "0.14em",
            color: side.colors.secondary,
            paddingBottom: 8,
            opacity: ramp(frame, at + 10, 12),
          }}
        >
          {side.studio?.toUpperCase()}
        </div>
      </div>
    </div>
  );
};

export const Intro: React.FC<{ content: Content; scene: IntroScene; lines: TimedLine[] }> = ({ content, lines }) => {
  // One line: the second card lands halfway through it. Two lines: one card each.
  const aAt = beatFrame(lines, "a", 0);
  const bAt = lines.length > 1 ? beatFrame(lines, "b", 1) : Math.round((lines[0].start + lines[0].end) / 2);
  return (
    <AbsoluteFill>
      <Card side={content.meta.sides.a} k="a" at={aAt} top={350} />
      <Card side={content.meta.sides.b} k="b" at={bAt} top={810} />
    </AbsoluteFill>
  );
};
