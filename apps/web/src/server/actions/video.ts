"use server";

// Server actions behind the video page (/videos/[id]). Each one returns
// { ok, error?, issues? } and never throws to the client; the page re-fetches
// GET /api/videos/[id] afterwards.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { StageSchema } from "@studio/contracts";
import { estimateDurationSeconds, type Issue } from "@studio/video-spec";
import { requirePageCtx } from "../context";
import { cancelJob, queueJob } from "../core/jobs";
import { addImageFromUrl, createUpload, InputError, updateImageProvenance } from "../core/media";
import {
  addComment,
  approveVideo,
  archiveVideo,
  checkScript,
  getVideoOrThrow,
  markReviewed,
  moveVideo,
  saveResearch,
  saveScript,
  setVoice,
  updateFinal,
  updateIdea,
} from "../core/pipeline";
import { SILENT_PROVIDER } from "../core/state";
import { attempt, type ActionResult } from "./result";

const Id = z.string().min(1).max(100);

function touched() {
  revalidatePath("/board");
  revalidatePath("/");
}

// ---------------------------------------------------------------------------
// Idea

const IdeaPatch = z.object({
  title: z.string().max(200).optional(),
  angle: z.string().max(4000).nullable().optional(),
  formatId: z.string().min(1).optional(),
  assigneeId: z.string().nullable().optional(),
});

export async function updateIdeaAction(videoId: string, patch: z.input<typeof IdeaPatch>): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const data = IdeaPatch.parse(patch);
    if (data.assigneeId) {
      const members = await ctx.repo.members.list();
      if (!members.some((m) => m.userId === data.assigneeId)) throw new InputError("That person is not in this workspace.");
    }
    await updateIdea(ctx, Id.parse(videoId), data);
    touched();
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// Research

const SourceInput = z.object({
  fact: z.string().trim().min(1, "Every source needs the fact it supports.").max(2000),
  url: z.string().trim().min(1, "Every source needs a link.").max(2000),
  title: z.string().trim().max(500).nullable().optional(),
  publisher: z.string().trim().max(200).nullable().optional(),
  publishedAt: z.string().trim().max(40).nullable().optional(),
});

const ResearchInput = z.object({
  brief: z.string().max(100_000),
  sources: z.array(SourceInput).max(200),
  ready: z.boolean().optional(),
});

export async function saveResearchAction(videoId: string, input: z.input<typeof ResearchInput>): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const data = ResearchInput.parse(input);
    await saveResearch(ctx, Id.parse(videoId), {
      brief: data.brief,
      ready: data.ready,
      sources: data.sources.map((s) => ({
        fact: s.fact,
        url: s.url,
        title: s.title || null,
        publisher: s.publisher || null,
        publishedAt: s.publishedAt || null,
      })),
    });
    touched();
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// Script

export async function validateScriptAction(
  videoId: string,
  spec: unknown,
): Promise<ActionResult<{ valid: boolean; issues: Issue[]; estimatedSeconds: number | null }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const video = await getVideoOrThrow(ctx, Id.parse(videoId));
    const result = checkScript(video, spec);
    let estimatedSeconds: number | null = null;
    if (result.spec) {
      try {
        estimatedSeconds = estimateDurationSeconds(result.spec);
      } catch {
        estimatedSeconds = null;
      }
    }
    return { ok: true, valid: result.ok, issues: result.issues, estimatedSeconds };
  });
}

export async function saveScriptAction(
  videoId: string,
  spec: unknown,
  opts: { allowErrors?: boolean } = {},
): Promise<ActionResult<{ saved: boolean; issues: Issue[] }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const res = await saveScript(ctx, Id.parse(videoId), spec, { allowErrors: Boolean(opts.allowErrors) });
    if (res.saved) touched();
    return { ok: true, saved: res.saved, issues: res.issues };
  });
}

// ---------------------------------------------------------------------------
// Images

const Provenance = z.object({
  license: z.string().trim().min(1, "Give the licence.").max(200),
  author: z.string().trim().min(1, "Give the author.").max(200),
  sourceUrl: z.string().trim().max(2000).nullable().optional(),
  label: z.string().trim().max(200).nullable().optional(),
});

function checkLink(url: string | null | undefined, what: string) {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    return u.toString();
  } catch {
    throw new InputError(`${what} must be an http(s) link.`);
  }
}

const UploadInput = z.object({
  filename: z.string().trim().min(1).max(300),
  contentType: z.string().min(1).max(100),
  sizeBytes: z.number().int().nonnegative(),
  provenance: Provenance,
});

export async function createImageUploadAction(
  videoId: string,
  input: z.input<typeof UploadInput>,
): Promise<ActionResult<{ assetId: string; uploadUrl: string }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const data = UploadInput.parse(input);
    const video = await getVideoOrThrow(ctx, Id.parse(videoId));
    const { asset, uploadUrl } = await createUpload(ctx, {
      videoId: video.id,
      kind: "image",
      filename: data.filename,
      contentType: data.contentType,
      sizeBytes: data.sizeBytes,
      provenance: { ...data.provenance, sourceUrl: checkLink(data.provenance.sourceUrl, "Source link"), label: data.provenance.label || null },
    });
    await ctx.repo.events.add(ctx.actor, "image.uploaded", { assetId: asset.id, filename: data.filename }, video.id);
    return { ok: true, assetId: asset.id, uploadUrl };
  });
}

const FromUrlInput = Provenance.extend({ url: z.string().trim().min(1, "Paste the image link.").max(2000) });

export async function addImageFromUrlAction(
  videoId: string,
  input: z.input<typeof FromUrlInput>,
): Promise<ActionResult<{ assetId: string }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const data = FromUrlInput.parse(input);
    const video = await getVideoOrThrow(ctx, Id.parse(videoId));
    const url = checkLink(data.url, "The image link")!;
    const asset = await addImageFromUrl(ctx, {
      videoId: video.id,
      url,
      license: data.license,
      author: data.author,
      sourceUrl: checkLink(data.sourceUrl, "Source link") ?? url,
      label: data.label || null,
    });
    await ctx.repo.events.add(ctx.actor, "image.added", { assetId: asset.id, filename: asset.filename }, video.id);
    touched();
    return { ok: true, assetId: asset.id };
  });
}

export async function updateImageAction(videoId: string, assetId: string, input: z.input<typeof Provenance>): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const data = Provenance.parse(input);
    const video = await getVideoOrThrow(ctx, Id.parse(videoId));
    await updateImageProvenance(ctx, video.id, Id.parse(assetId), {
      license: data.license,
      author: data.author,
      sourceUrl: checkLink(data.sourceUrl, "Source link"),
      label: data.label || null,
    });
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// Audio and jobs

const VoiceInput = z
  .object({ provider: z.string().trim().min(1).max(60), voiceId: z.string().trim().min(1, "Give a voice id.").max(120) })
  .nullable();

/** `null` = use the workspace default; `"silent"` = no voice. */
export async function setVoiceAction(videoId: string, voice: z.input<typeof VoiceInput> | "silent"): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const value = voice === "silent" ? { provider: SILENT_PROVIDER, voiceId: SILENT_PROVIDER } : VoiceInput.parse(voice);
    await setVoice(ctx, Id.parse(videoId), value);
    touched();
    return { ok: true };
  });
}

const QueueInput = z.object({
  type: z.enum(["tts", "stills", "render"]),
  lineIds: z.array(z.string()).max(500).optional(),
  frames: z.array(z.number().int().min(0)).max(100).optional(),
  quality: z.enum(["draft", "final"]).optional(),
  force: z.boolean().optional(),
});

export async function queueJobAction(
  videoId: string,
  input: z.input<typeof QueueInput>,
): Promise<ActionResult<{ jobId: string | null; message: string }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const { type, ...params } = QueueInput.parse(input);
    const res = await queueJob(ctx, Id.parse(videoId), type, params);
    touched();
    return { ok: true, jobId: res.job?.id ?? null, message: res.message };
  });
}

export async function cancelJobAction(jobId: string): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    await cancelJob(ctx, Id.parse(jobId));
    touched();
    return { ok: true };
  });
}

export async function markReviewedAction(videoId: string, what: "audio" | "video"): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    await markReviewed(ctx, Id.parse(videoId), z.enum(["audio", "video"]).parse(what));
    touched();
    return { ok: true };
  });
}

// ---------------------------------------------------------------------------
// Stage, final, comments

export async function moveVideoToAction(
  videoId: string,
  to: string,
): Promise<ActionResult<{ stage: string; queued: number }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const res = await moveVideo(ctx, Id.parse(videoId), StageSchema.parse(to));
    if (!res.moved) {
      return { ok: false, error: "This card cannot move on yet.", issues: res.issues, blockedAt: res.blockedAt };
    }
    touched();
    return { ok: true, stage: res.video.stage, queued: res.queued.length };
  });
}

const FinalPatch = z.object({
  caption: z.string().max(5000).nullable().optional(),
  hashtags: z.string().max(2000).nullable().optional(),
  items: z.record(z.string(), z.boolean()).optional(),
});

export async function updateFinalAction(videoId: string, patch: z.input<typeof FinalPatch>): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const data = FinalPatch.parse(patch);
    await updateFinal(ctx, Id.parse(videoId), data);
    touched();
    return { ok: true };
  });
}

export async function approveVideoAction(videoId: string): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const res = await approveVideo(ctx, Id.parse(videoId));
    if (!res.approved) return { ok: false, error: "The video cannot be approved yet.", issues: res.issues };
    touched();
    return { ok: true };
  });
}

export async function archiveVideoAction(videoId: string): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    await archiveVideo(ctx, Id.parse(videoId));
    touched();
    return { ok: true };
  });
}

export async function addCommentAction(videoId: string, body: string, stage?: string | null): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    await addComment(ctx, Id.parse(videoId), z.string().max(10_000).parse(body), StageSchema.nullish().parse(stage));
    return { ok: true };
  });
}
