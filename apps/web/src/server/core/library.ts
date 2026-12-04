// The workspace Library (docs/GLOSSARY.md): sounds a person uploaded, usable
// by any style, and assets promoted from videos, tagged with their style.
//
// Semantics:
// - Promote copies a video's asset file into a Library file of its own, so the
//   video's asset and the Library entry never depend on each other.
// - Use (a later video takes a Library entry) gives the video an asset row of
//   its own that points at the Library file: no re-upload, no copy, and the
//   script names it as `asset:<id>` like any other asset.
// - Remove soft-deletes the entry. Library files are never deleted, so a video
//   already using an entry keeps working.
// Pages, server actions and MCP tools all call these functions.

import { AUDIO_CONTENT_TYPES, KIND_RULES } from "@studio/assets";
import type { AssetRow, LibraryAssetRow, LibrarySoundRow, VideoRow } from "@studio/db";
import { getStyle } from "@studio/formats";
import type { Ctx } from "../context";
import { getVideoOrThrow, syncStepStatus } from "./change";
import { assertAllowedFile, baseContentType, InputError, readUrl } from "./media";
import { readAssetBytes, THUMB_VIEW } from "./assets";
import { signBlobUrl } from "../blob";

/** Asset kinds that can be promoted to the Library's Assets tab. */
export const PROMOTABLE_KINDS = ["parts", "svg", "model", "image"] as const;
export const isPromotable = (kind: string) => (PROMOTABLE_KINDS as readonly string[]).includes(kind);
export const SOUND_KINDS = ["music", "effect"] as const;
export type SoundKind = (typeof SOUND_KINDS)[number];

export const libraryRef = (id: string) => `library:${id}`;
const parseRef = (ref: string) => ref.trim().replace(/^library:/, "");

const cleanTags = (tags: readonly string[] | null | undefined) => [...new Set((tags ?? []).map((t) => t.trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 20);
const tagsOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : []);

// ---------------------------------------------------------------------------
// Reading

export type LibrarySound = ReturnType<typeof soundView>;
export type LibraryAsset = ReturnType<typeof assetView>;

function soundView(row: { sound: LibrarySoundRow; file: AssetRow }) {
  const { sound, file } = row;
  return {
    id: sound.id,
    ref: libraryRef(sound.id),
    name: sound.name,
    kind: sound.kind as SoundKind,
    tags: tagsOf(sound.tags),
    tempoBpm: sound.tempoBpm,
    durationMs: file.durationMs,
    license: sound.license,
    source: sound.source,
    /** pending: the upload has not finished. */
    status: file.status as "pending" | "ready",
    fileId: file.id,
    contentType: file.contentType,
    sizeBytes: file.sizeBytes,
    createdBy: sound.createdBy,
    createdAt: sound.createdAt.toISOString(),
  };
}

function assetView(row: { entry: LibraryAssetRow; file: AssetRow }) {
  const { entry, file } = row;
  const meta = (file.meta ?? {}) as { summary?: unknown; warnings?: unknown[] };
  return {
    id: entry.id,
    ref: libraryRef(entry.id),
    name: entry.name,
    kind: entry.kind,
    styleId: entry.styleId,
    styleVersion: entry.styleVersion,
    tags: tagsOf(entry.tags),
    fromVideoId: entry.fromVideoId,
    fromAssetId: entry.fromAssetId,
    fileId: file.id,
    contentType: file.contentType,
    sizeBytes: file.sizeBytes,
    width: file.width,
    height: file.height,
    license: file.license,
    author: file.author,
    summary: meta.summary ?? null,
    warnings: Array.isArray(meta.warnings) ? meta.warnings.length : 0,
    createdBy: entry.createdBy,
    createdAt: entry.createdAt.toISOString(),
  };
}

export type LibraryFilter = {
  /** Sounds: music or effect. */
  soundKind?: SoundKind;
  /** Assets: the style they are tagged with. */
  styleId?: string;
  /** Assets: parts, svg, model or image. */
  assetKind?: string;
  /** Every one of these tags (case-insensitive). */
  tags?: string[];
  /** Words in the name. */
  query?: string;
  /** Include sounds whose upload has not finished. */
  includePending?: boolean;
};

const matches = (e: { name: string; tags: string[] }, f: LibraryFilter) => {
  const want = cleanTags(f.tags);
  if (want.length && !want.every((t) => e.tags.includes(t))) return false;
  if (f.query?.trim() && !e.name.toLowerCase().includes(f.query.trim().toLowerCase())) return false;
  return true;
};

export async function listLibrarySounds(ctx: Ctx, f: LibraryFilter = {}) {
  const rows = await ctx.repo.library.sounds.list({ kind: f.soundKind });
  return rows.map(soundView).filter((s) => (f.includePending || s.status === "ready") && matches(s, f));
}

export async function listLibraryAssets(ctx: Ctx, f: LibraryFilter = {}) {
  const rows = await ctx.repo.library.assets.list({ styleId: f.styleId, kind: f.assetKind });
  return rows.map(assetView).filter((a) => matches(a, f));
}

/**
 * A style's slice of the Library: the assets tagged with it, and the sounds
 * whose tags share one with its music tags (music) or effect tags (effects).
 */
export async function styleLibrarySlice(ctx: Ctx, styleId: string) {
  const style = getStyle(styleId);
  const assets = await listLibraryAssets(ctx, { styleId });
  const sounds = await listLibrarySounds(ctx);
  const music = new Set(cleanTags(style?.sound.musicTags));
  const effects = new Set(cleanTags(style?.sound.effectTags));
  const fits = (s: LibrarySound) => s.tags.some((t) => (s.kind === "music" ? music : effects).has(t));
  return { assets, sounds: sounds.filter(fits) };
}

/** Signed links for showing entries: thumbnails and players (6 hours). */
export async function libraryFileUrl(ctx: Ctx, fileId: string) {
  return readUrl(ctx, { id: fileId }, 6 * 60 * 60);
}

async function getEntry(ctx: Ctx, ref: string) {
  const id = parseRef(ref);
  const sound = id.startsWith("snd_") ? await ctx.repo.library.sounds.get(id) : null;
  if (sound) return { type: "sound" as const, sound: sound.sound, file: sound.file };
  const asset = id.startsWith("lib_") ? await ctx.repo.library.assets.get(id) : null;
  if (asset) return { type: "asset" as const, entry: asset.entry, file: asset.file };
  throw new InputError(`${libraryRef(id)} is not in this workspace's Library. list_library shows what is.`);
}

// ---------------------------------------------------------------------------
// Promote, use, remove

/**
 * Copy a video's asset (a parts-kit object, SVG, model or image) into the
 * Library, tagged with the video's style. Promoting the same asset again
 * returns the entry it already has.
 */
export async function promoteAsset(ctx: Ctx, videoRef: string | number, assetRef: string, opts: { name?: string | null; tags?: string[] } = {}) {
  const video = await getVideoOrThrow(ctx, videoRef);
  const id = assetRef.trim().replace(/^asset:/, "");
  const asset = await ctx.repo.assets.get(id);
  if (!asset || asset.videoId !== video.id) throw new InputError(`asset:${id} is not an asset of #${video.number}.`);
  if (!isPromotable(asset.kind)) throw new InputError(`asset:${id} is a ${asset.kind}; the Library takes ${PROMOTABLE_KINDS.join(", ")} assets.${asset.kind === "sound" ? " Sounds are uploaded to the Library by a person." : ""}`);
  if (asset.status !== "ready") throw new InputError(`asset:${id} has not finished uploading.`);
  const fromLibrary = (asset.meta as { library?: { id: string } } | null)?.library?.id;
  if (fromLibrary) {
    const live = await ctx.repo.library.assets.get(fromLibrary);
    if (live) return { entry: assetView(live), created: false, video };
  }
  const existing = await ctx.repo.library.assets.fromAsset(asset.id);
  if (existing) return { entry: assetView((await ctx.repo.library.assets.get(existing.id))!), created: false, video };

  const bytes = await readAssetBytes(ctx, asset);
  const name = (opts.name?.trim() || asset.label || ((asset.meta as { name?: string } | null)?.name ?? "") || asset.filename || asset.kind).slice(0, 80);
  const file = await ctx.repo.assets.create({
    library: true,
    videoId: null,
    kind: asset.kind,
    status: "ready",
    filename: asset.filename,
    contentType: asset.contentType,
    sizeBytes: bytes.byteLength,
    durationMs: asset.durationMs,
    width: asset.width,
    height: asset.height,
    license: asset.license,
    author: asset.author,
    sourceUrl: asset.sourceUrl,
    label: name,
    meta: { ...((asset.meta as object | null) ?? {}), name, promotedFrom: { videoId: video.id, assetId: asset.id } },
    createdBy: ctx.userId,
  });
  await ctx.env.MEDIA.put(file.r2Key, bytes, { httpMetadata: { contentType: asset.contentType } });
  const entry = await ctx.repo.library.assets.create({
    assetId: file.id,
    name,
    kind: asset.kind,
    styleId: video.styleId,
    styleVersion: video.styleVersion,
    tags: cleanTags(opts.tags),
    fromVideoId: video.id,
    fromAssetId: asset.id,
    createdBy: ctx.userId,
  });
  await ctx.repo.events.add(ctx.actor, "library.promoted", { libraryId: entry.id, assetId: asset.id, kind: asset.kind, name }, video.id);
  return { entry: assetView({ entry, file }), created: true, video };
}

/**
 * Give a video a Library entry as an asset of its own: `asset:<id>` for its
 * script (assets: same style only) or its sound (sounds: any style). The row
 * points at the Library file. Using the same entry again returns the same asset.
 */
export async function takeLibraryItem(ctx: Ctx, videoRef: string | number | VideoRow, ref: string) {
  const video = typeof videoRef === "object" ? videoRef : await getVideoOrThrow(ctx, videoRef);
  const e = await getEntry(ctx, ref);
  const entryId = e.type === "sound" ? e.sound.id : e.entry.id;
  const warnings: string[] = [];
  if (e.type === "asset") {
    if (e.entry.styleId !== video.styleId) {
      const style = getStyle(e.entry.styleId);
      throw new InputError(`${libraryRef(entryId)} is tagged with ${style?.name ?? e.entry.styleId}; #${video.number} is in ${getStyle(video.styleId)?.name ?? video.styleId}. Library assets are used by videos in their style.`);
    }
    if (e.entry.styleVersion !== video.styleVersion) warnings.push(`It was made for ${e.entry.styleId} v${e.entry.styleVersion}; this video is pinned to v${video.styleVersion}. Check it with preview_asset.`);
  } else if (e.file.status !== "ready") throw new InputError(`${libraryRef(entryId)} has not finished uploading.`);

  const own = (await ctx.repo.assets.list(video.id)).find((a) => (a.meta as { library?: { id?: string } } | null)?.library?.id === entryId);
  if (own) return { asset: own, created: false, warnings, video };

  const name = e.type === "sound" ? e.sound.name : e.entry.name;
  const asset = await ctx.repo.assets.create({
    sharesFileOf: { r2Key: e.file.r2Key },
    videoId: video.id,
    kind: e.file.kind,
    status: "ready",
    filename: e.file.filename,
    contentType: e.file.contentType,
    sizeBytes: e.file.sizeBytes,
    durationMs: e.file.durationMs,
    width: e.file.width,
    height: e.file.height,
    license: e.type === "sound" ? e.sound.license : e.file.license,
    author: e.file.author,
    sourceUrl: e.type === "sound" ? e.sound.source : e.file.sourceUrl,
    label: name,
    meta: { ...((e.file.meta as object | null) ?? {}), name, library: { id: entryId, kind: e.type } },
    createdBy: ctx.userId,
  });
  await ctx.repo.events.add(ctx.actor, "library.used", { libraryId: entryId, assetId: asset.id, kind: asset.kind, name }, video.id);
  await syncStepStatus(ctx, video.id);
  return { asset, created: true, warnings, video };
}

/** Take an entry out of the Library. Videos that use it keep their own asset (and the file stays). */
export async function removeLibraryItem(ctx: Ctx, ref: string) {
  const e = await getEntry(ctx, ref);
  if (e.type === "sound") await ctx.repo.library.sounds.remove(e.sound.id);
  else await ctx.repo.library.assets.remove(e.entry.id);
  const id = e.type === "sound" ? e.sound.id : e.entry.id;
  await ctx.repo.events.add(ctx.actor, "library.removed", { libraryId: id, name: e.type === "sound" ? e.sound.name : e.entry.name }, null);
  return { id, type: e.type };
}

// ---------------------------------------------------------------------------
// Sounds: a person uploads them in the web app

export type SoundDetails = { name?: string; kind?: SoundKind; tags?: string[]; tempoBpm?: number | null; license?: string | null; source?: string | null };

function soundPatch(d: SoundDetails) {
  if (d.tempoBpm != null && (!Number.isFinite(d.tempoBpm) || d.tempoBpm < 20 || d.tempoBpm > 300)) throw new InputError("Tempo is beats per minute, between 20 and 300.");
  if (d.kind && !(SOUND_KINDS as readonly string[]).includes(d.kind)) throw new InputError('A sound is "music" or an "effect".');
  return {
    ...(d.name !== undefined ? { name: d.name.trim().slice(0, 120) || "Untitled sound" } : {}),
    ...(d.kind ? { kind: d.kind } : {}),
    ...(d.tags ? { tags: cleanTags(d.tags) } : {}),
    // Tempo is for music: an effect has none.
    ...(d.kind === "effect" ? { tempoBpm: null } : d.tempoBpm !== undefined ? { tempoBpm: d.tempoBpm === null ? null : Math.round(d.tempoBpm) } : {}),
    ...(d.license !== undefined ? { license: d.license?.trim() || null } : {}),
    ...(d.source !== undefined ? { source: d.source?.trim() || null } : {}),
  };
}

/**
 * Start uploading sounds to the Library: one entry and one signed PUT link per
 * file. Each file is checked (WAV, MP3 or Ogg; its length measured) when its
 * bytes arrive; a file that fails is removed with its entry.
 */
export async function startSoundUploads(ctx: Ctx, files: ({ filename: string; contentType: string; sizeBytes: number } & SoundDetails)[]) {
  if (files.length === 0) throw new InputError("Choose at least one file.");
  if (files.length > 20) throw new InputError("Upload at most 20 sounds at a time.");
  const out: { id: string; fileId: string; filename: string; uploadUrl: string; contentType: string }[] = [];
  for (const f of files) {
    let contentType = baseContentType(f.contentType);
    // Browsers name the same files differently; take the extension when the type is vague.
    if (!KIND_RULES.sound.contentTypes.includes(contentType)) {
      const ext = /\.(wav|mp3|ogg|oga|opus)$/i.exec(f.filename)?.[1]?.toLowerCase();
      contentType = ext === "wav" ? AUDIO_CONTENT_TYPES.wav[0]! : ext === "mp3" ? AUDIO_CONTENT_TYPES.mp3[0]! : ext ? AUDIO_CONTENT_TYPES.ogg[0]! : contentType;
    }
    try {
      assertAllowedFile("sound", contentType, f.sizeBytes);
    } catch (e) {
      throw new InputError(`${f.filename}: ${(e as Error).message} Sounds are WAV, MP3 or Ogg.`);
    }
    const name = f.name?.trim() || f.filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Untitled sound";
    const file = await ctx.repo.assets.create({ library: true, videoId: null, kind: "sound", status: "pending", filename: f.filename, contentType, sizeBytes: f.sizeBytes, label: name, meta: { name }, createdBy: ctx.userId });
    const sound = await ctx.repo.library.sounds.create({ assetId: file.id, name, kind: f.kind ?? "music", ...soundPatch({ ...f, name }), createdBy: ctx.userId });
    out.push({ id: sound.id, fileId: file.id, filename: f.filename, contentType, uploadUrl: await signBlobUrl(ctx.env, "put", ctx.workspaceId, file.id, 60 * 60) });
  }
  await ctx.repo.events.add(ctx.actor, "library.sounds_uploading", { count: out.length }, null);
  return out;
}

export async function updateLibrarySound(ctx: Ctx, ref: string, details: SoundDetails) {
  const id = parseRef(ref);
  const row = await ctx.repo.library.sounds.update(id, soundPatch(details));
  if (!row) throw new InputError(`${libraryRef(id)} is not a sound in this Library.`);
  return row;
}

// ---------------------------------------------------------------------------
// Views for the Library page and the style pages (signed links, source videos)

/** Library assets with a thumbnail link (the newest preview still of a parts object, model or SVG; else an SVG or image itself), its style's name and the video it came from. */
async function decorateAssets(ctx: Ctx, assets: LibraryAsset[]) {
  const videoIds = [...new Set(assets.map((a) => a.fromVideoId).filter((id): id is string => Boolean(id)))];
  const videos = new Map((await Promise.all(videoIds.map((id) => ctx.repo.videos.get(id)))).filter((v): v is VideoRow => Boolean(v)).map((v) => [v.id, v]));
  const previewsByVideo = new Map<string, AssetRow[]>();
  for (const id of videoIds) previewsByVideo.set(id, await ctx.repo.assets.list(id, "preview"));
  return Promise.all(
    assets.map(async (a) => {
      const from = a.fromVideoId ? videos.get(a.fromVideoId) : undefined;
      const view = THUMB_VIEW[a.kind];
      const still =
        view && a.fromVideoId
          ? (previewsByVideo.get(a.fromVideoId) ?? []).find((p) => p.status === "ready" && (p.meta as { of?: string; view?: string } | null)?.of === a.fromAssetId && (p.meta as { view?: string }).view === view)
          : undefined;
      const url = await libraryFileUrl(ctx, a.fileId);
      return {
        ...a,
        styleName: getStyle(a.styleId)?.name ?? a.styleId,
        url,
        thumbUrl: still ? await libraryFileUrl(ctx, still.id) : a.kind === "svg" || a.kind === "image" ? url : null,
        thumbIsStill: Boolean(still),
        fromVideo: from ? { id: from.id, number: from.number, title: from.title } : null,
      };
    }),
  );
}

async function decorateSounds(ctx: Ctx, sounds: LibrarySound[]) {
  return Promise.all(sounds.map(async (s) => ({ ...s, url: s.status === "ready" ? await libraryFileUrl(ctx, s.fileId) : null })));
}

export async function libraryPageView(ctx: Ctx) {
  const [sounds, assets] = await Promise.all([listLibrarySounds(ctx, { includePending: true }), listLibraryAssets(ctx)]);
  return { sounds: await decorateSounds(ctx, sounds), assets: await decorateAssets(ctx, assets) };
}
export type LibraryPageView = Awaited<ReturnType<typeof libraryPageView>>;
export type LibrarySoundView = LibraryPageView["sounds"][number];
export type LibraryAssetView = LibraryPageView["assets"][number];

/** The Library slice a style page shows, with links. */
export async function styleLibraryView(ctx: Ctx, styleId: string) {
  const slice = await styleLibrarySlice(ctx, styleId);
  return { sounds: await decorateSounds(ctx, slice.sounds), assets: await decorateAssets(ctx, slice.assets) };
}
