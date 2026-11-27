import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import type { NewsQuoteScene } from "../types";
import { DotGrid, LineIcon, Backdrop } from "../drawn";
import type { SceneProps } from "../NewsShort";
import { bodyStyle, Flag, ImageLabel, Logo, Kicker, Photo, Rich, SIDE, STAGE_TOP, useTheme } from "../ui";

// A pull quote with attribution. Optional dot grid under it (one dot per unit
// of a number in the quote).
export const Quote: React.FC<SceneProps<NewsQuoteScene>> = ({ scene, duration, lines }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const q = pop(frame, fps, 2, 14);
  const words = scene.quote.split(" ");
  // Reveal the quote word by word over the scene's spoken lines.
  const speakStart = lines[0].start;
  const speakEnd = lines[lines.length - 1].end;
  const shownWords = interpolate(frame, [speakStart, speakStart + (speakEnd - speakStart) * 0.75], [3, words.length], clamp);
  const dotsAt = lines.length > 1 ? lines[lines.length - 1].start : speakStart + 20;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {scene.background ? <Photo image={scene.background} duration={duration} style={{ inset: 0 }} /> : <Backdrop t={frame} seed="quote" />}
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${t.bg}e6 0%, ${t.bg}d0 50%, ${t.bg}b0 80%, ${t.bg}d0 100%)` }} />

      {scene.kicker ? <Kicker text={scene.kicker} progress={ramp(frame, 0, 14)} style={{ position: "absolute", top: STAGE_TOP + 20, left: SIDE }} /> : null}

      <div style={{ position: "absolute", left: SIDE, top: 380, opacity: interpolate(q, [0, 0.3], [0, 1], clamp), scale: String(q), transformOrigin: "left top" }}>
        <LineIcon kind="quote" size={130} color={t.accent} progress={ramp(frame, 2, 18)} strokeWidth={9} />
      </div>

      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: 540, ...bodyStyle(66, 800), lineHeight: 1.16, textShadow: "0 6px 24px rgba(0,0,0,0.5)" }}>
        {words.map((w, i) => (
          <span key={i} style={{ opacity: i < shownWords ? 1 : 0.18 }}>
            <Rich text={w} />{" "}
          </span>
        ))}
      </div>

      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: 930, display: "flex", alignItems: "center", gap: 20, opacity: ramp(frame, 10, 12) }}>
        <div style={{ width: 8, height: 78, borderRadius: 4, background: t.accent }} />
        {scene.flag ? <Flag path={scene.flag} height={44} /> : null}
        {scene.logo ? <Logo path={scene.logo} height={40} /> : null}
        <div>
          <div style={{ ...bodyStyle(38, 800) }}>{scene.who}</div>
          {scene.whoRole ? <div style={{ ...bodyStyle(28, 600), color: t.light, opacity: 0.85 }}>{scene.whoRole}</div> : null}
        </div>
      </div>

      {scene.dots ? (
        <div style={{ position: "absolute", left: SIDE, right: SIDE, top: 1070, display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
          <DotGrid count={scene.dots.count} cols={30} size={20} gap={11} progress={ramp(frame, dotsAt - 10, 45)} color={t.accent} />
          <div style={{ ...bodyStyle(26, 700), color: t.light, opacity: 0.85 * ramp(frame, dotsAt, 12), letterSpacing: "0.04em" }}>{scene.dots.label}</div>
        </div>
      ) : null}
      {scene.background?.label ? <ImageLabel text={scene.background.label} style={{ right: SIDE, top: STAGE_TOP + 24 }} /> : null}
    </AbsoluteFill>
  );
};
