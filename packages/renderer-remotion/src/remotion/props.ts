import type { VideoSpec } from "@studio/video-spec";

/** Input props of the root composition "Short". */
export type ShortProps = {
  spec: VideoSpec;
  /** assetId -> URL the browser can load. "asset:<id>" strings in the spec resolve through it. */
  assets: Record<string, string>;
  /** lineId -> clip URL and measured length. Lines without an entry are silent and timed by reading pace. */
  audio: Record<string, { url: string; durationMs: number }>;
};

export const lineDurations = (audio: ShortProps["audio"]): Record<string, number> =>
  Object.fromEntries(Object.entries(audio ?? {}).map(([id, a]) => [id, a.durationMs]));
