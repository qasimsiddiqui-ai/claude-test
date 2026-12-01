"use client";

import { STAGES, STAGE_LABELS, type Stage } from "@studio/contracts";
import { AlertTriangleIcon, ArrowRightIcon, CheckIcon, CircleDashedIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { stageState, stageStatusLabel, stageStatusStyle } from "@/lib/stage-style";
import { IssueList, jobLabel } from "./bits";
import { useVideo } from "./video-context";

/**
 * Where this stage stands, at the top of its tab. It depends on where the card is:
 * the card's own stage says what is missing to move on (or that it can move, or what
 * the PC is doing); a stage behind the card is quietly Done; a stage ahead is Not started.
 *
 * `hide` drops issues the tab already shows in its own way.
 */
export function StageCheck({ stage, className, hide }: { stage: Stage; className?: string; hide?: (code: string) => boolean }) {
  const { data, archived, setTab, move } = useVideo();
  const v = data.video;
  const check = data.checks[STAGES.indexOf(stage)];
  if (!check) return null;
  const issues = hide ? check.issues.filter((i) => !hide(i.code)) : check.issues;
  const state = stageState(stage, v.stage, Boolean(v.approvedAt));

  if (state === "done") {
    return (
      <div className={cn("flex flex-col gap-2 text-sm text-muted-foreground", className)}>
        <p className="flex items-center gap-2">
          <CheckIcon className="size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium text-foreground">Done.</span>{" "}
            {v.stage === stage ? "The video is approved." : `The card has moved on to ${STAGE_LABELS[v.stage]}; you can still make changes here.`}
          </span>
        </p>
        {!check.ok && issues.length ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-amber-700 dark:text-amber-300">
              <AlertTriangleIcon className="size-3.5" />
              Changed since it was done
            </div>
            <IssueList issues={issues} className="text-foreground" />
          </div>
        ) : null}
      </div>
    );
  }

  if (state === "not_started") {
    return (
      <div className={cn("rounded-lg border border-dashed px-3 py-2.5 text-sm text-muted-foreground", className)}>
        <p className="flex items-center gap-2">
          <CircleDashedIcon className="size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium text-foreground">Not started yet.</span> The card is in{" "}
            <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setTab(v.stage)}>
              {STAGE_LABELS[v.stage]}
            </button>
            .
          </span>
        </p>
        {issues.length ? (
          <>
            <p className="mt-2 mb-1 text-xs">When it gets here, {STAGE_LABELS[stage]} needs:</p>
            <IssueList issues={issues} muted />
          </>
        ) : null}
      </div>
    );
  }

  // The card's current stage.
  const status = v.stageStatus;
  const style = stageStatusStyle(status);
  const job = data.jobs.find((j) => j.status === "queued" || j.status === "running");
  const next = move.next;
  const goal = next ? `To move on to ${STAGE_LABELS[next]}` : "Before approving";
  const busy = status === "queued" || status === "running";
  const ready = check.ok && !busy && next !== null;

  let detail: React.ReactNode = null;
  let action: React.ReactNode = null;
  if (busy) {
    detail = job ? (
      <span className="text-muted-foreground">
        {jobLabel(job)} {status === "queued" ? "is queued; it starts when the PC picks it up." : "is running on the PC."}
      </span>
    ) : null;
  } else if (check.ok) {
    if (next) {
      detail = <span className="text-muted-foreground">Everything {STAGE_LABELS[stage]} needs is in place.</span>;
      action = (
        <Button size="sm" onClick={() => void move.moveNext()} disabled={move.moving || archived} className="ml-auto">
          {move.moving ? <Spinner data-icon="inline-start" /> : null}
          Move to {STAGE_LABELS[next]}
          {move.moving ? null : <ArrowRightIcon data-icon="inline-end" />}
        </Button>
      );
    } else {
      detail = <span className="text-muted-foreground">Everything is ticked: approve it below.</span>;
    }
  } else if (issues.length === 0) {
    detail = <span className="text-muted-foreground">{goal}, sort out what is flagged below.</span>;
  } else {
    detail = <span className="text-muted-foreground">{goal}:</span>;
  }

  return (
    <div
      role="status"
      className={cn(
        "rounded-lg border px-3 py-2.5",
        ready ? "border-emerald-500/30 bg-emerald-500/5" : status === "failed" ? "border-destructive/30 bg-destructive/5" : "bg-muted/30",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
        <span className={cn("size-2 shrink-0 rounded-full", ready ? stageStatusStyle("done").dotClassName : style.dotClassName, status === "running" && "animate-pulse")} aria-hidden />
        <span className="font-medium">
          {ready ? `Ready to move to ${STAGE_LABELS[next]}` : `${STAGE_LABELS[stage]}: ${stageStatusLabel(status)}`}
        </span>
        {detail}
        {action}
      </div>
      {!check.ok && issues.length ? <IssueList issues={issues} className="mt-2" /> : null}
    </div>
  );
}
