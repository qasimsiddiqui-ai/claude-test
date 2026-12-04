// What a local preview of a video needs: its spec and signed links to its
// images and up-to-date voice clips, in the composition's props shape
// (`ShortProps` in @studio/renderer-remotion). Used by the `studio` command
// (apps/worker/src/studio) to open a video in Remotion Studio.

import type { VideoRow } from "@studio/db";
import { assetRef, type VideoSpec } from "@studio/video-spec";
import type { Ctx } from "../context";
import { InputError, readUrl } from "./media";
import { loadVideoState } from "./state";

/** Same shape as `ShortProps` in @studio/renderer-remotion (the web app does not import it). */
export type PreviewProps = {
  spec: VideoSpec;
  assets: Record<string, string>;
  audio: Record<string, { url: string; durationMs: number; words?: { word: string; startMs: number; endMs: number }[] }>;
};

const PREVIEW_URL_TTL_SECONDS = 6 * 60 * 60;

/**
 * The spec plus links to every ready image of the video (not only the ones the
 * script uses, so a person can swap one image for another) and to each line's
 * up-to-date clip. Lines without one are left out and play silent.
 */
export async function previewProps(ctx: Ctx, video: VideoRow, ttlSeconds = PREVIEW_URL_TTL_SECONDS) {
  const state = await loadVideoState(ctx, video);
  if (!state.spec) throw new InputError(`#${video.number} has no script that passes the style's schema yet, so there is nothing to preview.`);

  const [assets, audio] = await Promise.all([
    Promise.all([...state.images, ...state.descriptionAssets].map(async (a) => [a.id, await readUrl(ctx, a, ttlSeconds)] as const)),
    Promise.all(Object.entries(state.audio).map(async ([lineId, a]) => [lineId, { url: await readUrl(ctx, { id: a.assetId }, ttlSeconds), durationMs: a.durationMs, ...(a.words ? { words: a.words } : {}) }] as const)),
  ]);
  const props: PreviewProps = { spec: state.spec, assets: Object.fromEntries(assets), audio: Object.fromEntries(audio) };
  return {
    props,
    images: state.images.map((a) => ({ id: a.id, ref: assetRef(a.id), label: a.label, filename: a.filename, used: state.usedImageIds.includes(a.id) })),
    missingImages: state.missingImages.map(assetRef),
    silent: state.silent,
    linesWithoutClip: state.silent ? [] : state.lines.filter((l) => !l.fresh).map((l) => l.lineId),
    expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
  };
}
