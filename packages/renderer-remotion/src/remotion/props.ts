import { clipTimelineOptions, type RenderClip, type TimelineOptions, type VideoSpec } from "@studio/video-spec";

/** Input props of the root composition "Short". */
export type ShortProps = {
  spec: VideoSpec;
  /** assetId -> URL the browser can load. "asset:<id>" strings in the spec resolve through it. */
  assets: Record<string, string>;
  /** lineId -> clip URL, measured length and word timings. Lines without an entry are silent and timed by reading pace. */
  audio: Record<string, RenderClip>;
};

export const lineDurations = (audio: ShortProps["audio"]): Record<string, number> =>
  Object.fromEntries(Object.entries(audio ?? {}).map(([id, a]) => [id, a.durationMs]));

/** Timeline options from the clips: lengths and word timings (what buildTimeline needs). */
export const audioTimeline = (audio: ShortProps["audio"]): TimelineOptions => clipTimelineOptions(audio);
