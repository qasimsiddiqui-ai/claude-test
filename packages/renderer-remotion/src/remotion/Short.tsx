import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { buildTimeline } from "@studio/video-spec";
import type { explainer3dStyle, listicleStyle, newsStyle, paperStyle, pixelMachineStyle, versusStyle } from "@studio/formats";
import { audioTimeline, type ShortProps } from "./props";
import { AssetsProvider } from "./shared/assets";
import { AudioTrack } from "./shared/AudioTrack";
import { BODY } from "./shared/fonts";
import { toSceneTimeline } from "./shared/timeline";
import { Explainer3dShort } from "./formats/explainer3d/Explainer3dShort";
import { ListicleShort } from "./formats/listicle/ListicleShort";
import { NewsShort } from "./formats/news/NewsShort";
import { VersusShort } from "./formats/versus/VersusShort";
import { PixelMachineAssetV1, PixelMachineV1, type AssetPreviewProps as PixelAssetProps } from "./formats/pixel-machine/PixelMachineShort";
import { PaperV1 } from "./formats/paper/PaperShort";
import { PaperAssetV1 } from "./formats/paper/PaperAsset";

/** Props of the asset still: one asset alone in its style (preview_asset). `credit` is an image's author and licence. */
export type AssetPreviewProps = Omit<PixelAssetProps, "kind"> & { kind?: string; credit?: string };

export { ASSET_COMPOSITION_ID, ASSET_PREVIEWS, SUPPORTED_FORMATS } from "./supported";

// The whole video is a function of the spec, its assets and its audio. One
// timeline (from @studio/video-spec, with the clip lengths when there is audio)
// drives every format's scenes, subtitles and the audio placement.
export const Short: React.FC<ShortProps> = ({ spec, assets, audio }) => {
  const timeline = useMemo(() => buildTimeline(spec, audioTimeline(audio)), [spec, audio]);
  const scenes = useMemo(() => toSceneTimeline(spec, timeline), [spec, timeline]);

  // Keyed by style id AND version, so a later version is never drawn by an older version's components.
  let body: React.ReactNode;
  switch (`${spec.format.id}@${spec.format.version}`) {
    case "news@1":
      body = <NewsShort content={spec as newsStyle.NewsSpec} timeline={scenes as never} />;
      break;
    case "versus@1":
      body = <VersusShort content={spec as versusStyle.VersusSpec} timeline={scenes as never} />;
      break;
    case "listicle@1":
      body = <ListicleShort content={spec as listicleStyle.ListicleSpec} timeline={scenes as never} />;
      break;
    case "explainer3d@1":
      body = <Explainer3dShort content={spec as explainer3dStyle.Explainer3dSpec} timeline={scenes as never} />;
      break;
    case "pixel-machine@1":
      body = <PixelMachineV1 spec={spec as pixelMachineStyle.PixelMachineSpec} timeline={timeline} />;
      break;
    case "paper@1":
      body = <PaperV1 spec={spec as paperStyle.PaperSpec} timeline={timeline} />;
      break;
    default:
      body = (
        <AbsoluteFill style={{ backgroundColor: "#111", color: "#fff", fontFamily: BODY, fontSize: 48, alignItems: "center", justifyContent: "center" }}>
          Unsupported style: {spec.format.id} v{spec.format.version}
        </AbsoluteFill>
      );
  }

  return (
    <AssetsProvider assets={assets ?? {}}>
      {body}
      <AudioTrack timeline={timeline} audio={audio ?? {}} />
    </AssetsProvider>
  );
};

/** The asset still: one asset alone in its style (preview_asset). Keyed by style id and version. */
export const AssetPreview: React.FC<AssetPreviewProps> = (props) => {
  if (props.style.id === "pixel-machine" && props.style.version === 1) return <PixelMachineAssetV1 {...(props as PixelAssetProps)} />;
  if (props.style.id === "paper" && props.style.version === 1) return <PaperAssetV1 {...props} />;
  return (
    <AbsoluteFill style={{ backgroundColor: "#111", color: "#fff", fontFamily: BODY, fontSize: 48, alignItems: "center", justifyContent: "center" }}>
      No asset preview for {props.style.id} v{props.style.version}
    </AbsoluteFill>
  );
};
