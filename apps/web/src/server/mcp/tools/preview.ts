// Local previews: the props a Remotion composition needs to play a video
// (used by `npm run studio -- <video>`, which opens it in Remotion Studio).

import { z } from "zod";
import { previewProps } from "../../core/preview";
import { ok } from "../results";
import { READ_ONLY, defineTool, videoArg, workspaceArg } from "./common";

export const getPreviewPropsTool = defineTool({
  name: "get_preview_props",
  title: "Get preview props",
  description:
    "The props to play a video locally with its composition: { spec, assets: assetId → signed URL, audio: lineId → { url, durationMs, words } } (ShortProps of @studio/renderer-remotion). Includes every stored image of the video and each line's up-to-date voice clip; lines without one play silent, timed by reading pace. The links expire (default 6 hours). Used by the `studio` command that opens a video in Remotion Studio; you rarely need it yourself.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    ttlHours: z.number().min(0.25).max(24).optional().describe("How long the links stay valid, in hours (default 6, at most 24)."),
  }),
  annotations: READ_ONLY,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const p = await previewProps(ctx, video, args.ttlHours ? Math.round(args.ttlHours * 3600) : undefined);
    const clips = Object.keys(p.props.audio).length;
    const voice = p.silent ? "silent video" : `${clips} voice clip(s)${p.linesWithoutClip.length ? `, ${p.linesWithoutClip.length} line(s) without an up-to-date clip` : ""}`;
    const missing = p.missingImages.length ? ` Not uploaded: ${p.missingImages.join(", ")}.` : "";
    return ok(`Preview props for #${video.number} "${video.title}" (${video.styleId} v${video.styleVersion}, ${video.size}): ${p.images.length} image(s), ${voice}. Links valid until ${p.expiresAt}.${missing}`, {
      video: { id: video.id, number: video.number, title: video.title, style: video.styleId, styleVersion: video.styleVersion, size: video.size, link: `${session.appUrl()}/videos/${video.number}` },
      props: p.props,
      images: p.images,
      missingImages: p.missingImages,
      silent: p.silent,
      linesWithoutClip: p.linesWithoutClip,
      expiresAt: p.expiresAt,
    });
  },
});

export const previewTools = [getPreviewPropsTool];
