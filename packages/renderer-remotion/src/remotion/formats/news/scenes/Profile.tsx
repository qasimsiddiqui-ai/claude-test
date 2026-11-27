import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import type { NewsProfileScene } from "../types";
import { Astronaut, Backdrop } from "../drawn";
import type { SceneProps } from "../NewsShort";
import { bodyStyle, displayStyle, fitDisplay, Flag, ImageLabel, Logo, Kicker, panelStyle, Photo, Rich, SIDE, STAGE_TOP, useTheme } from "../ui";

// Who: a portrait or logo (or a drawn figure when there is no photo), the name
// in big type, and fact chips.
export const Profile: React.FC<SceneProps<NewsProfileScene>> = ({ scene, duration, lines }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const fig = pop(frame, fps, 2, 15);
  const nameLines = scene.name.split("\n");
  const facts = scene.facts ?? [];
  const factsAt = lines.length > 1 ? lines[1].start : Math.round((lines[0].end - lines[0].start) * 0.45);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {scene.background ? (
        <Photo image={scene.background} duration={duration} style={{ inset: 0 }} />
      ) : (
        <AbsoluteFill style={{ background: `radial-gradient(90% 60% at 50% 30%, ${t.deep} 0%, ${t.bg} 75%)` }} />
      )}
      <Backdrop t={frame} count={110} seed="profile" opacity={0.7} />
      {/* Ring behind the figure */}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <circle cx={540} cy={620} r={300} fill="none" stroke={t.accent} strokeOpacity={0.35} strokeWidth={3} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - ramp(frame, 0, 30)} />
        <circle cx={540} cy={620} r={250} fill={t.accent} fillOpacity={0.08} />
      </svg>

      {scene.kicker ? <Kicker text={scene.kicker} progress={ramp(frame, 0, 14)} style={{ position: "absolute", top: STAGE_TOP + 20, left: SIDE }} /> : null}

      {/* Figure / portrait */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 350,
          height: 560,
          display: "flex",
          justifyContent: "center",
          opacity: interpolate(fig, [0, 0.3], [0, 1], clamp),
          scale: String(interpolate(fig, [0, 1], [0.85, 1])),
        }}
      >
        {scene.image ? (
          <div style={{ position: "relative", width: 460, height: 560, borderRadius: 30, overflow: "hidden", boxShadow: "0 30px 70px rgba(0,0,0,0.5)" }}>
            <Photo image={scene.image} duration={duration} style={{ inset: 0 }} grade={false} />
          </div>
        ) : (
          <Astronaut size={380} t={frame} flag={scene.flag} wave={false} style={{ marginTop: 10 }} />
        )}
      </div>
      {scene.note || scene.image?.label ? (
        <ImageLabel text={scene.note ?? scene.image?.label ?? ""} style={{ right: SIDE, top: 870 }} opacity={ramp(frame, 12, 10)} />
      ) : null}

      {/* Name */}
      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: 930, textAlign: "center" }}>
        {nameLines.map((ln, i) => {
          const p = pop(frame, fps, 6 + i * 5, 14);
          return (
            <div
              key={i}
              style={{
                ...displayStyle(fitDisplay(ln, 940, 128)),
                opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                translate: `0px ${interpolate(p, [0, 1], [50, 0])}px`,
                textShadow: "0 8px 24px rgba(0,0,0,0.5)",
              }}
            >
              <Rich text={ln} />
            </div>
          );
        })}
        {scene.role ? (
          <div style={{ ...bodyStyle(34, 700), marginTop: 14, color: t.light, opacity: ramp(frame, 14, 10), display: "flex", justifyContent: "center", alignItems: "center", gap: 14 }}>
            {scene.flag && scene.image ? <Flag path={scene.flag} height={30} /> : null}
            {scene.logo ? <Logo path={scene.logo} height={30} /> : null}
            {scene.role}
          </div>
        ) : null}
      </div>

      {/* Fact chips */}
      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: 1280, display: "flex", gap: 20 }}>
        {facts.map((f, i) => {
          const p = pop(frame, fps, factsAt + i * 5, 15);
          return (
            <div
              key={i}
              style={{
                ...panelStyle(t),
                flex: 1,
                padding: "18px 20px",
                opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                translate: `0px ${interpolate(p, [0, 1], [40, 0])}px`,
              }}
            >
              <div style={{ ...bodyStyle(22, 800), letterSpacing: "0.14em", color: t.accent, textTransform: "uppercase" }}>{f.label}</div>
              <div style={{ ...bodyStyle(34, 800), marginTop: 6 }}>{f.value}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
