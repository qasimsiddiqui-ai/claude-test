// A video's own description assets (ADR-0002): upload_asset stores one after
// its style's checks; preview_asset shows it alone in the style.

import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/server";
import type { AssetIssue } from "@studio/formats";
import { assetPreviews, getDescriptionAsset, queueAssetPreview, uploadAsset, uploadKindsFor } from "../../core/assets";
import { fail, ok } from "../results";
import { WRITE, defineTool, videoArg, workspaceArg } from "./common";
import { toBase64 } from "./media";

const issueLines = (issues: AssetIssue[]) => issues.map((i) => `- ${i.severity === "error" ? "**error**" : "warning"} \`${i.code}\`${i.path?.length ? ` at ${i.path.join(".")}` : ""}: ${i.message}`).join("\n");

const KIND_HELP = `Kinds:
- "parts": a parts-kit object (JSON from the style's parts kit, each part with a palette role, never colours or code; read get_style's parts kit). Styles that draw objects only.
- "svg": an SVG illustration as text. Sanitised: scripts, event handlers, <foreignObject>, external links and url()s, embedded pages and animation are removed (the result lists what). Give it a viewBox.
- "model": a 3D model: glTF JSON with embedded base64 buffers as content, or a GLB as contentBase64. No external files, no Draco/meshopt; limits on triangles and textures. The style replaces its materials (Pixel Machine: each material becomes the palette role nearest its colour, or the role it is named after), scales it to fit, and explodes it by node: give each part its own named node.
- "data": a table for a chart: CSV text, or JSON (row objects, or { columns, rows }). Stored as { columns, rows } with column types.
- "sound": an audio file (WAV, MP3, Ogg) as contentBase64: music or an effect made for this video. Its length is measured.
- "sound_recipe": JSON the worker generates music and effects from (the schema is in get_style, under assets): generator, tempo, key, chords, sections, instruments by role, effect cues, mix.
Larger binary files: request_upload with the kind gives a signed link; the same checks run when the bytes arrive.`;

/** How preview_asset draws each kind, for its answer. */
const PREVIEW_AS: Record<string, string> = {
  parts: "assembled and exploded",
  model: "assembled and exploded",
  svg: "as the style shows it",
  data: "as a chart",
  image: "in its frame with its credit",
};

export const uploadAssetTool = defineTool({
  name: "upload_asset",
  title: "Upload asset",
  description: `Store an asset for a video after its checks (ADR: an asset is description, never code). Errors refuse it and nothing is stored; warnings say what restyling cannot fix. Returns \`asset:<id>\`: put it in the script where the style takes that kind (Pixel Machine: meta.object for a parts object or a model, a scene's pictures for an SVG; Paper: an illustration's svg, a chart's data.table), or name a sound or recipe in save_script's sound.music / sound.effects (ref). Look at parts objects, models, SVGs and data tables with preview_asset. Uploading again stores a new asset; point the script at the new id. To reuse something from the Library, use use_library_item instead of uploading again.\n\n${KIND_HELP}`,
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    kind: z.enum(["parts", "svg", "model", "data", "sound", "sound_recipe"]).describe("The asset kind (see the tool description)."),
    name: z.string().min(1).max(80).describe('What it is, e.g. "RSA padlock", "Gold price 2000-2024".'),
    content: z
      .union([z.string(), z.record(z.string(), z.unknown()), z.array(z.unknown())])
      .optional()
      .describe("Text or JSON content: the parts object, the SVG text, glTF JSON, a CSV or JSON table, a sound recipe."),
    contentBase64: z.string().optional().describe("Binary content as base64 (a GLB, an audio file). At most a few MB here; larger files go through request_upload."),
    contentType: z.string().optional().describe('Only when the kind can arrive in two forms and the content does not say which: "text/csv" or "application/json" for data.'),
    license: z.string().max(200).optional().describe("Licence, when you did not make it yourself (e.g. a CC0 model)."),
    author: z.string().max(200).optional(),
    sourceUrl: z.string().max(2000).optional(),
  }),
  annotations: WRITE,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    if (args.content === undefined && args.contentBase64 === undefined) return fail("Give the asset as content (text or JSON) or contentBase64.");
    const r = await uploadAsset(ctx, video.id, {
      kind: args.kind,
      name: args.name,
      value: args.content,
      base64: args.contentBase64,
      contentType: args.contentType,
      provenance: { license: args.license, author: args.author, sourceUrl: args.sourceUrl },
    });
    if (!r.ok || !r.asset)
      return fail(`Not stored: the ${args.kind} asset fails its checks for #${video.number} (${video.styleId} v${video.styleVersion}). Fix these and upload again:\n\n${issueLines(r.issues)}`, {
        stored: false,
        issues: r.issues,
        summary: r.summary ?? null,
      });
    const warnings = r.issues.filter((i) => i.severity === "warning");
    const kinds = uploadKindsFor(video).map((k) => k.kind);
    const restyle = ((r.summary ?? {}) as { restyle?: string[] }).restyle;
    return ok(
      `Stored \`asset:${r.asset.id}\` ("${args.name}", ${args.kind}) on #${video.number}: ${summaryLine(args.kind, r.summary)}.${
        warnings.length ? `\n\nWarnings (restyling cannot fix these):\n${issueLines(warnings)}` : " No warnings."
      }${restyle?.length ? `\n\nRestyled by ${video.styleId} v${video.styleVersion}:\n${restyle.map((l) => `- ${l}`).join("\n")}` : ""}\n\n${nextLine(args.kind, r.asset.id)}`,
      { stored: true, assetId: r.asset.id, ref: `asset:${r.asset.id}`, kind: args.kind, issues: r.issues, summary: r.summary ?? null, kinds },
    );
  },
});

/** One line about what the checks measured. */
function summaryLine(kind: string, summary: unknown): string {
  const s = (summary ?? {}) as Record<string, unknown>;
  switch (kind) {
    case "parts":
      return `${s.parts} parts, about ${s.triangles} triangles${(s.explodes as unknown[] | undefined)?.length ? `, ${(s.explodes as unknown[]).length} explode` : ", no explode description"}${Array.isArray(s.ids) ? `. Part ids: ${(s.ids as string[]).join(", ")}` : ""}`;
    case "svg":
      return `${s.elements} elements kept (${s.paths} paths, ${s.texts} texts)${s.viewBox ? `, viewBox ${(s.viewBox as number[]).join(" ")}` : ""}`;
    case "model": {
      const b = s.bounds as { size: number[] } | null;
      return `${String(s.format).toUpperCase()}, ${s.triangles} triangles, ${s.meshes} meshes, ${(s.materials as string[]).length} materials, ${s.textures} textures${b ? `, size ${b.size.map((n) => +n.toPrecision(3)).join(" × ")}` : ""}`;
    }
    case "data":
      return `${s.rows} rows; columns ${(s.columns as { name: string; type: string }[]).map((c) => `${c.name} (${c.type})`).join(", ")}`;
    case "sound":
      return `${s.codec}, ${((s.durationMs as number) / 1000).toFixed(1)} s, ${s.sampleRate} Hz, ${s.channels === 1 ? "mono" : "stereo"}`;
    case "sound_recipe":
      return `${s.generator} at ${s.bpm} bpm in ${s.key}, ${s.bars} bars, ${(s.instruments as string[]).join(", ")}, ${s.effects} effects`;
    default:
      return "stored";
  }
}

function nextLine(kind: string, id: string) {
  if (kind === "parts") return `Put "asset:${id}" in the script (Pixel Machine: meta.object) and check it with preview_asset.`;
  if (kind === "model") return `Look at it restyled with preview_asset (assembled and exploded), then put "asset:${id}" in the script where the style takes a 3D model (Pixel Machine: meta.object). If it is good enough to reuse, promote_asset puts it in the Library.`;
  if (kind === "svg") return `Look at it restyled with preview_asset, then put "asset:${id}" in the script where the style shows an SVG (Pixel Machine: a scene's pictures[].svg; Paper: an illustration scene's svg). If it is good enough to reuse, promote_asset puts it in the Library.`;
  if (kind === "sound" || kind === "sound_recipe") return `Name it in save_script's sound: music or effects with ref "asset:${id}" and a one-line reason.`;
  if (kind === "data") return `Put it in a chart as data: { table: "asset:${id}", label, columns } (Paper: line, bars, share) and look at it with preview_asset. If it is good enough to reuse, promote_asset puts it in the Library.`;
  return `Put "asset:${id}" in the script where the style takes ${kind === "model" ? "a 3D model" : "an SVG"}. If it is good enough to reuse, promote_asset puts it in the Library for later videos in this style.`;
}

export const previewAssetTool = defineTool({
  name: "preview_asset",
  title: "Preview asset",
  description:
    "Look at one asset alone in the video's style and size, restyled as the render will draw it: a parts-kit object or a 3D model assembled and exploded, an SVG as the style shows it (Pixel Machine: pixel art on a plate; Paper: line art), and in Paper a data table as a chart and an image in its paper frame with its credit. If up-to-date stills exist they are returned as images; otherwise a worker job is queued (it takes a minute or more on a CPU worker): follow it with get_job, then call preview_asset again. Check proportions, roles (colours), outlines, the explode offsets and anything thinner than a pixel, and fix the asset with upload_asset.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    asset: z.string().describe('The asset: "asset:<id>" or its id, from upload_asset.'),
    refresh: z.boolean().optional().describe("Queue new stills even when up-to-date ones exist."),
  }),
  annotations: WRITE,
  async run(args, session): Promise<CallToolResult> {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const asset = await getDescriptionAsset(ctx, video.id, args.asset, video);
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
      `${q.message} Job \`${q.job.id}\` draws asset:${asset.id} alone in ${video.styleId} v${video.styleVersion} at ${video.size} (${PREVIEW_AS[asset.kind] ?? "as the style shows it"}). Follow it with get_job, then call preview_asset again to see the stills.${pv.stills.length ? " (The stills from before are out of date.)" : ""}`,
      { assetId: asset.id, fresh: false, queued: true, jobId: q.job.id, message: q.message },
    );
  },
});

export const assetTools = [uploadAssetTool, previewAssetTool];
