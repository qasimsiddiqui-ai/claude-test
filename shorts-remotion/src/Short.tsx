import React, { useMemo } from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { Background, Scoreboard, Subtitles, Wipes } from "./components/Chrome";
import { Cta } from "./scenes/Cta";
import { Hook } from "./scenes/Hook";
import { Intro } from "./scenes/Intro";
import { Round } from "./scenes/Round";
import { Verdict } from "./scenes/Verdict";
import { buildTimeline, type TimedScene } from "./timeline";
import { NewsShort } from "./news/NewsShort";
import { isNews, type AnyContent, type Content } from "./types";

// The whole video is a function of one content file. Files with
// "format": "news" use the news-explainer format; others are versus rounds.
export const Short: React.FC<AnyContent> = (content) => (isNews(content) ? <NewsShort {...content} /> : <VersusShort {...content} />);

const VersusShort: React.FC<Content> = (content) => {
  const timeline = useMemo(() => buildTimeline(content), [content]);
  let roundNo = 0;
  const score = {
    a: timeline.points.filter((p) => p.winner === "a").length,
    b: timeline.points.filter((p) => p.winner === "b").length,
  };

  const renderScene = (ts: TimedScene) => {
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
      <Subtitles content={content} timeline={timeline} />
    </AbsoluteFill>
  );
};
