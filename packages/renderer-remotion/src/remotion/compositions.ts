// Browser-safe entry: the compositions without the Node render adapter.
// The web app imports this (client side only) to preview a video with
// @remotion/player; the worker renders the same components with @remotion/renderer.

import { buildTimeline } from "@studio/video-spec";
import { lineDurations, type ShortProps } from "./props";

export { Short, SUPPORTED_FORMATS } from "./Short";
export { lineDurations, type ShortProps } from "./props";

/** Size, frame rate and length of a video, from its spec and clip lengths. */
export function shortMetadata(props: ShortProps) {
  const t = buildTimeline(props.spec, { lineDurationsMs: lineDurations(props.audio) });
  return {
    durationInFrames: Math.max(1, t.totalFrames),
    fps: t.fps,
    width: props.spec.meta.width ?? 1080,
    height: props.spec.meta.height ?? 1920,
  };
}
