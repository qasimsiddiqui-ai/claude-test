import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import type { NewsHeadlineScene } from "../types";
import { Astronaut, Earth, Orbit, Backdrop } from "../drawn";
import type { SceneProps } from "../NewsShort";
import { displayStyle, fitDisplay, Flag, ImageLabel, Logo, Kicker, Photo, Rich, SIDE, STAGE_BOTTOM, STAGE_TOP, useTheme } from "../ui";

// Hook: a big stacked headline over a full-bleed image, with an optional drawn
// figure in the lower right. Everything is moving by frame 3.
export const Headline: React.FC<SceneProps<NewsHeadlineScene>> = ({ scene, duration }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const titleLines = scene.title.split("\n");
  const fig = pop(frame, fps, 8, 16);
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {scene.background ? <Photo image={scene.background} duration={duration} style={{ inset: 0 }} /> : <Backdrop t={frame} seed="headline" />}
      {scene.illustration === "orbit" ? <Orbit t={frame} progress={ramp(frame, 4, 40)} /> : null}
      {scene.illustration === "earth" ? <Earth t={frame} /> : null}
      {/* Darken the top half under the headline. */}
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${t.bg}d9 0%, ${t.bg}80 38%, transparent 60%)` }} />

      <div style={{ position: "absolute", top: STAGE_TOP + 20, left: SIDE, right: SIDE }}>
        <div style={{ display: "flex", alignItems: "center", gap: 26 }}>
          {scene.logo ? <Logo path={scene.logo} height={50} /> : null}
          {scene.flag ? <Flag path={scene.flag} height={44} /> : null}
          {scene.kicker ? <Kicker text={scene.kicker} progress={ramp(frame + 8, 0, 14)} /> : null}
        </div>
        <div style={{ marginTop: 26 }}>
          {titleLines.map((ln, i) => {
            // Already mostly in on frame 0 so the hook reads at once.
            const p = pop(frame + 8, fps, i * 3, 13, 0.6);
            const size = fitDisplay(ln, 940, 220);
            return (
              <div
                key={i}
                style={{
                  ...displayStyle(size),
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

      {scene.illustration === "astronaut" ? (
        <div
          style={{
            position: "absolute",
            left: 650,
            top: 1010,
            opacity: interpolate(fig, [0, 0.3], [0, 1], clamp),
            translate: `${interpolate(fig, [0, 1], [260, 0])}px ${interpolate(fig, [0, 1], [120, 0])}px`,
            rotate: `${interpolate(fig, [0, 1], [24, 0])}deg`,
          }}
        >
          <Astronaut size={290} t={frame} flag={scene.flag} />
        </div>
      ) : null}

      {scene.background?.label ? <ImageLabel text={scene.background.label} style={{ left: SIDE, top: STAGE_BOTTOM - 40 }} opacity={ramp(frame, 10, 10)} /> : null}
    </AbsoluteFill>
  );
};
