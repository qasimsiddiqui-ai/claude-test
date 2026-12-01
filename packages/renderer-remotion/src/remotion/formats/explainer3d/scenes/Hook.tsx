import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, easeInOut, pop, ramp } from "../../../shared/anim";
import { ImageLabel, SIDE, STAGE_BOTTOM } from "../../news/ui";
import { cardSize, GhostCard, ImageCard } from "../objects";
import { BigTitle, titleBottom, Void } from "../overlay";
import { useImageTexture } from "../texture";
import { Dust, Emblem, Glow, pxPerUnit, Stage, worldYAt, type Rig } from "../three";
import type { E3SceneProps } from "../types";

const CARD_Y = -0.62;

/** The camera flies in (`enter` 0 -> 1) and drifts (`drift` 0 -> 1) over the scene. */
const rigAt = (enter: number, drift: number): Rig => ({
  pos: [interpolate(enter, [0, 1], [1.4, 0.35]) - drift * 0.5, interpolate(enter, [0, 1], [-0.8, 0.1]), interpolate(enter, [0, 1], [12.5, 10]) - drift * 0.6],
  target: [0, -0.35, 0],
  fov: 30,
});

// Hook: the title in huge extruded type tips up into place while the subject's
// image, on a thick glossy card, swings in from the side through two ghost
// cards and a key light sweeps across its face. Without an image, a glass
// emblem spins up instead. Already in motion on frame 0.
export const Hook: React.FC<E3SceneProps<"hook">> = ({ scene, duration, t }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const img = useImageTexture(scene.image, t, 1.25);

  const enter = pop(frame + 6, fps, 0, 18, 1.1);
  const drift = interpolate(frame, [0, duration], [0, 1], { ...clamp, easing: easeInOut });
  const rig = rigAt(enter, drift);
  const [w, h] = img ? cardSize(img.aspect, 2.35, 1.75) : [2.35, 1.88];
  const max = scene.title.split("\n").length > 2 ? 190 : 230;
  // Without an image the emblem fills the band under the title (its outer ring is ~1.7 units across).
  const settled = rigAt(1, 0);
  const below = titleBottom(scene.title, max, scene.kicker);
  const emblemY = worldYAt(settled, (below + STAGE_BOTTOM) / 2 + 20);
  const emblemScale = Math.min(1, (STAGE_BOTTOM - below) / 2 / pxPerUnit(settled) / 1.75);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Void t={t} glowY={60} />
      {img === null ? null : (
        <Stage rig={rig} t={t} keyX={interpolate(frame, [0, duration], [-7, 6])}>
          <Dust t={frame} seed="hook" color={t.light} />
          <Glow position={[0, CARD_Y, -2.4]} size={7} color={t.accent} opacity={0.32} />
          {scene.image ? (
            <>
              <GhostCard w={w} h={h} t={t} color={t.accent} position={[-0.55, CARD_Y + 0.35, -1.3]} rotation={[0.1, -0.5 + drift * 0.15, -0.06]} opacity={enter} />
              <GhostCard w={w} h={h} t={t} color={t.accent2} position={[0.6, CARD_Y - 0.2, -2.5]} rotation={[0.05, -0.62 + drift * 0.1, 0.05]} opacity={enter * 0.8} />
              <ImageCard
                img={img}
                w={w}
                h={h}
                t={t}
                position={[interpolate(enter, [0, 1], [2.6, 0]), CARD_Y, interpolate(enter, [0, 1], [-3, 0])]}
                rotation={[interpolate(enter, [0, 1], [0.45, 0.1]) - drift * 0.04, interpolate(enter, [0, 1], [-1.3, -0.3]) + drift * 0.22, interpolate(enter, [0, 1], [0.12, 0.02])]}
              />
            </>
          ) : (
            <Emblem t={frame} theme={t} position={[0, emblemY, 0]} scale={emblemScale} enter={enter} />
          )}
        </Stage>
      )}

      <BigTitle text={scene.title} t={t} max={max} kicker={scene.kicker} depth={18} delay={-6} />

      {scene.image?.label ? <ImageLabel text={scene.image.label} style={{ left: SIDE, top: STAGE_BOTTOM - 44 }} opacity={ramp(frame, 10, 10)} /> : null}
    </AbsoluteFill>
  );
};
