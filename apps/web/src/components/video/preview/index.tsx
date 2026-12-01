"use client";

// Live preview of a video in the browser with @remotion/player.
//
//   const preview = usePreview(spec);          // saved spec or an unsaved draft
//   <VideoPreview preview={preview} controllerRef={ref} onPlayhead={...} />
//
// The player and the compositions load on the client only (next/dynamic with
// ssr: false), so Remotion never enters the server or Worker bundle.

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

export const VideoPreview = dynamic(() => import("./player"), {
  ssr: false,
  loading: () => <Skeleton className="mx-auto aspect-[9/16] w-full max-w-[calc((100svh-11rem)*9/16)] rounded-xl" />,
});

export { usePreview, type PreviewState } from "./use-preview";
export type { Playhead, PreviewController, VideoPreviewProps } from "./types";
