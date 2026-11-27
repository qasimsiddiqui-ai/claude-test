// Everything known about one video, computed from its rows: parsed spec, its
// format, the voice, each line's clip and whether it is up to date, images,
// renders, and the hash a render must match to be current.

import { STAGES, type Stage } from "@studio/contracts";
import type { AssetRow, VideoRow } from "@studio/db";
import { getFormat, imageRefs, validateSpec } from "@studio/formats";
import { hashJson, lineInputHash, scriptLines, type Issue, type Voice, type VideoSpec } from "@studio/video-spec";
import type { Ctx } from "../context";

// Kokoro (Apache-2.0) is the default: Chatterbox was archived by Resemble in August 2026.
export const DEFAULT_VOICE: Voice = { provider: "kokoro", voiceId: "af_heart" };
export const SILENT_PROVIDER = "none";
export const MIN_TRANSCRIPT_SCORE = 0.85;

export type Checklist = {
  /** Hash of what was reviewed; a review is void once the content changes. */
  reviews?: Partial<Record<"audio" | "video", string>>;
  items?: Record<string, boolean>;
};

export const FINAL_CHECKLIST = [
  { id: "facts", label: "Every fact matches its source" },
  { id: "credits", label: "Image credits are on screen" },
  { id: "subtitles", label: "Subtitles read well, no typos" },
  { id: "voice", label: "Voice is clear, names pronounced right" },
  { id: "caption", label: "Caption and hashtags are written" },
] as const;

export type LineState = {
  sceneId: string;
  lineId: string;
  text: string;
  plain: string;
  inputHash: string;
  clip: AssetRow | null;
  fresh: boolean;
  transcriptScore: number | null;
  transcript: string | null;
};

export type VideoState = Awaited<ReturnType<typeof loadVideoState>>;

export function stageIndex(stage: string): number {
  return STAGES.indexOf(stage as Stage);
}

export function parseChecklist(video: Pick<VideoRow, "checklist">): Checklist {
  const c = video.checklist as Checklist | null;
  return c && typeof c === "object" ? c : {};
}

export async function resolveVoice(ctx: Ctx, video: VideoRow, spec: VideoSpec | null): Promise<Voice | null> {
  const explicit = video.voice as Voice | null;
  if (explicit?.provider === SILENT_PROVIDER) return null;
  if (explicit?.provider) return explicit;
  if (spec?.meta.voice) return spec.meta.voice;
  const settings = await ctx.repo.settings.get();
  const def = settings?.defaultVoice as Voice | null;
  if (def?.provider === SILENT_PROVIDER) return null;
  return def?.provider ? def : DEFAULT_VOICE;
}

export async function loadVideoState(ctx: Ctx, video: VideoRow) {
  const format = getFormat(video.formatId, video.formatVersion) ?? null;
  const validation = video.spec ? validateSpec(video.spec) : null;
  const spec: VideoSpec | null = validation?.spec ?? null;
  const voice = await resolveVoice(ctx, video, spec);

  const [allAssets, sources, stageRows] = await Promise.all([
    ctx.repo.assets.list(video.id),
    ctx.repo.sources.list(video.id),
    ctx.repo.stages.list(video.id),
  ]);
  const ready = allAssets.filter((a) => a.status === "ready");

  // Lines and their clips (newest clip per line that matches the current hash wins).
  const lines: LineState[] = [];
  if (spec) {
    const clipsByLine = new Map<string, AssetRow[]>();
    for (const a of ready) {
      if (a.kind !== "audio" || !a.lineId) continue;
      const arr = clipsByLine.get(a.lineId) ?? [];
      arr.push(a);
      clipsByLine.set(a.lineId, arr);
    }
    for (const l of scriptLines(spec)) {
      const inputHash = voice ? await lineInputHash(l.plain, voice) : "";
      const clips = clipsByLine.get(l.lineId) ?? [];
      const freshClip = clips.find((c) => c.inputHash === inputHash) ?? null;
      const clip = freshClip ?? clips[0] ?? null;
      const meta = (clip?.meta ?? {}) as { transcriptScore?: number; transcript?: string };
      lines.push({
        sceneId: l.sceneId,
        lineId: l.lineId,
        text: l.text,
        plain: l.plain,
        inputHash,
        clip,
        fresh: Boolean(freshClip),
        transcriptScore: typeof meta.transcriptScore === "number" ? meta.transcriptScore : null,
        transcript: meta.transcript ?? null,
      });
    }
  }
  const silent = voice === null;
  const audioComplete = silent || (lines.length > 0 && lines.every((l) => l.fresh));
  const audio: Record<string, { assetId: string; durationMs: number }> = {};
  if (!silent) {
    for (const l of lines) {
      if (l.fresh && l.clip) audio[l.lineId] = { assetId: l.clip.id, durationMs: l.clip.durationMs ?? 0 };
    }
  }
  const audioHash = await hashJson({ silent, clips: lines.map((l) => (l.fresh ? l.clip?.id : null)) });

  // Images used by the script.
  const usedImageIds = spec ? imageRefs(spec) : [];
  const imageById = new Map(ready.filter((a) => a.kind === "image").map((a) => [a.id, a]));
  const missingImages = usedImageIds.filter((id) => !imageById.has(id));
  const imagesWithoutCredit = usedImageIds.filter((id) => {
    const a = imageById.get(id);
    return a && (!a.license || !a.author);
  });

  // Render identity: what a render must have been made from to be current.
  const renderHash = spec
    ? await hashJson({ spec, audio: Object.fromEntries(Object.entries(audio).map(([k, v]) => [k, v.assetId])), renderer: "remotion" })
    : null;
  const renders = ready.filter((a) => a.kind === "render");
  const latestDraft = renders.find((a) => a.quality === "draft") ?? null;
  const latestFinal = renders.find((a) => a.quality === "final") ?? null;
  const stills = ready.filter((a) => a.kind === "still");
  const latestStillsJob = stills[0]?.jobId ?? null;
  const latestStills = stills.filter((s) => s.jobId === latestStillsJob).sort((a, b) => (a.frame ?? 0) - (b.frame ?? 0));

  return {
    video,
    format,
    spec,
    specIssues: validation?.issues ?? ([] as Issue[]),
    voice,
    silent,
    lines,
    audio,
    audioComplete,
    audioHash,
    images: ready.filter((a) => a.kind === "image"),
    usedImageIds,
    missingImages,
    imagesWithoutCredit,
    renderHash,
    latestDraft,
    latestFinal,
    finalFresh: Boolean(latestFinal && renderHash && latestFinal.inputHash === renderHash),
    draftFresh: Boolean(latestDraft && renderHash && latestDraft.inputHash === renderHash),
    latestStills,
    stillsFresh: Boolean(latestStills[0] && renderHash && latestStills[0].inputHash === renderHash),
    sources,
    stageRows,
    checklist: parseChecklist(video),
  };
}
