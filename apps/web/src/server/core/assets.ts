// A video's own assets as description (ADR-0002): upload_asset stores one
// after its checks, preview_asset queues a still of it alone in the style.
// Parts-kit objects are checked by the video's style (StyleAssetKind); SVGs,
// 3D models, data tables, audio files and sound recipes by @studio/assets
// (checkAssetFile), the same checks a signed upload of them goes through.

import { AUDIO_CONTENT_TYPES, checkAssetFile, decodeBase64, detectAudio, isCheckedKind, isGlb, KIND_RULES, type CheckedKind } from "@studio/assets";
import type { AssetRow } from "@studio/db";
import { getStyle, type AssetIssue, type StyleAssetKind } from "@studio/formats";
import { hashJson, isSize } from "@studio/video-spec";
import type { Ctx } from "../context";
import { getVideoOrThrow, syncStepStatus } from "./change";
import { ALLOWED_TYPES, InputError, assertAllowedFile, hashBytes } from "./media";
import { isOnline } from "./online";
import { styleGoneMessage } from "./steps";
import { PreviewableAssetKindSchema, type WorkerCapabilities } from "@studio/contracts";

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
  if (!style) throw new InputError(styleGoneMessage(video));
  return style;
}

/** The kinds of asset the video's style takes, for messages and get_style. */
export function assetKindsOf(video: { styleId: string; styleVersion: number }): StyleAssetKind[] {
  return styleOf(video).assets ?? [];
}

/** Kinds upload_asset takes for any video, besides its style's own (parts). */
export const UPLOAD_KINDS = ["svg", "model", "data", "sound", "sound_recipe"] as const satisfies readonly CheckedKind[];

export type UploadInput = {
  kind: string;
  name: string;
  /** Text or JSON: an SVG, glTF JSON, a CSV or JSON table, a recipe, a parts object. */
  value?: unknown;
  /** Binary content (GLB, audio) as base64. */
  base64?: string;
  /** The type of the content when it cannot be told from the bytes (text/csv vs application/json). */
  contentType?: string;
  /** Optional credit for a file someone else made. */
  provenance?: { license?: string | null; author?: string | null; sourceUrl?: string | null };
};

/**
 * Check and store an asset for a video. Refused (nothing stored) when it
 * fails its checks; warnings are stored with it.
 */
export async function uploadAsset(ctx: Ctx, videoRef: string | number, input: UploadInput): Promise<UploadResult> {
  if (isCheckedKind(input.kind)) return uploadCheckedAsset(ctx, videoRef, input.kind, input);
  return uploadStyleAsset(ctx, videoRef, input);
}

const fail = (code: string, message: string): UploadResult => ({ ok: false, asset: null, issues: [{ severity: "error", code, message }] });
const slug = (name: string) => name.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 60) || "asset";

/** The bytes and declared type of an upload_asset value, by kind. */
function contentOf(kind: CheckedKind, input: UploadInput): { bytes: Uint8Array; contentType: string } | string {
  let bytes: Uint8Array;
  if (input.base64 !== undefined) {
    try {
      bytes = decodeBase64(input.base64.replace(/^data:[^,]*,/, ""));
    } catch {
      return "The base64 content does not decode.";
    }
  } else if (typeof input.value === "string") bytes = new TextEncoder().encode(input.value);
  else if (input.value !== undefined && input.value !== null) bytes = new TextEncoder().encode(JSON.stringify(input.value));
  else return `Give the ${kind} as content (text or JSON) or base64.`;
  if (input.contentType) return { bytes, contentType: input.contentType };
  const text = () => new TextDecoder().decode(bytes.subarray(0, 64)).trimStart();
  switch (kind) {
    case "svg":
      return { bytes, contentType: "image/svg+xml" };
    case "model":
      return { bytes, contentType: isGlb(bytes) ? "model/gltf-binary" : "model/gltf+json" };
    case "data":
      return { bytes, contentType: typeof input.value === "object" || /^[[{]/.test(text()) ? "application/json" : "text/csv" };
    case "sound": {
      const fmt = detectAudio(bytes);
      return { bytes, contentType: fmt ? AUDIO_CONTENT_TYPES[fmt][0]! : "application/octet-stream" };
    }
    case "sound_recipe":
      return { bytes, contentType: "application/json" };
  }
}

async function uploadCheckedAsset(ctx: Ctx, videoRef: string | number, kind: CheckedKind, input: UploadInput): Promise<UploadResult> {
  const video = await getVideoOrThrow(ctx, videoRef);
  const content = contentOf(kind, input);
  if (typeof content === "string") return fail("asset.content", content);
  const checked = checkAssetFile(kind, content.bytes, content.contentType);
  if (!checked.ok || !checked.bytes) return { ok: false, asset: null, issues: checked.issues, summary: checked.summary ?? undefined };
  assertAllowedFile(kind, checked.contentType, checked.bytes.byteLength);
  const name = input.name.trim().slice(0, 80) || kind;
  // What the video's style will do to it at render (SVGs and models): notes for Claude, and warnings.
  const restyle = kind === "svg" || kind === "model" || kind === "data" ? (getStyle(video.styleId, video.styleVersion)?.restyleNotes?.(kind, checked.bytes, name) ?? null) : null;
  if (restyle) checked.issues.push(...restyle.issues);
  if (restyle?.issues.some((i) => i.severity === "error")) return { ok: false, asset: null, issues: checked.issues, summary: checked.summary ?? undefined };
  const summary = restyle ? { ...(checked.summary as object), restyle: restyle.notes } : checked.summary;
  const meta: DescriptionAssetMeta = {
    name,
    style: { id: video.styleId, version: video.styleVersion },
    contentHash: await hashBytes(checked.bytes),
    warnings: checked.issues.filter((i) => i.severity === "warning"),
    summary,
  };
  const asset = await ctx.repo.assets.create({
    videoId: video.id,
    kind,
    filename: `${slug(name)}${checked.extension}`,
    contentType: checked.contentType,
    sizeBytes: checked.bytes.byteLength,
    durationMs: checked.durationMs,
    width: checked.width,
    height: checked.height,
    label: name,
    license: input.provenance?.license?.trim() || null,
    author: input.provenance?.author?.trim() || null,
    sourceUrl: input.provenance?.sourceUrl?.trim() || null,
    status: "ready",
    meta,
    createdBy: ctx.userId,
  });
  await ctx.env.MEDIA.put(asset.r2Key, checked.bytes, { httpMetadata: { contentType: checked.contentType } });
  await ctx.repo.events.add(ctx.actor, "asset.uploaded", { assetId: asset.id, kind, name, warnings: meta.warnings.length }, video.id);
  await syncStepStatus(ctx, video.id);
  return { ok: true, asset, issues: checked.issues, summary: summary ?? undefined };
}

/** What upload_asset takes for a video: its style's own kinds (parts) and the checked kinds, with their rules (a style that describes a checked kind adds how it uses it). */
export function uploadKindsFor(video: { styleId: string; styleVersion: number }) {
  const styleKinds = assetKindsOf(video);
  return [
    ...styleKinds.filter((k) => !isCheckedKind(k.kind) && k.kind !== "image").map((k) => ({ kind: k.kind as string, contentTypes: [k.contentType], maxBytes: k.maxBytes, description: k.description })),
    ...UPLOAD_KINDS.map((k) => {
      const mine = styleKinds.find((s) => s.kind === k);
      return { kind: k as string, contentTypes: KIND_RULES[k].contentTypes, maxBytes: KIND_RULES[k].maxBytes, description: mine ? `${KIND_RULES[k].description} In this style: ${mine.description}` : KIND_RULES[k].description };
    }),
  ];
}

/** A parts-kit object (or another kind its style defines), checked by the style. */
async function uploadStyleAsset(ctx: Ctx, videoRef: string | number, input: UploadInput): Promise<UploadResult> {
  const video = await getVideoOrThrow(ctx, videoRef);
  const style = styleOf(video);
  const kind = style.assets?.find((k) => k.kind === input.kind && !isCheckedKind(k.kind) && k.kind !== "image");
  if (!kind) {
    const known = [...new Set([...(style.assets ?? []).filter((k) => k.kind !== "image").map((k) => k.kind as string), ...UPLOAD_KINDS])];
    throw new InputError(`upload_asset takes ${known.join(", ")} for a ${style.name} video, not "${input.kind}"${input.kind === "image" ? " (images: add_image or request_upload, with licence and author)" : ""}.`);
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

/** The stored bytes of an asset. */
export async function readAssetBytes(ctx: Pick<Ctx, "env">, asset: Pick<AssetRow, "id" | "r2Key">): Promise<Uint8Array> {
  const obj = await ctx.env.MEDIA.get(asset.r2Key);
  if (!obj) throw new InputError(`asset:${asset.id} has no stored file.`);
  const raw = obj as unknown as { arrayBuffer?: () => Promise<ArrayBuffer> };
  return raw.arrayBuffer ? new Uint8Array(await raw.arrayBuffer()) : (obj as unknown as Uint8Array);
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

/** The preview still that stands for an asset in thumbnails, by kind. */
export const THUMB_VIEW: Record<string, string> = { parts: "assembled", model: "assembled", svg: "plate", data: "chart", image: "frame" };

/** Kinds preview_asset draws: parts-kit objects and models (assembled, exploded), SVGs (as a scene shows them), data tables (as a chart) and images (framed); which of them a style draws is in its renderer's capabilities. */
export const PREVIEWABLE_KINDS = PreviewableAssetKindSchema.options;

/** Kinds every style that previews assets draws; data tables and images only where the style lists them (Paper). */
const STYLE_LISTED_PREVIEWS = new Set(["data", "image"]);

/** A video's previewable description asset by id, or a readable error. */
export async function getDescriptionAsset(ctx: Ctx, videoId: string, ref: string, video?: { styleId: string; styleVersion: number }) {
  const id = ref.trim().replace(/^asset:/, "");
  const asset = await ctx.repo.assets.get(id);
  if (!asset || asset.videoId !== videoId) throw new InputError(`asset:${id} is not an asset of this video.`);
  const style = video ? getStyle(video.styleId, video.styleVersion) : undefined;
  const drawn = (k: string) => !STYLE_LISTED_PREVIEWS.has(k) || !style || (style.assets ?? []).some((a) => a.kind === k);
  const kinds = PREVIEWABLE_KINDS.filter(drawn);
  if (!(PREVIEWABLE_KINDS as readonly string[]).includes(asset.kind) || !drawn(asset.kind))
    throw new InputError(`asset:${id} is a ${asset.kind}; preview_asset draws ${style ? `${style.name}'s ` : ""}kinds ${kinds.join(", ")} (as the video's style draws them).`);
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
  styleOf(video);
  const asset = await getDescriptionAsset(ctx, video.id, assetRef, video);
  if (!isSize(video.size)) throw new InputError(`The video's size "${video.size}" is not a size.`);
  for (const j of await ctx.repo.jobs.activeForVideo(video.id, "asset_still")) {
    if (j.status === "queued" && (j.params as { assetId?: string } | null)?.assetId === asset.id) await ctx.repo.jobs.cancel(j.id);
  }
  const job = await ctx.repo.jobs.create({ videoId: video.id, type: "asset_still", params: { assetId: asset.id, kind: asset.kind }, createdBy: ctx.userId });
  await ctx.repo.events.add(ctx.actor, "job.queued", { jobId: job.id, type: "asset_still", params: { assetId: asset.id, kind: asset.kind } }, video.id);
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
