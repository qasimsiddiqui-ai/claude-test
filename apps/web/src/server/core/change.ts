// One way to change a video. A command reads the video's state, says what to
// change, and this module applies it, logs the events, saves the derived step
// status and returns fresh state and checks. The stored `videos.step_status`
// is a cache of deriveStepStatus(state): every write that can move it ends in
// syncStepStatus, so callers never refresh it by hand.
//
// Invariant (change.int.test.ts): after any command, the stored status equals
// the status computed from fresh state.

import { workspaceRepo, type VideoRow } from "@studio/db";
import type { Ctx } from "../context";
import { getDb, type AppEnv } from "../env";
import { loadVideoState, type VideoState } from "./state";
import { allStepChecks, deriveStepStatus, type StepCheck } from "./steps";

export class NotFoundError extends Error {}

export type VideoPatch = Partial<Omit<VideoRow, "id" | "workspaceId" | "number" | "createdAt" | "updatedAt">>;

export type Change<R> = {
  /** Fields to set on the video row. */
  patch?: VideoPatch;
  /** Activity log entries, by the context's actor. */
  events?: { type: string; data?: unknown }[];
  result?: R;
};

export type Changed<R> = { video: VideoRow; state: VideoState; checks: StepCheck[]; result: R };

export async function getVideoOrThrow(ctx: Ctx, ref: string | number): Promise<VideoRow> {
  const v = await ctx.repo.videos.find(ref);
  if (!v) throw new NotFoundError(`Video ${ref} not found in this workspace.`);
  return v;
}

/**
 * Run `command` on the video's current state, apply what it returns, then save
 * the derived step status. The command may also write related rows itself
 * (sources, assets, step rows); they are part of the fresh state read after.
 */
export async function changeVideo<R = undefined>(
  ctx: Ctx,
  ref: string | number,
  command: (state: VideoState) => Promise<Change<R> | void> | Change<R> | void,
): Promise<Changed<R>> {
  const video = await getVideoOrThrow(ctx, ref);
  const before = await loadVideoState(ctx, video);
  const change = (await command(before)) ?? {};
  if (change.patch && Object.keys(change.patch).length) await ctx.repo.videos.update(video.id, change.patch);
  for (const e of change.events ?? []) await ctx.repo.events.add(ctx.actor, e.type, e.data, video.id);
  const after = await syncStepStatus(ctx, video.id);
  return { ...after, result: change.result as R };
}

/** Recompute the current step's status from fresh state and store it when it changed. */
export async function syncStepStatus(ctx: Ctx, videoId: string): Promise<Omit<Changed<never>, "result">> {
  let video = await getVideoOrThrow(ctx, videoId);
  const state = await loadVideoState(ctx, video);
  const status = deriveStepStatus(state);
  if (status !== video.stepStatus) video = (await ctx.repo.videos.update(video.id, { stepStatus: status }))!;
  const row = state.stepRows.find((r) => r.step === video.step);
  const error = status === "failed" ? (state.jobs.last?.error ?? null) : null;
  if (!row || row.status !== status || row.error !== error) await ctx.repo.steps.upsert(video.id, video.step, { status, error });
  return { video, state: { ...state, video }, checks: allStepChecks(state) };
}

/** A context for work the studio does by itself (lease expiry, uploads finishing, reaching Final). */
export function systemCtx(env: AppEnv, workspaceId: string, userId: string): Ctx {
  const db = getDb(env);
  return { env, db, repo: workspaceRepo(db, workspaceId), workspaceId, userId, role: "member", actor: { kind: "system", userId } };
}
