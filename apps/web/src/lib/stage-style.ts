// One colour and one word per stage status, shared by the board, the overview
// and the video page so a status always looks and reads the same.
//
// Vocabulary: a stage is Done (the card has left it), Current (the card's
// column, with one of the statuses below) or Not started (still ahead).

// Type-only import: @studio/contracts pulls zod in at runtime, which client
// components should not ship.
import type { Stage, StageStatus } from "@studio/contracts";

/** Same as STAGE_LABELS in @studio/contracts, kept here for the client bundle. */
export const STAGE_LABEL: Record<Stage, string> = {
  idea: "Idea",
  research: "Research",
  script: "Script",
  images: "Images",
  audio: "Audio",
  video: "Video",
  final: "Final",
};

export type StageStatusStyle = {
  label: string;
  /** Badge classes: tinted background, readable text, subtle border. */
  className: string;
  /** Small status dot / progress bar fill. */
  dotClassName: string;
};

export const STAGE_STATUS_STYLE: Record<StageStatus, StageStatusStyle> = {
  todo: {
    label: "In progress",
    className: "border-border bg-muted text-muted-foreground",
    dotClassName: "bg-muted-foreground/60",
  },
  queued: {
    label: "Waiting for PC",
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
    label: "Needs review",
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
};

export function stageStatusStyle(status: string): StageStatusStyle {
  return STAGE_STATUS_STYLE[status as StageStatus] ?? STAGE_STATUS_STYLE.todo;
}

/** The word for a card's status in its current stage; an approved card is "Approved". */
export function stageStatusLabel(status: string, approved = false): string {
  return approved ? "Approved" : stageStatusStyle(status).label;
}

export type StageState = "done" | "current" | "not_started";

export const STAGE_STATE_LABEL: Record<StageState, string> = { done: "Done", current: "Current", not_started: "Not started" };

const ORDER = Object.keys(STAGE_LABEL) as Stage[];

/** Where a stage is relative to the card: behind it, the card's column, or ahead. An approved card has finished Final too. */
export function stageState(stage: Stage, cardStage: Stage, approved: boolean): StageState {
  const i = ORDER.indexOf(stage);
  const current = ORDER.indexOf(cardStage);
  if (i < current || (i === current && approved)) return "done";
  return i === current ? "current" : "not_started";
}

export function stageLabel(stage: string): string {
  return STAGE_LABEL[stage as Stage] ?? stage;
}
