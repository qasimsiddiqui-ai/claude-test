// Read models shared by pages, the polling API and MCP tools. All plain JSON.

import { STAGES, STAGE_LABELS, type Stage } from "@studio/contracts";
import type { JobRow, VideoRow } from "@studio/db";
import { buildTimeline, estimateDurationSeconds } from "@studio/video-spec";
import type { Ctx } from "../context";
import { background } from "../env";
import { assetSummary, readUrl } from "./media";
import { isOnline, reapStaleJobs } from "./jobs";
import { checkStageExit, enabledFormats } from "./pipeline";
import { FINAL_CHECKLIST, loadVideoState } from "./state";

export type BoardCard = {
  id: string;
  number: number;
  title: string;
  angle: string | null;
  formatId: string;
  stage: Stage;
  stageStatus: string;
  position: number;
  assigneeId: string | null;
  thumbnailUrl: string | null;
  stageEnteredAt: string;
  updatedAt: string;
  approved: boolean;
  job: { id: string; type: string; status: string; progress: number; message: string | null } | null;
};

function jobView(j: JobRow) {
  return {
    id: j.id,
    type: j.type,
    status: j.status,
    progress: j.progress,
    message: j.message,
    error: j.error,
    attempts: j.attempts,
    createdAt: j.createdAt.toISOString(),
    finishedAt: j.finishedAt?.toISOString() ?? null,
  };
}

async function thumb(ctx: Ctx, v: VideoRow) {
  return v.thumbnailAssetId ? readUrl(ctx, { id: v.thumbnailAssetId }, 6 * 60 * 60) : null;
}

export async function boardView(ctx: Ctx) {
  background(reapStaleJobs(ctx.env));
  const [videos, active, members, workers] = await Promise.all([
    ctx.repo.videos.list(),
    ctx.repo.jobs.active(),
    ctx.repo.members.list(),
    ctx.repo.workers.list(),
  ]);
  const jobByVideo = new Map<string, JobRow>();
  for (const j of active) {
    const cur = jobByVideo.get(j.videoId);
    if (!cur || (j.status === "running" && cur.status !== "running")) jobByVideo.set(j.videoId, j);
  }
  const cards: BoardCard[] = await Promise.all(
    videos.map(async (v) => {
      const j = jobByVideo.get(v.id);
      return {
        id: v.id,
        number: v.number,
        title: v.title,
        angle: v.angle,
        formatId: v.formatId,
        stage: v.stage as Stage,
        stageStatus: v.stageStatus,
        position: v.position,
        assigneeId: v.assigneeId,
        thumbnailUrl: await thumb(ctx, v),
        stageEnteredAt: v.stageEnteredAt.toISOString(),
        updatedAt: v.updatedAt.toISOString(),
        approved: Boolean(v.approvedAt),
        job: j ? { id: j.id, type: j.type, status: j.status, progress: j.progress, message: j.message } : null,
      };
    }),
  );
  return {
    stages: STAGES.map((id) => ({ id, label: STAGE_LABELS[id] })),
    cards,
    members: members.map((m) => ({ userId: m.userId, name: m.name, image: m.image })),
    pcOnline: workers.some(isOnline),
    formats: (await enabledFormats(ctx)).map((f) => ({ id: f.id, name: f.name, description: f.description })),
  };
}

export type BoardView = Awaited<ReturnType<typeof boardView>>;

/** A video's comments, oldest first. */
export async function commentViews(ctx: Ctx, videoId: string) {
  const rows = await ctx.repo.comments.list(videoId);
  return rows.map((c) => ({
    id: c.comment.id,
    body: c.comment.body,
    viaClaude: c.comment.viaClaude,
    stage: (c.comment.stage as Stage | null) ?? null,
    authorName: c.authorName,
    authorImage: c.authorImage,
    createdAt: c.comment.createdAt.toISOString(),
  }));
}

export async function videoDetailView(ctx: Ctx, video: VideoRow) {
  const state = await loadVideoState(ctx, video);
  const [jobs, comments, events, members] = await Promise.all([
    ctx.repo.jobs.listForVideo(video.id, 15),
    commentViews(ctx, video.id),
    ctx.repo.events.list({ videoId: video.id, limit: 40 }),
    ctx.repo.members.list(),
  ]);
  const lineDurationsMs = Object.fromEntries(Object.entries(state.audio).map(([k, v]) => [k, v.durationMs]));
  const timeline = state.spec ? buildTimeline(state.spec, { lineDurationsMs }) : null;
  const url = (id: string, dl?: string) => readUrl(ctx, { id }, 6 * 60 * 60, dl);

  return {
    video: {
      id: video.id,
      number: video.number,
      title: video.title,
      angle: video.angle,
      formatId: video.formatId,
      formatVersion: video.formatVersion,
      stage: video.stage as Stage,
      stageStatus: video.stageStatus,
      assigneeId: video.assigneeId,
      brief: video.brief,
      briefReady: video.briefReady,
      spec: video.spec,
      voice: video.voice,
      caption: video.caption,
      hashtags: video.hashtags,
      approvedAt: video.approvedAt?.toISOString() ?? null,
      createdAt: video.createdAt.toISOString(),
      updatedAt: video.updatedAt.toISOString(),
      stageEnteredAt: video.stageEnteredAt.toISOString(),
    },
    format: state.format ? { id: state.format.id, version: state.format.version, name: state.format.name, lengthSeconds: state.format.lengthSeconds } : null,
    specIssues: state.specIssues,
    estimatedSeconds: state.spec ? estimateDurationSeconds(state.spec, { lineDurationsMs }) : null,
    timeline: timeline ? { fps: timeline.fps, totalFrames: timeline.totalFrames, scenes: timeline.scenes.map((s) => ({ sceneId: s.sceneId, type: s.type, startFrame: s.startFrame, endFrame: s.endFrame })) } : null,
    voice: state.voice,
    silent: state.silent,
    sources: state.sources.map((s) => ({ id: s.id, fact: s.fact, url: s.url, title: s.title, publisher: s.publisher, publishedAt: s.publishedAt })),
    lines: await Promise.all(
      state.lines.map(async (l) => ({
        sceneId: l.sceneId,
        lineId: l.lineId,
        text: l.text,
        plain: l.plain,
        fresh: l.fresh,
        transcript: l.transcript,
        transcriptScore: l.transcriptScore,
        clip: l.clip ? { id: l.clip.id, durationMs: l.clip.durationMs, url: await url(l.clip.id) } : null,
      })),
    ),
    audioComplete: state.audioComplete,
    audioReviewed: state.checklist.reviews?.audio === state.audioHash,
    images: await Promise.all(
      state.images.map(async (a) => ({ ...assetSummary(a), url: await url(a.id), used: state.usedImageIds.includes(a.id) })),
    ),
    missingImages: state.missingImages,
    stills: await Promise.all(state.latestStills.map(async (s) => ({ id: s.id, frame: s.frame, url: await url(s.id) }))),
    stillsFresh: state.stillsFresh,
    draft: state.latestDraft ? { ...assetSummary(state.latestDraft), url: await url(state.latestDraft.id), fresh: state.draftFresh } : null,
    final: state.latestFinal
      ? {
          ...assetSummary(state.latestFinal),
          url: await url(state.latestFinal.id),
          downloadUrl: await url(state.latestFinal.id, `${video.number}-${video.title}.mp4`.replace(/[^\w.\- ]/g, "_")),
          fresh: state.finalFresh,
        }
      : null,
    videoReviewed: Boolean(state.latestFinal && state.checklist.reviews?.video === state.latestFinal.id),
    checklist: FINAL_CHECKLIST.map((i) => ({ ...i, done: Boolean(state.checklist.items?.[i.id]) })),
    checks: STAGES.map((st) => checkStageExit(st, state)),
    jobs: jobs.map(jobView),
    comments,
    events: events.map((e) => ({
      id: e.event.id,
      type: e.event.type,
      actorKind: e.event.actorKind,
      actorName: e.actorName,
      data: e.event.data,
      createdAt: e.event.createdAt.toISOString(),
    })),
    members: members.map((m) => ({ userId: m.userId, name: m.name, image: m.image })),
  };
}

export type VideoDetailView = Awaited<ReturnType<typeof videoDetailView>>;

export async function overviewView(ctx: Ctx) {
  background(reapStaleJobs(ctx.env));
  const weeks = 12;
  const since = new Date(Date.now() - weeks * 7 * 24 * 3600 * 1000);
  const [videos, counts, active, failed, workers, events, approved, stageVisits] = await Promise.all([
    ctx.repo.videos.list(),
    ctx.repo.videos.counts(),
    ctx.repo.jobs.active(),
    ctx.repo.jobs.recentFailed(8),
    ctx.repo.workers.list(),
    ctx.repo.events.list({ limit: 20 }),
    ctx.repo.videos.approvedSince(since),
    ctx.repo.stages.finishedSince(since),
  ]);
  const byId = new Map(videos.map((v) => [v.id, v]));
  const inPipeline = videos.filter((v) => !v.approvedAt).length;
  const waitingForPc = active.filter((j) => j.status === "queued").length;
  const needsReview = counts.filter((c) => c.status === "needs_review").reduce((n, c) => n + c.n, 0);
  const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
  const finishedThisWeek = approved.filter((v) => v.approvedAt && v.approvedAt.getTime() > weekAgo).length;

  // Videos approved per week, oldest first.
  const perWeek: { week: string; finished: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = new Date(Date.now() - (i + 1) * 7 * 24 * 3600 * 1000);
    const end = new Date(Date.now() - i * 7 * 24 * 3600 * 1000);
    perWeek.push({
      week: start.toISOString().slice(0, 10),
      finished: approved.filter((v) => v.approvedAt && v.approvedAt >= start && v.approvedAt < end).length,
    });
  }

  const attention = [
    ...failed
      .filter((j) => byId.has(j.videoId))
      .map((j) => ({ kind: "failed" as const, videoId: j.videoId, number: byId.get(j.videoId)!.number, title: byId.get(j.videoId)!.title, detail: `${j.type} failed: ${j.error ?? "unknown error"}`, at: (j.finishedAt ?? j.createdAt).toISOString() })),
    ...videos
      .filter((v) => v.stageStatus === "needs_review")
      .map((v) => ({ kind: "review" as const, videoId: v.id, number: v.number, title: v.title, detail: `${STAGE_LABELS[v.stage as Stage]} needs your review`, at: v.updatedAt.toISOString() })),
  ].slice(0, 12);

  const stageCounts = STAGES.map((s) => ({ stage: s, label: STAGE_LABELS[s], count: videos.filter((v) => v.stage === s && !v.approvedAt).length }));

  // Median days a card spends in each stage (finished visits in the last 12 weeks).
  const stageDays = STAGES.map((stage) => {
    const days = stageVisits
      .filter((v) => v.stage === stage && v.startedAt && v.finishedAt)
      .map((v) => (v.finishedAt!.getTime() - v.startedAt!.getTime()) / 86_400_000)
      .sort((a, b) => a - b);
    const median = days.length ? days[Math.floor(days.length / 2)]! : null;
    return { stage, label: STAGE_LABELS[stage], medianDays: median === null ? null : Math.round(median * 10) / 10, samples: days.length };
  });

  return {
    stats: { inPipeline, waitingForPc, needsReview, finishedThisWeek },
    stageDays,
    perWeek,
    stageCounts,
    attention,
    workers: workers.map((w) => ({ id: w.id, name: w.name, online: isOnline(w), lastSeenAt: w.lastSeenAt?.toISOString() ?? null })),
    running: active
      .filter((j) => j.status === "running")
      .map((j) => ({ ...jobView(j), videoNumber: byId.get(j.videoId)?.number ?? null, videoTitle: byId.get(j.videoId)?.title ?? null })),
    events: events.map((e) => ({
      id: e.event.id,
      type: e.event.type,
      actorKind: e.event.actorKind,
      actorName: e.actorName,
      videoId: e.event.videoId,
      videoNumber: e.event.videoId ? (byId.get(e.event.videoId)?.number ?? null) : null,
      videoTitle: e.event.videoId ? (byId.get(e.event.videoId)?.title ?? null) : null,
      data: e.event.data,
      createdAt: e.event.createdAt.toISOString(),
    })),
  };
}

export type OverviewView = Awaited<ReturnType<typeof overviewView>>;
