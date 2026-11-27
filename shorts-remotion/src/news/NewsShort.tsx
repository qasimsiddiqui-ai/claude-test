import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, easeInOut } from "../anim";
import { BODY } from "../fonts";
import { buildTimeline, type TimedLine, type TimedScene, type Timeline } from "../timeline";
import type { NewsContent, NewsScene } from "../types";
import { Closing } from "./scenes/Closing";
import { Headline } from "./scenes/Headline";
import { PhotoCard } from "./scenes/PhotoCard";
import { PriceChart } from "./scenes/PriceChart";
import { Profile } from "./scenes/Profile";
import { Quote } from "./scenes/Quote";
import { Stat } from "./scenes/Stat";
import { TimelineScene } from "./scenes/TimelineScene";
import { breakSubtitle, parseRuns } from "./text";
import { Flag, Logo, SIDE, SUB_CENTER, TAG_Y, ThemeCtx, useTheme } from "./ui";

export type SceneProps<S extends NewsScene> = { scene: S; lines: TimedLine[]; duration: number; content: NewsContent };

export const NewsShort: React.FC<NewsContent> = (content) => {
  const timeline = useMemo(() => buildTimeline<NewsScene>(content), [content]);
  const { theme } = content.meta;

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
        <NewsSubtitles content={content} timeline={timeline} />
      </AbsoluteFill>
    </ThemeCtx.Provider>
  );
};

// Topic tag, dateline and one progress segment per scene.
const TopBar: React.FC<{ content: NewsContent; timeline: Timeline<NewsScene> }> = ({ content, timeline }) => {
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
const Cuts: React.FC<{ timeline: Timeline<NewsScene> }> = ({ timeline }) => {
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

// Subtitles: whole phrases, 46 px Inter 700, white with a soft shadow and thin
// outline, one optional coloured key word, fixed in the band around y=1540.
// Exactly one subtitle is visible at a time: each runs from its line start to
// the next line's start.
export const NewsSubtitles: React.FC<{ content: NewsContent; timeline: Timeline<NewsScene> }> = ({ content, timeline }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const pause = Math.round(content.meta.linePauseSeconds * fps);
  let page: { start: number; text: string; color: string } | null = null;
  for (const s of timeline.scenes) {
    // The key word takes the scene's tone (e.g. accent2 under a falling number).
    const color = (s.scene as { tone?: string }).tone === "accent2" ? t.accent2 : t.accent;
    for (const l of s.lines) {
      const start = s.from + l.start;
      const end = s.from + l.end + pause;
      if (frame >= start && frame < end) page = { start, text: l.text, color };
    }
  }
  if (!page) return null;
  // The very first subtitle is on screen from frame 0 (the hook).
  const enter = page.start === 0 ? 1 : interpolate(frame - page.start, [0, 5], [0, 1], clamp);
  const { lines } = breakSubtitle(page.text);
  return (
    <div
      style={{
        position: "absolute",
        left: 40,
        right: 40,
        top: SUB_CENTER - 70,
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
            <span key={j} style={r.hl ? { color: page.color } : undefined}>
              {r.text}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
};
