import { CalculateMetadataFunction, Composition } from "remotion";
import defaultContent from "../content/rdr2-vs-witcher3.json";
import { Short } from "./Short";
import { buildTimeline } from "./timeline";
import type { AnyContent, Content } from "./types";

// Size, frame rate and length all come from the content file (--props).
const calculateMetadata: CalculateMetadataFunction<AnyContent> = ({ props }) => {
  const t = buildTimeline<{ type: string; lines: Content["scenes"][number]["lines"] }>(props);
  return {
    durationInFrames: t.total,
    fps: props.meta.fps,
    width: props.meta.width,
    height: props.meta.height,
  };
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="Short"
      component={Short}
      durationInFrames={900}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={defaultContent as Content}
      calculateMetadata={calculateMetadata}
    />
  );
};
