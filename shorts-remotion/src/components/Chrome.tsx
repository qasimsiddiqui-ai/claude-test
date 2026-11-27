import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, easeInOut, pop, ramp } from "../anim";
import { BODY, DISPLAY } from "../fonts";
import type { Timeline } from "../timeline";
import type { Content, SideKey } from "../types";

// Layout zones for a 1080x1920 frame. Text stays out of the top 10% and the
// bottom 15% where platform UI sits.
export const SAFE_TOP = 200;
export const SUB_BOTTOM = 1920 - 330; // subtitle block sits on this line
export const STAGE_BOTTOM = 1250; // motion graphics stay above the subtitles

// Slow-moving backdrop: two colour fields (one per side) and drifting stripes.
export const Background: React.FC<{ content: Content; timeline: Timeline }> = ({ content, timeline }) => {
  const frame = useCurrentFrame();
  const { a, b } = content.sides;
  // Lean toward whoever won the most recent point.
  let lean = 0;
  for (const p of timeline.points) {
    const k = ramp(frame, p.frame, 20, easeInOut);
    lean = lean + ((p.winner === "a" ? -1 : 1) * 0.6 - lean) * k;
  }
  const ax = 20 + lean * 15;
  const bx = 80 + lean * 15;
  return (
    <AbsoluteFill style={{ backgroundColor: content.meta.background, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(70% 45% at ${ax}% 18%, ${a.colors.primary}55, transparent 70%), radial-gradient(70% 45% at ${bx}% 82%, ${b.colors.primary}48, transparent 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          opacity: 0.07,
          backgroundImage: `repeating-linear-gradient(-28deg, #ffffff 0px, #ffffff 2px, transparent 2px, transparent 46px)`,
          backgroundPosition: `${(frame * 0.8) % 400}px 0px`,
        }}
      />
      <AbsoluteFill
        style={{ background: "radial-gradient(120% 80% at 50% 50%, transparent 55%, rgba(0,0,0,0.55) 100%)" }}
      />
    </AbsoluteFill>
  );
};

// Running score, shown during the intro and the rounds.
export const Scoreboard: React.FC<{ content: Content; timeline: Timeline }> = ({ content, timeline }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const show = timeline.scenes.filter((s) => s.scene.type === "intro" || s.scene.type === "round");
  if (show.length === 0) return null;
  const from = show[0].from;
  const to = show[show.length - 1].from + show[show.length - 1].duration;
  if (frame < from - 10 || frame > to + 10) return null;
  const enter = pop(frame, fps, from + 4, 16);
  const exit = ramp(frame, to - 8, 10);
  const score = (k: SideKey) => timeline.points.filter((p) => p.winner === k && frame >= p.frame).length;
  const lastBump = (k: SideKey) => {
    const hit = timeline.points.filter((p) => p.winner === k && frame >= p.frame).pop();
    return hit ? pop(frame, fps, hit.frame, 8) : 1;
  };
  const cell = (k: SideKey) => {
    const s = content.sides[k];
    const bump = lastBump(k);
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 18, flexDirection: k === "a" ? "row" : "row-reverse" }}>
        <div
          style={{
            background: s.colors.primary,
            color: s.colors.deep,
            fontFamily: BODY,
            fontWeight: 900,
            fontSize: 34,
            letterSpacing: "0.06em",
            padding: "8px 18px",
            borderRadius: 10,
          }}
        >
          {s.tag}
        </div>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 84,
            lineHeight: 1,
            color: "#fff",
            width: 70,
            textAlign: "center",
            scale: String(interpolate(bump, [0, 1], [1.6, 1])),
          }}
        >
          {score(k)}
        </div>
      </div>
    );
  };
  return (
    <div
      style={{
        position: "absolute",
        top: SAFE_TOP + 10,
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
        opacity: enter * (1 - exit),
        translate: `0px ${interpolate(enter, [0, 1], [-60, 0])}px`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 26,
          padding: "14px 30px",
          borderRadius: 22,
          background: "rgba(10,9,8,0.72)",
          border: "2px solid rgba(255,255,255,0.12)",
        }}
      >
        {cell("a")}
        <div style={{ width: 4, height: 60, background: "rgba(255,255,255,0.25)", borderRadius: 2 }} />
        {cell("b")}
      </div>
    </div>
  );
};

// Diagonal two-colour sweep across each scene cut.
export const Wipes: React.FC<{ content: Content; timeline: Timeline }> = ({ content, timeline }) => {
  const frame = useCurrentFrame();
  const { a, b } = content.sides;
  const cuts = timeline.scenes.slice(1).map((s) => s.from);
  const cut = cuts.find((c) => frame >= c - 8 && frame <= c + 8);
  if (cut === undefined) return null;
  const p = interpolate(frame, [cut - 8, cut + 8], [0, 1], { ...clamp, easing: easeInOut });
  // Bands travel from left (-150%) to right (+150%), covering the frame at the cut.
  const band = (color: string, delay: number) => {
    const x = interpolate(p, [0, 1], [-170 + delay, 170 + delay]);
    return (
      <AbsoluteFill style={{ translate: `${x}% 0px` }}>
        <div
          style={{
            position: "absolute",
            top: -400,
            bottom: -400,
            left: "-40%",
            right: "-40%",
            background: color,
            rotate: "14deg",
          }}
        />
      </AbsoluteFill>
    );
  };
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {band(a.colors.primary, 0)}
      {band(b.colors.primary, -26)}
    </AbsoluteFill>
  );
};

// Burned-in subtitles: one page per script line, active word highlighted.
export const Subtitles: React.FC<{ content: Content; timeline: Timeline }> = ({ content, timeline }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ms = (frame / fps) * 1000;
  let page: { start: number; end: number; words: (typeof timeline.scenes)[number]["lines"][number]["words"] } | null = null;
  for (const s of timeline.scenes) {
    for (const l of s.lines) {
      const start = s.from + l.start;
      // Keep the line up through its trailing pause so pages never flash off.
      const end = s.from + l.end + Math.round(content.meta.linePauseSeconds * fps);
      if (frame >= start && frame < end) page = { start, end, words: l.words };
    }
  }
  if (!page) return null;
  const enter = pop(frame, fps, page.start, 15, 0.5);
  const hl = content.meta.subtitleHighlight;
  return (
    <div
      style={{
        position: "absolute",
        left: 70,
        right: 70,
        top: 0,
        height: SUB_BOTTOM,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          maxWidth: 940,
          padding: "18px 30px 22px",
          borderRadius: 26,
          background: "rgba(8,7,6,0.78)",
          textAlign: "center",
          fontFamily: BODY,
          fontWeight: 800,
          fontSize: 64,
          lineHeight: 1.18,
          color: "#fff",
          opacity: enter,
          translate: `0px ${interpolate(enter, [0, 1], [26, 0])}px`,
          scale: String(interpolate(enter, [0, 1], [0.94, 1])),
        }}
      >
        {page.words.map((w, i) => {
          const active = ms >= w.startMs && ms < w.endMs;
          const said = ms >= w.startMs;
          return (
            <span key={i} style={{ color: active ? hl : said ? "#ffffff" : "rgba(255,255,255,0.62)", whiteSpace: "pre-wrap" }}>
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};
