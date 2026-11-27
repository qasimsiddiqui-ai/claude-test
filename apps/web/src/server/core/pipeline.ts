// The pipeline: creating tickets, saving each stage's work, the check a card
// must pass to leave a stage, and moving cards. The web UI, the MCP tools and
// the API all call these functions, so the rules are the same everywhere.

import { STAGES, STAGE_LABELS, type Stage, type StageStatus } from "@studio/contracts";
import { getFormat, listFormats, validateSpec } from "@studio/formats";
import { ensureIds, type Issue, type VideoSpec } from "@studio/video-spec";
import type { VideoRow } from "@studio/db";
import type { Ctx } from "../context";
import { InputError } from "./media";
import { queueJob } from "./jobs";
import {
  FINAL_CHECKLIST,
  MIN_TRANSCRIPT_SCORE,
  loadVideoState,
  parseChecklist,
  stageIndex,
  type Checklist,
  type VideoState,
} from "./state";

export class NotFoundError extends Error {}

export async function getVideoOrThrow(ctx: Ctx, ref: string | number): Promise<VideoRow> {
  const v = await ctx.repo.videos.find(ref);
  if (!v) throw new NotFoundError(`Video ${ref} not found in this workspace.`);
  return v;
}

export async function enabledFormats(ctx: Ctx) {
  const settings = await ctx.repo.settings.get();
  const enabled = settings?.enabledFormats as string[] | null;
  return listFormats().filter((f) => !enabled || enabled.includes(f.id));
}

// ---------------------------------------------------------------------------
// Create and edit

export async function createVideo(ctx: Ctx, input: { title: string; formatId: string; angle?: string | null }) {
  const title = input.title.trim();
  if (!title) throw new InputError("Title is required.");
  const format = (await enabledFormats(ctx)).find((f) => f.id === input.formatId);
  if (!format) throw new InputError(`Format "${input.formatId}" is not available in this workspace.`);
  const video = await ctx.repo.videos.create({
    title,
    angle: input.angle?.trim() || null,
    formatId: format.id,
    formatVersion: format.version,
    stage: "idea",
    stageStatus: "todo",
    createdBy: ctx.userId,
  });
  await ctx.repo.stages.upsert(video.id, "idea", { status: "todo", startedAt: new Date() });
  await ctx.repo.events.add(ctx.actor, "video.created", { title, format: format.id }, video.id);
  return video;
}

export async function updateIdea(
  ctx: Ctx,
  videoId: string,
  patch: { title?: string; angle?: string | null; formatId?: string; assigneeId?: string | null },
) {
  const video = await getVideoOrThrow(ctx, videoId);
  const update: Partial<VideoRow> = {};
  if (patch.title !== undefined) {
    if (!patch.title.trim()) throw new InputError("Title cannot be empty.");
    update.title = patch.title.trim();
  }
  if (patch.angle !== undefined) update.angle = patch.angle?.trim() || null;
  if (patch.assigneeId !== undefined) update.assigneeId = patch.assigneeId;
  if (patch.formatId && patch.formatId !== video.formatId) {
    if (video.spec) throw new InputError("The format cannot change once a script exists. Create a new video instead.");
    const format = getFormat(patch.formatId);
    if (!format) throw new InputError(`Unknown format "${patch.formatId}".`);
    update.formatId = format.id;
    update.formatVersion = format.version;
  }
  const row = await ctx.repo.videos.update(video.id, update);
  await ctx.repo.events.add(ctx.actor, "video.updated", { fields: Object.keys(update) }, video.id);
  return row!;
}

export type SourceInput = { fact: string; url: string; title?: string | null; publisher?: string | null; publishedAt?: string | null };

export async function saveResearch(
  ctx: Ctx,
  videoId: string,
  input: { brief: string; sources: SourceInput[]; ready?: boolean },
) {
  const video = await getVideoOrThrow(ctx, videoId);
  for (const s of input.sources) {
    if (!s.fact.trim()) throw new InputError("Every source needs the fact it supports.");
    try {
      const u = new URL(s.url);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    } catch {
      throw new InputError(`"${s.url}" is not a valid link.`);
    }
  }
  await ctx.repo.sources.replace(video.id, input.sources, ctx.userId);
  await ctx.repo.videos.update(video.id, { brief: input.brief, briefReady: input.ready ?? video.briefReady });
  await ctx.repo.events.add(ctx.actor, "research.saved", { sources: input.sources.length, ready: input.ready }, video.id);
  return getVideoOrThrow(ctx, video.id);
}

/** Validate a script against the video's format without saving. */
export function checkScript(video: Pick<VideoRow, "formatId" | "formatVersion" | "title">, input: unknown) {
  const spec = withEnvelope(video, input);
  return validateSpec(spec);
}

/** Fill in the envelope fields Claude or the editor may leave out, and stable ids. */
function withEnvelope(video: Pick<VideoRow, "formatId" | "formatVersion" | "title">, input: unknown): unknown {
  if (!input || typeof input !== "object") return input;
  const s = { ...(input as Record<string, unknown>) };
  s.specVersion ??= 1;
  s.format ??= { id: video.formatId, version: video.formatVersion };
  const meta = (s.meta && typeof s.meta === "object" ? { ...(s.meta as Record<string, unknown>) } : {}) as Record<string, unknown>;
  meta.title ??= video.title;
  s.meta = meta;
  try {
    return ensureIds(s as VideoSpec);
  } catch {
    return s;
  }
}

export async function saveScript(ctx: Ctx, videoId: string, input: unknown, opts: { allowErrors?: boolean } = {}) {
  const video = await getVideoOrThrow(ctx, videoId);
  const spec = withEnvelope(video, input) as VideoSpec;
  const format = spec?.format;
  if (format && (format.id !== video.formatId || format.version !== video.formatVersion)) {
    throw new InputError(`This video uses format ${video.formatId} v${video.formatVersion}; the script says ${format.id} v${format.version}.`);
  }
  const result = validateSpec(spec);
  const errors = result.issues.filter((i) => i.severity === "error");
  // Structurally invalid specs are never stored; rule violations are stored as drafts when allowed.
  const structural = errors.some((i) => i.code.startsWith("schema."));
  if (structural || (errors.length > 0 && !opts.allowErrors)) {
    return { saved: false as const, issues: result.issues };
  }
  await ctx.repo.videos.update(video.id, { spec: result.spec ?? spec, specUpdatedAt: new Date() });
  await ctx.repo.events.add(ctx.actor, "script.saved", { errors: errors.length, warnings: result.issues.length - errors.length }, video.id);
  await refreshStageStatus(ctx, video.id);
  return { saved: true as const, issues: result.issues };
}

export async function setVoice(ctx: Ctx, videoId: string, voice: { provider: string; voiceId: string; settings?: Record<string, string | number | boolean> } | null) {
  const video = await getVideoOrThrow(ctx, videoId);
  await ctx.repo.videos.update(video.id, { voice });
  await ctx.repo.events.add(ctx.actor, "voice.changed", { voice }, video.id);
  await refreshStageStatus(ctx, video.id);
}

export async function addComment(ctx: Ctx, videoId: string, body: string) {
  const video = await getVideoOrThrow(ctx, videoId);
  if (!body.trim()) throw new InputError("Comment is empty.");
  const c = await ctx.repo.comments.add({ videoId: video.id, authorId: ctx.userId, body: body.trim(), viaClaude: ctx.actor.kind === "claude" });
  await ctx.repo.events.add(ctx.actor, "comment.added", { commentId: c.id }, video.id);
  return c;
}

export async function updateFinal(ctx: Ctx, videoId: string, patch: { caption?: string | null; hashtags?: string | null; items?: Record<string, boolean> }) {
  const video = await getVideoOrThrow(ctx, videoId);
  const checklist = parseChecklist(video);
  if (patch.items) checklist.items = { ...checklist.items, ...patch.items };
  await ctx.repo.videos.update(video.id, {
    caption: patch.caption !== undefined ? patch.caption : video.caption,
    hashtags: patch.hashtags !== undefined ? patch.hashtags : video.hashtags,
    checklist,
  });
}

// ---------------------------------------------------------------------------
// Stage checks

export type StageCheck = { stage: Stage; ok: boolean; issues: Issue[] };

function err(code: string, message: string): Issue {
  return { severity: "error", code, message };
}

/** What must be true for a card to leave `stage` going forward. */
export function checkStageExit(stage: Stage, s: VideoState): StageCheck {
  const issues: Issue[] = [];
  switch (stage) {
    case "idea":
      if (!s.video.title.trim()) issues.push(err("idea.title", "Give the video a title."));
      if (!s.format) issues.push(err("idea.format", `Format ${s.video.formatId} v${s.video.formatVersion} is not installed.`));
      break;
    case "research":
      if (!s.video.brief?.trim()) issues.push(err("research.brief", "Write the research brief."));
      if (s.sources.length === 0) issues.push(err("research.sources", "Add at least one source."));
      if (!s.video.briefReady) issues.push(err("research.ready", "Mark the brief as ready."));
      break;
    case "script":
      if (!s.video.spec) issues.push(err("script.missing", "Write the script."));
      else issues.push(...s.specIssues.filter((i) => i.severity === "error"));
      break;
    case "images":
      for (const id of s.missingImages) issues.push(err("images.missing", `The script uses asset:${id}, which is not uploaded.`));
      for (const id of s.imagesWithoutCredit) issues.push(err("images.credit", `Image asset:${id} needs a licence and an author.`));
      break;
    case "audio":
      if (!s.silent) {
        const missing = s.lines.filter((l) => !l.fresh);
        if (missing.length) issues.push(err("audio.missing", `${missing.length} of ${s.lines.length} lines have no up-to-date voice clip.`));
        const weak = s.lines.filter((l) => l.fresh && l.transcriptScore !== null && l.transcriptScore < MIN_TRANSCRIPT_SCORE);
        for (const l of weak) {
          issues.push({ ...err("audio.transcript", `Line "${l.plain.slice(0, 40)}" may be garbled (transcript match ${(l.transcriptScore! * 100).toFixed(0)}%).`), lineId: l.lineId });
        }
        if (missing.length === 0 && s.checklist.reviews?.audio !== s.audioHash) issues.push(err("audio.review", "Listen to the clips and mark the audio as reviewed."));
      }
      break;
    case "video":
      if (!s.finalFresh) issues.push(err("video.final", "Render the final video (the current one is missing or out of date)."));
      else if (s.checklist.reviews?.video !== s.latestFinal?.id) issues.push(err("video.review", "Watch the final render and mark it as reviewed."));
      break;
    case "final":
      for (const item of FINAL_CHECKLIST) {
        if (!s.checklist.items?.[item.id]) issues.push(err(`final.${item.id}`, `Tick "${item.label}".`));
      }
      if (!s.finalFresh) issues.push(err("final.render", "The final render is out of date."));
      break;
  }
  return { stage, ok: issues.length === 0, issues };
}

/** Status shown on the card for its current stage. */
export function computeStageStatus(stage: Stage, s: VideoState, activeJobs: { type: string; status: string }[], lastFailed: boolean): StageStatus {
  const relevant = stage === "audio" ? ["tts"] : stage === "video" ? ["render", "stills"] : [];
  const mine = activeJobs.filter((j) => relevant.includes(j.type));
  if (mine.some((j) => j.status === "running")) return "running";
  if (mine.some((j) => j.status === "queued")) return "queued";
  if (s.video.approvedAt && stage === "final") return "done";
  if (checkStageExit(stage, s).ok) return "done";
  if (lastFailed && relevant.length) return "failed";
  if (stage === "audio" && !s.silent && s.lines.length > 0 && s.lines.every((l) => l.fresh)) return "needs_review";
  if (stage === "video" && s.finalFresh) return "needs_review";
  if (stage === "final") return "needs_review";
  return "todo";
}

export async function refreshStageStatus(ctx: Ctx, videoId: string) {
  const video = await getVideoOrThrow(ctx, videoId);
  const state = await loadVideoState(ctx, video);
  const active = await ctx.repo.jobs.activeForVideo(video.id);
  const recent = await ctx.repo.jobs.listForVideo(video.id, 1);
  const lastFailed = recent[0]?.status === "failed";
  const status = computeStageStatus(video.stage as Stage, state, active, lastFailed);
  if (status !== video.stageStatus) {
    await ctx.repo.videos.update(video.id, { stageStatus: status });
    await ctx.repo.stages.upsert(video.id, video.stage, { status, error: status === "failed" ? recent[0]?.error ?? null : null });
  }
  return status;
}

// ---------------------------------------------------------------------------
// Moving cards

export type MoveResult =
  | { moved: true; video: VideoRow; queued: string[] }
  | { moved: false; blockedAt: Stage; issues: Issue[] };

export async function moveVideo(ctx: Ctx, videoId: string, to: Stage, opts: { position?: number } = {}): Promise<MoveResult> {
  const video = await getVideoOrThrow(ctx, videoId);
  const from = video.stage as Stage;
  const fromIdx = stageIndex(from);
  const toIdx = stageIndex(to);
  if (toIdx < 0) throw new InputError(`Unknown stage "${to}". Stages: ${STAGES.join(", ")}.`);

  if (toIdx > fromIdx) {
    const state = await loadVideoState(ctx, video);
    for (let i = fromIdx; i < toIdx; i++) {
      const check = checkStageExit(STAGES[i]!, state);
      if (!check.ok) {
        await ctx.repo.events.add(ctx.actor, "video.move_blocked", { from, to, at: check.stage, issues: check.issues.length }, video.id);
        return { moved: false, blockedAt: check.stage, issues: check.issues };
      }
    }
  }

  const now = new Date();
  if (from !== to) {
    await ctx.repo.stages.upsert(video.id, from, { finishedAt: now, status: toIdx > fromIdx ? "done" : video.stageStatus });
    await ctx.repo.stages.upsert(video.id, to, { startedAt: now, finishedAt: null });
  }
  const updated = await ctx.repo.videos.update(video.id, {
    stage: to,
    position: opts.position ?? video.position,
    stageEnteredAt: from !== to ? now : video.stageEnteredAt,
  });
  if (from !== to) await ctx.repo.events.add(ctx.actor, "video.moved", { from, to }, video.id);

  // Entering Audio or Video starts the work on the PC.
  const queued: string[] = [];
  if (from !== to && toIdx > fromIdx) {
    const state = await loadVideoState(ctx, updated!);
    if (to === "audio" && !state.silent && !state.audioComplete) {
      const r = await queueJob(ctx, video.id, "tts", {});
      if (r.job) queued.push(r.job.id);
    }
    if (to === "video" && !state.finalFresh) {
      const s = await queueJob(ctx, video.id, "stills", {});
      if (s.job) queued.push(s.job.id);
      const r = await queueJob(ctx, video.id, "render", { quality: "final" });
      if (r.job) queued.push(r.job.id);
    }
  }
  await refreshStageStatus(ctx, video.id);
  return { moved: true, video: (await ctx.repo.videos.get(video.id))!, queued };
}

/** Reorder inside a column without a stage change. */
export async function reorderVideo(ctx: Ctx, videoId: string, position: number) {
  await ctx.repo.videos.update(videoId, { position });
}

export async function markReviewed(ctx: Ctx, videoId: string, what: "audio" | "video") {
  const video = await getVideoOrThrow(ctx, videoId);
  const state = await loadVideoState(ctx, video);
  const checklist: Checklist = { ...state.checklist, reviews: { ...state.checklist.reviews } };
  if (what === "audio") {
    if (!state.audioComplete) throw new InputError("Some lines have no up-to-date clip yet.");
    checklist.reviews!.audio = state.audioHash;
  } else {
    if (!state.finalFresh || !state.latestFinal) throw new InputError("There is no up-to-date final render to review.");
    checklist.reviews!.video = state.latestFinal.id;
  }
  await ctx.repo.videos.update(video.id, { checklist });
  await ctx.repo.events.add(ctx.actor, `${what}.reviewed`, {}, video.id);
  await refreshStageStatus(ctx, video.id);
}

export async function approveVideo(ctx: Ctx, videoId: string) {
  const video = await getVideoOrThrow(ctx, videoId);
  if (video.stage !== "final") throw new InputError("Move the card to Final first.");
  const state = await loadVideoState(ctx, video);
  const check = checkStageExit("final", state);
  if (!check.ok) return { approved: false as const, issues: check.issues };
  await ctx.repo.videos.update(video.id, {
    approvedAt: new Date(),
    approvedBy: ctx.userId,
    finalAssetId: state.latestFinal!.id,
    stageStatus: "done",
  });
  await ctx.repo.stages.upsert(video.id, "final", { status: "done", finishedAt: new Date() });
  await ctx.repo.events.add(ctx.actor, "video.approved", {}, video.id);
  return { approved: true as const, issues: [] };
}

export async function archiveVideo(ctx: Ctx, videoId: string) {
  const video = await getVideoOrThrow(ctx, videoId);
  await ctx.repo.videos.update(video.id, { archivedAt: new Date() });
  await ctx.repo.events.add(ctx.actor, "video.archived", {}, video.id);
}

/** All stage checks at once, for the video page and MCP. */
export async function stageChecks(ctx: Ctx, video: VideoRow) {
  const state = await loadVideoState(ctx, video);
  return { state, checks: STAGES.map((st) => checkStageExit(st, state)) };
}

export { STAGE_LABELS };
