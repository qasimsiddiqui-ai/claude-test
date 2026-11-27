import React, { useMemo } from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { Subtitles } from "../../shared/Subtitles";
import type { TimedScene, Timeline } from "../../shared/timeline";
import { Background, Scoreboard, SUB_CENTER, Wipes } from "./Chrome";
import { Cta } from "./scenes/Cta";
import { Hook } from "./scenes/Hook";
import { Intro } from "./scenes/Intro";
import { Round } from "./scenes/Round";
import { Verdict } from "./scenes/Verdict";
import type { Content, Scene, VersusTimeline } from "./types";

// Versus rounds: scoreboard, wipes and per-scene graphics from shorts-remotion.
// Subtitles use the shared component (same breaking as the checks).
export const VersusShort: React.FC<{ content: Content; timeline: Timeline<Scene> }> = ({ content, timeline: base }) => {
  const timeline: VersusTimeline = useMemo(
    () => ({
      ...base,
      // A round's point is awarded on its last line.
      points: base.scenes.flatMap((s) => (s.scene.type === "round" ? [{ frame: s.from + s.lines[s.lines.length - 1].start, winner: s.scene.winner }] : [])),
    }),
    [base],
  );
  let roundNo = 0;
  const score = {
    a: timeline.points.filter((p) => p.winner === "a").length,
    b: timeline.points.filter((p) => p.winner === "b").length,
  };

  const renderScene = (ts: TimedScene<Scene>) => {
    const { scene, lines } = ts;
    switch (scene.type) {
      case "hook":
        return <Hook content={content} scene={scene} lines={lines} />;
      case "intro":
        return <Intro content={content} scene={scene} lines={lines} />;
      case "round":
        roundNo += 1;
        return <Round content={content} scene={scene} lines={lines} number={roundNo} />;
      case "verdict":
        return <Verdict content={content} scene={scene} lines={lines} score={score} />;
      case "cta":
        return <Cta content={content} scene={scene} lines={lines} />;
    }
  };

  return (
    <AbsoluteFill style={{ backgroundColor: content.meta.background }}>
      <Background content={content} timeline={timeline} />
      {timeline.scenes.map((ts) => (
        <Sequence key={ts.index} name={`${ts.index + 1}. ${ts.scene.type}`} from={ts.from} durationInFrames={ts.duration} premountFor={0}>
          {renderScene(ts)}
        </Sequence>
      ))}
      <Scoreboard content={content} timeline={timeline} />
      <Wipes content={content} timeline={timeline} />
      <Subtitles timeline={timeline} centerY={SUB_CENTER} highlight={() => content.meta.subtitleHighlight} />
    </AbsoluteFill>
  );
};
