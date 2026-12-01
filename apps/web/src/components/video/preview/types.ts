import type { RefObject } from "react";
import type { PreviewState } from "./use-preview";

/** Drives the player from outside (the script editor seeks when a scene is clicked). */
export type PreviewController = {
  seek: (frame: number, opts?: { play?: boolean }) => void;
};

/** Where playback is: reported when the scene, the line or the play state changes. */
export type Playhead = { frame: number; sceneId: string | null; lineId: string | null; playing: boolean };

export type VideoPreviewProps = {
  /** From `usePreview(spec)`. */
  preview: PreviewState;
  /** Filled with a controller once the player has loaded. */
  controllerRef?: RefObject<PreviewController | null>;
  onPlayhead?: (p: Playhead) => void;
  /** Shown with "Showing the last valid version" while the current spec does not parse. */
  staleHint?: string;
  /** Clickable scene bar under the player. Default true. */
  sceneStrip?: boolean;
  className?: string;
};
