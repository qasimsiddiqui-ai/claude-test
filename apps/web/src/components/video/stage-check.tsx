"use client";

import { STAGES, STAGE_LABELS, type Stage } from "@studio/contracts";
import { CircleCheckIcon, ListChecksIcon } from "lucide-react";
import { cn } from "cn";
import { IssueList } from "./bits";
import { useVideo } from "./video-context";

/** The exit check of one stage, shown at the top of its tab. */
export function StageCheck({ stage, className, hide }: { stage: Stage; className?: string; hide?: (code: string) => boolean }) {
  const { data } = useVideo();
  const check = data.checks[STAGES.indexOf(stage)];
  if (!check) return null;
  const shown = hide ? check.issues.filter((i) => !hide(i.code)) : check.issues;
  // Issues shown elsewhere on the tab: say nothing here rather than repeat them.
  if (!check.ok && shown.length === 0) return null;
  const isCurrent = data.video.stage === stage;
  if (check.ok) {
    return (
      <div className={cn("flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-sm", className)}>
        <CircleCheckIcon className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>
          {STAGE_LABELS[stage]} is complete.
          {isCurrent && stage !== "final" ? <span className="text-muted-foreground"> Move the card on when you are ready.</span> : null}
        </span>
      </div>
    );
  }
  return (
    <div className={cn("rounded-lg border bg-muted/30 px-3 py-2.5", className)}>
      <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <ListChecksIcon className="size-3.5" />
        {stage === "final" ? "Before approving" : `Before the card can leave ${STAGE_LABELS[stage]}`}
      </div>
      <IssueList issues={shown} />
    </div>
  );
}
