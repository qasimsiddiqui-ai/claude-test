// Sound at render (PLAN.md section 9). A style without narration gets a
// soundtrack synced to the video's schedule; keyed by style id and version,
// like the compositions. What the video chose wins over what the style makes:
//
// - Music: a chosen audio file (a Library sound or the video's own) is fitted
//   to the video's length (looped or trimmed, faded, starting with the video
//   so it turns over with the loop) and replaces the generated bed, at the
//   generated bed's loudness; a chosen recipe is generated instead of the
//   style's; with nothing chosen the style's recipe makes it.
// - Effects: a chosen file plays at every style cue of its name, at the level
//   of the generated effect it replaces; every other cue is generated.
// - Loudness: the mix is normalised to the recipe's target (-14 LUFS
//   integrated for Pixel Machine) with a soft limit at its true-peak ceiling.
//
// Narrated styles (milestone 4, Paper) use mixNarration: the music ducked
// under the voice, mixed at -16 LUFS integrated.
//
// Pure: no Node APIs. The adapter decodes chosen files and muxes the result.

import { getStyle, paperStyle as pp, pixelMachineStyle as pm } from "@studio/formats";
import type { DataTable } from "@studio/assets";
import { buildTimeline, type SoundsUsed, type TimelineOptions, type VideoSpec } from "@studio/video-spec";
import { chiptune, encodeWav, SAMPLE_RATE } from "./chiptune";
import { duckUnder, fitMusic, integratedLufs, mixStems, normalizeLoudness, peakOf, placeAt, scaled, silence, type FitOptions, type Stereo } from "./mix";
import { ambientBed, ambientEffect, ambientEffects, type EffectCue } from "./ambient";

export { chiptune, chiptuneGain, encodeWav, SAMPLE_RATE, type Soundtrack, type ChiptuneParts } from "./chiptune";
export * from "./mix";
export { ambientBed, ambientEffect, ambientEffects, type EffectCue } from "./ambient";

/** Integrated loudness of narrated mixes (EBU R128 practice for speech-led online video). */
export const NARRATION_LUFS = -16;

/** What the video chose, decoded: files as float stereo at SAMPLE_RATE, recipes as their JSON. */
export type ChosenSound = {
  music:
    | { source: "file"; audio: Stereo; tempo?: number | null; assetId: string; name?: string; library?: string }
    | { source: "recipe"; recipe: unknown; assetId: string; name?: string; library?: string }
    | null;
  effects: { cue: string; audio: Stereo; assetId: string; name?: string }[];
};

export type Mixed = { track: Stereo; used: SoundsUsed };

/** Does this style generate its own soundtrack (no narration, a recipe)? */
export const generatesSoundtrack = (spec: Pick<VideoSpec, "format">) => `${spec.format.id}@${spec.format.version}` === "pixel-machine@1";

/** The cues a style's effects can be placed at, for this video: kind → frames. */
export function effectCuesOf(spec: VideoSpec, opts: TimelineOptions = {}): Map<string, number[]> {
  const out = new Map<string, number[]>();
  if (!generatesSoundtrack(spec)) return out;
  const s = pm.buildSchedule(spec as pm.PixelMachineSpec, buildTimeline(spec, opts));
  for (const c of s.sfx) out.set(c.kind, [...(out.get(c.kind) ?? []), c.frame]);
  return out;
}

/**
 * The soundtrack of a narration-free style, with what the video chose mixed
 * in (see the top of this file for the order), and a record of what was used.
 * Null for narrated styles.
 */
export function mixSoundtrack(spec: VideoSpec, opts: TimelineOptions = {}, chosen: ChosenSound | null = null): Mixed | null {
  if (!generatesSoundtrack(spec)) return null;
  const style = getStyle(spec.format.id, spec.format.version);
  const schedule = pm.buildSchedule(spec as pm.PixelMachineSpec, buildTimeline(spec, opts));
  let recipe = style?.soundRecipe ? pm.chiptuneFromRecipe(style.soundRecipe) : pm.PIXEL_MACHINE_RECIPE;
  let music: SoundsUsed["music"] = { source: "style" };
  const m = chosen?.music ?? null;
  if (m?.source === "recipe") {
    recipe = pm.chiptuneFromRecipe(m.recipe);
    music = { source: "recipe", assetId: m.assetId, name: m.name, library: m.library };
  } else if (m?.source === "file") music = { source: "file", assetId: m.assetId, name: m.name, library: m.library };

  const cues = new Map<string, number[]>();
  for (const c of schedule.sfx) cues.set(c.kind, [...(cues.get(c.kind) ?? []), c.frame]);
  const files = new Map((chosen?.effects ?? []).filter((e) => cues.has(e.cue)).map((e) => [e.cue, e]));
  const effects: SoundsUsed["effects"] = [...cues].map(([cue, frames]) => {
    const f = files.get(cue);
    return f ? { cue, source: "file", assetId: f.assetId, name: f.name, count: frames.length } : { cue, source: "generated", count: frames.length };
  });

  const full = chiptune(recipe, schedule);
  const samples = full.left.length;
  let mix: Stereo;
  if (m?.source !== "file" && files.size === 0) mix = full;
  else {
    // Stems at the full mix's gain, so the generated parts keep the recipe's balance.
    const gain = full.gain;
    const generatedBed = chiptune(recipe, schedule, { effects: () => false, gain });
    let bed: Stereo = generatedBed;
    if (m?.source === "file") {
      const fitted = fitMusic(m.audio, samples, { tempo: m.tempo } satisfies FitOptions);
      const target = integratedLufs(generatedBed);
      const have = integratedLufs(fitted);
      bed = Number.isFinite(target) && Number.isFinite(have) ? scaled(fitted, Math.pow(10, (target - have) / 20)) : fitted;
    }
    const fx = chiptune(recipe, schedule, { bed: false, effects: (k) => !files.has(k), gain });
    const placed = [...files.values()].map((e) => {
      // As loud (at its peak) as the generated effect it replaces.
      const ref = peakOf(chiptune(recipe, schedule, { bed: false, effects: (k) => k === e.cue, gain })) || 0.3;
      const p = peakOf(e.audio);
      return placeAt(p > 0 ? scaled(e.audio, ref / p) : e.audio, cues.get(e.cue)!, schedule.fps, samples);
    });
    mix = mixStems(samples, SAMPLE_RATE, [bed, fx, ...placed]);
  }
  const { out } = normalizeLoudness(mix, recipe.loudness.lufs, recipe.loudness.truePeak);
  return { track: out, used: { music, effects, loudnessLufs: recipe.loudness.lufs } };
}

/** WAV bytes of the generated soundtrack (nothing chosen), or null when the style has none (narrated styles). */
export function soundtrackFor(spec: VideoSpec, opts: TimelineOptions = {}): Uint8Array | null {
  const m = mixSoundtrack(spec, opts);
  return m ? encodeWav({ ...m.track }) : null;
}

/**
 * The hook for narrated styles: the voice track (as rendered) with the chosen
 * music fitted to its length and ducked under it, mixed at -16 LUFS integrated.
 */
export function mixNarration(voice: Stereo, music: Stereo | null, opts: { tempo?: number | null; lufs?: number; musicDb?: number } = {}): { track: Stereo; ducked: boolean; loudnessLufs: number } {
  const lufs = opts.lufs ?? NARRATION_LUFS;
  if (!music) return { track: normalizeLoudness(voice, lufs).out, ducked: false, loudnessLufs: lufs };
  const n = voice.left.length;
  const fitted = fitMusic(music, n, { tempo: opts.tempo });
  // The bed sits under the voice: 18 dB below it before ducking.
  const v = integratedLufs(voice);
  const have = integratedLufs(fitted);
  const bed = Number.isFinite(v) && Number.isFinite(have) ? scaled(fitted, Math.pow(10, (v + (opts.musicDb ?? -18) - have) / 20)) : fitted;
  const mixed = mixStems(n, voice.sampleRate, [voice, duckUnder(bed, voice)]);
  return { track: normalizeLoudness(mixed, lufs).out, ducked: true, loudnessLufs: lufs };
}

// ---------------------------------------------------------------------------
// Narrated styles with a generated bed (Paper).

/** Does this style mix its narration with a bed and effects it generates (Paper)? */
export const narratedSoundtrack = (spec: Pick<VideoSpec, "format">) => `${spec.format.id}@${spec.format.version}` === "paper@1";

/** Paper's effect cues for this video, in seconds, from its schedule. */
export function paperCues(spec: VideoSpec, opts: TimelineOptions = {}, tables?: Record<string, DataTable>) {
  const timeline = buildTimeline(spec, opts);
  const schedule = pp.buildSchedule(spec as pp.PaperSpec, timeline, { tables });
  const cues: EffectCue[] = schedule.sfx.map((c) => ({ kind: c.kind, seconds: c.frame / timeline.fps, gain: c.gain }));
  return { timeline, schedule, cues };
}

/**
 * Paper's soundtrack: the voice (as rendered) at -16 LUFS, under it the bed
 * (a chosen music file, else a chosen recipe, else the style's recipe) at
 * the recipe's level under the voice (-18 dB) and ducked while it speaks
 * (-12 dB), the swells at act changes, and the effects at the schedule's cues
 * (a chosen effect file replaces its cue's generated effect, at its peak
 * level). The whole mix is set to -16 LUFS integrated with a soft limit.
 */
export function mixPaper(spec: VideoSpec, opts: TimelineOptions, voice: Stereo | null, chosen: ChosenSound | null, extra: { tables?: Record<string, DataTable> } = {}): Mixed {
  const style = getStyle(spec.format.id, spec.format.version);
  const { timeline, schedule, cues } = paperCues(spec, opts, extra.tables);
  const sr = SAMPLE_RATE;
  const samples = Math.max(voice?.left.length ?? 0, Math.ceil((timeline.totalFrames / timeline.fps) * sr));
  let recipe = pp.ambientFromRecipe(style?.soundRecipe ?? pp.PAPER_SOUND_RECIPE);
  let music: SoundsUsed["music"] = { source: "style" };
  const m = chosen?.music ?? null;
  if (m?.source === "recipe") {
    recipe = pp.ambientFromRecipe(m.recipe);
    music = { source: "recipe", assetId: m.assetId, name: m.name, library: m.library };
  } else if (m?.source === "file") music = { source: "file", assetId: m.assetId, name: m.name, library: m.library };
  const lufs = recipe.loudness.lufs;

  const bedRaw =
    m?.source === "file"
      ? fitMusic(m.audio, samples, { tempo: m.tempo, fadeOut: 2 })
      : ambientBed(recipe, { samples, sampleRate: sr, swells: schedule.swells.map((f) => f / timeline.fps), stopAt: schedule.fadeOut / timeline.fps });

  const kinds = new Set(cues.map((c) => c.kind));
  const files = new Map((chosen?.effects ?? []).filter((e) => kinds.has(e.cue)).map((e) => [e.cue, e]));
  const effects: SoundsUsed["effects"] = [...kinds].map((cue) => {
    const f = files.get(cue);
    const count = cues.filter((c) => c.kind === cue).length;
    return f ? { cue, source: "file", assetId: f.assetId, name: f.name, count } : { cue, source: "generated", count };
  });
  const fx = ambientEffects(cues, samples, sr, (k) => !files.has(k));
  const placed = [...files.values()].map((e) => {
    const ref = peakOf(ambientEffect(e.cue, sr)) || 0.1;
    const p = peakOf(e.audio);
    const unit = p > 0 ? scaled(e.audio, ref / p) : e.audio;
    const out = silence(samples, sr);
    for (const c of cues.filter((x) => x.kind === e.cue)) {
      const at = Math.round(c.seconds * sr);
      for (let i = 0; i < unit.left.length && at + i < samples; i++) {
        out.left[at + i]! += unit.left[i]! * c.gain;
        out.right[at + i]! += unit.right[i]! * c.gain;
      }
    }
    return out;
  });

  // The voice sets the level: it is normalised first, the bed sits under it, the effects at their designed level.
  const v = voice ? integratedLufs(voice) : -Infinity;
  const voiceN = voice && Number.isFinite(v) ? scaled(voice, Math.pow(10, (lufs - v) / 20)) : null;
  const bedLufs = integratedLufs(bedRaw);
  const bedTarget = lufs + recipe.musicDb;
  const bed = Number.isFinite(bedLufs) ? scaled(bedRaw, Math.pow(10, (bedTarget - bedLufs) / 20)) : bedRaw;
  const ducked = voiceN ? duckUnder(bed, voiceN, { depthDb: recipe.duckDb }) : bed;
  const stems = [...(voiceN ? [voiceN] : []), ducked, fx, ...placed];
  const mix = mixStems(samples, sr, stems);
  const out = voiceN ? normalizeLoudness(mix, lufs, recipe.loudness.truePeak).out : mix;
  return { track: out, used: { music, effects, loudnessLufs: voiceN ? lufs : Math.round(integratedLufs(out) * 10) / 10, ducked: Boolean(voiceN) } };
}

