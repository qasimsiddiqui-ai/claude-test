import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { breakSubtitle, parseRuns } from "@studio/video-spec";
import { clamp } from "./anim";
import { BODY } from "./fonts";
import type { Timeline } from "./timeline";

// Subtitles shared by every format: whole phrases, 46 px Inter 700, white with
// a soft shadow and thin outline, one optional coloured key word, fixed in the
// band around `centerY`. Exactly one subtitle is visible at a time: each runs
// from its line start to the end of its trailing pause. Line breaking is
// breakSubtitle from @studio/video-spec, the same function the checks use.
export const Subtitles = <S,>({
  timeline,
  highlight,
  centerY = 1540,
}: {
  timeline: Timeline<S>;
  /** Colour of the *key word*, per scene. */
  highlight: (scene: S) => string;
  centerY?: number;
}) => {
  const frame = useCurrentFrame();
  let page: { start: number; text: string; color: string } | null = null;
  for (const s of timeline.scenes) {
    for (const l of s.lines) {
      const start = s.from + l.start;
      const end = s.from + l.end + timeline.pause;
      if (frame >= start && frame < end) page = { start, text: l.display ?? l.text, color: highlight(s.scene) };
    }
  }
  if (!page) return null;
  // The very first subtitle is on screen from frame 0 (the hook).
  const enter = page.start === 0 ? 1 : interpolate(frame - page.start, [0, 5], [0, 1], clamp);
  const { lines } = breakSubtitle(page.text);
  const color = page.color;
  return (
    <div
      style={{
        position: "absolute",
        left: 40,
        right: 40,
        top: centerY - 70,
        height: 140,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
        opacity: enter,
        translate: `0px ${interpolate(enter, [0, 1], [8, 0])}px`,
      }}
    >
      {lines.map((ln, i) => (
        <div
          key={i}
          style={{
            fontFamily: BODY,
            fontWeight: 700,
            fontSize: 46,
            lineHeight: 1.24,
            color: "#fff",
            whiteSpace: "nowrap",
            textAlign: "center",
            letterSpacing: "-0.005em",
            WebkitTextStroke: "1.5px rgba(0,0,0,0.55)",
            paintOrder: "stroke fill",
            textShadow: "0 2px 3px rgba(0,0,0,0.7), 0 0 18px rgba(0,0,0,0.55)",
          }}
        >
          {parseRuns(ln).map((r, j) => (
            <span key={j} style={r.hl ? { color } : undefined}>
              {r.text}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
};
