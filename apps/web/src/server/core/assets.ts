// A video's own assets as description (ADR-0002): upload_asset stores one
// after its style's checks, preview_asset queues a still of it alone in the
// style. Milestone 2 takes parts-kit objects; SVG, glTF and sound recipes
// slot in as more kinds of `StyleAssetKind` with their own checks.

import type { AssetRow } from "@studio/db";
import { getStyle, type AssetIssue, type StyleAssetKind } from "@studio/formats";
import { hashJson, isSize } from "@studio/video-spec";
import type { Ctx } from "../context";
import { getVideoOrThrow, syncStepStatus } from "./change";
import { ALLOWED_TYPES, InputError, assertAllowedFile } from "./media";
import { isOnline } from "./online";
import type { WorkerCapabilities } from "@studio/contracts";

/** What upload_asset records on the asset row (`meta`). */
export type DescriptionAssetMeta = {
  name: string;
  style: { id: string; version: number };
  /** Hash of the stored content: previews record it, so a changed asset shows its previews as out of date. */
  contentHash: string;
  warnings: AssetIssue[];
  summary?: unknown;
};

export type UploadResult = { ok: boolean; asset: AssetRow | null; issues: AssetIssue[]; summary?: unknown };

function styleOf(video: { styleId: string; styleVersion: number }) {
  const style = getStyle(video.styleId, video.styleVersion);
  if (!style) throw new InputError(`Style ${video.styleId} v${video.styleVersion} is not installed.`);
  return style;
}

/** The kinds of asset the video's style takes, for messages and get_style. */
export function assetKindsOf(video: { styleId: string; styleVersion: number }): StyleAssetKind[] {
  return styleOf(video).assets ?? [];
}

/**
 * Check and store a description asset for a video. Refused (nothing stored)
 * when it fails its style's checks; warnings are stored with it.
 */
export async function uploadAsset(
  ctx: Ctx,
  videoRef: string | number,
  input: { kind: string; name: string; value: unknown },
): Promise<UploadResult> {
  const video = await getVideoOrThrow(ctx, videoRef);
  const style = styleOf(video);
  const kind = style.assets?.find((k) => k.kind === input.kind);
  if (!kind) {
    const known = (style.assets ?? []).map((k) => k.kind);
    throw new InputError(
      known.length
        ? `${style.name} takes ${known.join(", ")} assets, not "${input.kind}".`
        : `${style.name} takes no uploaded description assets (its videos use images: add_image or request_upload).`,
    );
  }
  let value = input.value;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch (e) {
      return { ok: false, asset: null, issues: [{ severity: "error", code: "asset.json", message: `Not valid JSON: ${(e as Error).message}` }] };
    }
  }
  const text = JSON.stringify(value);
  const bytes = new TextEncoder().encode(text);
  const max = Math.min(kind.maxBytes, ALLOWED_TYPES.parts.maxBytes);
  if (bytes.byteLength > max)
    return { ok: false, asset: null, issues: [{ severity: "error", code: "asset.too_large", message: `The asset is ${Math.round(bytes.byteLength / 1024)} KB; at most ${Math.round(max / 1024)} KB.` }] };
  assertAllowedFile("parts", kind.contentType, bytes.byteLength);

  const checked = kind.check(value);
  if (!checked.ok) return { ok: false, asset: null, issues: checked.issues, summary: checked.summary };

  const name = input.name.trim().slice(0, 80) || "object";
  const meta: DescriptionAssetMeta = {
    name,
    style: { id: style.id, version: style.version },
    contentHash: await hashJson(value),
    warnings: checked.issues.filter((i) => i.severity === "warning"),
    summary: checked.summary,
  };
  const asset = await ctx.repo.assets.create({
    videoId: video.id,
    kind: "parts",
    filename: `${name.replace(/[^\w.-]+/g, "-").toLowerCase()}.json`,
    contentType: kind.contentType,
    sizeBytes: bytes.byteLength,
    label: name,
    status: "ready",
    meta,
    createdBy: ctx.userId,
  });
  await ctx.env.MEDIA.put(asset.r2Key, bytes, { httpMetadata: { contentType: kind.contentType } });
  await ctx.repo.events.add(ctx.actor, "asset.uploaded", { assetId: asset.id, kind: "parts", name, warnings: meta.warnings.length }, video.id);
  await syncStepStatus(ctx, video.id);
  return { ok: true, asset, issues: checked.issues, summary: checked.summary };
}

/** The stored description of an asset (parsed JSON). */
export async function readAssetValue(ctx: Ctx, asset: AssetRow): Promise<unknown> {
  const obj = await ctx.env.MEDIA.get(asset.r2Key);
  if (!obj) throw new InputError(`asset:${asset.id} has no stored file.`);
  const raw = obj as unknown as { text?: () => Promise<string>; arrayBuffer?: () => Promise<ArrayBuffer> };
  const text = raw.text ? await raw.text() : new TextDecoder().decode(raw.arrayBuffer ? await raw.arrayBuffer() : (obj as unknown as Uint8Array));
  return JSON.parse(text);
}

/** Hash the stills of an asset must carry to be current: its content, the style version and the size. */
export async function previewHash(asset: AssetRow, video: { styleId: string; styleVersion: number; size: string }) {
  const meta = (asset.meta ?? {}) as Partial<DescriptionAssetMeta>;
  return hashJson({ content: meta.contentHash ?? asset.id, style: [video.styleId, video.styleVersion], size: video.size });
}

/** A video's description asset by id, or a readable error. */
export async function getDescriptionAsset(ctx: Ctx, videoId: string, ref: string) {
  const id = ref.trim().replace(/^asset:/, "");
  const asset = await ctx.repo.assets.get(id);
  if (!asset || asset.videoId !== videoId) throw new InputError(`asset:${id} is not an asset of this video.`);
  if (asset.kind !== "parts") throw new InputError(`asset:${id} is a ${asset.kind}; preview_asset draws parts-kit objects (kind "parts").`);
  return asset;
}

/** The newest stills of an asset, and whether they match its current content, style version and size. */
export async function assetPreviews(ctx: Ctx, video: { id: string; styleId: string; styleVersion: number; size: string }, asset: AssetRow) {
  const all = await ctx.repo.assets.list(video.id, "preview");
  const mine = all.filter((a) => a.status === "ready" && (a.meta as { of?: string } | null)?.of === asset.id);
  const newestJob = mine[0]?.jobId ?? null;
  const stills = mine.filter((a) => a.jobId === newestJob);
  const hash = await previewHash(asset, video);
  return { stills, fresh: stills.length > 0 && stills.every((s) => s.inputHash === hash), hash };
}

/**
 * Queue a still of the asset alone in the video's style (assembled and
 * exploded). Latest request wins. Warns when no online worker previews it.
 */
export async function queueAssetPreview(ctx: Ctx, videoRef: string | number, assetRef: string) {
  const video = await getVideoOrThrow(ctx, videoRef);
  const asset = await getDescriptionAsset(ctx, video.id, assetRef);
  if (!isSize(video.size)) throw new InputError(`The video's size "${video.size}" is not a size.`);
  for (const j of await ctx.repo.jobs.activeForVideo(video.id, "asset_still")) {
    if (j.status === "queued" && (j.params as { assetId?: string } | null)?.assetId === asset.id) await ctx.repo.jobs.cancel(j.id);
  }
  const job = await ctx.repo.jobs.create({ videoId: video.id, type: "asset_still", params: { assetId: asset.id }, createdBy: ctx.userId });
  await ctx.repo.events.add(ctx.actor, "job.queued", { jobId: job.id, type: "asset_still", params: { assetId: asset.id } }, video.id);
  const online = (await ctx.repo.workers.list()).filter(isOnline);
  let message = online.length ? "Queued." : "Queued. Waiting for a worker to come online.";
  if (online.length) {
    const can = online.some((w) =>
      (w.capabilities as WorkerCapabilities | null)?.renderers.some((r) => r.assets?.some((a) => a.id === video.styleId && a.versions.includes(video.styleVersion) && a.kinds.includes(asset.kind))),
    );
    if (!can) message = `Queued, but no online worker previews ${asset.kind} assets in ${video.styleId} v${video.styleVersion}. Update the worker.`;
  }
  return { job, asset, message };
}
