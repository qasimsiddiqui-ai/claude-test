// A video's sound: its voice (the style's default unless the video picks
// another) and the music and effects recommended at Script. A music or effect
// pick may name a Library sound (`library:<id>`, which becomes an asset of the
// video) or the video's own audio file or sound recipe (`asset:<id>`); mixing
// them in at Render is PLAN.md section 9.

import { z } from "zod";
import type { WorkerCapabilities } from "@studio/contracts";
import type { AssetRow, VideoRow } from "@studio/db";
import type { StyleDefinition } from "@studio/formats";
import { VoiceSchema, type Voice } from "@studio/video-spec";
import type { Ctx } from "../context";
import { isOnline } from "./online";

/** A video's voice set to this provider has no narration (the Voice step is skipped). */
export const SILENT_PROVIDER = "none";
export const SILENT_VOICE: Voice = { provider: SILENT_PROVIDER, voiceId: SILENT_PROVIDER };

const reason = z.string().trim().min(3).max(300).describe("One line: why this fits the video.");

export const SoundPickSchema = z.strictObject({
  ref: z
    .string()
    .trim()
    .regex(/^(library|asset):[\w-]+$/, '"library:<id>" or "asset:<id>"')
    .optional()
    .describe('A specific sound: "library:<id>" for a Library sound (list_library), or "asset:<id>" for this video\'s own audio file or sound recipe (upload_asset). Leave out to describe it by tags.'),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional().describe('Mood and genre tags, e.g. ["chiptune", "upbeat"]. Start from the style\'s default tags.'),
  description: z.string().trim().max(300).optional().describe("What it should sound like."),
  cue: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_-]{0,31}$/, "A cue name of the style, e.g. whoosh")
    .optional()
    .describe('Effects only: the style\'s effect cue this sound plays at (get_style lists them under sound.effectCues, e.g. "whoosh", "clunk", "card"). The file plays at every cue of that name in place of the generated effect. Without it, a tag that names a cue is used.'),
  reason,
});
export type SoundPick = z.infer<typeof SoundPickSchema> & {
  /** Set when `ref` named a Library sound: the entry (`library:<id>`); `ref` then names the video's own asset of it. */
  library?: string;
  /** The sound's name (Library entry or asset), for people reading the pick. */
  name?: string;
  /** Kind of the asset `ref` names: sound (an audio file) or sound_recipe. */
  assetKind?: string;
};

/** What Claude recommends at Script (and an owner or admin confirms or changes at the stop). */
export const SoundRecommendationSchema = z.strictObject({
  voice: z
    .strictObject({ provider: z.string().trim().min(1), voiceId: z.string().trim().min(1), reason })
    .nullable()
    .optional()
    .describe("A voice from list_voices, or null for no narration. Leave out to keep the video's voice."),
  music: SoundPickSchema.nullable().optional().describe("The music, or null for none."),
  effects: z.array(SoundPickSchema).max(12).optional().describe("Sound effects, each with its reason."),
});
export type SoundRecommendation = z.infer<typeof SoundRecommendationSchema>;

/** Stored on videos.sound. */
export type VideoSound = {
  voiceReason: string | null;
  music: SoundPick | null;
  effects: SoundPick[];
  recommendedBy: { actorKind: string; userId: string | null; at: string } | null;
  confirmedBy: { userId: string; at: string } | null;
};

export function parseSound(video: Pick<VideoRow, "sound">): VideoSound | null {
  const s = video.sound as VideoSound | null;
  if (!s || typeof s !== "object") return null;
  const empty: VideoSound = { voiceReason: null, music: null, effects: [], recommendedBy: null, confirmedBy: null };
  return { ...empty, ...s };
}

/** The video's own voice, else the style's default; null when there is no narration. */
export function resolveVoice(video: Pick<VideoRow, "voice">, style: Pick<StyleDefinition, "sound"> | null): Voice | null {
  const own = VoiceSchema.safeParse(video.voice);
  if (own.success) return own.data.provider === SILENT_PROVIDER ? null : own.data;
  const narration = style?.sound.narration;
  if (!narration) return null;
  return narration.speed === 1 ? narration.voice : { ...narration.voice, settings: { ...narration.voice.settings, speed: narration.speed } };
}

export type VoiceOption = { provider: string; id: string; name: string; language?: string; online: boolean };

/** The voices this workspace's workers report in their heartbeats (online ones first). */
export async function workspaceVoices(ctx: Ctx): Promise<VoiceOption[]> {
  const workers = await ctx.repo.workers.list();
  const seen = new Map<string, VoiceOption>();
  for (const w of workers) {
    const caps = w.capabilities as WorkerCapabilities | null;
    const online = isOnline(w);
    for (const v of caps?.voices ?? []) {
      const key = `${v.provider}/${v.id}`;
      const prev = seen.get(key);
      if (!prev || (online && !prev.online)) seen.set(key, { ...v, online });
    }
  }
  return [...seen.values()].sort((a, b) => Number(b.online) - Number(a.online) || a.provider.localeCompare(b.provider) || a.id.localeCompare(b.id));
}

export const voiceKey = (v: Pick<Voice, "provider" | "voiceId"> | null) => (v ? `${v.provider}/${v.voiceId}` : "none");

// ---------------------------------------------------------------------------
// What the render mixes in (PLAN.md section 9)

export type SoundPlanEntry = { source: "file" | "recipe"; assetId: string; name?: string; library?: string };
export type SoundPlan = {
  /** The music: a file or a recipe; null: generated from the style's recipe. */
  music: SoundPlanEntry | null;
  /** Effect files and the style cue each plays at; every other cue is generated. */
  effects: (SoundPlanEntry & { source: "file"; cue: string })[];
  /** Picks that could not be used, and why. */
  notes: string[];
};

/**
 * Resolves the video's picks into what the render mixes in. Music, in the
 * order of what was picked: a Library sound or the video's own audio file is
 * used as it is; a sound recipe (the video's own) is generated; nothing
 * usable means the style's recipe. Effects: a picked audio file plays at its
 * cue (`cue`, else the first tag that names one of the style's cues); the
 * other cues are generated. Pure: the caller passes the video's assets and
 * the style's cue names.
 */
export function resolveSoundPlan(sound: VideoSound | null, assets: Pick<AssetRow, "id" | "kind" | "status" | "label">[], cues: readonly string[]): SoundPlan {
  const notes: string[] = [];
  const byId = new Map(assets.filter((a) => a.status === "ready").map((a) => [a.id, a]));
  const entry = (p: SoundPick, what: string): SoundPlanEntry | null => {
    if (!p.ref) return null;
    const id = p.ref.replace(/^(asset|library):/, "");
    if (p.ref.startsWith("library:")) {
      notes.push(`The ${what} names ${p.ref}, which was never taken into the video; save the sound pick again.`);
      return null;
    }
    const a = byId.get(id);
    if (!a) {
      notes.push(`The ${what} names asset:${id}, which is not a ready asset of this video.`);
      return null;
    }
    const name = p.name ?? a.label ?? undefined;
    if (a.kind === "sound") return { source: "file", assetId: a.id, ...(name ? { name } : {}), ...(p.library ? { library: p.library } : {}) };
    if (a.kind === "sound_recipe") return { source: "recipe", assetId: a.id, ...(name ? { name } : {}), ...(p.library ? { library: p.library } : {}) };
    notes.push(`The ${what} names asset:${id}, a ${a.kind}, not a sound or a sound recipe.`);
    return null;
  };
  const music = sound?.music ? entry(sound.music, "music") : null;
  const effects: SoundPlan["effects"] = [];
  const taken = new Set<string>();
  for (const [i, p] of (sound?.effects ?? []).entries()) {
    if (!p.ref) continue;
    const e = entry(p, `effect ${i + 1}`);
    if (!e) continue;
    if (e.source !== "file") {
      notes.push(`Effect ${i + 1} is a recipe: the style generates effects at its own cues, so it is not used.`);
      continue;
    }
    const cue = p.cue && cues.includes(p.cue) ? p.cue : (p.tags ?? []).map((t) => t.toLowerCase()).find((t) => cues.includes(t));
    if (!cue) {
      notes.push(`Effect ${i + 1} (${e.name ?? e.assetId}) names no cue of the style${cues.length ? ` (${cues.join(", ")})` : ""}, so it is not placed.`);
      continue;
    }
    if (taken.has(cue)) {
      notes.push(`Effect ${i + 1} is a second sound for the cue "${cue}"; the first one is used.`);
      continue;
    }
    taken.add(cue);
    effects.push({ ...e, source: "file", cue });
  }
  return { music, effects, notes };
}

/** The part of a sound plan a render's identity depends on (null when nothing is chosen, so old render hashes still hold). */
export const soundPlanKey = (plan: SoundPlan) =>
  plan.music || plan.effects.length ? { music: plan.music ? [plan.music.source, plan.music.assetId] : null, effects: plan.effects.map((e) => [e.cue, e.assetId]) } : null;
