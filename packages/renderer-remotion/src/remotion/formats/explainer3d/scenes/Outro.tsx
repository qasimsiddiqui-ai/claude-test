import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, easeInOut, pop, ramp } from "../../../shared/anim";
import { bodyStyle, SIDE, STAGE_BOTTOM } from "../../news/ui";
import { BigTitle, titleBottom, Void } from "../overlay";
import { Dust, Emblem, Floor, pxPerUnit, Stage, worldYAt, type Rig } from "../three";
import type { E3SceneProps } from "../types";

// Outro: the question in extruded type over a slowly turning glass emblem
// hovering above the studio floor; the credits underneath.
export const Outro: React.FC<E3SceneProps<"outro">> = ({ scene, duration, t }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = pop(frame, fps, 0, 18, 1);
  const k = interpolate(frame, [0, duration], [0, 1], { ...clamp, easing: easeInOut });
  const rigAt = (k: number): Rig => ({ pos: [Math.sin(k * 1.2) * 1.4, 1.0, 10.5 - k * 0.6], target: [0, 0, 0], fov: 30 });
  const rig = rigAt(k);
  const max = scene.question.split("\n").length > 2 ? 150 : 176;
  // The emblem floats in the band between the question and the credits (21 px lines, ~85 characters each).
  const below = titleBottom(scene.question, max, scene.kicker);
  const creditsTop = STAGE_BOTTOM - (scene.credits ? Math.ceil(scene.credits.length / 85) * 29 + 20 : 0);
  const emblemY = worldYAt(rigAt(0), (below + creditsTop) / 2 + 10);
  const emblemScale = Math.min(0.6, (creditsTop - below) / 2 / pxPerUnit(rigAt(0)) / 1.75);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Void t={t} glowY={62} glow={t.accent2} />
      <Stage rig={rig} t={t} keyX={interpolate(frame, [0, duration], [-6, 6])}>
        <Dust t={frame} seed={scene.id} color={t.light} count={240} />
        <Floor t={t} y={emblemY - 1.15} opacity={0.8} />
        <Emblem t={frame + 40} theme={t} position={[0, emblemY + Math.sin(frame / 22) * 0.05, 0]} scale={emblemScale} enter={enter} />
      </Stage>

      <BigTitle text={scene.question} t={t} max={max} kicker={scene.kicker} kickerColor={t.accent2} depth={14} delay={2} />

      {scene.credits ? (
        <div
          style={{
            position: "absolute",
            left: SIDE,
            right: SIDE,
            bottom: 1920 - STAGE_BOTTOM,
            ...bodyStyle(21, 600),
            lineHeight: 1.35,
            color: "rgba(255,255,255,0.72)",
            textShadow: "0 2px 8px rgba(0,0,0,0.8)",
            opacity: ramp(frame, 16, 14),
          }}
        >
          {scene.credits}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
