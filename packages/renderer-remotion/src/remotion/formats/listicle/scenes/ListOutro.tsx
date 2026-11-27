import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import { Backdrop, LineIcon } from "../../news/drawn";
import { bodyStyle, displayStyle, fitDisplay, ImageLabel, Kicker, panelStyle, Photo, Rich, SIDE, STAGE_BOTTOM, STAGE_TOP, useTheme } from "../../news/ui";
import type { ListItemScene, ListOutroScene, ListSceneProps } from "../types";

// Outro: the whole list recapped as rank chips, the question in big type, a
// comment prompt and the credits.
export const ListOutro: React.FC<ListSceneProps<ListOutroScene>> = ({ scene, duration, lines, content }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const items = content.scenes.filter((s): s is ListItemScene => s.type === "item");
  const qAt = lines.length > 1 ? lines[1].start : 6;
  const qLines = scene.question.split("\n");
  const plainTitle = (s: string) => s.replace(/\*/g, "").replace(/\n/g, " ");

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {scene.background ? <Photo image={scene.background} duration={duration} style={{ inset: 0 }} /> : <Backdrop t={frame} seed="outro" />}
      <AbsoluteFill style={{ background: `linear-gradient(90deg, ${t.bg}f0 0%, ${t.bg}b0 55%, ${t.bg}40 100%)` }} />

      {scene.kicker ? <Kicker text={scene.kicker} progress={ramp(frame, 0, 14)} style={{ position: "absolute", top: STAGE_TOP + 20, left: SIDE }} /> : null}

      <div style={{ position: "absolute", left: SIDE, top: 380, display: "flex", flexDirection: "column", gap: 14, width: 640 }}>
        {items.map((it, i) => {
          const p = pop(frame, fps, 3 + i * 5, 15);
          const tone = it.rank === 1 ? t.accent2 : t.accent;
          return (
            <div
              key={it.id}
              style={{
                ...panelStyle(t),
                padding: "14px 22px",
                display: "flex",
                alignItems: "center",
                gap: 22,
                opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                translate: `${interpolate(p, [0, 1], [-60, 0])}px 0px`,
                border: it.rank === 1 ? `3px solid ${tone}` : panelStyle(t).border,
              }}
            >
              <div style={{ ...displayStyle(64), color: tone, width: 54, textAlign: "center", lineHeight: 1 }}>{it.rank}</div>
              <div style={{ ...bodyStyle(34, 800), whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{plainTitle(it.title)}</div>
            </div>
          );
        })}
      </div>

      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: 400 + items.length * 102 + 40 }}>
        {qLines.map((ln, i) => {
          const p = pop(frame, fps, qAt + i * 4, 13);
          return (
            <div
              key={i}
              style={{
                ...displayStyle(fitDisplay(ln, 940, 140)),
                opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                translate: `${interpolate(p, [0, 1], [-90, 0])}px 0px`,
                textShadow: "0 10px 30px rgba(0,0,0,0.6)",
              }}
            >
              <Rich text={ln} />
            </div>
          );
        })}
        <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 20, opacity: ramp(frame, qAt + 14, 10) }}>
          <LineIcon kind="comment" size={64} color={t.accent} progress={ramp(frame, qAt + 14, 20)} />
          <div style={{ ...bodyStyle(32, 800), color: t.accent }}>Comment below</div>
        </div>
      </div>

      {scene.background?.label ? <ImageLabel text={scene.background.label} style={{ right: SIDE, top: STAGE_TOP + 24 }} /> : null}
      {scene.credits ? (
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
      ) : null}
    </AbsoluteFill>
  );
};
