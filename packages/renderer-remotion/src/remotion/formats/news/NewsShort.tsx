import React from "react";
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from "remotion";
import { clamp, easeInOut } from "../../shared/anim";
import { BODY } from "../../shared/fonts";
import { Subtitles } from "../../shared/Subtitles";
import type { TimedLine, TimedScene, Timeline } from "../../shared/timeline";
import type { NewsContent, NewsScene } from "./types";
import { Closing } from "./scenes/Closing";
import { Headline } from "./scenes/Headline";
import { PhotoCard } from "./scenes/PhotoCard";
import { PriceChart } from "./scenes/PriceChart";
import { Profile } from "./scenes/Profile";
import { Quote } from "./scenes/Quote";
import { Stat } from "./scenes/Stat";
import { TimelineScene } from "./scenes/TimelineScene";
import { DEFAULT_THEME, Flag, Logo, SIDE, SUB_CENTER, TAG_Y, ThemeCtx, useTheme } from "./ui";

export type SceneProps<S extends NewsScene> = { scene: S; lines: TimedLine[]; duration: number; content: NewsContent };

export const NewsShort: React.FC<{ content: NewsContent; timeline: Timeline<NewsScene> }> = ({ content, timeline }) => {
  const theme = content.meta.theme ?? DEFAULT_THEME;

  const renderScene = (ts: TimedScene<NewsScene>) => {
    const p = { lines: ts.lines, duration: ts.duration, content };
    const s = ts.scene;
    switch (s.type) {
      case "headline":
        return <Headline scene={s} {...p} />;
      case "profile":
        return <Profile scene={s} {...p} />;
      case "photo":
        return <PhotoCard scene={s} {...p} />;
      case "stat":
        return <Stat scene={s} {...p} />;
      case "chart":
        return <PriceChart scene={s} {...p} />;
      case "timeline":
        return <TimelineScene scene={s} {...p} />;
      case "quote":
        return <Quote scene={s} {...p} />;
      case "closing":
        return <Closing scene={s} {...p} />;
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
        {/* The key word takes the scene's tone (e.g. accent2 under a falling number). */}
        <Subtitles timeline={timeline} centerY={SUB_CENTER} highlight={(s) => ((s as { tone?: string }).tone === "accent2" ? theme.accent2 : theme.accent)} />
      </AbsoluteFill>
    </ThemeCtx.Provider>
  );
};

// Topic tag, dateline and one progress segment per scene.
export type TopBarMeta = { topicTag?: string; topicFlag?: string; topicLogo?: string; dateline?: string };
export const TopBar: React.FC<{ content: { meta: TopBarMeta }; timeline: Timeline<unknown> }> = ({ content, timeline }) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const { topicTag, topicFlag, topicLogo, dateline } = content.meta;
  const enter = 1;
  return (
    <div style={{ position: "absolute", top: TAG_Y, left: SIDE, right: SIDE, opacity: enter }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {topicFlag ? <Flag path={topicFlag} height={28} /> : null}
          {topicLogo ? <Logo path={topicLogo} height={26} /> : null}
          <div style={{ fontFamily: BODY, fontWeight: 800, fontSize: 26, letterSpacing: "0.14em", color: "#fff", textShadow: "0 2px 8px rgba(0,0,0,0.6)" }}>
            {topicTag}
          </div>
        </div>
        {dateline ? (
          <div style={{ fontFamily: BODY, fontWeight: 700, fontSize: 24, letterSpacing: "0.12em", color: "rgba(255,255,255,0.8)", textShadow: "0 2px 8px rgba(0,0,0,0.6)" }}>
            {dateline}
          </div>
        ) : null}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        {timeline.scenes.map((s) => {
          const p = interpolate(frame, [s.from, s.from + s.duration], [0, 1], clamp);
          return (
            <div key={s.index} style={{ flex: 1, height: 5, borderRadius: 3, background: "rgba(255,255,255,0.22)", overflow: "hidden" }}>
              <div style={{ width: `${p * 100}%`, height: "100%", background: t.accent }} />
            </div>
          );
        })}
      </div>
    </div>
  );
};

// A quick two-band sweep in the theme colours that hides each hard cut.
export const Cuts: React.FC<{ timeline: Timeline<unknown> }> = ({ timeline }) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const cut = timeline.scenes
    .slice(1)
    .map((s) => s.from)
    .find((c) => frame >= c - 7 && frame <= c + 7);
  if (cut === undefined) return null;
  const p = interpolate(frame, [cut - 7, cut + 7], [0, 1], { ...clamp, easing: easeInOut });
  const band = (color: string, lag: number) => {
    const y = interpolate(p, [0, 1], [130 + lag, -130 + lag]);
    return (
      <div
        style={{
          position: "absolute",
          left: -300,
          right: -300,
          top: `${y}%`,
          height: "60%",
          background: color,
          rotate: "-12deg",
        }}
      />
    );
  };
  return (
    <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
      {band(t.accent, 0)}
      {band(t.deep, 18)}
    </AbsoluteFill>
  );
};
