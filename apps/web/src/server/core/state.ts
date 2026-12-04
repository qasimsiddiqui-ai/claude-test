// Everything known about one video, computed from its rows: its style and size,
// parsed spec, the voice, each line's clip and whether it is up to date, the
// assets the script uses, renders, jobs, step rows and approvals, and the
// hashes an approval or a render must match to be current. Step checks and the
// step status (./steps.ts) are pure functions of this.

import { STEPS, STOPS, type Step, type Stop } from "@studio/contracts";
import type { AssetRow, JobRow, StepRow, VideoRow } from "@studio/db";
import { getStyle, imageRefs, listStyles, validateSpec } from "@studio/formats";
import { hashJson, isSize, lineInputHash, scriptLines, WordTimingSchema, type Issue, type Size, type VideoSpec, type WordTiming } from "@studio/video-spec";
import type { Ctx } from "../context";
import { parseSound, resolveSoundPlan, resolveVoice, soundPlanKey } from "./sound";

/** Asset kinds a script can name as `asset:<id>`: images, and description assets (ADR-0002): parts-kit objects, SVGs, models, data tables, sounds and sound recipes. */
export const SCRIPT_ASSET_KINDS = ["image", "parts", "svg", "model", "data", "sound", "sound_recipe"] as const;
export const isScriptAsset = (kind: string) => (SCRIPT_ASSET_KINDS as readonly string[]).includes(kind);
/** Assets a person or Claude uploaded (never deleted automatically). */
export const UPLOADED_KINDS = ["image", "file", ...SCRIPT_ASSET_KINDS.filter((k) => k !== "image")] as const;
export const isUploadedKind = (kind: string) => (UPLOADED_KINDS as readonly string[]).includes(kind);

export const MIN_TRANSCRIPT_SCORE = 0.85;
export const RENDERER_ID = "remotion";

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
  /** The clip's word timings (ms from its start), when it has them (clips from protocol 6 on). */
  words: WordTiming[] | null;
};

const WordsSchema = WordTimingSchema.array();
/** Word timings stored on a clip's meta, or null for older clips. */
export const clipWords = (meta: unknown): WordTiming[] | null => {
  const r = WordsSchema.safeParse((meta as { words?: unknown } | null)?.words);
  return r.success ? r.data : null;
};

/** A stop's approval as the video stands now. */
export type ApprovalState = {
  requestedAt: Date | null;
  requestedBy: string | null;
  requestNote: string | null;
  decision: "approved" | "changes_requested" | null;
  decidedAt: Date | null;
  decidedBy: string | null;
  decisionNote: string | null;
  /** Hash of what an approval now would cover. */
  currentHash: string | null;
  /** Approved, and the video still matches what was approved. */
  valid: boolean;
  /** Approved once, but the video changed since (the approval no longer holds). */
  outdated: boolean;
};

export type VideoState = Awaited<ReturnType<typeof loadVideoState>>;

export function stepIndex(step: string): number {
  return STEPS.indexOf(step as Step);
}

/** Style ids switched on for the workspace (null: every published style). */
export async function enabledStyleIds(ctx: Ctx): Promise<string[] | null> {
  const settings = await ctx.repo.settings.get();
  return (settings?.enabledStyles as string[] | null) ?? null;
}

/** Styles a new video can be made in: published styles switched on for the workspace, then draft styles (pilots, for owners and admins: see startRule). */
export async function availableStyles(ctx: Ctx) {
  const enabled = await enabledStyleIds(ctx);
  return listStyles().filter((s) => s.status === "draft" || !enabled || enabled.includes(s.id));
}

export async function loadVideoState(ctx: Ctx, video: VideoRow) {
  const style = getStyle(video.styleId, video.styleVersion) ?? null;
  const size: Size | null = isSize(video.size) ? video.size : null;
  const validation = video.spec ? validateSpec(video.spec, size ? { size } : {}) : null;
  const spec: VideoSpec | null = validation?.spec ?? null;
  const specIssues: Issue[] = [...(validation?.issues ?? [])];
  if (spec && (spec.format.id !== video.styleId || spec.format.version !== video.styleVersion)) {
    specIssues.unshift({
      severity: "error",
      code: "style.mismatch",
      message: `The video is pinned to ${video.styleId} v${video.styleVersion}, but its script is written for ${spec.format.id} v${spec.format.version}.`,
      path: ["format"],
    });
  }
  const voice = resolveVoice(video, style);
  const sound = parseSound(video);

  const [allAssets, sources, stepRows, enabled, recentJobs, activeJobs] = await Promise.all([
    ctx.repo.assets.list(video.id),
    ctx.repo.sources.list(video.id),
    ctx.repo.steps.list(video.id),
    enabledStyleIds(ctx),
    ctx.repo.jobs.listForVideo(video.id, 1),
    ctx.repo.jobs.activeForVideo(video.id),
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
        words: clipWords(clip?.meta),
      });
    }
  }
  const silent = voice === null;
  const audioComplete = silent || (lines.length > 0 && lines.every((l) => l.fresh));
  const audio: Record<string, { assetId: string; durationMs: number; words?: WordTiming[] }> = {};
  if (!silent) {
    for (const l of lines) {
      if (l.fresh && l.clip) audio[l.lineId] = { assetId: l.clip.id, durationMs: l.clip.durationMs ?? 0, ...(l.words ? { words: l.words } : {}) };
    }
  }

  // Assets the script uses: images, and description assets such as parts-kit objects.
  const usedImageIds = spec ? imageRefs(spec) : [];
  const imageById = new Map(ready.filter((a) => a.kind === "image").map((a) => [a.id, a]));
  const usable = new Set(ready.filter((a) => isScriptAsset(a.kind)).map((a) => a.id));
  const missingImages = usedImageIds.filter((id) => !usable.has(id));
  const imagesWithoutCredit = usedImageIds.filter((id) => {
    const a = imageById.get(id);
    return a && (!a.license || !a.author);
  });

  // What the render mixes in: the chosen music and effects (PLAN.md section 9).
  const soundPlan = resolveSoundPlan(sound, ready, style?.effectCues ?? []);
  const soundKey = soundPlanKey(soundPlan);

  // Render identity: what a render must have been made from to be current.
  const renderHash = spec
    ? await hashJson({ spec, audio: Object.fromEntries(Object.entries(audio).map(([k, v]) => [k, v.assetId])), renderer: RENDERER_ID, ...(soundKey ? { sound: soundKey } : {}) })
    : null;
  const renders = ready.filter((a) => a.kind === "render");
  const latestDraft = renders.find((a) => a.quality === "draft") ?? null;
  const latestFinal = renders.find((a) => a.quality === "final") ?? null;
  const stills = ready.filter((a) => a.kind === "still");
  const latestStillsJob = stills[0]?.jobId ?? null;
  const latestStills = stills.filter((s) => s.jobId === latestStillsJob).sort((a, b) => (a.frame ?? 0) - (b.frame ?? 0));

  // What each stop's approval covers: at Script the script and the sound
  // choice; at Preview everything the draft was made from.
  const hashes: Record<Stop, string | null> = {
    script: video.spec ? await hashJson({ spec: video.spec, voice, music: sound?.music ?? null, effects: sound?.effects ?? [] }) : null,
    preview: renderHash,
  };
  const rowByStep = new Map(stepRows.map((r) => [r.step, r]));
  const approvals = Object.fromEntries(STOPS.map((stop) => [stop, approvalState(rowByStep.get(stop), hashes[stop])])) as Record<Stop, ApprovalState>;

  return {
    video,
    step: video.step as Step,
    style,
    size,
    styleEnabled: Boolean(style && (style.status === "draft" ? video.pilot : !enabled || enabled.includes(style.id))),
    spec,
    specIssues,
    voice,
    silent,
    sound,
    soundPlan,
    lines,
    audio,
    audioComplete,
    images: ready.filter((a) => a.kind === "image"),
    /** Uploaded description assets (everything a script or the sound can use but images), newest first. */
    descriptionAssets: ready.filter((a) => isScriptAsset(a.kind) && a.kind !== "image"),
    /** Every asset preview still (newest first), for the Assets tab's thumbnails. */
    previews: ready.filter((a) => a.kind === "preview"),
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
    stepRows,
    approvals,
    jobs: { active: activeJobs as JobRow[], last: (recentJobs[0] ?? null) as JobRow | null },
  };
}

function approvalState(row: StepRow | undefined, currentHash: string | null): ApprovalState {
  const decision = row?.decision === "approved" || row?.decision === "changes_requested" ? row.decision : null;
  const approved = decision === "approved";
  const matches = Boolean(currentHash && row?.approvedHash === currentHash);
  return {
    requestedAt: row?.approvalRequestedAt ?? null,
    requestedBy: row?.approvalRequestedBy ?? null,
    requestNote: row?.approvalRequestNote ?? null,
    decision,
    decidedAt: row?.decidedAt ?? null,
    decidedBy: row?.decidedBy ?? null,
    decisionNote: row?.decisionNote ?? null,
    currentHash,
    valid: approved && matches,
    outdated: approved && !matches,
  };
}
