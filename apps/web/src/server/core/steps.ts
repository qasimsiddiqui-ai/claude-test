// The eight steps' rules, as pure functions of VideoState (unit-tested in
// steps.test.ts): what must be true to leave each step, which steps a video
// skips, whether a stop is approved, and the status shown for the current step.

import { STEPS, STEP_LABELS, isStop, type Step, type StepStatus, type Stop } from "@studio/contracts";
import { sizeList, styleSize } from "@studio/formats";
import { LANGUAGES, SIZE_DIMENSIONS, type Issue } from "@studio/video-spec";
import { MIN_TRANSCRIPT_SCORE, stepIndex, type VideoState } from "./state";

export type StepCheck = { step: Step; ok: boolean; skipped: boolean; issues: Issue[] };

function err(code: string, message: string): Issue {
  return { severity: "error", code, message };
}

/** Shown wherever a video's style is gone (a removed style, such as the four old formats): on the board, the video page and get_video. */
export const STYLE_GONE_LABEL = "Style no longer available";

/** Why a video whose style was removed is stuck: it can be read, sent back and archived, never moved on or rendered. */
export function styleGoneMessage(video: { styleId: string; styleVersion: number }): string {
  return `${STYLE_GONE_LABEL}: "${video.styleId}" v${video.styleVersion} was removed from the studio, so this video cannot move on, voice or render. It can still be read, sent back and archived.`;
}

/** Seconds a final render may run past its style's length range (encoder padding, end hold rounding). */
const LENGTH_SLACK_SECONDS = 1.5;

/**
 * Steps the video does not need: Assets when the scene plan uses no assets,
 * Voice when there is no narration (the style has none, or the video chose none).
 */
export function isSkipped(step: Step, s: VideoState): boolean {
  if (step === "assets") return Boolean(s.spec) && s.usedImageIds.length === 0;
  if (step === "voice") return s.silent;
  return false;
}

/** What must be true for a video to leave `step` going forward. A skipped step always passes. */
export function checkStepExit(step: Step, s: VideoState): StepCheck {
  if (!s.style) return { step, ok: false, skipped: false, issues: [err("style.gone", styleGoneMessage(s.video))] };
  if (isSkipped(step, s)) return { step, ok: true, skipped: true, issues: [] };
  const issues: Issue[] = [];
  switch (step) {
    case "idea":
      if (!s.video.title.trim()) issues.push(err("idea.title", "Give the video a title."));
      if (!s.styleEnabled) {
        issues.push(
          err(
            "idea.style_off",
            s.style.status === "draft"
              ? `${s.style.name} is a draft style: only its pilot videos may use it.`
              : `${s.style.name} is switched off for this workspace. An owner or admin can switch it on in Settings.`,
          ),
        );
      }
      if (!s.size) issues.push(err("idea.size", `"${s.video.size}" is not a size. Sizes: ${Object.keys(SIZE_DIMENSIONS).join(", ")}.`));
      else if (!styleSize(s.style, s.size)) issues.push(err("idea.size", `${s.style.name} draws only ${sizeList(s.style)}, not ${s.size}.`));
      if (!(LANGUAGES as readonly string[]).includes(s.video.language)) issues.push(err("idea.language", `Narration is English only for now ("en"), not "${s.video.language}".`));
      break;
    case "research":
      if (!s.video.brief?.trim()) issues.push(err("research.brief", "Write the research brief."));
      if (s.sources.length === 0) issues.push(err("research.sources", "Add at least one source."));
      if (!s.video.briefReady) issues.push(err("research.ready", "Mark the brief as ready."));
      break;
    case "script":
      if (!s.video.spec) issues.push(err("script.missing", "Write the script."));
      else issues.push(...s.specIssues.filter((i) => i.severity === "error"));
      if (s.video.spec && !s.sound?.music) {
        issues.push({ severity: "warning", code: "script.music", message: "No music is recommended yet; the style's default music tags will be used." });
      }
      break;
    case "assets":
      for (const id of s.missingImages) issues.push(err("assets.missing", `The script uses asset:${id}, which is not uploaded.`));
      for (const id of s.imagesWithoutCredit) issues.push(err("assets.credit", `Image asset:${id} needs a licence and an author.`));
      break;
    case "voice": {
      const missing = s.lines.filter((l) => !l.fresh);
      if (s.lines.length === 0) issues.push(err("voice.no_lines", "The script has no lines to voice."));
      else if (missing.length) issues.push(err("voice.missing", `${missing.length} of ${s.lines.length} lines have no up-to-date voice clip.`));
      const weak = s.lines.filter((l) => l.fresh && l.transcriptScore !== null && l.transcriptScore < MIN_TRANSCRIPT_SCORE);
      for (const l of weak) {
        issues.push({ ...err("voice.transcript", `Line "${l.plain.slice(0, 40)}" may be garbled (transcript match ${(l.transcriptScore! * 100).toFixed(0)}%). Regenerate its clip.`), lineId: l.lineId });
      }
      break;
    }
    case "preview":
      if (!s.spec) issues.push(err("preview.script", "The script is missing or invalid."));
      else if (s.specIssues.some((i) => i.severity === "error")) issues.push(err("preview.script", "Fix the script's errors first."));
      if (!s.stillsFresh) issues.push(err("preview.stills", "Make the key stills (the current ones are missing or out of date)."));
      if (!s.draftFresh) issues.push(err("preview.draft", "Make the low-resolution draft (the current one is missing or out of date)."));
      break;
    case "render":
      issues.push(...renderFileChecks(s));
      break;
    case "final":
      break;
  }
  return { step, ok: !issues.some((i) => i.severity === "error"), skipped: false, issues };
}

/** The final render exists, is up to date, and its file is right: frame size, frame rate, length, audio. */
export function renderFileChecks(s: VideoState): Issue[] {
  if (!s.finalFresh || !s.latestFinal) return [err("render.final", "Render the final video (the current one is missing or out of date).")];
  const f = s.latestFinal;
  const meta = (f.meta ?? {}) as { fps?: number; hasAudio?: boolean };
  const issues: Issue[] = [];
  if (s.size) {
    const want = SIZE_DIMENSIONS[s.size];
    if (f.width !== want.width || f.height !== want.height) issues.push(err("render.size", `The render is ${f.width}×${f.height}; a ${s.size} video is ${want.width}×${want.height}.`));
  }
  if (s.spec && meta.fps !== undefined && Math.abs(meta.fps - s.spec.meta.fps) > 0.01) issues.push(err("render.fps", `The render runs at ${meta.fps} fps; the script says ${s.spec.meta.fps}.`));
  const range = s.style && s.size ? styleSize(s.style, s.size)?.lengthSeconds : undefined;
  const secs = (f.durationMs ?? 0) / 1000;
  if (range && (secs < range.min - LENGTH_SLACK_SECONDS || secs > range.max + LENGTH_SLACK_SECONDS)) {
    issues.push(err("render.length", `The render runs ${secs.toFixed(1)} s; ${s.style!.name} at ${s.size} must run ${range.min}-${range.max} s.`));
  }
  if (!s.silent && meta.hasAudio === false) issues.push(err("render.audio", "The render has no audio, but the video is narrated."));
  return issues;
}

/** A stop's approval holds: approved by an owner or admin, and the video has not changed since. */
export function isApproved(stop: Stop, s: VideoState): boolean {
  return s.approvals[stop].valid;
}

/** The next step a video moving on from `from` lands on, passing over skipped steps. */
export function nextStep(from: Step, s: VideoState): Step | null {
  for (let i = stepIndex(from) + 1; i < STEPS.length; i++) {
    const step = STEPS[i]!;
    if (!isSkipped(step, s)) return step;
  }
  return null;
}

/** Job types that work on each step, and the render quality they make. */
export function jobsForStep(step: Step): { type: string; quality?: "draft" | "final" }[] {
  if (step === "voice") return [{ type: "tts" }];
  if (step === "preview") return [{ type: "stills" }, { type: "render", quality: "draft" }];
  if (step === "render") return [{ type: "render", quality: "final" }];
  return [];
}

function jobBelongs(step: Step, job: { type: string; params: unknown }): boolean {
  const quality = (job.params as { quality?: string } | null)?.quality ?? "draft";
  return jobsForStep(step).some((j) => j.type === job.type && (j.quality === undefined || j.type !== "render" || j.quality === quality));
}

/**
 * Status of the video's current step: running or queued while its jobs run;
 * done once its check passes (at a stop: once approved; until then it waits in
 * needs_review); failed when its last job failed; skipped when not needed.
 */
export function deriveStepStatus(s: VideoState): StepStatus {
  const step = s.step;
  if (isSkipped(step, s)) return "skipped";
  const mine = s.jobs.active.filter((j) => jobBelongs(step, j));
  if (mine.some((j) => j.status === "running")) return "running";
  if (mine.some((j) => j.status === "queued")) return "queued";
  if (step === "final") return "done";
  if (checkStepExit(step, s).ok) {
    if (!isStop(step)) return "done";
    const a = s.approvals[step];
    if (a.valid) return "done";
    if (a.decision === "changes_requested") return "todo";
    return "needs_review";
  }
  const last = s.jobs.last;
  if (last?.status === "failed" && jobBelongs(step, last)) return "failed";
  return "todo";
}

/** Every step's check, for the video page and MCP. */
export function allStepChecks(s: VideoState): StepCheck[] {
  return STEPS.map((step) => checkStepExit(step, s));
}

export { STEP_LABELS };
