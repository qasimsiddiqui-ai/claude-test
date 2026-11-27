// Files: upload links, adding images from a URL, download links.

import { JOB_URL_TTL_SECONDS, type AssetKind } from "@studio/contracts";
import type { AssetRow } from "@studio/db";
import { signBlobUrl } from "../blob";
import type { Ctx } from "../context";

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 95 * 1024 * 1024; // Workers request bodies are capped at 100 MB.
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/svg+xml", "image/gif"];

export class InputError extends Error {}
/** The request conflicts with the current state (e.g. a late result for a reassigned job). HTTP 409. */
export class ConflictError extends Error {}

export type ImageProvenance = {
  license: string;
  author: string;
  sourceUrl?: string | null;
  label?: string | null;
};

export async function readUrl(ctx: Ctx, asset: Pick<AssetRow, "id">, ttlSeconds = 60 * 60, download?: string) {
  return signBlobUrl(ctx.env, "get", ctx.workspaceId, asset.id, ttlSeconds, { download });
}

export async function jobReadUrl(ctx: Pick<Ctx, "env" | "workspaceId">, assetId: string) {
  return signBlobUrl(ctx.env, "get", ctx.workspaceId, assetId, JOB_URL_TTL_SECONDS);
}

/** Create a pending asset and a signed PUT link the browser or Claude uploads to. */
export async function createUpload(
  ctx: Ctx,
  input: {
    videoId: string;
    kind: AssetKind;
    filename: string;
    contentType: string;
    sizeBytes?: number;
    provenance?: Partial<ImageProvenance>;
  },
) {
  if (input.kind === "image" && !IMAGE_TYPES.includes(input.contentType)) {
    throw new InputError(`Unsupported image type ${input.contentType}. Use JPEG, PNG, WebP, SVG or GIF.`);
  }
  if (input.sizeBytes && input.sizeBytes > MAX_UPLOAD_BYTES) throw new InputError("File is larger than 95 MB.");
  const asset = await ctx.repo.assets.create({
    videoId: input.videoId,
    kind: input.kind,
    filename: input.filename,
    contentType: input.contentType,
    sizeBytes: input.sizeBytes ?? null,
    license: input.provenance?.license ?? null,
    author: input.provenance?.author ?? null,
    sourceUrl: input.provenance?.sourceUrl ?? null,
    label: input.provenance?.label ?? null,
    createdBy: ctx.userId,
  });
  const uploadUrl = await signBlobUrl(ctx.env, "put", ctx.workspaceId, asset.id, 60 * 60);
  return { asset, uploadUrl };
}

/** Fetch an image from a public URL into R2 and record its provenance. */
export async function addImageFromUrl(
  ctx: Ctx,
  input: { videoId: string; url: string; filename?: string } & ImageProvenance,
) {
  let res: Response;
  try {
    res = await fetch(input.url, {
      headers: { "User-Agent": "ShortsStudio/1.0 (image import)", Accept: "image/*" },
      redirect: "follow",
    });
  } catch (e) {
    throw new InputError(`Could not fetch ${input.url}: ${(e as Error).message}`);
  }
  if (!res.ok) throw new InputError(`Fetching ${input.url} returned HTTP ${res.status}.`);
  const contentType = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (!IMAGE_TYPES.includes(contentType)) {
    throw new InputError(`${input.url} is ${contentType || "an unknown type"}, not an image.`);
  }
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new InputError("Image is larger than 20 MB.");
  const filename = input.filename ?? (decodeURIComponent(new URL(input.url).pathname.split("/").pop() || "image") || "image");
  const asset = await ctx.repo.assets.create({
    videoId: input.videoId,
    kind: "image",
    filename,
    contentType,
    sizeBytes: bytes.byteLength,
    license: input.license,
    author: input.author,
    sourceUrl: input.sourceUrl ?? input.url,
    label: input.label ?? null,
    status: "ready",
    createdBy: ctx.userId,
  });
  await ctx.env.MEDIA.put(asset.r2Key, bytes, { httpMetadata: { contentType } });
  return asset;
}

export function assetSummary(a: AssetRow) {
  return {
    id: a.id,
    ref: `asset:${a.id}`,
    kind: a.kind,
    status: a.status,
    filename: a.filename,
    contentType: a.contentType,
    sizeBytes: a.sizeBytes,
    durationMs: a.durationMs,
    width: a.width,
    height: a.height,
    lineId: a.lineId,
    frame: a.frame,
    quality: a.quality,
    license: a.license,
    author: a.author,
    sourceUrl: a.sourceUrl,
    label: a.label,
    createdAt: a.createdAt,
  };
}

/** Change an image's licence, author, source link or label. */
export async function updateImageProvenance(ctx: Ctx, videoId: string, assetId: string, input: ImageProvenance) {
  const asset = await ctx.repo.assets.get(assetId);
  if (!asset || asset.videoId !== videoId || asset.kind !== "image") throw new InputError("Image not found on this video.");
  if (!input.license.trim() || !input.author.trim()) throw new InputError("An image needs a licence and an author.");
  const row = await ctx.repo.assets.update(asset.id, {
    license: input.license.trim(),
    author: input.author.trim(),
    sourceUrl: input.sourceUrl?.trim() || null,
    label: input.label?.trim() || null,
  });
  await ctx.repo.events.add(ctx.actor, "image.updated", { assetId: asset.id }, videoId);
  return row;
}
