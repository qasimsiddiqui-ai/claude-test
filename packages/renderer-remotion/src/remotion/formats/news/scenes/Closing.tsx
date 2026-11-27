import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import type { NewsClosingScene } from "../types";
import { LineIcon, Backdrop } from "../drawn";
import type { SceneProps } from "../NewsShort";
import { bodyStyle, displayStyle, fitDisplay, ImageLabel, Kicker, panelStyle, Photo, Rich, SIDE, STAGE_BOTTOM, STAGE_TOP, useTheme } from "../ui";

// Closing: a fact panel, the question in big type, a comment prompt and the
// image credits.
export const Closing: React.FC<SceneProps<NewsClosingScene>> = ({ scene, duration, lines }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const qAt = lines.length > 1 ? lines[1].start : 6;
  const qLines = scene.question.split("\n");
  const facts = scene.facts ?? [];

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {scene.background ? <Photo image={scene.background} duration={duration} style={{ inset: 0 }} /> : <Backdrop t={frame} seed="closing" />}
      <AbsoluteFill style={{ background: `linear-gradient(90deg, ${t.bg}f0 0%, ${t.bg}b0 55%, ${t.bg}40 100%)` }} />

      {scene.kicker ? <Kicker text={scene.kicker} progress={ramp(frame, 0, 14)} style={{ position: "absolute", top: STAGE_TOP + 20, left: SIDE }} /> : null}

      <div style={{ position: "absolute", left: SIDE, top: 380, display: "flex", flexDirection: "column", gap: 16, width: 600 }}>
        {facts.map((f, i) => {
          const p = pop(frame, fps, 3 + i * 5, 15);
          return (
            <div
              key={i}
              style={{
                ...panelStyle(t),
                padding: "20px 26px",
                opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                translate: `${interpolate(p, [0, 1], [-60, 0])}px 0px`,
              }}
            >
              <div style={{ ...bodyStyle(22, 800), color: t.accent, letterSpacing: "0.14em", textTransform: "uppercase" }}>{f.label}</div>
              <div style={{ ...bodyStyle(42, 800), marginTop: 4 }}>{f.value}</div>
            </div>
          );
        })}
      </div>

      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: 740 }}>
        {qLines.map((ln, i) => {
          const p = pop(frame, fps, qAt + i * 4, 13);
          return (
            <div
              key={i}
              style={{
                ...displayStyle(fitDisplay(ln, 940, 150)),
                opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                translate: `${interpolate(p, [0, 1], [-90, 0])}px 0px`,
                textShadow: "0 10px 30px rgba(0,0,0,0.6)",
              }}
            >
              <Rich text={ln} />
            </div>
          );
        })}
        <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 24, opacity: ramp(frame, qAt + 14, 10) }}>
          <LineIcon kind="comment" size={70} color={t.accent} progress={ramp(frame, qAt + 14, 20)} />
          <div style={{ ...bodyStyle(34, 800), color: t.accent }}>Comment below</div>
        </div>
      </div>

      {scene.background?.label ? <ImageLabel text={scene.background.label} style={{ right: SIDE, top: STAGE_TOP + 24 }} /> : null}
      <div
        style={{
          position: "absolute",
          left: SIDE,
          right: SIDE,
          top: STAGE_BOTTOM - 70,
          ...bodyStyle(20, 600),
          lineHeight: 1.35,
          color: "rgba(255,255,255,0.78)",
          opacity: ramp(frame, 8, 12),
        }}
      >
        {scene.credits}
      </div>
    </AbsoluteFill>
  );
};
