import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { Subtitles } from "../../shared/Subtitles";
import type { TimedScene, Timeline } from "../../shared/timeline";
import { Cuts, TopBar } from "../news/NewsShort";
import { SUB_CENTER, ThemeCtx } from "../news/ui";
import { explainer3dFormat } from "@studio/formats";
import { Bars } from "./scenes/Bars";
import { Card } from "./scenes/Card";
import { Globe } from "./scenes/Globe";
import { Hook } from "./scenes/Hook";
import { Layers } from "./scenes/Layers";
import { Outro } from "./scenes/Outro";
import type { E3Content, E3Scene } from "./types";

// 3D explainer: every scene is a transparent WebGL canvas (<ThreeCanvas>)
// between a CSS backdrop and HTML type, all driven by the frame number. The
// top bar, cut sweeps and subtitles are the house ones from the news format.
export const Explainer3dShort: React.FC<{ content: E3Content; timeline: Timeline<E3Scene> }> = ({ content, timeline }) => {
  const t = content.meta.theme ?? explainer3dFormat.DEFAULT_EXPLAINER3D_THEME;

  const renderScene = (ts: TimedScene<E3Scene>) => {
    const p = { lines: ts.lines, duration: ts.duration, t };
    const s = ts.scene;
    switch (s.type) {
      case "hook":
        return <Hook scene={s} {...p} />;
      case "card":
        return <Card scene={s} {...p} />;
      case "layers":
        return <Layers scene={s} {...p} />;
      case "bars":
        return <Bars scene={s} {...p} />;
      case "globe":
        return <Globe scene={s} {...p} />;
      case "outro":
        return <Outro scene={s} {...p} />;
    }
  };

  return (
    <ThemeCtx.Provider value={t}>
      <AbsoluteFill style={{ backgroundColor: t.bg }}>
        {timeline.scenes.map((ts) => (
          <Sequence key={ts.index} name={`${ts.index + 1}. ${ts.scene.type}`} from={ts.from} durationInFrames={ts.duration} premountFor={30}>
            {renderScene(ts)}
          </Sequence>
        ))}
        {/* Soft shade at the bottom so subtitles read over anything. */}
        <AbsoluteFill style={{ background: "linear-gradient(180deg, transparent 70%, rgba(0,0,0,0.38) 80%, rgba(0,0,0,0.5) 100%)", pointerEvents: "none" }} />
        <TopBar content={content} timeline={timeline} />
        <Cuts timeline={timeline} />
        <Subtitles timeline={timeline} centerY={SUB_CENTER} highlight={() => t.accent} />
      </AbsoluteFill>
    </ThemeCtx.Provider>
  );
};
