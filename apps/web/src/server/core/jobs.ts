// The job queue as the app sees it: queueing work for the PC, building the
// payload a worker receives when it claims a job, and applying results.

import { z } from "zod";
import {
  JOB_LEASE_SECONDS,
  JobPayloadSchema,
  type ClaimedJob,
  type JobPayload,
  type JobResult,
  type JobType,
  type WorkerCapabilities,
} from "@studio/contracts";
import { systemRepo, workspaceRepo, type JobRow, type VideoRow, type WorkerRow } from "@studio/db";
import { hashJson } from "@studio/video-spec";
import { validateSpec } from "@studio/formats";
import type { Ctx } from "../context";
import { getDb, type AppEnv } from "../env";
import { ConflictError, InputError, assertAllowedFile, jobReadUrl } from "./media";
import { getVideoOrThrow, refreshStageStatus } from "./pipeline";
import { MIN_TRANSCRIPT_SCORE, loadVideoState, resolveVoice } from "./state";

export type QueueParams = { lineIds?: string[]; frames?: number[]; quality?: "draft" | "final"; force?: boolean };

export const ONLINE_WINDOW_MS = 60_000;

/** The kind of file each job type produces. */
const JOB_OUTPUT_KIND: Record<JobType, "audio" | "still" | "render"> = { tts: "audio", stills: "still", render: "render" };

export function isOnline(w: Pick<WorkerRow, "lastSeenAt">) {
  return Boolean(w.lastSeenAt && Date.now() - new Date(w.lastSeenAt).getTime() < ONLINE_WINDOW_MS);
}

/**
 * Queue a job for the PC. Replaces an already queued job of the same type for
 * the video (latest request wins) and refuses work that cannot run yet.
 */
export async function queueJob(ctx: Ctx, videoId: string, type: JobType, params: QueueParams) {
  const video = await getVideoOrThrow(ctx, videoId);
  const state = await loadVideoState(ctx, video);
  if (!state.spec) throw new InputError("The video has no valid script yet.");
  const errors = state.specIssues.filter((i) => i.severity === "error");
  if (errors.length) throw new InputError(`Fix the script first: ${errors[0]!.message}`);

  if (type === "tts") {
    if (state.silent) throw new InputError("This video is set to have no voice.");
    const wanted = params.lineIds?.length ? state.lines.filter((l) => params.lineIds!.includes(l.lineId)) : state.lines;
    const todo = params.force ? wanted : wanted.filter((l) => !l.fresh);
    if (todo.length === 0) return { job: null, message: "Every line already has an up-to-date clip." };
    params = { ...params, lineIds: todo.map((l) => l.lineId) };
  } else {
    if (state.missingImages.length) {
      throw new InputError(`The script uses images that are not uploaded: ${state.missingImages.map((i) => `asset:${i}`).join(", ")}.`);
    }
    if (type === "render" && !params.quality) params = { ...params, quality: "draft" };
  }

  // Latest request wins: drop queued duplicates.
  for (const j of await ctx.repo.jobs.activeForVideo(video.id, type)) {
    if (j.status === "queued") await ctx.repo.jobs.cancel(j.id);
  }
  const job = await ctx.repo.jobs.create({ videoId: video.id, type, params, createdBy: ctx.userId });
  await ctx.repo.events.add(ctx.actor, "job.queued", { jobId: job.id, type, params }, video.id);
  await refreshStageStatus(ctx, video.id);

  const workers = await ctx.repo.workers.list();
  const online = workers.filter(isOnline);
  let message = online.length ? "Queued." : "Queued. Waiting for the PC to come online.";
  if (online.length && type !== "tts") {
    const caps = online.map((w) => w.capabilities as WorkerCapabilities | null);
    const supported = caps.some((c) =>
      c?.renderers.some((r) => r.formats.some((f) => f.id === video.formatId && f.versions.includes(video.formatVersion))),
    );
    if (!supported) message = `Queued, but no online worker renders ${video.formatId} v${video.formatVersion}. Update the worker.`;
  }
  return { job, message };
}

/** The payload a worker receives for a claimed job, built from the video's current state. */
export async function buildPayload(ctx: Ctx, job: JobRow, video: VideoRow): Promise<JobPayload> {
  const state = await loadVideoState(ctx, video);
  const params = (job.params ?? {}) as QueueParams;
  if (!state.spec) throw new InputError("The video has no valid script.");

  if (job.type === "tts") {
    if (!state.voice) throw new InputError("The video has no voice.");
    const ids = new Set(params.lineIds ?? state.lines.map((l) => l.lineId));
    const lines = state.lines.filter((l) => ids.has(l.lineId) && (params.force || !l.fresh));
    if (lines.length === 0) throw new InputError("Nothing to synthesise: every line is up to date.");
    return {
      type: "tts",
      videoId: video.id,
      voice: state.voice,
      lines: lines.map((l) => ({ lineId: l.lineId, text: l.plain, inputHash: l.inputHash })),
      minTranscriptScore: MIN_TRANSCRIPT_SCORE,
    };
  }

  const assets: Record<string, string> = {};
  for (const id of state.usedImageIds) assets[id] = await jobReadUrl(ctx, id);
  const audio: Record<string, { url: string; durationMs: number }> = {};
  for (const [lineId, a] of Object.entries(state.audio)) {
    audio[lineId] = { url: await jobReadUrl(ctx, a.assetId), durationMs: a.durationMs };
  }
  const base = { videoId: video.id, renderer: "remotion", spec: state.spec, assets, audio, inputHash: state.renderHash! };
  if (job.type === "stills") return { ...base, type: "stills", frames: params.frames };
  return { ...base, type: "render", quality: params.quality ?? "draft" };
}

// ---------------------------------------------------------------------------
// Worker side (called by /api/worker routes after the worker is authenticated)

export type WorkerAuth = { worker: WorkerRow; ownerUserId: string; workspaceIds: string[]; env: AppEnv };

function workerCtx(auth: WorkerAuth, workspaceId: string): Ctx {
  const db = getDb(auth.env);
  return {
    env: auth.env,
    db,
    repo: workspaceRepo(db, workspaceId),
    workspaceId,
    userId: auth.ownerUserId,
    role: "member",
    actor: { kind: "worker", userId: auth.ownerUserId },
  };
}

export async function heartbeat(auth: WorkerAuth, capabilities: WorkerCapabilities, runningJobIds: string[]) {
  const sys = systemRepo(getDb(auth.env));
  await sys.workers.touch(auth.worker.id, { capabilities });
  await sys.jobs.touchRunning(auth.worker.id, runningJobIds);
  const cancelJobIds = await sys.jobs.toCancel(auth.worker.id, runningJobIds);
  await reapStaleJobs(auth.env);
  return { workerId: auth.worker.id, serverTime: new Date().toISOString(), cancelJobIds };
}

export async function reapStaleJobs(env: AppEnv) {
  const db = getDb(env);
  const reaped = await systemRepo(db).jobs.reapStale(JOB_LEASE_SECONDS * 1000);
  for (const j of reaped) {
    const repo = workspaceRepo(db, j.workspaceId);
    await repo.events.add({ kind: "system" }, "job.lease_expired", { jobId: j.id, type: j.type }, j.videoId);
  }
  return reaped.length;
}

/** Can this worker run the job, judged from its latest heartbeat? Unknown capabilities mean yes. */
async function workerCanRun(ctx: Ctx, caps: WorkerCapabilities | null, c: { type: string; videoId: string; formatId: string; formatVersion: number }) {
  if (!caps) return true;
  if (c.type === "tts") {
    if (caps.voices.length === 0) return true;
    const video = await ctx.repo.videos.get(c.videoId);
    if (!video) return false;
    const spec = video.spec ? (validateSpec(video.spec).spec ?? null) : null;
    const voice = await resolveVoice(ctx, video, spec);
    return !voice || caps.voices.some((v) => v.provider === voice.provider);
  }
  return caps.renderers.some((r) => r.formats.some((f) => f.id === c.formatId && f.versions.includes(c.formatVersion)));
}

export async function claimJob(auth: WorkerAuth, types: JobType[]): Promise<ClaimedJob | null> {
  const sys = systemRepo(getDb(auth.env));
  await sys.workers.touch(auth.worker.id, {});
  const caps = ((await sys.workers.get(auth.worker.id))?.capabilities ?? null) as WorkerCapabilities | null;
  // Page through the queue so jobs this worker cannot run never block the ones it can.
  const candidates: Awaited<ReturnType<typeof sys.jobs.candidates>> = [];
  for (let offset = 0; offset < 500; offset += 50) {
    const page = await sys.jobs.candidates(auth.workspaceIds, types, 50, offset);
    candidates.push(...page);
    if (page.length < 50) break;
  }
  for (const c of candidates) {
    const ctx = workerCtx(auth, c.workspaceId);
    if (!(await workerCanRun(ctx, caps, c))) continue;
    const job = await sys.jobs.claimById(c.id, auth.worker.id);
    if (!job) continue; // another worker took it
    try {
      const video = await getVideoOrThrow(ctx, job.videoId);
      // Validated here so a claimed job always carries a valid payload.
      const payload = JobPayloadSchema.parse(await buildPayload(ctx, job, video));
      await ctx.repo.events.add(ctx.actor, "job.started", { jobId: job.id, type: job.type, worker: auth.worker.name }, job.videoId);
      await refreshStageStatus(ctx, job.videoId);
      return { id: job.id, workspaceId: job.workspaceId, attempt: job.attempts, payload };
    } catch (e) {
      const message = e instanceof z.ZodError ? `invalid payload: ${e.issues[0]?.message}` : (e as Error).message;
      await sys.jobs.finish(job.id, auth.worker.id, { status: "failed", error: `Could not start: ${message}` });
      await ctx.repo.events.add(ctx.actor, "job.failed", { jobId: job.id, error: message }, job.videoId);
      await refreshStageStatus(ctx, job.videoId).catch(() => {});
    }
  }
  return null;
}

async function ownJob(auth: WorkerAuth, jobId: string) {
  const job = await systemRepo(getDb(auth.env)).jobs.getForWorker(jobId, auth.worker.id);
  if (!job || !auth.workspaceIds.includes(job.workspaceId)) throw new ConflictError("This job is no longer assigned to this worker.");
  if (job.status !== "running") throw new ConflictError(`This job is ${job.status}; the result is not needed.`);
  return job;
}

export async function reportProgress(auth: WorkerAuth, jobId: string, progress: number, message?: string) {
  const row = await systemRepo(getDb(auth.env)).jobs.progress(jobId, auth.worker.id, progress, message);
  return { ok: true as const, cancelled: !row || row.cancelRequested };
}

export async function createJobAsset(
  auth: WorkerAuth,
  jobId: string,
  input: {
    kind: "image" | "audio" | "still" | "render" | "file";
    contentType: string;
    sizeBytes: number;
    filename: string;
    lineId?: string;
    frame?: number;
    durationMs?: number;
    width?: number;
    height?: number;
    inputHash?: string;
  },
) {
  const job = await ownJob(auth, jobId);
  const expectedKind = JOB_OUTPUT_KIND[job.type as JobType];
  if (input.kind !== expectedKind) throw new InputError(`A ${job.type} job uploads ${expectedKind} files, not ${input.kind}.`);
  assertAllowedFile(input.kind, input.contentType, input.sizeBytes);
  const ctx = workerCtx(auth, job.workspaceId);
  const params = (job.params ?? {}) as QueueParams;
  const asset = await ctx.repo.assets.create({
    videoId: job.videoId,
    kind: input.kind,
    filename: input.filename,
    contentType: input.contentType,
    sizeBytes: input.sizeBytes,
    lineId: input.lineId ?? null,
    frame: input.frame ?? null,
    durationMs: input.durationMs != null ? Math.round(input.durationMs) : null,
    width: input.width ?? null,
    height: input.height ?? null,
    inputHash: input.inputHash ?? null,
    quality: input.kind === "render" ? (params.quality ?? "draft") : null,
    jobId: job.id,
    createdBy: auth.ownerUserId,
  });
  const { signBlobUrl } = await import("../blob");
  const uploadUrl = await signBlobUrl(auth.env, "put", job.workspaceId, asset.id, 60 * 60);
  return { assetId: asset.id, uploadUrl };
}

export async function completeJob(auth: WorkerAuth, jobId: string, result: JobResult) {
  const job = await ownJob(auth, jobId);
  const ctx = workerCtx(auth, job.workspaceId);
  if (result.type !== job.type) throw new InputError(`Result type ${result.type} does not match job type ${job.type}.`);

  // Every asset named in the result must belong to this job and be uploaded.
  const ids =
    result.type === "tts" ? result.clips.map((c) => c.assetId) : result.type === "stills" ? result.stills.map((s) => s.assetId) : [result.assetId];
  const rows = await ctx.repo.assets.getMany(ids);
  for (const id of ids) {
    const a = rows.find((r) => r.id === id);
    if (!a || a.jobId !== job.id) throw new InputError(`Asset ${id} does not belong to this job.`);
    if (a.kind !== JOB_OUTPUT_KIND[job.type as JobType]) throw new InputError(`Asset ${id} is a ${a.kind}, not a ${JOB_OUTPUT_KIND[job.type as JobType]}.`);
    if (a.status !== "ready") throw new InputError(`Asset ${id} was not uploaded.`);
  }

  if (result.type === "tts") {
    for (const c of result.clips) {
      await ctx.repo.assets.update(c.assetId, {
        durationMs: Math.round(c.durationMs),
        inputHash: c.inputHash,
        meta: { transcript: c.transcript ?? null, transcriptScore: c.transcriptScore ?? null },
      });
    }
  }
  if (result.type === "render") {
    await ctx.repo.assets.update(result.assetId, {
      durationMs: Math.round(result.durationSec * 1000),
      width: result.width,
      height: result.height,
      quality: result.quality,
      meta: { fps: result.fps, hasAudio: result.hasAudio, renderer: result.renderer ?? null },
    });
  }
  if (job.cancelRequested) {
    await systemRepo(getDb(auth.env)).jobs.finish(job.id, auth.worker.id, { status: "cancelled", error: "Cancelled before it finished." });
    await refreshStageStatus(ctx, job.videoId);
    throw new ConflictError("This job was cancelled; the result is not needed.");
  }
  const finished = await systemRepo(getDb(auth.env)).jobs.finish(job.id, auth.worker.id, { status: "done", result });
  if (!finished) throw new ConflictError("This job is no longer running for this worker.");

  const video = await getVideoOrThrow(ctx, job.videoId);
  if (result.type === "stills" && result.stills[0]) {
    // Middle still makes the best thumbnail.
    const pick = result.stills[Math.floor(result.stills.length / 3)] ?? result.stills[0];
    await ctx.repo.videos.update(video.id, { thumbnailAssetId: pick.assetId });
  }
  await ctx.repo.events.add(ctx.actor, "job.done", { jobId: job.id, type: job.type, worker: auth.worker.name }, job.videoId);
  await pruneOldFiles(ctx, video.id);
  await refreshStageStatus(ctx, video.id);
  return { ok: true as const };
}

export async function failJob(auth: WorkerAuth, jobId: string, error: string, retryable: boolean) {
  const job = await ownJob(auth, jobId);
  const ctx = workerCtx(auth, job.workspaceId);
  const sys = systemRepo(getDb(auth.env));
  const retry = retryable && job.attempts < job.maxAttempts && !job.cancelRequested;
  const finished = await sys.jobs.finish(job.id, auth.worker.id, {
    status: job.cancelRequested ? "cancelled" : retry ? "queued" : "failed",
    error,
  });
  if (!finished) throw new ConflictError("This job is no longer running for this worker.");
  await ctx.repo.events.add(ctx.actor, retry ? "job.retrying" : "job.failed", { jobId: job.id, type: job.type, error: error.slice(0, 500) }, job.videoId);
  await refreshStageStatus(ctx, job.videoId);
  return { ok: true as const };
}

/**
 * Keep storage small: the newest still set, the newest draft, every final that
 * is current or approved, and every voice clip that is current or the newest
 * for its line. Everything else is deleted from R2.
 */
export async function pruneOldFiles(ctx: Ctx, videoId: string) {
  const video = await getVideoOrThrow(ctx, videoId);
  const state = await loadVideoState(ctx, video);
  const keep = new Set<string>();
  for (const s of state.latestStills) keep.add(s.id);
  if (state.latestDraft) keep.add(state.latestDraft.id);
  if (state.latestFinal) keep.add(state.latestFinal.id);
  if (video.finalAssetId) keep.add(video.finalAssetId);
  if (video.thumbnailAssetId) keep.add(video.thumbnailAssetId);
  for (const l of state.lines) if (l.clip) keep.add(l.clip.id);
  const all = await ctx.repo.assets.list(video.id);
  for (const a of all) {
    if (keep.has(a.id) || a.kind === "image" || a.kind === "file") continue;
    if (a.status !== "ready") continue;
    await ctx.env.MEDIA.delete(a.r2Key);
    await ctx.repo.assets.softDelete(a.id);
  }
}

export async function cancelJob(ctx: Ctx, jobId: string) {
  const job = await ctx.repo.jobs.cancel(jobId);
  if (!job) throw new InputError("Job not found.");
  await ctx.repo.events.add(ctx.actor, "job.cancelled", { jobId }, job.videoId);
  await refreshStageStatus(ctx, job.videoId);
  return job;
}

export { hashJson };
