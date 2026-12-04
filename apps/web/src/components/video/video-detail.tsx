"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STEPS, STEP_LABELS, type Step } from "@studio/contracts";
import { AlertTriangleIcon, ArchiveIcon, CheckIcon, CircleAlertIcon } from "lucide-react";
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
import { VideoTab } from "./tabs/video-tab";
import type { Detail, PageStatic } from "./types";
import { useVideo, VideoProvider } from "./video-context";

const isStage = (t: string): t is Step => (STEPS as readonly string[]).includes(t);

export function VideoDetail({ initial, initialTab, statics }: { initial: Detail; initialTab: string | null; statics: PageStatic }) {
  const [tab, setTabState] = useState<Step>(initialTab && isStage(initialTab) ? initialTab : initial.video.step);
  const setTab = useCallback((t: string) => {
    if (!isStage(t)) return;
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
              <StageNav />
              <TabsContent value="idea">
                <IdeaTab />
              </TabsContent>
              <TabsContent value="research">
                <ResearchTab />
              </TabsContent>
              <TabsContent value="script">
                <ScriptTab />
              </TabsContent>
              <TabsContent value="assets">
                <ImagesTab />
              </TabsContent>
              <TabsContent value="voice">
                <AudioTab />
              </TabsContent>
              {/* Preview and Render share the stills/draft/final tab until the UI is rebuilt for the eight steps. */}
              <TabsContent value="preview">
                <VideoTab />
              </TabsContent>
              <TabsContent value="render">
                <VideoTab />
              </TabsContent>
              <TabsContent value="final">
                <FinalTab />
              </TabsContent>
            </Tabs>
          </div>
          <DiscussionPanel />
        </div>
      </DiscussionProvider>
    </VideoProvider>
  );
}

/**
 * The one stage navigation: each stage is a tab, and says where the card is.
 * Done (behind the card), Current (with its status), Not started (ahead).
 */
function StageNav() {
  const { data, tab } = useVideo();
  const v = data.video;
  const approved = Boolean(v.finishedAt);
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
      <TabsList variant="line" aria-label="Stages" className="flex h-auto w-max min-w-full items-stretch justify-start gap-0 border-b p-0 group-data-horizontal/tabs:h-auto">
        {STEPS.map((s, i) => {
          const state = stageState(s, v.step, approved);
          const check = data.checks[i];
          const style = stageStatusStyle(approved ? "done" : v.stepStatus);
          const toFix = state === "current" && v.stepStatus !== "done" ? (check?.issues.filter((x) => x.severity === "error").length ?? 0) : 0;
          const changed = state === "done" && check && !check.ok && !approved;
          const sub = state === "current" ? stageStatusLabel(v.stepStatus, approved) : STAGE_STATE_LABEL[state];
          return (
            <TabsTrigger
              key={s}
              value={s}
              aria-current={s === v.step ? "step" : undefined}
              aria-label={`${STEP_LABELS[s]}: ${state === "current" ? `current stage, ${sub}${toFix ? `, ${toFix} to fix` : ""}` : sub}`}
              className={cn(
                "h-auto min-w-[6.5rem] flex-auto shrink-0 flex-col items-start justify-start gap-0.5 rounded-none rounded-t-md px-2 py-2 text-left",
                "group-data-horizontal/tabs:after:bottom-[-1px]",
                state === "current" && "bg-muted/60",
              )}
            >
              <span className="flex items-center gap-1.5">
                <StageMark state={state} n={i + 1} changed={Boolean(changed)} />
                <span className={cn("text-sm leading-tight", state === "not_started" ? "font-normal" : "font-medium")}>{STEP_LABELS[s]}</span>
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

function StageMark({ state, n, changed }: { state: "done" | "current" | "not_started"; n: number; changed: boolean }) {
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
  const { fetchError, archived } = useVideo();
  return (
    <>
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
