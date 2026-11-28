"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { STAGE_LABELS, StageSchema } from "@studio/contracts";
import { requirePageCtx } from "../context";
import { createVideo, getVideoOrThrow, moveVideo, reorderVideo } from "../core/pipeline";
import { attempt, type ActionResult } from "./result";

const CreateInput = z.object({
  title: z.string().trim().min(1, "Give the video a title.").max(200),
  formatId: z.string().min(1, "Pick a format."),
  angle: z.string().max(2000).optional().nullable(),
});

export async function createVideoAction(input: z.input<typeof CreateInput>): Promise<ActionResult<{ id: string; number: number }>> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    const data = CreateInput.parse(input);
    const video = await createVideo(ctx, data);
    revalidatePath("/board");
    revalidatePath("/");
    return { ok: true, id: video.id, number: video.number };
  });
}

const MoveInput = z.object({
  videoId: z.string().min(1),
  to: StageSchema,
  position: z.number().finite().optional(),
});

export async function moveVideoAction(
  input: z.input<typeof MoveInput>,
): Promise<ActionResult<{ stage: string; stageStatus: string; queued: number }>> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    const data = MoveInput.parse(input);
    const res = await moveVideo(ctx, data.videoId, data.to, { position: data.position });
    if (!res.moved) {
      return {
        ok: false,
        error: `Can't move to ${STAGE_LABELS[data.to]} yet: ${STAGE_LABELS[res.blockedAt]} isn't finished.`,
        blockedAt: res.blockedAt,
        issues: res.issues,
      };
    }
    revalidatePath("/");
    return { ok: true, stage: res.video.stage, stageStatus: res.video.stageStatus, queued: res.queued.length };
  });
}

const ReorderInput = z.object({ videoId: z.string().min(1), position: z.number().finite() });

export async function reorderVideoAction(input: z.input<typeof ReorderInput>): Promise<ActionResult> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    const data = ReorderInput.parse(input);
    // Make sure the video belongs to this workspace before touching it.
    const video = await getVideoOrThrow(ctx, data.videoId);
    await reorderVideo(ctx, video.id, data.position);
    return { ok: true };
  });
}
