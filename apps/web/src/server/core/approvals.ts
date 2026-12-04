// Stops: Script and Preview wait for an owner or admin (ADR-0006). Anyone,
// Claude included, can ask for approval and read the outcome; only a person
// who is an owner or admin, acting in the web app, can give it.

import { STEP_LABELS, isStop, type Step, type Stop } from "@studio/contracts";
import type { Issue, Voice } from "@studio/video-spec";
import { AccessError, type Ctx } from "../context";
import { changeVideo } from "./change";
import { InputError } from "./media";
import { moveVideo, setSound, setVoice } from "./pipeline";
import { type SoundPick } from "./sound";
import { checkStepExit, nextStep } from "./steps";

/** Only a person (actor "user", i.e. the web app) who is an owner or admin of the workspace. */
export function canApprove(ctx: Pick<Ctx, "actor" | "role">): boolean {
  return ctx.actor.kind === "user" && (ctx.role === "owner" || ctx.role === "admin");
}

export function requireApprover(ctx: Pick<Ctx, "actor" | "role">) {
  if (ctx.actor.kind !== "user") {
    throw new AccessError("Only a person approves a stop, in the web app. Ask for approval with request_approval and read the answer with get_video.", 403);
  }
  if (ctx.role !== "owner" && ctx.role !== "admin") throw new AccessError("Only an owner or admin of the workspace approves a stop.", 403);
}

/** Record (or renew) an approval request at a stop; clears an earlier decision, which no longer applies. */
export async function recordApprovalRequest(ctx: Ctx, videoId: string, stop: Stop, note: string | null) {
  await ctx.repo.steps.upsert(videoId, stop, {
    approvalRequestedAt: new Date(),
    approvalRequestedBy: ctx.userId,
    approvalRequestNote: note,
    decision: null,
    decidedAt: null,
    decidedBy: null,
    decisionNote: null,
    approvedHash: null,
  });
  await ctx.repo.events.add(ctx.actor, "approval.requested", { step: stop, note }, videoId);
}

export type RequestApprovalResult =
  | { requested: true; stop: Stop }
  | { requested: false; stop: Stop; alreadyApproved: boolean; issues: Issue[] };

/**
 * Ask an owner or admin to approve the stop the video is at. The stop's check
 * must pass first; otherwise the issues are returned and nothing is asked.
 */
export async function requestApproval(ctx: Ctx, videoId: string, opts: { note?: string | null } = {}) {
  return changeVideo<RequestApprovalResult>(ctx, videoId, async (s) => {
    const step = s.step;
    if (!isStop(step)) throw new InputError(`#${s.video.number} is at ${STEP_LABELS[step]}, which is not a stop. The stops are Script and Preview.`);
    const check = checkStepExit(step, s);
    if (!check.ok) return { result: { requested: false, stop: step, alreadyApproved: false, issues: check.issues } };
    if (s.approvals[step].valid) return { result: { requested: false, stop: step, alreadyApproved: true, issues: [] } };
    await recordApprovalRequest(ctx, s.video.id, step, opts.note?.trim() || null);
    return { result: { requested: true, stop: step } };
  });
}

export type ApproveOptions = {
  stop: Stop;
  /** At Script: confirm or change the voice ("none": no narration; null: the style's default). */
  voice?: Voice | "none" | null;
  /** At Script: change the recommended music or effects. */
  music?: SoundPick | null;
  effects?: SoundPick[];
  note?: string | null;
};

/**
 * Approve the stop the video waits at, then move it on to the next step it
 * needs (which queues that step's work). Web server actions only.
 */
export async function approveStop(ctx: Ctx, videoId: string, opts: ApproveOptions) {
  requireApprover(ctx);
  const changes: Record<string, unknown> = {};
  if (opts.voice !== undefined || opts.music !== undefined || opts.effects !== undefined) {
    if (opts.stop !== "script") throw new InputError("Voice, music and effects are confirmed at the Script stop.");
    if (opts.voice !== undefined) {
      await setVoice(ctx, videoId, opts.voice);
      changes.voice = opts.voice;
    }
    if (opts.music !== undefined || opts.effects !== undefined) {
      await setSound(ctx, videoId, { music: opts.music, effects: opts.effects });
      if (opts.music !== undefined) changes.music = opts.music;
      if (opts.effects !== undefined) changes.effects = opts.effects;
    }
  }
  type Decided = { approved: boolean; issues: Issue[]; next: Step | null };
  const r = await changeVideo<Decided>(ctx, videoId, async (s) => {
    if (s.step !== opts.stop) throw new InputError(`#${s.video.number} is at ${STEP_LABELS[s.step]}, not at the ${STEP_LABELS[opts.stop]} stop.`);
    const check = checkStepExit(opts.stop, s);
    if (!check.ok) return { result: { approved: false, issues: check.issues, next: null } };
    const now = new Date();
    await ctx.repo.steps.upsert(s.video.id, opts.stop, {
      decision: "approved",
      decidedAt: now,
      decidedBy: ctx.userId,
      decisionNote: opts.note?.trim() || null,
      approvedHash: s.approvals[opts.stop].currentHash,
    });
    const patch = opts.stop === "script" && s.sound ? { sound: { ...s.sound, confirmedBy: { userId: ctx.userId, at: now.toISOString() } } } : {};
    return {
      patch,
      events: [{ type: "approval.given", data: { step: opts.stop, note: opts.note ?? null, changes } }],
      result: { approved: true, issues: [], next: nextStep(opts.stop, s) },
    };
  });
  if (!r.result.approved || !r.result.next) return { approved: r.result.approved, issues: r.result.issues, move: null };
  const move = await moveVideo(ctx, videoId, r.result.next);
  return { approved: true, issues: [] as Issue[], move };
}

/** Decline at a stop with a note on what to change; the video stays until approval is asked again. */
export async function requestChanges(ctx: Ctx, videoId: string, opts: { stop: Stop; note: string }) {
  requireApprover(ctx);
  const note = opts.note.trim();
  if (!note) throw new InputError("Say what should change.");
  return changeVideo(ctx, videoId, async (s) => {
    if (s.step !== opts.stop) throw new InputError(`#${s.video.number} is at ${STEP_LABELS[s.step]}, not at the ${STEP_LABELS[opts.stop]} stop.`);
    await ctx.repo.steps.upsert(s.video.id, opts.stop, { decision: "changes_requested", decidedAt: new Date(), decidedBy: ctx.userId, decisionNote: note, approvedHash: null });
    return { events: [{ type: "approval.changes_requested", data: { step: opts.stop, note } }] };
  });
}
