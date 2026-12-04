import React from "react";
import { Composition, staticFile, type CalculateMetadataFunction } from "remotion";
import { getStyle } from "@studio/formats";
import { shortMetadata } from "./compositions";
import type { ShortProps } from "./props";
import { AssetPreview, Short } from "./Short";
import { ASSET_COMPOSITION_ID } from "./supported";
import { SIZE_DIMENSIONS } from "@studio/video-spec";
import type { AssetPreviewProps } from "./Short";

export { COMPOSITION_ID_CONST as COMPOSITION_ID } from "../composition-id";
import { COMPOSITION_ID_CONST as COMPOSITION_ID } from "../composition-id";

// Size, frame rate and length all come from the spec; the length from the
// timeline, so it follows the audio clip lengths when there are clips.
export const calculateMetadata: CalculateMetadataFunction<ShortProps> = ({ props }) => shortMetadata(props);

// Studio only: the fixture images (packages/renderer-remotion/fixtures, set as
// the public dir in remotion.config.ts) under the asset ids the examples use.
const FIXTURES = [
  "flag-china.svg",
  "flag-pakistan.svg",
  "long-march-2f-cutout.png",
  "shenzhou-13-launch-archive.jpg",
  "tiangong-station-render.jpg",
  "wentian-lab-interior.jpg",
  "pixel-padlock.json",
  "paper-gold-price.json",
  "paper-vault.svg",
  "paper-bullion.jpg",
];
const fixtureAssets = () => Object.fromEntries(FIXTURES.map((f) => [f.replace(/\.[^.]+$/, ""), staticFile(f)]));

const studio = (id: string): ShortProps => ({ spec: getStyle(id)!.example, assets: fixtureAssets(), audio: {} });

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
    <Composition id="Explainer3d-example" component={Short} durationInFrames={900} fps={30} width={1080} height={1920} defaultProps={studio("explainer3d")} calculateMetadata={calculateMetadata} />
    <Composition id="PixelMachine-example" component={Short} durationInFrames={900} fps={30} width={1080} height={1920} defaultProps={studio("pixel-machine")} calculateMetadata={calculateMetadata} />
    <Composition id="Paper-example" component={Short} durationInFrames={900} fps={24} width={1080} height={1920} defaultProps={studio("paper")} calculateMetadata={calculateMetadata} />
    <Composition
      id={ASSET_COMPOSITION_ID}
      component={AssetPreview}
      durationInFrames={2}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={{ style: { id: "pixel-machine", version: 1 }, size: "9:16", objectUrl: staticFile("pixel-padlock.json") } satisfies AssetPreviewProps}
      calculateMetadata={({ props }) => ({ ...SIZE_DIMENSIONS[props.size] })}
    />
  </>
);
