"use server";

// Server actions behind the video page (/videos/[id]). Each one returns
// { ok, error?, issues? } and never throws to the client; the page re-fetches
// GET /api/videos/[id] afterwards. Approving a stop exists only here (ADR-0006):
// no MCP tool or API route calls approveStop.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { STOPS, StepSchema } from "@studio/contracts";
import { estimateDurationSeconds, LANGUAGES, SIZES, type Issue } from "@studio/video-spec";
import { requirePageCtx } from "../context";
import { approveStop, requestApproval, requestChanges } from "../core/approvals";
import { cancelJob, queueJob } from "../core/jobs";
import { addImageFromUrl, createUpload, InputError, updateImageProvenance } from "../core/media";
import { saveStepNote, StepNoteInputSchema } from "../core/notes";
import {
  addComment,
  archiveVideo,
  checkScript,
  getVideoOrThrow,
  moveVideo,
  saveResearch,
  saveScript,
  setSound,
  setVoice,
  updateFinal,
  updateIdea,
} from "../core/pipeline";
import { SoundPickSchema, SoundRecommendationSchema } from "../core/sound";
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
  styleId: z.string().min(1).optional(),
  size: z.enum(SIZES).optional(),
  language: z.enum(LANGUAGES).optional(),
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
// Assets: images with their licence and author (other kinds arrive through upload_asset and the Library)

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
// Voice, sound and jobs

const VoiceInput = z
  .object({ provider: z.string().trim().min(1).max(60), voiceId: z.string().trim().min(1, "Give a voice id.").max(120) })
  .nullable();

/**
 * The video's own voice. `null` = the style's default; `"none"` = no narration
 * (the Voice step is skipped). Changing it marks every clip out of date.
 */
export async function setVoiceAction(videoId: string, voice: z.input<typeof VoiceInput> | "none"): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    await setVoice(ctx, Id.parse(videoId), voice === "none" ? "none" : VoiceInput.parse(voice));
    touched();
    return { ok: true };
  });
}

/** Change the recommended music or effects (recommendations only until the Library and mixing exist). */
export async function setSoundAction(videoId: string, input: z.input<typeof SoundRecommendationSchema>): Promise<ActionResult<{ warnings: string[] }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const r = await setSound(ctx, Id.parse(videoId), SoundRecommendationSchema.parse(input));
    touched();
    return { ok: true, warnings: r.result.warnings };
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

// ---------------------------------------------------------------------------
// Steps, stops, step notes, final, comments

export async function moveVideoToAction(
  videoId: string,
  to: string,
): Promise<ActionResult<{ step: string; queued: number; skipped: string[] }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const res = await moveVideo(ctx, Id.parse(videoId), StepSchema.parse(to));
    if (!res.moved) {
      const error = res.waitingForApproval ? "This step is a stop: an owner or admin approves it first." : "This video cannot move on yet.";
      return { ok: false, error, issues: res.issues, blockedAt: res.blockedAt };
    }
    touched();
    return { ok: true, step: res.video.step, queued: res.queued.length, skipped: res.skipped };
  });
}

/** Ask an owner or admin to approve the stop the video waits at. */
export async function requestApprovalAction(videoId: string, note?: string | null): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const r = await requestApproval(ctx, Id.parse(videoId), { note: z.string().max(2000).nullish().parse(note) });
    if (!r.result.requested) {
      return r.result.alreadyApproved ? { ok: true } : { ok: false, error: "The stop's check does not pass yet.", issues: r.result.issues };
    }
    touched();
    return { ok: true };
  });
}

const ApproveInput = z.object({
  stop: z.enum(STOPS),
  /** At Script: the voice to confirm; "none" for no narration, null for the style's default. Leave out to keep it. */
  voice: z.union([z.literal("none"), VoiceInput]).optional(),
  music: SoundPickSchema.nullable().optional(),
  effects: z.array(SoundPickSchema).max(12).optional(),
  note: z.string().max(2000).nullish(),
});

/**
 * The approve button at Script and Preview: owners and admins only. Optionally
 * changes voice, music and effects first (Script), then moves the video on.
 */
export async function approveStopAction(
  videoId: string,
  input: z.input<typeof ApproveInput>,
): Promise<ActionResult<{ step: string | null; queued: number }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const data = ApproveInput.parse(input);
    const r = await approveStop(ctx, Id.parse(videoId), data);
    if (!r.approved) return { ok: false, error: "The stop's check does not pass yet.", issues: r.issues };
    touched();
    const move = r.move?.moved ? r.move : null;
    return { ok: true, step: move?.video.step ?? null, queued: move?.queued.length ?? 0 };
  });
}

/** Decline at a stop, saying what should change. Owners and admins only. */
export async function requestChangesAction(videoId: string, input: { stop: string; note: string }): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const data = z.object({ stop: z.enum(STOPS), note: z.string().trim().min(1, "Say what should change.").max(4000) }).parse(input);
    await requestChanges(ctx, Id.parse(videoId), data);
    touched();
    return { ok: true };
  });
}

export async function saveStepNoteAction(videoId: string, input: z.input<typeof StepNoteInputSchema>): Promise<ActionResult<{ noteId: string }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const note = await saveStepNote(ctx, Id.parse(videoId), StepNoteInputSchema.parse(input));
    return { ok: true, noteId: note.id };
  });
}

const FinalPatch = z.object({
  caption: z.string().max(5000).nullable().optional(),
  hashtags: z.string().max(2000).nullable().optional(),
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

export async function archiveVideoAction(videoId: string): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    await archiveVideo(ctx, Id.parse(videoId));
    touched();
    return { ok: true };
  });
}

export async function addCommentAction(videoId: string, body: string, step?: string | null): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    await addComment(ctx, Id.parse(videoId), z.string().max(10_000).parse(body), StepSchema.nullish().parse(step));
    return { ok: true };
  });
}
