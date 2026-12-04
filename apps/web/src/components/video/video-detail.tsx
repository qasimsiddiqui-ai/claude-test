"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STEPS, type Step } from "@studio/contracts";
import { AlertTriangleIcon, ArchiveIcon, CheckIcon, CircleAlertIcon, HandIcon, SkipForwardIcon } from "lucide-react";
import { cn } from "cn";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { STAGE_STATE_LABEL, stageState, stageStatusLabel, stageStatusStyle } from "@/lib/stage-style";
import { VideoHeader } from "./header";
import { DiscussionPanel, DiscussionProvider } from "./sidebar";
import { AudioTab } from "./tabs/audio-tab";
import { FinalTab } from "./tabs/final-tab";
import { IdeaTab } from "./tabs/idea-tab";
import { ImagesTab } from "./tabs/images-tab";
import { ResearchTab } from "./tabs/research-tab";
import { ScriptTab } from "./tabs/script-tab";
import { PreviewTab, RenderTab } from "./tabs/preview-render-tabs";
import { StepNotes } from "./step-notes";
import type { Detail, PageStatic } from "./types";
import { useVideo, VideoProvider } from "./video-context";

const isStep = (t: string): t is Step => (STEPS as readonly string[]).includes(t);

export function VideoDetail({ initial, initialTab, statics }: { initial: Detail; initialTab: string | null; statics: PageStatic }) {
  const [tab, setTabState] = useState<Step>(initialTab && isStep(initialTab) ? initialTab : initial.video.step);
  const setTab = useCallback((t: string) => {
    if (!isStep(t)) return;
    setTabState(t);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", t);
      window.history.replaceState(window.history.state, "", url);
    } catch {
      // URL sync is a convenience only.
    }
  }, []);

  return (
    <VideoProvider initial={initial} statics={statics} tab={tab} setTab={setTab}>
      <DiscussionProvider>
        <div className="flex min-w-0 flex-1 items-start">
          <div className="@container/main flex min-w-0 flex-1 flex-col gap-5 px-4 py-4 md:px-6 md:py-6">
            <VideoHeader />
            <Banners />
            <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="min-w-0 gap-4">
              <StepNav />
              {STEPS.map((step) => {
                const Body = TAB_BODY[step];
                return (
                  <TabsContent key={step} value={step} className="flex flex-col gap-4">
                    <Body />
                    <StepNotes step={step} />
                  </TabsContent>
                );
              })}
            </Tabs>
          </div>
          <DiscussionPanel />
        </div>
      </DiscussionProvider>
    </VideoProvider>
  );
}

/** One tab per step, each showing the step's output (its notes follow). */
const TAB_BODY: Record<Step, () => React.ReactNode> = {
  idea: IdeaTab,
  research: ResearchTab,
  script: ScriptTab,
  assets: ImagesTab,
  voice: AudioTab,
  preview: PreviewTab,
  render: RenderTab,
  final: FinalTab,
};

/**
 * The one step navigation: each step is a tab, and says where the video is.
 * Done (behind it), Current (with its status), Not started (ahead), Skipped;
 * the two stops carry a mark.
 */
function StepNav() {
  const { data, tab } = useVideo();
  const v = data.video;
  const finished = Boolean(v.finishedAt);
  const scroller = useRef<HTMLDivElement>(null);

  // On narrow screens the row scrolls: keep the open tab in view.
  useEffect(() => {
    const box = scroller.current;
    const el = box?.querySelector<HTMLElement>("[aria-selected=true]");
    if (box && el && box.scrollWidth > box.clientWidth) {
      box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
    }
  }, [tab]);

  return (
    <div ref={scroller} className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <TabsList variant="line" aria-label="Steps" className="flex h-auto w-max min-w-full items-stretch justify-start gap-0 border-b p-0 group-data-horizontal/tabs:h-auto">
        {data.steps.map((s, i) => {
          const state = stageState(s.step, v.step, finished);
          const style = stageStatusStyle(finished ? "done" : v.stepStatus);
          const toFix = state === "current" && v.stepStatus !== "done" ? s.check.issues.filter((x) => x.severity === "error").length : 0;
          const changed = state === "done" && !s.skipped && !s.check.ok && !finished;
          const waiting = state === "current" && s.stop && v.stepStatus === "needs_review";
          const sub = s.skipped && state !== "current" ? "Skipped" : state === "current" ? stageStatusLabel(v.stepStatus, finished) : STAGE_STATE_LABEL[state];
          return (
            <TabsTrigger
              key={s.step}
              value={s.step}
              aria-current={s.current ? "step" : undefined}
              aria-label={`${s.label}${s.stop ? " (stop)" : ""}: ${state === "current" ? `current step, ${sub}${toFix ? `, ${toFix} to fix` : ""}` : sub}`}
              className={cn(
                "h-auto min-w-[6.5rem] flex-auto shrink-0 flex-col items-start justify-start gap-0.5 rounded-none rounded-t-md px-2 py-2 text-left",
                "group-data-horizontal/tabs:after:bottom-[-1px]",
                state === "current" && "bg-muted/60",
                waiting && "bg-violet-500/10",
                s.skipped && state !== "current" && "opacity-70",
              )}
            >
              <span className="flex items-center gap-1.5">
                <StageMark state={state} n={i + 1} changed={changed} skipped={s.skipped} />
                <span className={cn("text-sm leading-tight", state === "not_started" ? "font-normal" : "font-medium")}>{s.label}</span>
                {s.stop ? <HandIcon className="size-3 text-violet-600 dark:text-violet-400" aria-hidden /> : null}
              </span>
              <span className="flex items-center gap-1 text-[11px] leading-tight font-normal text-muted-foreground">
                {state === "current" ? <span className={cn("size-1.5 shrink-0 rounded-full", style.dotClassName, v.stepStatus === "running" && "animate-pulse")} aria-hidden /> : null}
                {sub}
                {toFix ? <span className="ml-0.5 rounded-full bg-foreground/10 px-1.5 text-[10px] font-medium tabular-nums text-foreground">{toFix} to fix</span> : null}
              </span>
            </TabsTrigger>
          );
        })}
      </TabsList>
    </div>
  );
}

function StageMark({ state, n, changed, skipped }: { state: "done" | "current" | "not_started"; n: number; changed: boolean; skipped: boolean }) {
  if (skipped && state !== "current") {
    return (
      <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/50 text-muted-foreground" aria-hidden>
        <SkipForwardIcon className="size-2.5" />
      </span>
    );
  }
  if (state === "done") {
    return changed ? (
      <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-amber-500/50 text-amber-600 dark:text-amber-400" title="Changed after it was done: open the tab to see what">
        <AlertTriangleIcon className="size-2.5" />
      </span>
    ) : (
      <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-foreground/80 text-background" aria-hidden>
        <CheckIcon className="size-2.5" />
      </span>
    );
  }
  return (
    <span
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-medium tabular-nums",
        state === "current" ? "border-[1.5px] border-primary text-primary" : "border border-dashed border-muted-foreground/50 text-muted-foreground",
      )}
      aria-hidden
    >
      {n}
    </span>
  );
}

function Banners() {
  const { data, fetchError, archived } = useVideo();
  return (
    <>
      {data.styleGone ? (
        <Alert>
          <AlertTriangleIcon />
          <AlertTitle>Style no longer available</AlertTitle>
          <AlertDescription>{data.styleGone}</AlertDescription>
        </Alert>
      ) : null}
      {fetchError ? (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>Live updates paused</AlertTitle>
          <AlertDescription>{fetchError} The page retries on its own.</AlertDescription>
        </Alert>
      ) : null}
      {archived ? (
        <Alert>
          <ArchiveIcon />
          <AlertTitle>Archived</AlertTitle>
          <AlertDescription>This video is archived and hidden from the board.</AlertDescription>
        </Alert>
      ) : null}
    </>
  );
}
