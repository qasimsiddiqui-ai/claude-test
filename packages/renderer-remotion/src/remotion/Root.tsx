import React from "react";
import { Composition, staticFile, type CalculateMetadataFunction } from "remotion";
import { buildTimeline } from "@studio/video-spec";
import { getFormat } from "@studio/formats";
import { lineDurations, type ShortProps } from "./props";
import { Short } from "./Short";

export { COMPOSITION_ID_CONST as COMPOSITION_ID } from "../composition-id";
import { COMPOSITION_ID_CONST as COMPOSITION_ID } from "../composition-id";

// Size, frame rate and length all come from the spec; the length from the
// timeline, so it follows the audio clip lengths when there are clips.
export const calculateMetadata: CalculateMetadataFunction<ShortProps> = ({ props }) => {
  const t = buildTimeline(props.spec, { lineDurationsMs: lineDurations(props.audio) });
  return {
    durationInFrames: Math.max(1, t.totalFrames),
    fps: t.fps,
    width: props.spec.meta.width ?? 1080,
    height: props.spec.meta.height ?? 1920,
  };
};

// Studio only: the fixture images (packages/renderer-remotion/fixtures, set as
// the public dir in remotion.config.ts) under the asset ids the examples use.
const FIXTURES = [
  "flag-china.svg",
  "flag-pakistan.svg",
  "long-march-2f-cutout.png",
  "shenzhou-13-launch-archive.jpg",
  "tiangong-station-render.jpg",
  "wentian-lab-interior.jpg",
];
const fixtureAssets = () => Object.fromEntries(FIXTURES.map((f) => [f.replace(/\.[^.]+$/, ""), staticFile(f)]));

const studio = (id: string): ShortProps => ({ spec: getFormat(id)!.example, assets: fixtureAssets(), audio: {} });

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id={COMPOSITION_ID}
      component={Short}
      durationInFrames={900}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={studio("news")}
      calculateMetadata={calculateMetadata}
    />
    <Composition id="Versus-example" component={Short} durationInFrames={900} fps={30} width={1080} height={1920} defaultProps={studio("versus")} calculateMetadata={calculateMetadata} />
    <Composition id="Listicle-example" component={Short} durationInFrames={900} fps={30} width={1080} height={1920} defaultProps={studio("listicle")} calculateMetadata={calculateMetadata} />
  </>
);
