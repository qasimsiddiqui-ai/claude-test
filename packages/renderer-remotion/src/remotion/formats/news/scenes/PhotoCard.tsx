import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import type { NewsPhotoScene } from "../types";
import { LineIcon } from "../drawn";
import type { SceneProps } from "../NewsShort";
import { bodyStyle, displayStyle, fitDisplay, ImageLabel, Kicker, panelStyle, Photo, Rich, SIDE, STAGE_TOP, useTheme } from "../ui";

// A cropped photo card with caption, revealed with a wipe and a slow push-in,
// over a blurred duotone copy of itself. Icon items fill the space below.
export const PhotoCard: React.FC<SceneProps<NewsPhotoScene>> = ({ scene, duration, lines }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const reveal = ramp(frame, 3, 18);
  const settle = pop(frame, fps, 3, 18);
  const items = scene.items ?? [];
  const itemAt = (i: number) => {
    const cue = lines.find((l) => l.cue === `item${i + 1}`);
    if (cue) return cue.start;
    // Default: item i arrives during line i (the last line takes the rest).
    return lines[Math.min(lines.length - 1, i)].start + 8 + Math.max(0, i - lines.length + 1) * 10;
  };
  const title = scene.title;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: -60, filter: "blur(22px)" }}>
        <Photo image={{ ...scene.image, treatment: "duotone", zoom: [1.15, 1.25] }} duration={duration} style={{ inset: 0 }} grade={false} />
      </div>
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${t.bg}cc 0%, ${t.bg}66 40%, ${t.bg}d9 100%)` }} />

      <div style={{ position: "absolute", top: STAGE_TOP + 20, left: SIDE, right: SIDE }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          {scene.kicker ? <Kicker text={scene.kicker} progress={ramp(frame, 0, 14)} /> : <div />}
          {scene.source ? <div style={{ ...bodyStyle(24, 700), color: t.light, opacity: 0.85 * ramp(frame, 8, 10) }}>{scene.source}</div> : null}
        </div>
        <div style={{ ...displayStyle(fitDisplay(title, 940, 120)), marginTop: 16, opacity: ramp(frame, 2, 10), textShadow: "0 8px 24px rgba(0,0,0,0.5)" }}>
          <Rich text={title} />
        </div>
      </div>

      {/* The card */}
      <div
        style={{
          position: "absolute",
          left: SIDE,
          top: 540,
          width: 940,
          height: 560,
          borderRadius: 28,
          overflow: "hidden",
          boxShadow: "0 30px 80px rgba(0,0,0,0.55)",
          border: "3px solid rgba(255,255,255,0.18)",
          clipPath: `inset(0 0 ${(1 - reveal) * 100}% 0 round 28px)`,
          rotate: `${interpolate(settle, [0, 1], [-3, 0])}deg`,
          scale: String(interpolate(settle, [0, 1], [0.94, 1])),
        }}
      >
        <Photo image={{ zoom: [1.02, 1.12], ...scene.image }} duration={duration} style={{ inset: 0 }} grade={false} />
        <div style={{ position: "absolute", inset: 0, boxShadow: `inset 0 0 0 9999px ${t.deep}22` }} />
        {scene.image.label ? <ImageLabel text={scene.image.label} style={{ left: 18, bottom: 18 }} opacity={ramp(frame, 14, 10)} /> : null}
      </div>
      {/* Accent corner */}
      <div style={{ position: "absolute", left: SIDE - 14, top: 526, width: 120, height: 10, borderRadius: 5, background: t.accent, opacity: reveal }} />
      <div style={{ position: "absolute", left: SIDE - 14, top: 526, width: 10, height: 120, borderRadius: 5, background: t.accent, opacity: reveal }} />

      {/* Items */}
      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: 1130, display: "flex", flexDirection: "column", gap: 18 }}>
        {items.map((it, i) => {
          const at = itemAt(i);
          const p = pop(frame, fps, at, 15);
          return (
            <div
              key={i}
              style={{
                ...panelStyle(t),
                display: "flex",
                alignItems: "center",
                gap: 26,
                padding: "16px 26px",
                height: 132,
                boxSizing: "border-box",
                // Faint placeholder until its line, so the slot is never empty.
                opacity: Math.max(0.22 * ramp(frame, 6, 12), interpolate(p, [0, 0.3], [0, 1], clamp)),
                translate: `${interpolate(p, [0, 1], [i % 2 ? 80 : -80, 0])}px 0px`,
              }}
            >
              <div style={{ width: 96, height: 96, borderRadius: 22, background: `${t.accent}22`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <LineIcon kind={it.icon} size={70} color={t.accent} progress={ramp(frame, at + 4, 24)} />
              </div>
              <div>
                <div style={{ ...bodyStyle(40, 800) }}>{it.title}</div>
                {it.detail ? <div style={{ ...bodyStyle(28, 600), color: t.light, opacity: 0.85, marginTop: 2 }}>{it.detail}</div> : null}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
