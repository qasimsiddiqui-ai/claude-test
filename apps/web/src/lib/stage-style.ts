// One colour and one word per step status, shared by the board, the overview
// and the video page so a status always looks and reads the same.
//
// Vocabulary: a step is Done (the video has left it), Current (the video's
// column, with one of the statuses below) or Not started (still ahead).

// Type-only import: @studio/contracts pulls zod in at runtime, which client
// components should not ship.
import type { Step, StepStatus } from "@studio/contracts";

/** Same as STEP_LABELS in @studio/contracts, kept here for the client bundle. */
export const STAGE_LABEL: Record<Step, string> = {
  idea: "Idea",
  research: "Research",
  script: "Script",
  assets: "Assets",
  voice: "Voice",
  preview: "Preview",
  render: "Render",
  final: "Final",
};

export type StageStatusStyle = {
  label: string;
  /** Badge classes: tinted background, readable text, subtle border. */
  className: string;
  /** Small status dot / progress bar fill. */
  dotClassName: string;
};

export const STAGE_STATUS_STYLE: Record<StepStatus, StageStatusStyle> = {
  todo: {
    label: "In progress",
    className: "border-border bg-muted text-muted-foreground",
    dotClassName: "bg-muted-foreground/60",
  },
  queued: {
    label: "Waiting for a worker",
    className:
      "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-300",
    dotClassName: "bg-amber-500 dark:bg-amber-400",
  },
  running: {
    label: "Running",
    className:
      "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:border-sky-400/25 dark:bg-sky-400/10 dark:text-sky-300",
    dotClassName: "bg-sky-500 dark:bg-sky-400",
  },
  needs_review: {
    label: "Waiting for approval",
    className:
      "border-violet-500/25 bg-violet-500/10 text-violet-700 dark:border-violet-400/25 dark:bg-violet-400/10 dark:text-violet-300",
    dotClassName: "bg-violet-500 dark:bg-violet-400",
  },
  done: {
    label: "Ready to move",
    className:
      "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
    dotClassName: "bg-emerald-500 dark:bg-emerald-400",
  },
  failed: {
    label: "Failed",
    className:
      "border-red-500/25 bg-red-500/10 text-red-700 dark:border-red-400/25 dark:bg-red-400/10 dark:text-red-300",
    dotClassName: "bg-red-500 dark:bg-red-400",
  },
  skipped: {
    label: "Skipped",
    className: "border-border bg-transparent text-muted-foreground",
    dotClassName: "bg-muted-foreground/30",
  },
};

export function stageStatusStyle(status: string): StageStatusStyle {
  return STAGE_STATUS_STYLE[status as StepStatus] ?? STAGE_STATUS_STYLE.todo;
}

/** The word for a video's status in its current step; a video in Final is "Finished". */
export function stageStatusLabel(status: string, finished = false): string {
  return finished ? "Finished" : stageStatusStyle(status).label;
}

export type StageState = "done" | "current" | "not_started";

export const STAGE_STATE_LABEL: Record<StageState, string> = { done: "Done", current: "Current", not_started: "Not started" };

const ORDER = Object.keys(STAGE_LABEL) as Step[];

/** Where a step is relative to the video: behind it, its column, or ahead. A finished video has done Final too. */
export function stageState(stage: Step, cardStage: Step, finished: boolean): StageState {
  const i = ORDER.indexOf(stage);
  const current = ORDER.indexOf(cardStage);
  if (i < current || (i === current && finished)) return "done";
  return i === current ? "current" : "not_started";
}

export function stageLabel(stage: string): string {
  return STAGE_LABEL[stage as Step] ?? stage;
}
