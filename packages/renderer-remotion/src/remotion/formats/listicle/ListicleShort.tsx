import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { Subtitles } from "../../shared/Subtitles";
import type { TimedScene, Timeline } from "../../shared/timeline";
import { Cuts, TopBar } from "../news/NewsShort";
import { DEFAULT_THEME, SUB_CENTER, ThemeCtx } from "../news/ui";
import { ListHook } from "./scenes/ListHook";
import { ListItem } from "./scenes/ListItem";
import { ListOutro } from "./scenes/ListOutro";
import type { ListContent, ListScene } from "./types";

// "Top N" countdown, in the news format's visual language: same theme
// palette, display type, photo treatment, top bar, cuts and subtitles.
export const ListicleShort: React.FC<{ content: ListContent; timeline: Timeline<ListScene> }> = ({ content, timeline }) => {
  const theme = content.meta.theme ?? DEFAULT_THEME;
  const total = content.scenes.filter((s) => s.type === "item").length;

  const renderScene = (ts: TimedScene<ListScene>) => {
    const p = { lines: ts.lines, duration: ts.duration, content };
    const s = ts.scene;
    switch (s.type) {
      case "hook":
        return <ListHook scene={s} total={total} {...p} />;
      case "item":
        return <ListItem scene={s} total={total} {...p} />;
      case "outro":
        return <ListOutro scene={s} {...p} />;
    }
  };

  return (
    <ThemeCtx.Provider value={theme}>
      <AbsoluteFill style={{ backgroundColor: theme.bg }}>
        {timeline.scenes.map((ts) => (
          <Sequence key={ts.index} name={`${ts.index + 1}. ${ts.scene.type}`} from={ts.from} durationInFrames={ts.duration} premountFor={30}>
            {renderScene(ts)}
          </Sequence>
        ))}
        {/* Soft shade at the bottom so subtitles read over any image. */}
        <AbsoluteFill style={{ background: "linear-gradient(180deg, transparent 68%, rgba(0,0,0,0.42) 80%, rgba(0,0,0,0.5) 100%)", pointerEvents: "none" }} />
        <TopBar content={content} timeline={timeline} />
        <Cuts timeline={timeline} />
        <Subtitles timeline={timeline} centerY={SUB_CENTER} highlight={() => theme.accent} />
      </AbsoluteFill>
    </ThemeCtx.Provider>
  );
};
