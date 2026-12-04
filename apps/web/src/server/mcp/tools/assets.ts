// A video's own description assets (ADR-0002): upload_asset stores one after
// its style's checks; preview_asset shows it alone in the style.

import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/server";
import type { AssetIssue } from "@studio/formats";
import { assetKindsOf, assetPreviews, getDescriptionAsset, queueAssetPreview, uploadAsset } from "../../core/assets";
import { fail, ok } from "../results";
import { WRITE, defineTool, videoArg, workspaceArg } from "./common";
import { toBase64 } from "./media";

const issueLines = (issues: AssetIssue[]) => issues.map((i) => `- ${i.severity === "error" ? "**error**" : "warning"} \`${i.code}\`${i.path?.length ? ` at ${i.path.join(".")}` : ""}: ${i.message}`).join("\n");

export const uploadAssetTool = defineTool({
  name: "upload_asset",
  title: "Upload asset",
  description:
    'Store an asset the video\'s style restyles at render, after the style\'s checks: today a parts-kit object (kind "parts": JSON assembled from the style\'s parts kit, each part with a palette role, never colours or code; read get_style\'s parts kit first). Returns `asset:<id>` to put in the script (Pixel Machine: meta.object) and the checks: errors refuse the upload, warnings say what restyling cannot fix (thin parts, missing glyphs, too many triangles). Then look at it with preview_asset. Uploading again stores a new asset; point the script at the new id.',
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    kind: z.literal("parts").describe('The asset kind. "parts" for a parts-kit object (SVG and glTF come later).'),
    name: z.string().min(1).max(80).describe('What it is, e.g. "RSA padlock".'),
    content: z.union([z.string(), z.record(z.string(), z.unknown())]).describe("The asset: the parts-kit object as JSON (an object, or a JSON string)."),
  }),
  annotations: WRITE,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const r = await uploadAsset(ctx, video.id, { kind: args.kind, name: args.name, value: args.content });
    if (!r.ok || !r.asset)
      return fail(`Not stored: the ${args.kind} asset fails its checks for ${video.styleId} v${video.styleVersion}. Fix these and upload again:\n\n${issueLines(r.issues)}`, {
        stored: false,
        issues: r.issues,
        summary: r.summary ?? null,
      });
    const warnings = r.issues.filter((i) => i.severity === "warning");
    const s = r.summary as { parts?: number; triangles?: number; ids?: string[]; explodes?: string[] } | undefined;
    return ok(
      `Stored \`asset:${r.asset.id}\` ("${args.name}") on #${video.number}${s ? `: ${s.parts} parts, about ${s.triangles} triangles${s.explodes?.length ? `, ${s.explodes.length} explode` : ", no explode description"}` : ""}.${
        warnings.length ? `\n\nWarnings (restyling cannot fix these):\n${issueLines(warnings)}` : " No warnings."
      }\n\nPut "asset:${r.asset.id}" in the script (Pixel Machine: meta.object) and check it with preview_asset.${s?.ids ? `\nPart ids: ${s.ids.join(", ")}.` : ""}`,
      { stored: true, assetId: r.asset.id, ref: `asset:${r.asset.id}`, issues: r.issues, summary: r.summary ?? null, kinds: assetKindsOf(video).map((k) => k.kind) },
    );
  },
});

export const previewAssetTool = defineTool({
  name: "preview_asset",
  title: "Preview asset",
  description:
    "Look at one asset alone in the video's style and size, restyled as the render will draw it: a parts-kit object assembled and exploded. If up-to-date stills exist they are returned as images; otherwise a worker job is queued (it takes a minute or more on a CPU worker): follow it with get_job, then call preview_asset again. Check proportions, roles (colours), outlines, the explode offsets and anything thinner than a pixel, and fix the asset with upload_asset.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    asset: z.string().describe('The asset: "asset:<id>" or its id, from upload_asset.'),
    refresh: z.boolean().optional().describe("Queue new stills even when up-to-date ones exist."),
  }),
  annotations: WRITE,
  async run(args, session): Promise<CallToolResult> {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const asset = await getDescriptionAsset(ctx, video.id, args.asset);
    const pv = await assetPreviews(ctx, video, asset);
    if (pv.fresh && !args.refresh) {
      const content: CallToolResult["content"] = [{ type: "text", text: `asset:${asset.id} ("${asset.label ?? asset.filename}") in ${video.styleId} v${video.styleVersion} at ${video.size}, restyled:` }];
      for (const s of pv.stills) {
        const obj = await ctx.env.MEDIA.get(s.r2Key);
        if (!obj) continue;
        const raw = obj as unknown as { arrayBuffer?: () => Promise<ArrayBuffer> };
        const buf = raw.arrayBuffer ? await raw.arrayBuffer() : (obj as unknown as Uint8Array).slice().buffer;
        content.push({ type: "text", text: `${(s.meta as { view?: string } | null)?.view ?? "view"}:` });
        content.push({ type: "image", data: toBase64(buf), mimeType: "image/png" });
      }
      return { content, structuredContent: { assetId: asset.id, fresh: true, stills: pv.stills.map((s) => ({ id: s.id, view: (s.meta as { view?: string } | null)?.view ?? null })) } };
    }
    const running = (await ctx.repo.jobs.activeForVideo(video.id, "asset_still")).find((j) => (j.params as { assetId?: string } | null)?.assetId === asset.id);
    if (running && !args.refresh)
      return ok(`A preview of asset:${asset.id} is ${running.status}${running.status === "running" ? ` (${Math.round(running.progress * 100)}%)` : ""}: job \`${running.id}\`. Call preview_asset again when get_job says done.`, {
        assetId: asset.id,
        fresh: false,
        jobId: running.id,
        status: running.status,
      });
    const q = await queueAssetPreview(ctx, video.id, asset.id);
    return ok(
      `${q.message} Job \`${q.job.id}\` draws asset:${asset.id} alone in ${video.styleId} v${video.styleVersion} at ${video.size} (assembled and exploded). Follow it with get_job, then call preview_asset again to see the stills.${pv.stills.length ? " (The stills from before are out of date.)" : ""}`,
      { assetId: asset.id, fresh: false, queued: true, jobId: q.job.id, message: q.message },
    );
  },
});

export const assetTools = [uploadAssetTool, previewAssetTool];
