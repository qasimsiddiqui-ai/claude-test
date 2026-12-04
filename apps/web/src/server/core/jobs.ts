// The job queue as the app sees it: queueing work for a worker, building the
// payload a worker receives when it claims a job, and applying results. Every
// path that changes a job ends in syncStepStatus, so the video's step status
// follows its jobs.

import { z } from "zod";
import {
  JOB_LEASE_SECONDS,
  type AssetKind,
  JobPayloadSchema,
  PROTOCOL_VERSION,
  type ClaimedJob,
  type JobPayload,
  type JobResult,
  type JobType,
  type PreviewableAssetKind,
  type RenderSound,
  type WorkerCapabilities,
} from "@studio/contracts";
import { systemRepo, workspaceRepo, type JobRow, type VideoRow, type WorkerRow } from "@studio/db";
import { hashJson, isSize } from "@studio/video-spec";
import { getDescriptionAsset, previewHash } from "./assets";
import type { Ctx } from "../context";
import { getDb, type AppEnv } from "../env";
import { changeVideo, getVideoOrThrow, syncStepStatus, systemCtx } from "./change";
import { ConflictError, InputError, assertAllowedFile, jobReadUrl } from "./media";
import { isOnline } from "./online";
import { reachFinalIfRendered } from "./pipeline";
import { resolveVoice, type SoundPlan } from "./sound";
import { MIN_TRANSCRIPT_SCORE, RENDERER_ID, isUploadedKind, loadVideoState } from "./state";
import { styleGoneMessage } from "./steps";
import { getStyle } from "@studio/formats";

export { isOnline, ONLINE_WINDOW_MS } from "./online";

export type QueueParams = { lineIds?: string[]; frames?: number[]; quality?: "draft" | "final"; force?: boolean };

/** The kind of file each job type produces. */
const JOB_OUTPUT_KIND: Record<JobType, "audio" | "still" | "render" | "preview"> = { tts: "audio", stills: "still", render: "render", asset_still: "preview" };

/**
 * Queue a job for a worker. Replaces an already queued job of the same type for
 * the video (latest request wins) and refuses work that cannot run yet. The
 * final render waits for the Preview stop's approval.
 */
export async function queueJob(ctx: Ctx, videoId: string, type: JobType, params: QueueParams) {
  const r = await changeVideo<{ job: JobRow | null; message: string }>(ctx, videoId, async (state) => {
    const video = state.video;
    if (!state.style) throw new InputError(styleGoneMessage(video));
    if (!state.spec) throw new InputError("The video has no valid script yet.");
    const errors = state.specIssues.filter((i) => i.severity === "error");
    if (errors.length) throw new InputError(`Fix the script first: ${errors[0]!.message}`);

    if (type === "tts") {
      if (state.silent) throw new InputError("This video has no narration, so it has no voice clips.");
      const wanted = params.lineIds?.length ? state.lines.filter((l) => params.lineIds!.includes(l.lineId)) : state.lines;
      const todo = params.force ? wanted : wanted.filter((l) => !l.fresh);
      if (todo.length === 0) return { result: { job: null, message: "Every line already has an up-to-date clip." } };
      params = { ...params, lineIds: todo.map((l) => l.lineId) };
    } else {
      if (state.missingImages.length) {
        throw new InputError(`The script uses assets that are not uploaded: ${state.missingImages.map((i) => `asset:${i}`).join(", ")}.`);
      }
      if (type === "render" && !params.quality) params = { ...params, quality: "draft" };
      if (type === "render" && params.quality === "final" && !state.approvals.preview.valid) {
        throw new InputError("The final render waits for the Preview stop: an owner or admin approves the stills and draft first.");
      }
    }

    // Latest request wins: drop queued duplicates. A queued voice job's lines are kept (merged into the new
    // one), so asking for one more line never drops the lines already waiting for a clip.
    const replaced: string[] = [];
    for (const j of await ctx.repo.jobs.activeForVideo(video.id, type)) {
      if (j.status !== "queued") continue;
      if (type === "tts") {
        const old = (j.params ?? {}) as QueueParams;
        params = { ...params, lineIds: [...new Set([...(params.lineIds ?? []), ...(old.lineIds ?? [])])], force: Boolean(params.force || old.force) || undefined };
      }
      await ctx.repo.jobs.cancel(j.id);
      replaced.push(j.id);
    }
    const job = await ctx.repo.jobs.create({ videoId: video.id, type, params, createdBy: ctx.userId });

    const workers = await ctx.repo.workers.list();
    const online = workers.filter(isOnline);
    let message = online.length ? "Queued." : "Queued. Waiting for a worker to come online.";
    if (replaced.length) message += ` It replaces the queued ${type} job ${replaced.map((id) => `\`${id}\``).join(", ")}${type === "tts" ? " and includes its lines" : ""}.`;
    if (online.length && type !== "tts") {
      const caps = online.map((w) => w.capabilities as WorkerCapabilities | null);
      const supported = caps.some((c) => c?.renderers.some((rr) => rr.styles?.some((f) => f.id === video.styleId && f.versions.includes(video.styleVersion))));
      if (!supported) message = `Queued, but no online worker renders ${video.styleId} v${video.styleVersion}. Update the worker.`;
    }
    return { events: [{ type: "job.queued", data: { jobId: job.id, type, params } }], result: { job, message } };
  });
  return r.result;
}

/** The payload a worker receives for a claimed job, built from the video's current state. */
export async function buildPayload(ctx: Ctx, job: JobRow, video: VideoRow): Promise<JobPayload> {
  if (job.type === "asset_still") {
    // One asset alone in the video's style: needs no valid script.
    const asset = await getDescriptionAsset(ctx, video.id, (job.params as { assetId?: string } | null)?.assetId ?? "");
    if (!isSize(video.size)) throw new InputError(`The video's size "${video.size}" is not a size.`);
    return {
      type: "asset_still",
      videoId: video.id,
      renderer: RENDERER_ID,
      assetId: asset.id,
      kind: asset.kind as PreviewableAssetKind,
      url: await jobReadUrl(ctx, asset.id),
      name: asset.label ?? undefined,
      ...(asset.kind === "image" ? { credit: [asset.author, asset.license].filter(Boolean).join(", ") || undefined } : {}),
      style: { id: video.styleId, version: video.styleVersion },
      size: video.size,
      inputHash: await previewHash(asset, video),
    };
  }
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
  const audio: Record<string, { url: string; durationMs: number; words?: { word: string; startMs: number; endMs: number }[] }> = {};
  for (const [lineId, a] of Object.entries(state.audio)) {
    audio[lineId] = { url: await jobReadUrl(ctx, a.assetId), durationMs: a.durationMs, ...(a.words ? { words: a.words } : {}) };
  }
  const base = { videoId: video.id, renderer: RENDERER_ID, spec: state.spec, assets, audio, inputHash: state.renderHash! };
  if (job.type === "stills") return { ...base, type: "stills", frames: params.frames };
  const sound = await renderSound(ctx, state.soundPlan);
  return { ...base, type: "render", quality: params.quality ?? "draft", ...(sound ? { sound } : {}) };
}

/** The chosen music and effects with signed links (and a Library sound's tempo); undefined when nothing is chosen. */
async function renderSound(ctx: Ctx, plan: SoundPlan): Promise<RenderSound | undefined> {
  if (!plan.music && plan.effects.length === 0) return undefined;
  const tempoOf = async (library?: string) => {
    if (!library) return null;
    const row = await ctx.repo.library.sounds.get(library.replace(/^library:/, ""));
    return row?.sound.tempoBpm ?? null;
  };
  const music = plan.music ? { ...plan.music, url: await jobReadUrl(ctx, plan.music.assetId), tempo: await tempoOf(plan.music.library) } : null;
  const effects = await Promise.all(plan.effects.map(async (e) => ({ ...e, url: await jobReadUrl(ctx, e.assetId) })));
  return { music, effects };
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
    await syncStepStatus(systemCtx(env, j.workspaceId, j.createdBy ?? "system"), j.videoId).catch(() => {});
  }
  return reaped.length;
}

/**
 * Can this worker run the job, judged from its latest heartbeat? It must speak
 * this PROTOCOL_VERSION; beyond that, unknown capabilities mean yes.
 */
async function workerCanRun(ctx: Ctx, caps: WorkerCapabilities | null, c: { type: string; params?: unknown; videoId: string; styleId: string; styleVersion: number }) {
  if (!caps) return true;
  if (caps.protocol !== PROTOCOL_VERSION) return false;
  if (c.type === "asset_still") {
    // The asset's kind: recorded on the job when queued (older jobs: parts).
    const kind = (c.params as { kind?: string } | null)?.kind ?? "parts";
    return caps.renderers.some((r) => r.assets?.some((a) => a.id === c.styleId && a.versions.includes(c.styleVersion) && a.kinds.includes(kind)));
  }
  if (c.type === "tts") {
    if (caps.voices.length === 0) return true;
    const video = await ctx.repo.videos.get(c.videoId);
    if (!video) return false;
    const voice = resolveVoice(video, getStyle(video.styleId, video.styleVersion) ?? null);
    return !voice || caps.voices.some((v) => v.provider === voice.provider);
  }
  return caps.renderers.some((r) => r.styles?.some((f) => f.id === c.styleId && f.versions.includes(c.styleVersion)));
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
      await syncStepStatus(ctx, job.videoId);
      return { id: job.id, workspaceId: job.workspaceId, attempt: job.attempts, payload };
    } catch (e) {
      const message = e instanceof z.ZodError ? `invalid payload: ${e.issues[0]?.message}` : (e as Error).message;
      await sys.jobs.finish(job.id, auth.worker.id, { status: "failed", error: `Could not start: ${message}` });
      await ctx.repo.events.add(ctx.actor, "job.failed", { jobId: job.id, error: message }, job.videoId);
      await syncStepStatus(ctx, job.videoId).catch(() => {});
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
    kind: AssetKind;
    contentType: string;
    sizeBytes: number;
    filename: string;
    lineId?: string;
    frame?: number;
    durationMs?: number;
    width?: number;
    height?: number;
    inputHash?: string;
    view?: string;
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
    meta: input.kind === "preview" ? { of: (job.params as { assetId?: string } | null)?.assetId ?? null, view: input.view ?? null } : undefined,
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
    result.type === "tts"
      ? result.clips.map((c) => c.assetId)
      : result.type === "stills" || result.type === "asset_still"
        ? result.stills.map((s) => s.assetId)
        : [result.assetId];
  if (result.type === "asset_still" && result.assetId !== (job.params as { assetId?: string } | null)?.assetId) throw new InputError("The result names another asset than the job.");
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
        meta: { transcript: c.transcript ?? null, transcriptScore: c.transcriptScore ?? null, words: c.words },
      });
    }
  }
  if (result.type === "render") {
    await ctx.repo.assets.update(result.assetId, {
      durationMs: Math.round(result.durationSec * 1000),
      width: result.width,
      height: result.height,
      quality: result.quality,
      meta: { fps: result.fps, hasAudio: result.hasAudio, renderer: result.renderer ?? null, ...(result.sounds ? { sounds: result.sounds } : {}) },
    });
  }
  if (job.cancelRequested) {
    await systemRepo(getDb(auth.env)).jobs.finish(job.id, auth.worker.id, { status: "cancelled", error: "Cancelled before it finished." });
    await syncStepStatus(ctx, job.videoId);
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
  await syncStepStatus(ctx, video.id);
  // A final render that passes its file checks takes the video to Final.
  if (result.type === "render" && result.quality === "final") await reachFinalIfRendered({ ...ctx, actor: { kind: "system", userId: ctx.userId } }, video.id);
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
  await syncStepStatus(ctx, job.videoId);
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
  // Previews: the newest set of each asset.
  const previews = all.filter((a) => a.kind === "preview" && a.status === "ready");
  const newestPreviewJob = new Map<string, string | null>();
  for (const p of previews) {
    const of = (p.meta as { of?: string } | null)?.of ?? "";
    if (!newestPreviewJob.has(of)) newestPreviewJob.set(of, p.jobId);
    if (newestPreviewJob.get(of) === p.jobId) keep.add(p.id);
  }
  for (const a of all) {
    // Uploaded files and description assets are never deleted automatically.
    if (keep.has(a.id) || isUploadedKind(a.kind)) continue;
    if (a.status !== "ready") continue;
    await ctx.env.MEDIA.delete(a.r2Key);
    await ctx.repo.assets.softDelete(a.id);
  }
}

export async function cancelJob(ctx: Ctx, jobId: string) {
  const job = await ctx.repo.jobs.cancel(jobId);
  if (!job) throw new InputError("Job not found.");
  await ctx.repo.events.add(ctx.actor, "job.cancelled", { jobId }, job.videoId);
  await syncStepStatus(ctx, job.videoId);
  return job;
}

export { hashJson };
