// What must be true for a card to leave each stage, and the status shown on
// the card. Pure functions over VideoState, so they are unit-tested directly.

import type { Stage, StageStatus } from "@studio/contracts";
import type { Issue } from "@studio/video-spec";
import { FINAL_CHECKLIST, MIN_TRANSCRIPT_SCORE, type VideoState } from "./state";

export type StageCheck = { stage: Stage; ok: boolean; issues: Issue[] };

function err(code: string, message: string): Issue {
  return { severity: "error", code, message };
}

/** What must be true for a card to leave `stage` going forward. */
export function checkStageExit(stage: Stage, s: VideoState): StageCheck {
  const issues: Issue[] = [];
  switch (stage) {
    case "idea":
      if (!s.video.title.trim()) issues.push(err("idea.title", "Give the video a title."));
      if (!s.format) issues.push(err("idea.format", `Format ${s.video.formatId} v${s.video.formatVersion} is not installed.`));
      break;
    case "research":
      if (!s.video.brief?.trim()) issues.push(err("research.brief", "Write the research brief."));
      if (s.sources.length === 0) issues.push(err("research.sources", "Add at least one source."));
      if (!s.video.briefReady) issues.push(err("research.ready", "Mark the brief as ready."));
      break;
    case "script":
      if (!s.video.spec) issues.push(err("script.missing", "Write the script."));
      else issues.push(...s.specIssues.filter((i) => i.severity === "error"));
      break;
    case "images":
      for (const id of s.missingImages) issues.push(err("images.missing", `The script uses asset:${id}, which is not uploaded.`));
      for (const id of s.imagesWithoutCredit) issues.push(err("images.credit", `Image asset:${id} needs a licence and an author.`));
      break;
    case "audio":
      if (!s.silent) {
        const missing = s.lines.filter((l) => !l.fresh);
        if (missing.length) issues.push(err("audio.missing", `${missing.length} of ${s.lines.length} lines have no up-to-date voice clip.`));
        const weak = s.lines.filter((l) => l.fresh && l.transcriptScore !== null && l.transcriptScore < MIN_TRANSCRIPT_SCORE);
        for (const l of weak) {
          issues.push({ ...err("audio.transcript", `Line "${l.plain.slice(0, 40)}" may be garbled (transcript match ${(l.transcriptScore! * 100).toFixed(0)}%).`), lineId: l.lineId });
        }
        if (missing.length === 0 && s.checklist.reviews?.audio !== s.audioHash) issues.push(err("audio.review", "Listen to the clips and mark the audio as reviewed."));
      }
      break;
    case "video":
      if (!s.finalFresh) issues.push(err("video.final", "Render the final video (the current one is missing or out of date)."));
      else if (s.checklist.reviews?.video !== s.latestFinal?.id) issues.push(err("video.review", "Watch the final render and mark it as reviewed."));
      break;
    case "final":
      for (const item of FINAL_CHECKLIST) {
        if (!s.checklist.items?.[item.id]) issues.push(err(`final.${item.id}`, `Tick "${item.label}".`));
      }
      if (!s.finalFresh) issues.push(err("final.render", "The final render is out of date."));
      break;
  }
  return { stage, ok: issues.length === 0, issues };
}

/** Status shown on the card for its current stage. */
export function computeStageStatus(stage: Stage, s: VideoState, activeJobs: { type: string; status: string }[], lastFailed: boolean): StageStatus {
  const relevant = stage === "audio" ? ["tts"] : stage === "video" ? ["render", "stills"] : [];
  const mine = activeJobs.filter((j) => relevant.includes(j.type));
  if (mine.some((j) => j.status === "running")) return "running";
  if (mine.some((j) => j.status === "queued")) return "queued";
  if (s.video.approvedAt && stage === "final") return "done";
  if (checkStageExit(stage, s).ok) return "done";
  if (lastFailed && relevant.length) return "failed";
  if (stage === "audio" && !s.silent && s.lines.length > 0 && s.lines.every((l) => l.fresh)) return "needs_review";
  if (stage === "video" && s.finalFresh) return "needs_review";
  if (stage === "final") return "needs_review";
  return "todo";
}

