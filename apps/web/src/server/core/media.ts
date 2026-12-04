// Files: upload links, adding images from a URL, download links.

import { checkAssetFile, isCheckedKind, KIND_RULES, sanitizeSvg, type AssetIssue } from "@studio/assets";
import { JOB_URL_TTL_SECONDS, type AssetKind } from "@studio/contracts";
import { workspaceRepo, type AssetRow } from "@studio/db";
import { signBlobUrl } from "../blob";
import type { Ctx } from "../context";
import { getDb, type AppEnv } from "../env";
import { syncStepStatus, systemCtx } from "./change";

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 95 * 1024 * 1024; // Workers request bodies are capped at 100 MB.
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/svg+xml", "image/gif"];

/**
 * Content types each kind of file may have, and its size limit. Files are
 * served back from the app's own origin, so nothing outside this list (HTML,
 * scripts) can ever be stored. Every SVG (an `svg` asset, or an `image` that is
 * an SVG logo or flag) is sanitised before it is stored (@studio/assets), and
 * the blob route serves every file with a sandboxing CSP, so an SVG opened
 * directly still cannot run script. The uploaded kinds svg, model, data, sound
 * and sound_recipe are checked by checkAssetFile whichever way they arrive
 * (upload_asset, a signed upload, the Library).
 */
export const ALLOWED_TYPES: Record<AssetKind, { types: string[]; maxBytes: number }> = {
  image: { types: IMAGE_TYPES, maxBytes: MAX_IMAGE_BYTES },
  audio: { types: ["audio/mp4", "audio/wav", "audio/x-wav", "audio/mpeg"], maxBytes: 20 * 1024 * 1024 },
  still: { types: ["image/png", "image/jpeg", "image/webp"], maxBytes: MAX_IMAGE_BYTES },
  render: { types: ["video/mp4"], maxBytes: MAX_UPLOAD_BYTES },
  file: { types: ["application/pdf", "text/plain", "application/json"], maxBytes: MAX_IMAGE_BYTES },
  // A parts-kit object: JSON description, checked against its style's parts kit on upload (core/assets.ts).
  parts: { types: ["application/json"], maxBytes: 64 * 1024 },
  // A still of one asset alone in its style (preview_asset).
  preview: { types: ["image/png"], maxBytes: MAX_IMAGE_BYTES },
  // Uploaded description assets (ADR-0002), each checked by @studio/assets.
  svg: { types: KIND_RULES.svg.contentTypes, maxBytes: KIND_RULES.svg.maxBytes },
  model: { types: KIND_RULES.model.contentTypes, maxBytes: KIND_RULES.model.maxBytes },
  data: { types: KIND_RULES.data.contentTypes, maxBytes: KIND_RULES.data.maxBytes },
  sound: { types: KIND_RULES.sound.contentTypes, maxBytes: KIND_RULES.sound.maxBytes },
  sound_recipe: { types: KIND_RULES.sound_recipe.contentTypes, maxBytes: KIND_RULES.sound_recipe.maxBytes },
};

/** Uploads whose bytes are checked (and maybe rewritten) before they are stored: the checked kinds, and SVG images. */
export function needsCheck(row: Pick<AssetRow, "kind" | "contentType">): boolean {
  return isCheckedKind(row.kind) || (row.kind === "image" && baseContentType(row.contentType) === "image/svg+xml");
}

export async function hashBytes(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Check, store and finish a signed upload whose kind needs it (needsCheck).
 * Refused: nothing is stored, the pending asset (and a Library sound waiting
 * for it) is removed, and the issues come back for the uploader.
 */
export async function storeCheckedUpload(env: AppEnv, workspaceId: string, row: AssetRow, bytes: Uint8Array): Promise<{ ok: boolean; issues: AssetIssue[]; row: AssetRow | null }> {
  const repo = workspaceRepo(getDb(env), workspaceId);
  const refuse = async (issues: AssetIssue[]) => {
    await repo.assets.softDelete(row.id);
    const sound = await repo.library.sounds.byAsset(row.id);
    if (sound) await repo.library.sounds.remove(sound.id);
    return { ok: false, issues, row: null };
  };
  let stored: Uint8Array;
  let patch: Partial<AssetRow> = {};
  let issues: AssetIssue[] = [];
  if (row.kind === "image") {
    const r = sanitizeSvg(bytes);
    if (!r.ok || !r.svg) return refuse(r.issues);
    stored = new TextEncoder().encode(r.svg);
    issues = r.issues;
    patch = { meta: { ...((row.meta as object | null) ?? {}), warnings: r.issues, summary: r.summary } };
  } else {
    const r = checkAssetFile(row.kind as Parameters<typeof checkAssetFile>[0], bytes, row.contentType);
    if (!r.ok || !r.bytes) return refuse(r.issues);
    stored = r.bytes;
    issues = r.issues;
    patch = {
      contentType: r.contentType,
      durationMs: r.durationMs,
      width: r.width,
      height: r.height,
      meta: { ...((row.meta as object | null) ?? {}), warnings: r.issues.filter((i) => i.severity === "warning"), summary: r.summary, contentHash: await hashBytes(r.bytes) },
    };
  }
  await env.MEDIA.put(row.r2Key, stored, { httpMetadata: { contentType: (patch.contentType as string | undefined) ?? row.contentType } });
  await repo.assets.update(row.id, patch);
  const done = await completeUpload(env, workspaceId, row.id, stored.byteLength);
  return { ok: true, issues, row: done };
}

export function baseContentType(type: string | null | undefined): string {
  return (type ?? "").split(";")[0]!.trim().toLowerCase();
}

/** Throws unless `contentType` and `sizeBytes` are acceptable for this kind of file. */
export function assertAllowedFile(kind: AssetKind, contentType: string, sizeBytes?: number | null) {
  const rule = ALLOWED_TYPES[kind];
  if (!rule.types.includes(baseContentType(contentType))) {
    throw new InputError(`A ${kind} file cannot be ${contentType || "untyped"}. Allowed: ${rule.types.join(", ")}.`);
  }
  if (sizeBytes != null && sizeBytes > rule.maxBytes) {
    throw new InputError(`A ${kind} file may be at most ${Math.round(rule.maxBytes / 1024 / 1024)} MB.`);
  }
}

export class InputError extends Error {}

/**
 * The blob route stored an upload's bytes: mark the asset ready and bring its
 * video's step status up to date (an uploaded asset can finish the Assets step).
 */
export async function completeUpload(env: AppEnv, workspaceId: string, assetId: string, sizeBytes: number) {
  const repo = workspaceRepo(getDb(env), workspaceId);
  const row = await repo.assets.update(assetId, { status: "ready", sizeBytes });
  if (row?.videoId) await syncStepStatus(systemCtx(env, workspaceId, row.createdBy ?? "system"), row.videoId);
  return row;
}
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
  assertAllowedFile(input.kind, input.contentType, input.sizeBytes);
  const asset = await ctx.repo.assets.create({
    videoId: input.videoId,
    kind: input.kind,
    filename: input.filename,
    contentType: baseContentType(input.contentType),
    sizeBytes: input.sizeBytes ?? null,
    meta: input.kind === "image" ? null : { name: input.provenance?.label ?? input.filename },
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
  let url: URL;
  try {
    url = new URL(input.url);
  } catch {
    throw new InputError(`"${input.url}" is not a valid link.`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new InputError("Only http(s) links can be imported.");
  let res: Response;
  try {
    // In production `global_fetch_strictly_public` keeps this from reaching private addresses.
    res = await fetch(url, {
      headers: { "User-Agent": "ShortsStudio/1.0 (image import)", Accept: "image/*" },
      redirect: "follow",
    });
  } catch (e) {
    throw new InputError(`Could not fetch ${input.url}: ${(e as Error).message}`);
  }
  if (!res.ok) throw new InputError(`Fetching ${input.url} returned HTTP ${res.status}.`);
  const contentType = baseContentType(res.headers.get("content-type"));
  if (!IMAGE_TYPES.includes(contentType)) {
    throw new InputError(`${input.url} is ${contentType || "an unknown type"}, not an image.`);
  }
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > MAX_IMAGE_BYTES) throw new InputError("Image is larger than 20 MB.");
  let bytes = await readCapped(res, MAX_IMAGE_BYTES);
  if (!bytes) throw new InputError("Image is larger than 20 MB.");
  let svgMeta: unknown = null;
  if (contentType === "image/svg+xml") {
    const r = sanitizeSvg(bytes);
    if (!r.ok || !r.svg) throw new InputError(`The SVG was refused: ${r.issues.map((i) => i.message).join(" ")}`);
    bytes = new TextEncoder().encode(r.svg);
    svgMeta = { warnings: r.issues, summary: r.summary };
  }
  let filename = input.filename;
  if (!filename) {
    const last = url.pathname.split("/").pop() || "image";
    try {
      filename = decodeURIComponent(last) || "image";
    } catch {
      filename = last;
    }
  }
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
    meta: svgMeta,
    createdBy: ctx.userId,
  });
  await ctx.env.MEDIA.put(asset.r2Key, bytes, { httpMetadata: { contentType } });
  return asset;
}

/** Read a response body, giving up (null) once it exceeds `max` bytes. */
async function readCapped(res: Response, max: number): Promise<Uint8Array | null> {
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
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
    /** What upload checks found (warnings) and measured (summary), for uploaded description assets. */
    name: (a.meta as { name?: string } | null)?.name ?? a.label ?? a.filename,
    warnings: ((a.meta as { warnings?: AssetIssue[] } | null)?.warnings ?? []).filter((i) => i.severity === "warning"),
    summary: (a.meta as { summary?: unknown } | null)?.summary ?? null,
    /** The Library entry this asset was taken from (use_library_item), if any. */
    library: (a.meta as { library?: { id: string; kind: string } } | null)?.library ?? null,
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
  await syncStepStatus(ctx, videoId);
  return row;
}
