"use server";

// Server actions behind the Library page (/library), the style pages' Library
// slice and the video page's "Promote to Library". Each returns { ok, error? }
// and never throws to the client.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePageCtx } from "../context";
import { promoteAsset, removeLibraryItem, SOUND_KINDS, startSoundUploads, updateLibrarySound } from "../core/library";
import { attempt, type ActionResult } from "./result";

const Id = z.string().min(1).max(100);
const Tags = z.array(z.string().trim().min(1).max(40)).max(20);
const Details = z.object({
  name: z.string().trim().max(120).optional(),
  kind: z.enum(SOUND_KINDS).optional(),
  tags: Tags.optional(),
  tempoBpm: z.number().int().min(20).max(300).nullable().optional(),
  license: z.string().trim().max(200).nullable().optional(),
  source: z.string().trim().max(500).nullable().optional(),
});
const UploadFile = Details.extend({
  filename: z.string().trim().min(1).max(300),
  contentType: z.string().max(100),
  sizeBytes: z.number().int().positive(),
});

function touched() {
  revalidatePath("/library");
  revalidatePath("/styles", "layout");
}

/** Start uploading sounds: one Library entry and signed PUT link per file. */
export async function startSoundUploadsAction(files: z.input<typeof UploadFile>[]): Promise<ActionResult<{ uploads: { id: string; filename: string; uploadUrl: string; contentType: string }[] }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const parsed = z.array(UploadFile).min(1).max(20).parse(files);
    const uploads = await startSoundUploads(ctx, parsed);
    return { ok: true, uploads: uploads.map(({ id, filename, uploadUrl, contentType }) => ({ id, filename, uploadUrl, contentType })) };
  });
}

/** After the browser finished (or gave up on) its uploads. */
export async function soundUploadsDoneAction(): Promise<ActionResult> {
  return attempt(async () => {
    await requirePageCtx();
    touched();
    return { ok: true };
  });
}

export async function updateSoundAction(id: string, details: z.input<typeof Details>): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    await updateLibrarySound(ctx, Id.parse(id), Details.parse(details));
    touched();
    return { ok: true };
  });
}

export async function removeLibraryItemAction(id: string): Promise<ActionResult> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    await removeLibraryItem(ctx, Id.parse(id));
    touched();
    return { ok: true };
  });
}

export async function promoteAssetAction(videoId: string, assetId: string, input: { name?: string; tags?: string[] } = {}): Promise<ActionResult<{ libraryId: string; created: boolean }>> {
  return attempt(async () => {
    const ctx = await requirePageCtx();
    const r = await promoteAsset(ctx, Id.parse(videoId), Id.parse(assetId), { name: input.name ? z.string().max(80).parse(input.name) : undefined, tags: input.tags ? Tags.parse(input.tags) : undefined });
    touched();
    return { ok: true, libraryId: r.entry.id, created: r.created };
  });
}
