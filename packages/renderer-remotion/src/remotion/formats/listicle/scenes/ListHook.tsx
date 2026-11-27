import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import { Backdrop } from "../../news/drawn";
import { displayStyle, fitDisplay, ImageLabel, Kicker, Photo, Rich, SIDE, STAGE_BOTTOM, STAGE_TOP, useTheme } from "../../news/ui";
import type { ListHookScene, ListSceneProps } from "../types";

// Hook: the list title stacked huge over a full-bleed image, and a row of rank
// tiles (N ... 1) that drops in under it. Moving by frame 3.
export const ListHook: React.FC<ListSceneProps<ListHookScene> & { total: number }> = ({ scene, duration, total }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const titleLines = scene.title.split("\n");
  const ranks = Array.from({ length: total }, (_, i) => total - i);
  const tile = Math.min(190, Math.floor((940 - (total - 1) * 22) / Math.max(1, total)));

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {scene.background ? <Photo image={scene.background} duration={duration} style={{ inset: 0 }} /> : <Backdrop t={frame} seed="list-hook" />}
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${t.bg}e0 0%, ${t.bg}8c 40%, transparent 62%, ${t.bg}b3 100%)` }} />

      <div style={{ position: "absolute", top: STAGE_TOP + 20, left: SIDE, right: SIDE }}>
        {scene.kicker ? <Kicker text={scene.kicker} progress={ramp(frame + 8, 0, 14)} /> : null}
        <div style={{ marginTop: 26 }}>
          {titleLines.map((ln, i) => {
            const p = pop(frame + 8, fps, i * 3, 13, 0.6);
            return (
              <div
                key={i}
                style={{
                  ...displayStyle(fitDisplay(ln, 940, 230)),
                  opacity: interpolate(p, [0, 0.25], [0, 1], clamp),
                  translate: `${interpolate(p, [0, 1], [-80, 0])}px 0px`,
                  textShadow: "0 10px 30px rgba(0,0,0,0.55)",
                }}
              >
                <Rich text={ln} />
              </div>
            );
          })}
        </div>
      </div>

      {/* Rank tiles: the countdown to come. */}
      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: STAGE_BOTTOM - 120 - tile, display: "flex", justifyContent: "center", gap: 22 }}>
        {ranks.map((r, i) => {
          const p = pop(frame, fps, 10 + i * 5, 12);
          const one = r === 1;
          return (
            <div
              key={r}
              style={{
                width: tile,
                height: tile,
                borderRadius: 26,
                background: one ? t.accent : `linear-gradient(180deg, ${t.deep}f0, ${t.bg}f0)`,
                border: `3px solid ${one ? t.accent : "rgba(255,255,255,0.18)"}`,
                boxShadow: "0 20px 50px rgba(0,0,0,0.45)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                translate: `0px ${interpolate(p, [0, 1], [120, 0])}px`,
                rotate: `${interpolate(p, [0, 1], [one ? -12 : 8, 0])}deg`,
              }}
            >
              <div style={{ ...displayStyle(Math.round(tile * 0.62)), color: one ? t.bg : t.accent, lineHeight: 1 }}>{r}</div>
            </div>
          );
        })}
      </div>

      {scene.background?.label ? <ImageLabel text={scene.background.label} style={{ left: SIDE, top: STAGE_BOTTOM - 40 }} opacity={ramp(frame, 10, 10)} /> : null}
    </AbsoluteFill>
  );
};
