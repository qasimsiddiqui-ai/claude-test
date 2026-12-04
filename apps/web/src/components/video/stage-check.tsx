"use client";

import { STEP_LABELS, isStop, type Step } from "@studio/contracts";
import { AlertTriangleIcon, ArrowRightIcon, CheckIcon, CircleDashedIcon, SkipForwardIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { stageState, stageStatusLabel, stageStatusStyle } from "@/lib/stage-style";
import { IssueList, jobLabel } from "./bits";
import { StopPanel } from "./stop-panel";
import { useVideo } from "./video-context";

const SKIP_REASON: Partial<Record<Step, string>> = {
  assets: "The scene plan uses no assets, so the video passes over this step.",
  voice: "The video has no narration, so it passes over this step.",
};

/**
 * Where this step stands, at the top of its tab. It depends on where the video is:
 * its own step says what is missing to move on (or that it can move, or what a
 * worker is doing); a step behind it is Done; a step ahead is Not started.
 * At a stop (Script, Preview) the stop panel follows.
 *
 * `hide` drops issues the tab already shows in its own way.
 */
export function StageCheck({ stage, className, hide }: { stage: Step; className?: string; hide?: (code: string) => boolean }) {
  const stop = isStop(stage);
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <StepState step={stage} hide={hide} />
      {stop ? <StopPanel stop={stage} /> : null}
    </div>
  );
}

function StepState({ step, hide }: { step: Step; hide?: (code: string) => boolean }) {
  const { data, archived, setTab, move } = useVideo();
  const v = data.video;
  const info = data.steps.find((s) => s.step === step);
  if (!info) return null;
  const check = info.check;
  const issues = hide ? check.issues.filter((i) => !hide(i.code)) : check.issues;
  const state = stageState(step, v.step, Boolean(v.finishedAt));

  if (info.skipped) {
    return (
      <div className="rounded-lg border border-dashed px-3 py-2.5 text-sm text-muted-foreground">
        <p className="flex items-center gap-2">
          <SkipForwardIcon className="size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium text-foreground">Skipped.</span> {SKIP_REASON[step] ?? "The video does not need this step."}
          </span>
        </p>
      </div>
    );
  }

  if (state === "done") {
    return (
      <div className="flex flex-col gap-2 text-sm text-muted-foreground">
        <p className="flex items-center gap-2">
          <CheckIcon className="size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium text-foreground">Done.</span>{" "}
            {v.step === step ? "The video is finished." : `The video has moved on to ${STEP_LABELS[v.step]}; you can still make changes here.`}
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
      <div className="rounded-lg border border-dashed px-3 py-2.5 text-sm text-muted-foreground">
        <p className="flex items-center gap-2">
          <CircleDashedIcon className="size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium text-foreground">Not started yet.</span> The video is in{" "}
            <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={() => setTab(v.step)}>
              {STEP_LABELS[v.step]}
            </button>
            .
          </span>
        </p>
        {issues.length ? (
          <>
            <p className="mt-2 mb-1 text-xs">When it gets here, {STEP_LABELS[step]} needs:</p>
            <IssueList issues={issues} muted />
          </>
        ) : null}
      </div>
    );
  }

  // The video's current step.
  const status = v.stepStatus;
  const style = stageStatusStyle(status);
  const job = data.jobs.find((j) => j.status === "queued" || j.status === "running");
  const next = move.next;
  const waitsAtStop = isStop(step) && !info.approval?.valid;
  const busy = status === "queued" || status === "running";
  const ready = check.ok && !busy && next !== null && !waitsAtStop;

  let detail: React.ReactNode = null;
  let action: React.ReactNode = null;
  if (busy) {
    detail = job ? (
      <span className="text-muted-foreground">
        {jobLabel(job)} {status === "queued" ? "is queued; it starts when a worker picks it up." : "is running on a worker."}
      </span>
    ) : null;
  } else if (check.ok) {
    if (waitsAtStop) {
      detail = <span className="text-muted-foreground">Everything {STEP_LABELS[step]} needs is in place. It is a stop: see below.</span>;
    } else if (next) {
      detail = <span className="text-muted-foreground">Everything {STEP_LABELS[step]} needs is in place.</span>;
      action = (
        <Button size="sm" onClick={() => void move.moveNext()} disabled={move.moving || archived || Boolean(data.styleGone)} className="ml-auto">
          {move.moving ? <Spinner data-icon="inline-start" /> : null}
          Move to {STEP_LABELS[next]}
          {move.moving ? null : <ArrowRightIcon data-icon="inline-end" />}
        </Button>
      );
    }
  } else {
    detail = <span className="text-muted-foreground">{next ? `To move on to ${STEP_LABELS[next]}` : "To finish"}:</span>;
  }

  return (
    <div
      role="status"
      className={cn(
        "rounded-lg border px-3 py-2.5",
        ready ? "border-emerald-500/30 bg-emerald-500/5" : status === "failed" ? "border-destructive/30 bg-destructive/5" : "bg-muted/30",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
        <span className={cn("size-2 shrink-0 rounded-full", ready ? stageStatusStyle("done").dotClassName : style.dotClassName, status === "running" && "animate-pulse")} aria-hidden />
        <span className="font-medium">{ready ? `Ready to move to ${STEP_LABELS[next]}` : `${STEP_LABELS[step]}: ${stageStatusLabel(status)}`}</span>
        {detail}
        {action}
      </div>
      {!check.ok && issues.length ? <IssueList issues={issues} className="mt-2" /> : null}
    </div>
  );
}
