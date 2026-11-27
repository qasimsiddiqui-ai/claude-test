import React from "react";
import { Audio } from "@remotion/media";
import type { Timeline } from "@studio/video-spec";
import type { ShortProps } from "../props";

// One clip per script line, starting on the line's first frame. The line lasts
// exactly as long as its clip (the timeline was built from the clip lengths),
// so the clip ends before the next line starts. Lines without a clip are silent.
export const AudioTrack: React.FC<{ timeline: Timeline; audio: ShortProps["audio"] }> = ({ timeline, audio }) => (
  <>
    {timeline.scenes.flatMap((s) =>
      s.lines.map((l) => {
        const clip = audio[l.lineId];
        if (!clip) return null;
        return <Audio key={l.lineId} name={`voice ${l.lineId}`} src={clip.url} from={l.startFrame} premountFor={30} />;
      }),
    )}
  </>
);
