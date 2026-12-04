// Read models shared by pages, the polling API and MCP tools. All plain JSON.

import { STEPS, STEP_LABELS, STOPS, isStop, type Step, type Stop } from "@studio/contracts";
import type { JobRow, VideoRow } from "@studio/db";
import { getStyle } from "@studio/styles";
import { buildTimeline, clipTimelineOptions, estimateDurationSeconds } from "@studio/video-spec";
import { normaliseRole, type Ctx } from "../context";
import { background } from "../env";
import { canApprove } from "./approvals";
import { assetSummary, readUrl } from "./media";
import { THUMB_VIEW } from "./assets";
import type { SoundsUsed } from "@studio/video-spec";

/** What a render mixed in (recorded from the render result), if anything. */
const soundsOf = (a: { meta: unknown }) => ((a.meta ?? {}) as { sounds?: SoundsUsed }).sounds ?? null;
import { isOnline, reapStaleJobs } from "./jobs";
import { latestPerStep, listStepNotes } from "./notes";
import { workspaceVoices } from "./sound";
import { styleSummary } from "./styles";
import { availableStyles, loadVideoState, type ApprovalState } from "./state";
import { checkStepExit, isSkipped, styleGoneMessage } from "./steps";

export type BoardCard = {
  id: string;
  number: number;
  title: string;
  angle: string | null;
  styleId: string;
  styleVersion: number;
  size: string;
  step: Step;
  stepStatus: string;
  /** At Script or Preview, waiting for an owner or admin. */
  waitingAtStop: boolean;
  /** Its style was removed from the studio: it can be read and archived, never moved on or rendered. */
  styleGone: boolean;
  position: number;
  assigneeId: string | null;
  thumbnailUrl: string | null;
  stepEnteredAt: string;
  updatedAt: string;
  finished: boolean;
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
      const styleGone = !getStyle(v.styleId, v.styleVersion);
      return {
        id: v.id,
        number: v.number,
        title: v.title,
        angle: v.angle,
        styleId: v.styleId,
        styleVersion: v.styleVersion,
        size: v.size,
        step: v.step as Step,
        // A removed style's video may still have the status stored before the removal ("done"): it can move nowhere.
        stepStatus: styleGone ? "todo" : v.stepStatus,
        waitingAtStop: !styleGone && isStop(v.step) && v.stepStatus === "needs_review",
        styleGone,
        position: v.position,
        assigneeId: v.assigneeId,
        thumbnailUrl: await thumb(ctx, v),
        stepEnteredAt: v.stepEnteredAt.toISOString(),
        updatedAt: v.updatedAt.toISOString(),
        finished: v.step === "final" && Boolean(v.finishedAt),
        job: j ? { id: j.id, type: j.type, status: j.status, progress: j.progress, message: j.message } : null,
      };
    }),
  );
  return {
    steps: STEPS.map((id) => ({ id, label: STEP_LABELS[id], stop: isStop(id) })),
    cards,
    members: members.map((m) => ({ userId: m.userId, name: m.name, image: m.image })),
    workerOnline: workers.some(isOnline),
    canApprove: canApprove(ctx),
    styles: (await availableStyles(ctx)).map(styleSummary),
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
    step: (c.comment.step as Step | null) ?? null,
    authorName: c.authorName,
    authorImage: c.authorImage,
    createdAt: c.comment.createdAt.toISOString(),
  }));
}

function approvalView(a: ApprovalState, names: Map<string, string>) {
  return {
    requested: Boolean(a.requestedAt),
    requestedAt: a.requestedAt?.toISOString() ?? null,
    requestedBy: a.requestedBy ? (names.get(a.requestedBy) ?? a.requestedBy) : null,
    requestNote: a.requestNote,
    decision: a.decision,
    decidedAt: a.decidedAt?.toISOString() ?? null,
    decidedBy: a.decidedBy ? (names.get(a.decidedBy) ?? a.decidedBy) : null,
    decisionNote: a.decisionNote,
    /** Approved, and the video still matches what was approved. */
    valid: a.valid,
    /** Approved once, but the video changed since. */
    outdated: a.outdated,
  };
}
export type ApprovalView = ReturnType<typeof approvalView>;

export async function videoDetailView(ctx: Ctx, video: VideoRow) {
  const state = await loadVideoState(ctx, video);
  const [jobs, comments, events, members, notes, voices] = await Promise.all([
    ctx.repo.jobs.listForVideo(video.id, 15),
    commentViews(ctx, video.id),
    ctx.repo.events.list({ videoId: video.id, limit: 40 }),
    ctx.repo.members.list(),
    listStepNotes(ctx, video.id),
    workspaceVoices(ctx),
  ]);
  const names = new Map(members.map((m) => [m.userId, m.name]));
  // Which of the video's assets are in the Library (promoted from here, or taken from there).
  const promoted = new Map((await ctx.repo.library.assets.fromAssets([...state.images, ...state.descriptionAssets].map((a) => a.id))).map((e) => [e.fromAssetId, e.id]));
  const libraryEntryOf = (a: { id: string; meta: unknown }) => promoted.get(a.id) ?? (a.meta as { library?: { id: string } } | null)?.library?.id ?? null;
  const soundRefs = new Set([state.sound?.music, ...(state.sound?.effects ?? [])].map((p) => p?.ref?.replace(/^asset:/, "")).filter(Boolean));
  const timing = clipTimelineOptions(state.audio);
  const timeline = state.spec ? buildTimeline(state.spec, timing) : null;
  const url = (id: string, dl?: string) => readUrl(ctx, { id }, 6 * 60 * 60, dl);
  const rowByStep = new Map(state.stepRows.map((r) => [r.step, r]));
  const approvals = Object.fromEntries(STOPS.map((stop) => [stop, approvalView(state.approvals[stop], names)])) as Record<Stop, ApprovalView>;
  const latestNotes = latestPerStep(notes);

  return {
    video: {
      id: video.id,
      number: video.number,
      title: video.title,
      angle: video.angle,
      styleId: video.styleId,
      styleVersion: video.styleVersion,
      size: video.size,
      language: video.language,
      pilot: video.pilot,
      step: video.step as Step,
      stepStatus: state.style ? video.stepStatus : "todo",
      assigneeId: video.assigneeId,
      brief: video.brief,
      briefReady: video.briefReady,
      spec: video.spec,
      /** The video's own voice (null: the style's default). */
      voice: video.voice,
      caption: video.caption,
      hashtags: video.hashtags,
      finishedAt: video.finishedAt?.toISOString() ?? null,
      createdAt: video.createdAt.toISOString(),
      updatedAt: video.updatedAt.toISOString(),
      stepEnteredAt: video.stepEnteredAt.toISOString(),
    },
    style: state.style ? { ...styleSummary(state.style), cameraMoves: state.style.cameraMoves, sound: state.style.sound } : null,
    /** Set when the video's style was removed from the studio: why it can be read and archived but not moved on or rendered. */
    styleGone: state.style ? null : styleGoneMessage(video),
    specIssues: state.specIssues,
    estimatedSeconds: state.spec ? estimateDurationSeconds(state.spec, timing) : null,
    timeline: timeline ? { fps: timeline.fps, totalFrames: timeline.totalFrames, scenes: timeline.scenes.map((s) => ({ sceneId: s.sceneId, type: s.type, startFrame: s.startFrame, endFrame: s.endFrame })) } : null,
    /** The voice the clips are made in (the video's own, else the style's default); null when there is no narration. */
    voice: state.voice,
    silent: state.silent,
    /** Music and effects recommended at Script, with reasons (recommendations only for now). */
    sound: state.sound,
    /** Voices the workspace's workers report (for the voice picker). */
    voices,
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
        /** The clip's word timings (ms from its start); null for clips made before they existed. */
        words: l.words,
        clip: l.clip ? { id: l.clip.id, durationMs: l.clip.durationMs, url: await url(l.clip.id) } : null,
      })),
    ),
    audioComplete: state.audioComplete,
    images: await Promise.all(
      state.images.map(async (a) => ({ ...assetSummary(a), url: await url(a.id), used: state.usedImageIds.includes(a.id), libraryId: libraryEntryOf(a) })),
    ),
    missingImages: state.missingImages,
    /**
     * Description assets of every kind (parts-kit objects, SVGs, models, data
     * tables, sounds, sound recipes), with whether the script or the sound
     * uses them, a link to the file, a thumbnail (the newest preview still of
     * a parts object, a model or an SVG, else the SVG itself) and the Library
     * entry it is in, if any.
     */
    assets: await Promise.all(
      state.descriptionAssets.map(async (a) => {
        const view = THUMB_VIEW[a.kind];
        const still = view ? state.previews.find((p) => (p.meta as { of?: string; view?: string } | null)?.of === a.id && (p.meta as { view?: string }).view === view) : null;
        return {
          ...assetSummary(a),
          used: state.usedImageIds.includes(a.id) || soundRefs.has(a.id),
          url: await url(a.id),
          thumbUrl: still ? await url(still.id) : a.kind === "svg" ? await url(a.id) : null,
          /** The thumbnail is a preview still (a whole frame of the video's size), not the file itself. */
          thumbIsStill: Boolean(still),
          libraryId: libraryEntryOf(a),
        };
      }),
    ),
    stills: await Promise.all(state.latestStills.map(async (s) => ({ id: s.id, frame: s.frame, url: await url(s.id) }))),
    stillsFresh: state.stillsFresh,
    draft: state.latestDraft ? { ...assetSummary(state.latestDraft), url: await url(state.latestDraft.id), fresh: state.draftFresh, sounds: soundsOf(state.latestDraft) } : null,
    final: state.latestFinal
      ? {
          ...assetSummary(state.latestFinal),
          url: await url(state.latestFinal.id),
          downloadUrl: await url(state.latestFinal.id, `${video.number}-${video.title}.mp4`.replace(/[^\w.\- ]/g, "_")),
          fresh: state.finalFresh,
          sounds: soundsOf(state.latestFinal),
        }
      : null,
    /** One entry per step: its check, whether the video skips it, its row (status, times), stop and approval, latest step note. */
    steps: STEPS.map((step) => {
      const row = rowByStep.get(step);
      const check = checkStepExit(step, state);
      return {
        step,
        label: STEP_LABELS[step],
        stop: isStop(step),
        current: step === video.step,
        skipped: isSkipped(step, state),
        status: step === video.step ? (state.style ? video.stepStatus : "todo") : (row?.status ?? null),
        startedAt: row?.startedAt?.toISOString() ?? null,
        finishedAt: row?.finishedAt?.toISOString() ?? null,
        check,
        approval: isStop(step) ? approvals[step] : null,
        note: latestNotes.find((n) => n.step === step) ?? null,
      };
    }),
    checks: STEPS.map((st) => checkStepExit(st, state)),
    approvals,
    /** Whether the signed-in person may approve stops (owner or admin, in the web app). */
    canApprove: canApprove(ctx),
    /** Who may approve the stops: the workspace's owners and admins. */
    approvers: members.filter((m) => canApprove({ actor: { kind: "user", userId: m.userId }, role: normaliseRole(m.role) ?? "member" })).map((m) => m.name),
    stepNotes: notes,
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
  const [videos, counts, active, failed, workers, events, finished, stepVisits] = await Promise.all([
    ctx.repo.videos.list(),
    ctx.repo.videos.counts(),
    ctx.repo.jobs.active(),
    ctx.repo.jobs.recentFailed(8),
    ctx.repo.workers.list(),
    ctx.repo.events.list({ limit: 20 }),
    ctx.repo.videos.finishedSince(since),
    ctx.repo.steps.finishedSince(since),
  ]);
  const byId = new Map(videos.map((v) => [v.id, v]));
  const inPipeline = videos.filter((v) => v.step !== "final").length;
  const waitingForWorker = active.filter((j) => j.status === "queued").length;
  const waitingAtStop = counts.filter((c) => isStop(c.step) && c.status === "needs_review").reduce((n, c) => n + c.n, 0);
  const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
  const finishedThisWeek = finished.filter((v) => v.finishedAt && v.finishedAt.getTime() > weekAgo).length;

  // Videos finished per week, oldest first.
  const perWeek: { week: string; finished: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = new Date(Date.now() - (i + 1) * 7 * 24 * 3600 * 1000);
    const end = new Date(Date.now() - i * 7 * 24 * 3600 * 1000);
    perWeek.push({
      week: start.toISOString().slice(0, 10),
      finished: finished.filter((v) => v.finishedAt && v.finishedAt >= start && v.finishedAt < end).length,
    });
  }

  const attention = [
    ...failed
      .filter((j) => byId.has(j.videoId))
      .map((j) => ({ kind: "failed" as const, videoId: j.videoId, number: byId.get(j.videoId)!.number, title: byId.get(j.videoId)!.title, detail: `${j.type} failed: ${j.error ?? "unknown error"}`, at: (j.finishedAt ?? j.createdAt).toISOString() })),
    ...videos
      .filter((v) => isStop(v.step) && v.stepStatus === "needs_review")
      .map((v) => ({ kind: "stop" as const, videoId: v.id, number: v.number, title: v.title, detail: `Waiting at the ${STEP_LABELS[v.step as Step]} stop for an owner or admin`, at: v.updatedAt.toISOString() })),
  ].slice(0, 12);

  const stepCounts = STEPS.map((s) => ({ step: s, label: STEP_LABELS[s], count: videos.filter((v) => v.step === s).length }));

  // Median days a video spends in each step (finished visits in the last 12 weeks).
  const stepDays = STEPS.map((step) => {
    const days = stepVisits
      .filter((v) => v.step === step && v.startedAt && v.finishedAt)
      .map((v) => (v.finishedAt!.getTime() - v.startedAt!.getTime()) / 86_400_000)
      .sort((a, b) => a - b);
    const median = days.length ? days[Math.floor(days.length / 2)]! : null;
    return { step, label: STEP_LABELS[step], medianDays: median === null ? null : Math.round(median * 10) / 10, samples: days.length };
  });

  return {
    stats: { inPipeline, waitingForWorker, waitingAtStop, finishedThisWeek },
    stepDays,
    perWeek,
    stepCounts,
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
