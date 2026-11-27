import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, easeInOut, pop, ramp } from "../../../shared/anim";
import type { NewsTimelineScene } from "../types";
import { Earth, Orbit, Backdrop } from "../drawn";
import type { SceneProps } from "../NewsShort";
import { bodyStyle, displayStyle, fitDisplay, ImageLabel, Kicker, Photo, Rich, SIDE, STAGE_BOTTOM, STAGE_TOP, useTheme } from "../ui";

// Dated events on a vertical line that draws down as they appear. An optional
// side image (a cut-out works best) rises slowly on the left.
export const TimelineScene: React.FC<SceneProps<NewsTimelineScene>> = ({ scene, duration, lines }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const n = scene.items.length;
  const first = lines[0].start;
  const last = lines[lines.length - 1].end;
  // Item i appears on a line cued "item<i+1>", else evenly through the speech.
  const itemAt = (i: number) => {
    const cue = lines.find((l) => l.cue === `item${i + 1}`);
    return cue ? cue.start : Math.round(first + 6 + (i * (last - first - 20)) / Math.max(1, n));
  };
  const hasImage = !!scene.image;
  const colLeft = hasImage ? 330 : SIDE;
  const lineX = colLeft + 18;
  const listTop = 650;
  const rowH = (STAGE_BOTTOM - 30 - listTop) / Math.max(1, n);
  const lineP = interpolate(frame, [itemAt(0), itemAt(n - 1) + 15], [0, 1], { ...clamp, easing: easeInOut });
  const rise = interpolate(frame, [0, duration], [90, -10], clamp);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {scene.background ? <Photo image={scene.background} duration={duration} style={{ inset: 0 }} /> : <AbsoluteFill style={{ background: `linear-gradient(180deg, ${t.bg} 0%, ${t.deep} 100%)` }} />}
      <Backdrop t={frame} seed="timeline" opacity={0.8} />
      {scene.illustration === "orbit" ? <Orbit t={frame} progress={ramp(frame, 4, 40)} cx={640} cy={560} rx={420} ry={120} /> : null}
      {scene.illustration === "earth" ? <Earth t={frame} top={1300} /> : null}

      {scene.image ? (
        <>
          <Photo
            image={{ ...scene.image, zoom: [1, 1] }}
            duration={duration}
            style={{ left: 20, width: 280, top: STAGE_TOP + 30 + rise, height: 1150, opacity: ramp(frame, 0, 12) }}
          />
          {scene.image.label ? <ImageLabel text={scene.image.label} style={{ left: SIDE - 30, top: STAGE_BOTTOM - 40 }} opacity={ramp(frame, 10, 10)} /> : null}
        </>
      ) : null}

      <div style={{ position: "absolute", left: colLeft, right: SIDE, top: STAGE_TOP + 20 }}>
        {scene.kicker ? <Kicker text={scene.kicker} progress={ramp(frame, 0, 14)} /> : null}
        <div style={{ ...displayStyle(fitDisplay(scene.title, 1010 - colLeft, 130)), marginTop: 14, opacity: ramp(frame, 2, 10) }}>
          <Rich text={scene.title} />
        </div>
        {scene.subtitle ? <div style={{ ...bodyStyle(30, 700), color: t.light, marginTop: 10, opacity: 0.9 * ramp(frame, 6, 10) }}>{scene.subtitle}</div> : null}
      </div>

      {/* Spine */}
      <div style={{ position: "absolute", left: lineX - 3, top: listTop + 20, width: 6, height: (n - 1) * rowH * lineP, borderRadius: 3, background: t.accent, opacity: 0.7 }} />

      {scene.items.map((it, i) => {
        const at = itemAt(i);
        const p = pop(frame, fps, at, 14);
        const y = listTop + i * rowH;
        return (
          <div key={i} style={{ position: "absolute", left: lineX - 20, right: SIDE, top: y, display: "flex", gap: 30, opacity: Math.max(0.22 * ramp(frame, 4, 12), interpolate(p, [0, 0.3], [0, 1], clamp)) }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                flexShrink: 0,
                background: t.bg,
                border: `6px solid ${t.accent}`,
                boxSizing: "border-box",
                scale: String(Math.max(0.6, p)),
                marginTop: 10,
              }}
            />
            <div style={{ translate: `${interpolate(p, [0, 1], [24, 0])}px 0px` }}>
              <div style={{ ...displayStyle(66), color: t.accent, lineHeight: 1 }}>{it.when}</div>
              <div style={{ ...bodyStyle(40, 800), marginTop: 8 }}>{it.title}</div>
              {it.detail ? <div style={{ ...bodyStyle(28, 600), color: t.light, opacity: 0.85, marginTop: 4 }}>{it.detail}</div> : null}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
