// Assets (images from a URL or uploaded from disk), worker jobs, and looking at stills.

import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { buildTimeline } from "@studio/video-spec";
import { addImageFromUrl, assetSummary, createUpload } from "../../core/media";
import { queueJob } from "../../core/jobs";
import { syncStepStatus } from "../../core/change";
import { loadVideoState } from "../../core/state";
import { pickEvenly, shellQuote } from "../refs";
import { fail, ok } from "../results";
import { READ_ONLY, WRITE, defineTool, videoArg, workspaceArg } from "./common";

const provenance = {
  license: z
    .string()
    .min(1)
    .describe('Licence exactly as the source states it, e.g. "CC BY-SA 4.0", "Public domain", "© NASA, free for editorial use", "Own work". Required for images.'),
  author: z.string().min(1).describe('Author or rights holder as it must be credited, e.g. "NASA/JPL-Caltech". Required for images.'),
  label: z
    .string()
    .optional()
    .describe('Short on-screen label when the image is not literal, e.g. "Archive photo, 2019" or "Illustration". Archive and illustrative images must be labelled.'),
  sourceUrl: z.string().optional().describe("Page the image comes from (the file page, not just the image URL), so a person can check the licence."),
};

export const addImageTool = defineTool({
  name: "add_image",
  title: "Add image from URL",
  description:
    "Store an image from a public URL on the video, with its licence and author. Returns `asset:<id>`: use exactly that string in the script wherever the style takes an image. Only use images whose licence allows this use (Wikimedia Commons, agency press kits, public domain, the subject's own press images); record the licence as the source states it. Never generate, edit or pass off an image as a photo of a real person; label archive and illustrative images. For a file on the user's disk use request_upload instead.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    url: z.string().describe("Direct link to the image file (JPEG, PNG, WebP, SVG or GIF, up to 20 MB)."),
    ...provenance,
    filename: z.string().optional().describe("File name to store; default from the URL."),
  }),
  annotations: { ...WRITE, openWorldHint: true },
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const asset = await addImageFromUrl(ctx, {
      videoId: video.id,
      url: args.url,
      filename: args.filename,
      license: args.license,
      author: args.author,
      label: args.label ?? null,
      sourceUrl: args.sourceUrl ?? null,
    });
    await ctx.repo.events.add(ctx.actor, "image.added", { assetId: asset.id, url: args.url, license: args.license }, video.id);
    await syncStepStatus(ctx, video.id);
    return ok(
      `Stored image as \`asset:${asset.id}\` on #${video.number} (${asset.contentType}, ${Math.round((asset.sizeBytes ?? 0) / 1024)} KB, licence ${asset.license}, by ${asset.author}). Use "asset:${asset.id}" in the script.`,
      { ...assetSummary(asset) },
    );
  },
});

export const requestUploadTool = defineTool({
  name: "request_upload",
  title: "Request upload link",
  description:
    "Get a signed upload link for a file on the local disk: an image you were given or a photo the user owns (kind image, the default: same licence rules as add_image), or a large asset file (kind svg, model, data or sound; e.g. a GLB or a WAV too big for upload_asset). Returns `asset:<id>` and a curl command that uploads the file; run it. The kind's checks run when the bytes arrive (an SVG is sanitised); a file that fails them is refused with the issues and not stored. Then use the asset like one from upload_asset.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    kind: z.enum(["image", "svg", "model", "data", "sound"]).optional().describe("What the file is; default image."),
    filename: z.string().min(1).describe("File name, e.g. \"launch.jpg\"."),
    contentType: z
      .string()
      .describe("MIME type. image: image/jpeg, image/png, image/webp, image/svg+xml or image/gif; svg: image/svg+xml; model: model/gltf-binary or model/gltf+json; data: text/csv or application/json; sound: audio/wav, audio/mpeg or audio/ogg."),
    sizeBytes: z.number().int().positive().optional(),
    localPath: z.string().optional().describe("Path of the file on disk, used to write the curl command."),
    ...provenance,
    license: provenance.license.optional(),
    author: provenance.author.optional(),
  }),
  annotations: WRITE,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const kind = args.kind ?? "image";
    if (kind === "image" && (!args.license || !args.author)) return fail("An image needs its licence and author (as the source states them).");
    const { asset, uploadUrl } = await createUpload(ctx, {
      videoId: video.id,
      kind,
      filename: args.filename,
      contentType: args.contentType,
      sizeBytes: args.sizeBytes,
      provenance: { license: args.license, author: args.author, label: args.label ?? null, sourceUrl: args.sourceUrl ?? null },
    });
    await ctx.repo.events.add(ctx.actor, kind === "image" ? "image.upload_requested" : "asset.upload_requested", { assetId: asset.id, filename: args.filename, kind }, video.id);
    const path = args.localPath ?? args.filename;
    const curl = `curl -sS -f -X PUT -H ${shellQuote(`Content-Type: ${args.contentType}`)} --data-binary @${shellQuote(path)} ${shellQuote(uploadUrl)}`;
    return ok(
      `Upload link for \`asset:${asset.id}\` (valid 1 hour). Run:\n\n\`\`\`sh\n${curl}\n\`\`\`\n\nAfter it succeeds, use "asset:${asset.id}" in the script.`,
      { assetId: asset.id, ref: `asset:${asset.id}`, uploadUrl, method: "PUT", headers: { "Content-Type": args.contentType }, curl },
    );
  },
});

// ---------------------------------------------------------------------------

export const queueJobTool = defineTool({
  name: "queue_job",
  title: "Queue worker job",
  description:
    "Ask a worker for work on a video: `stills` (a few rendered frames, fast: use them to check layout before anyone approves the script), `tts` (voice clips for lines that are missing or out of date), or `render` (the video; quality draft by default; the final render waits until the Preview stop is approved, and entering Render queues it anyway). Needs a valid saved script; stills and render need every referenced asset uploaded. If no worker is online the job waits. Follow with get_job; for stills, then get_stills.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    type: z.enum(["stills", "tts", "render"]),
    quality: z.enum(["draft", "final"]).optional().describe("render only; default draft."),
    frames: z.array(z.number().int().min(0)).optional().describe("stills only: frame numbers to render; default one per scene."),
    lineIds: z.array(z.string()).optional().describe("tts only: just these lines."),
    force: z.boolean().optional().describe("tts only: regenerate clips even if up to date."),
  }),
  annotations: WRITE,
  async run(args, session) {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const r = await queueJob(ctx, video.id, args.type, { quality: args.quality, frames: args.frames, lineIds: args.lineIds, force: args.force });
    if (!r.job) return ok(r.message, { queued: false, message: r.message });
    return ok(`${r.message} Job \`${r.job.id}\` (${args.type}) for #${video.number}. Check it with get_job.`, { queued: true, jobId: r.job.id, type: args.type, message: r.message });
  },
});

export const getJobTool = defineTool({
  name: "get_job",
  title: "Get job",
  description: "Status of a worker job: queued, running (with progress), done, failed (with the error) or cancelled.",
  input: z.object({ workspace: workspaceArg, job: z.string().describe("Job id from queue_job, move_video or get_video.") }),
  annotations: READ_ONLY,
  async run(args, session) {
    const ctx = await session.ctx(args.workspace);
    const j = await ctx.repo.jobs.get(args.job.trim());
    if (!j) return fail(`Job ${args.job} not found in this workspace.`);
    const video = await ctx.repo.videos.get(j.videoId);
    const workers = await ctx.repo.workers.list();
    const online = workers.some((w) => w.lastSeenAt && Date.now() - new Date(w.lastSeenAt).getTime() < 60_000);
    const pct = Math.round(j.progress * 100);
    let text = `Job \`${j.id}\` (${j.type}) for #${video?.number ?? "?"}: **${j.status}**`;
    if (j.status === "running") text += ` ${pct}%${j.message ? ` · ${j.message}` : ""}`;
    if (j.status === "queued") text += online ? " · a worker is online and will pick it up shortly." : " · no worker is online; it runs when one comes on.";
    if (j.error) text += `\nError: ${j.error}`;
    if (j.status === "done" && j.type === "stills") text += "\nLook at the frames with get_stills.";
    if (j.status === "done" && j.type === "asset_still") text += "\nLook at the asset with preview_asset.";
    return ok(text, {
      id: j.id,
      type: j.type,
      status: j.status,
      progress: j.progress,
      message: j.message,
      error: j.error,
      attempts: j.attempts,
      videoNumber: video?.number ?? null,
      workerOnline: online,
      createdAt: j.createdAt.toISOString(),
      finishedAt: j.finishedAt?.toISOString() ?? null,
    });
  },
});

// ---------------------------------------------------------------------------

const MAX_IMAGE_BYTES = 3_500_000; // ~4.7 MB as base64: under the 5 MB per-image limit of Claude.
const MAX_TOTAL_BYTES = 14_000_000;

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

export const getStillsTool = defineTool({
  name: "get_stills",
  title: "Look at stills",
  description:
    "Returns the latest rendered stills of a video as images so you can look at the frames: check for clipped or overflowing text, empty areas, a wrong or badly cropped image, unreadable subtitles, wrong names or numbers on screen. Fix the script and queue stills again until they look right, before anyone renders the full video. Says whether the stills match the current script.",
  input: z.object({
    workspace: workspaceArg,
    video: videoArg,
    max: z.number().int().min(1).max(10).optional().describe("Most images to return (default 6), evenly spread over the video."),
    frames: z.array(z.number().int().min(0)).optional().describe("Return the stills nearest to these frame numbers instead."),
  }),
  annotations: READ_ONLY,
  async run(args, session): Promise<CallToolResult> {
    const { ctx, video } = await session.video(args.workspace, args.video);
    const state = await loadVideoState(ctx, video);
    const stills = state.latestStills;
    if (stills.length === 0) {
      return fail(`#${video.number} has no stills yet. Queue them with queue_job type "stills" (needs a valid saved script and its images), then wait for get_job to say done.`);
    }
    let picked = stills;
    if (args.frames?.length) {
      const seen = new Set<string>();
      picked = [];
      for (const f of args.frames) {
        const best = [...stills].sort((a, b) => Math.abs((a.frame ?? 0) - f) - Math.abs((b.frame ?? 0) - f))[0]!;
        if (!seen.has(best.id)) {
          seen.add(best.id);
          picked.push(best);
        }
      }
      picked = picked.slice(0, args.max ?? 10);
    } else picked = pickEvenly(stills, args.max ?? 6);

    const lineDurationsMs = Object.fromEntries(Object.entries(state.audio).map(([k, v]) => [k, v.durationMs]));
    const timeline = state.spec ? buildTimeline(state.spec, { lineDurationsMs }) : null;
    const sceneAt = (frame: number | null) => {
      if (frame === null || !timeline) return null;
      return timeline.scenes.find((s) => frame >= s.startFrame && frame < s.endFrame) ?? null;
    };

    const content: CallToolResult["content"] = [];
    const skipped: string[] = [];
    const described: { id: string; frame: number | null; sceneId: string | null; sceneType: string | null }[] = [];
    let total = 0;
    for (const s of picked) {
      const obj = await ctx.env.MEDIA.get(s.r2Key);
      if (!obj) {
        skipped.push(`frame ${s.frame}: file missing`);
        continue;
      }
      const buf = await obj.arrayBuffer();
      if (buf.byteLength > MAX_IMAGE_BYTES || total + buf.byteLength > MAX_TOTAL_BYTES) {
        skipped.push(`frame ${s.frame}: too large to return (${Math.round(buf.byteLength / 1024)} KB)`);
        continue;
      }
      total += buf.byteLength;
      const scene = sceneAt(s.frame);
      const secs = timeline && s.frame !== null ? ` (${(s.frame / timeline.fps).toFixed(1)}s)` : "";
      content.push({ type: "text", text: `Frame ${s.frame ?? "?"}${secs}${scene ? ` · scene ${scene.sceneId} (${scene.type})` : ""}:` });
      content.push({ type: "image", data: toBase64(buf), mimeType: s.contentType || "image/png" });
      described.push({ id: s.id, frame: s.frame, sceneId: scene?.sceneId ?? null, sceneType: scene?.type ?? null });
    }
    const header = `Stills of #${video.number} "${video.title}": showing ${described.length} of ${stills.length}. ${
      state.stillsFresh ? "They match the current script." : "They are OUT OF DATE: the script, images or audio changed since. Queue new stills to see the current version."
    }${skipped.length ? `\nSkipped: ${skipped.join("; ")}.` : ""}`;
    return { content: [{ type: "text", text: header }, ...content], structuredContent: { total: stills.length, fresh: state.stillsFresh, stills: described, skipped } };
  },
});

export const mediaTools = [addImageTool, requestUploadTool, queueJobTool, getJobTool, getStillsTool];
