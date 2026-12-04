// What the preview player plays: a spec (saved, or the editor's unsaved draft)
// with the video's images and the voice clips that still match their lines.
// Pure, so the rules are tested here and shared by every place that previews.

import { validateSpec } from "@studio/formats";
import { buildTimeline, clipTimelineOptions, plainText, stableStringify, type Timeline, type WordTiming } from "@studio/video-spec";
// Type only: the compositions themselves load in the browser through next/dynamic (see ./index.tsx).
import type { ShortProps } from "@studio/renderer-remotion/compositions";

export type PreviewLine = {
  lineId: string;
  /** Plain text of the saved line (what its clips were made from). */
  plain: string;
  /** The server found a clip made from `plain` with the current voice. */
  fresh: boolean;
  clip: { id: string; durationMs: number | null; url: string } | null;
  /** The clip's word timings, when it has them. */
  words?: WordTiming[] | null;
};

export type PreviewImage = { id: string; url: string };

export type Preview = { ok: true; props: ShortProps; timeline: Timeline } | { ok: false; error: string };

/**
 * Parse the spec as the server does (validateSpec: its format's schema, defaults
 * filled in) and attach images and clips. Check-level problems (a subtitle too
 * long) still play; only a spec the schema rejects does not.
 */
export function buildPreview(spec: unknown, images: PreviewImage[], audio: ShortProps["audio"]): Preview {
  const r = validateSpec(spec);
  if (!r.spec) {
    const n = r.issues.filter((i) => /^(schema|format)\./.test(i.code)).length || 1;
    return { ok: false, error: `The script has ${n} structural error${n === 1 ? "" : "s"}.` };
  }
  const assets = Object.fromEntries(images.map((i) => [i.id, i.url]));
  const timeline = buildTimeline(r.spec, clipTimelineOptions(audio));
  return { ok: true, props: { spec: r.spec, assets, audio }, timeline };
}

/**
 * Clips the preview may play, by line id. Mirrors the server's freshness rule
 * (server/core/state.ts: a clip is current when it was made from the line's
 * plain text with the current voice): a clip the server calls fresh stays
 * usable while the draft line keeps the same plain text and the voice is
 * unchanged. Markup-only edits (*emphasis*) keep the clip, as on the server.
 */
export function usableClips(lines: PreviewLine[], spec: unknown, opts: { silent: boolean; voiceChanged: boolean }): ShortProps["audio"] {
  if (opts.silent || opts.voiceChanged) return {};
  const draftText = textById(spec);
  const out: ShortProps["audio"] = {};
  for (const l of lines) {
    const text = draftText.get(l.lineId);
    if (!l.fresh || !l.clip || !l.clip.durationMs || text === undefined) continue;
    if (plainText(text) !== l.plain) continue;
    out[l.lineId] = { url: l.clip.url, durationMs: l.clip.durationMs, ...(l.words ? { words: l.words } : {}) };
  }
  return out;
}

/** Line id -> text, from any spec-like value (a draft may be half-written). */
function textById(spec: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const scenes = (spec as { scenes?: unknown } | null)?.scenes;
  for (const s of Array.isArray(scenes) ? scenes : []) {
    const lines = (s as { lines?: unknown } | null)?.lines;
    for (const l of Array.isArray(lines) ? lines : []) {
      const { id, text } = (l ?? {}) as { id?: unknown; text?: unknown };
      if (typeof id === "string" && typeof text === "string") out.set(id, text);
    }
  }
  return out;
}

/**
 * Whether the draft's voice differs from the saved one. The voice comes from
 * the spec only when the video has no voice of its own (resolveVoice in
 * server/core/state.ts), so an explicit video voice means "unchanged".
 */
export function voiceChanged(videoVoice: unknown, saved: unknown, draft: unknown): boolean {
  if ((videoVoice as { provider?: unknown } | null)?.provider) return false;
  // Only what lineInputHash (@studio/video-spec) hashes: provider, voice id, settings.
  const voiceOf = (s: unknown) => {
    const v = (s as { meta?: { voice?: { provider?: unknown; voiceId?: unknown; settings?: unknown } } } | null)?.meta?.voice;
    return stableStringify(v ? { provider: v.provider, voiceId: v.voiceId, settings: v.settings ?? {} } : null);
  };
  return voiceOf(saved) !== voiceOf(draft);
}

/** The scene and the line on screen at `frame`: a line holds from its start until the next line starts. */
export function playheadAt(timeline: Timeline, frame: number): { sceneId: string | null; lineId: string | null } {
  const scene = timeline.scenes.find((s) => frame >= s.startFrame && frame < s.endFrame) ?? (frame >= timeline.totalFrames ? timeline.scenes.at(-1) : undefined);
  if (!scene) return { sceneId: null, lineId: null };
  let lineId: string | null = null;
  for (const l of scene.lines) if (frame >= l.startFrame) lineId = l.lineId;
  return { sceneId: scene.sceneId, lineId };
}
