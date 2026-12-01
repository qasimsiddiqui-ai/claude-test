import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, easeInOut, pop, ramp } from "../../../shared/anim";
import { beatFrame } from "../../../shared/timeline";
import { ImageLabel, SIDE } from "../../news/ui";
import { cardSize, CutoutOnPedestal, ImageCard } from "../objects";
import { CaptionBlock, captionTop, SceneTitle, sceneTitleBottom, Void } from "../overlay";
import { useImageTexture } from "../texture";
import { ContactShadow, Dust, Floor, project, pxPerUnit, Stage, worldYAt, type Rig } from "../three";
import type { E3SceneProps } from "../types";


// An image on a thick glossy card that flies in and then moves with the
// camera (orbit, push or tilt), over a lit studio floor. A cut-out stands on a
// pedestal instead. Title on top; caption and fact chips below on their beat.
export const Card: React.FC<E3SceneProps<"card">> = ({ scene, duration, lines, t }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cutout = scene.image.treatment === "cutout";
  const img = useImageTexture(scene.image, t, cutout ? undefined : 1.45);
  const move = scene.move ?? "orbit";

  const enter = pop(frame, fps, 0, 16, 0.9);
  const k = interpolate(frame, [0, duration], [0, 1], { ...clamp, easing: easeInOut });
  const captionAt = lines.length > 1 ? beatFrame(lines, "caption", 1) : Math.round((lines[0]!.start + lines[0]!.end) / 2);

  // Layout: the object fills the free band between the title and the caption block.
  const capTop = captionTop(scene.caption, scene.facts);
  const bandTop = sceneTitleBottom(scene.title) + 50;
  const bandBottom = capTop - 70;
  const base: Rig = { pos: [0, 0.55, 10.4], target: [0, 0.12, 0], fov: 30 };
  const ppu = pxPerUnit(base);
  const camZ = move === "push" ? interpolate(k, [0, 1], [11.2, 9.9]) : 10.4;
  const camX = move === "orbit" ? interpolate(k, [0, 1], [-0.5, 0.5]) : 0;
  const rig: Rig = { ...base, pos: [camX, 0.55, camZ] };

  const cardY = worldYAt(base, (bandTop + bandBottom) / 2);
  const [w, h] = img && !cutout ? cardSize(img.aspect, Math.min(2.75, 940 / ppu), ((bandBottom - bandTop) / ppu) * 0.9) : [2.5, 1.62];
  const floorY = cutout ? worldYAt(base, bandBottom) : cardY - h / 2 - 0.32;
  const rotY = (move === "orbit" ? interpolate(k, [0, 1], [0.38, -0.38]) : move === "tilt" ? 0.18 : interpolate(k, [0, 1], [0.12, -0.1])) + (1 - enter) * 0.9;
  const rotX = move === "tilt" ? interpolate(k, [0, 1], [-0.55, 0.1]) : 0.04;
  const z = interpolate(enter, [0, 1], [-3.5, 0]);

  // Slow push-in of the picture on its face (the spec's zoom), if asked for.
  if (img && scene.image.zoom) {
    const zf = interpolate(k, [0, 1], scene.image.zoom);
    img.texture.repeat.set(1 / zf, 1 / zf);
    img.texture.offset.set((1 - 1 / zf) / 2, (1 - 1 / zf) / 2);
  }

  // The image label hangs under the card's lower left corner.
  const corner = project(rig, [-w / 2, (cutout ? floorY : cardY - h / 2) - 0.05, 0]);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Void t={t} glowY={46} />
      {img === null ? null : (
        <Stage rig={rig} t={t} keyX={interpolate(frame, [0, duration], [-6, 5])}>
          <Dust t={frame} seed={scene.id} color={t.light} count={160} />
          <Floor t={t} y={floorY} opacity={0.9} />
          {cutout ? (
            <group position={[0, 0, z]} rotation={[0, rotY * 0.5, 0]}>
              <CutoutOnPedestal img={img} height={(bandBottom - bandTop) / ppu - 0.25} maxWidth={2.4} t={t} position={[0, floorY + 0.18, 0]} rimGlow={enter} />
            </group>
          ) : (
            <>
              <ContactShadow position={[0, floorY + 0.01, z]} scale={[w * 1.2, 0.9]} opacity={0.6 * enter} />
              <ImageCard img={img} w={w} h={h} t={t} position={[0, cardY + (1 - enter) * 0.4, z]} rotation={[rotX, rotY, 0]} />
            </>
          )}
        </Stage>
      )}

      <SceneTitle text={scene.title} t={t} />
      {scene.image.label ? <ImageLabel text={scene.image.label} style={{ left: Math.max(SIDE, corner.x), top: Math.min(capTop - 52, corner.y + 14) }} opacity={ramp(frame, 12, 10)} /> : null}
      {scene.source ? <ImageLabel text={scene.source} style={{ right: SIDE, top: capTop - 52 }} opacity={ramp(frame, 12, 10)} /> : null}
      <CaptionBlock t={t} caption={scene.caption} facts={scene.facts} at={captionAt} top={capTop - 10} />
    </AbsoluteFill>
  );
};
