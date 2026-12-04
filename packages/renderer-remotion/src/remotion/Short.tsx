import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { buildTimeline } from "@studio/video-spec";
import type { explainer3dStyle, listicleStyle, newsStyle, versusStyle } from "@studio/formats";
import { lineDurations, type ShortProps } from "./props";
import { AssetsProvider } from "./shared/assets";
import { AudioTrack } from "./shared/AudioTrack";
import { BODY } from "./shared/fonts";
import { toSceneTimeline } from "./shared/timeline";
import { Explainer3dShort } from "./formats/explainer3d/Explainer3dShort";
import { ListicleShort } from "./formats/listicle/ListicleShort";
import { NewsShort } from "./formats/news/NewsShort";
import { VersusShort } from "./formats/versus/VersusShort";

export { SUPPORTED_FORMATS } from "./supported";

// The whole video is a function of the spec, its assets and its audio. One
// timeline (from @studio/video-spec, with the clip lengths when there is audio)
// drives every format's scenes, subtitles and the audio placement.
export const Short: React.FC<ShortProps> = ({ spec, assets, audio }) => {
  const timeline = useMemo(() => buildTimeline(spec, { lineDurationsMs: lineDurations(audio) }), [spec, audio]);
  const scenes = useMemo(() => toSceneTimeline(spec, timeline), [spec, timeline]);

  let body: React.ReactNode;
  switch (spec.format.id) {
    case "news":
      body = <NewsShort content={spec as newsStyle.NewsSpec} timeline={scenes as never} />;
      break;
    case "versus":
      body = <VersusShort content={spec as versusStyle.VersusSpec} timeline={scenes as never} />;
      break;
    case "listicle":
      body = <ListicleShort content={spec as listicleStyle.ListicleSpec} timeline={scenes as never} />;
      break;
    case "explainer3d":
      body = <Explainer3dShort content={spec as explainer3dStyle.Explainer3dSpec} timeline={scenes as never} />;
      break;
    default:
      body = (
        <AbsoluteFill style={{ backgroundColor: "#111", color: "#fff", fontFamily: BODY, fontSize: 48, alignItems: "center", justifyContent: "center" }}>
          Unsupported format: {spec.format.id} v{spec.format.version}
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
