"use client";

import { useCallback, useState } from "react";
import { STAGES, STAGE_LABELS, type Stage } from "@studio/contracts";
import { ArchiveIcon, CircleAlertIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { VideoHeader } from "./header";
import { VideoSidebar } from "./sidebar";
import { AudioTab } from "./tabs/audio-tab";
import { FinalTab } from "./tabs/final-tab";
import { IdeaTab } from "./tabs/idea-tab";
import { ImagesTab } from "./tabs/images-tab";
import { ResearchTab } from "./tabs/research-tab";
import { ScriptTab } from "./tabs/script-tab";
import { VideoTab } from "./tabs/video-tab";
import type { Detail, PageStatic } from "./types";
import { useVideo, VideoProvider } from "./video-context";

export function VideoDetail({ initial, initialTab, statics }: { initial: Detail; initialTab: string | null; statics: PageStatic }) {
  const [tab, setTabState] = useState<string>(initialTab ?? initial.video.stage);
  const setTab = useCallback((t: string) => {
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
    <VideoProvider initial={initial} statics={statics} setTab={setTab}>
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-4 py-4 md:px-6 md:py-6">
        <VideoHeader />
        <Banners />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
          <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="min-w-0 gap-4">
            <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
              <TabsList variant="line" className="w-max min-w-full justify-start border-b pb-px" aria-label="Stages">
                {STAGES.map((s) => (
                  <TabsTrigger key={s} value={s} className="flex-none px-2.5">
                    {STAGE_LABELS[s]}
                    <CurrentDot stage={s} />
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            <TabsContent value="idea">
              <IdeaTab />
            </TabsContent>
            <TabsContent value="research">
              <ResearchTab />
            </TabsContent>
            <TabsContent value="script">
              <ScriptTab />
            </TabsContent>
            <TabsContent value="images">
              <ImagesTab />
            </TabsContent>
            <TabsContent value="audio">
              <AudioTab />
            </TabsContent>
            <TabsContent value="video">
              <VideoTab />
            </TabsContent>
            <TabsContent value="final">
              <FinalTab />
            </TabsContent>
          </Tabs>
          <VideoSidebar />
        </div>
      </div>
    </VideoProvider>
  );
}

function CurrentDot({ stage }: { stage: Stage }) {
  const { data } = useVideo();
  if (data.video.stage !== stage) return null;
  return <span className="size-1.5 rounded-full bg-primary" aria-label="(current stage)" />;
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
