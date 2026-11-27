import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import { BODY, DISPLAY, fitSize } from "../../../shared/fonts";
import { CommentBubble } from "../graphics";
import { plainText } from "@studio/video-spec";
import { lineText, type TimedLine } from "../../../shared/timeline";
import type { Content, CtaScene, RoundScene } from "../types";

export const Cta: React.FC<{ content: Content; scene: CtaScene; lines: TimedLine[] }> = ({ content, scene, lines }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const hl = content.meta.subtitleHighlight;
  const question = plainText(lineText(scene.lines[0])).toUpperCase();
  const words = question.split(/\s+/);
  const bubble = pop(frame, fps, 0, 10);
  const wobble = Math.sin(frame / 7) * 4;
  const rounds = content.scenes.filter((s): s is RoundScene => s.type === "round");
  const chipsAt = lines[0].start + 14;
  const chipSize = Math.min(36, ...rounds.map((r) => fitSize(r.title, 300, 36, "sans")));
  // Two rows of kinetic words.
  const half = Math.ceil(words.length / 2);
  const rows = [words.slice(0, half), words.slice(half)];
  const rowSize = Math.min(...rows.map((r) => fitSize(r.join(" "), 940, 150, "display", 0.02)));

  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, top: 250, display: "flex", justifyContent: "center" }}>
        <div style={{ scale: String(bubble), rotate: `${wobble}deg` }}>
          <CommentBubble size={250} color={hl} fill="rgba(255,213,74,0.08)" progress={ramp(frame, 0, 18)} />
        </div>
      </div>
      <div style={{ position: "absolute", left: 70, right: 70, top: 540, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
        {rows.map((r, ri) => (
          <div key={ri} style={{ display: "flex", gap: 26 }}>
            {r.map((w, wi) => {
              const idx = ri * half + wi;
              const p = pop(frame, fps, 3 + idx * 3, 11);
              return (
                <span
                  key={wi}
                  style={{
                    fontFamily: DISPLAY,
                    fontSize: rowSize,
                    lineHeight: 1.02,
                    color: /WRONG/.test(w) ? hl : "#fff",
                    display: "inline-block",
                    opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                    translate: `0px ${interpolate(p, [0, 1], [70, 0])}px`,
                  }}
                >
                  {w}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {scene.prompt ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 940,
            textAlign: "center",
            fontFamily: BODY,
            fontWeight: 900,
            fontSize: 36,
            letterSpacing: "0.3em",
            color: hl,
            opacity: ramp(frame, chipsAt, 10),
          }}
        >
          {scene.prompt.toUpperCase()}
        </div>
      ) : null}
      <div
        style={{
          position: "absolute",
          left: 80,
          right: 80,
          top: 1000,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: 18,
        }}
      >
        {rounds.map((r, i) => {
          const s = content.meta.sides[r.winner];
          const p = pop(frame, fps, chipsAt + i * 4, 13);
          return (
            <div
              key={i}
              style={{
                width: 440,
                height: 92,
                borderRadius: 18,
                background: "rgba(255,255,255,0.06)",
                border: `3px solid ${s.colors.primary}`,
                display: "flex",
                alignItems: "center",
                gap: 18,
                padding: "0 22px",
                boxSizing: "border-box",
                opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                scale: String(interpolate(p, [0, 1], [0.7, 1])),
              }}
            >
              <div style={{ fontFamily: DISPLAY, fontSize: 50, color: "rgba(255,255,255,0.5)" }}>{i + 1}</div>
              <div style={{ flex: 1, fontFamily: BODY, fontWeight: 800, fontSize: chipSize, color: "#fff", whiteSpace: "nowrap" }}>
                {r.title}
              </div>
              <div
                style={{
                  fontFamily: BODY,
                  fontWeight: 900,
                  fontSize: 26,
                  color: s.colors.deep,
                  background: s.colors.primary,
                  borderRadius: 8,
                  padding: "4px 10px",
                }}
              >
                {s.tag}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
