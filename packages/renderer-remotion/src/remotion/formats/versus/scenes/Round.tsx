import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, easeInOut, mix, pop, ramp } from "../../../shared/anim";
import { BODY, DISPLAY, fitSize } from "../../../shared/fonts";
import { Icon, Motif } from "../graphics";
import { SideName } from "../SideName";
import { afterBeat, beatFrame, type TimedLine } from "../../../shared/timeline";
import type { Content, RoundScene, SideKey } from "../types";

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

const SideCard: React.FC<{
  content: Content;
  scene: RoundScene;
  k: SideKey;
  top: number;
  at: number;
  winAt: number;
}> = ({ content, scene, k, top, at, winAt }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const side = content.meta.sides[k];
  const p = pop(frame, fps, at, 15);
  const w = ramp(frame, winAt, 12);
  const won = scene.winner === k;
  const stamp = pop(frame, fps, winAt + 3, 9);
  const dir = k === "a" ? -1 : 1;
  return (
    <div
      style={{
        position: "absolute",
        left: 60,
        right: 60,
        top,
        height: 250,
        borderRadius: 30,
        overflow: "hidden",
        background: `linear-gradient(${k === "a" ? 110 : 250}deg, ${side.colors.deep} 35%, ${side.colors.primary}77 140%)`,
        border: `3px solid ${won && w > 0.5 ? content.meta.subtitleHighlight : side.colors.primary}`,
        opacity: interpolate(p, [0, 0.4], [0, 1], clamp) * (won ? 1 : mix(1, 0.38, w)),
        translate: `${interpolate(p, [0, 1], [dir * 600, 0])}px 0px`,
        scale: String(won ? mix(1, 1.04, w) : mix(1, 0.95, w)),
      }}
    >
      <Motif
        kind={side.motif}
        side={side}
        progress={ramp(frame, at + 2, 24)}
        t={frame}
        size={300}
        style={{ position: "absolute", right: -30, top: -30, opacity: 0.45 }}
      />
      <div style={{ position: "absolute", left: 44, top: 40, right: 200 }}>
        <SideName side={side} width={680} max={92} />
        <div
          style={{
            marginTop: 22,
            fontFamily: BODY,
            fontWeight: 700,
            fontSize: fitSize(scene[k].detail, 700, 46, "sans"),
            color: "#fff",
            opacity: 0.92,
            whiteSpace: "nowrap",
          }}
        >
          {scene[k].detail}
        </div>
      </div>
      {won ? (
        <div
          style={{
            position: "absolute",
            right: 34,
            top: 125 - 75,
            width: 150,
            height: 150,
            borderRadius: 75,
            background: content.meta.subtitleHighlight,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            scale: String(stamp),
            rotate: `${interpolate(stamp, [0, 1], [-90, -12])}deg`,
          }}
        >
          <div style={{ fontFamily: DISPLAY, fontSize: 84, color: "#111", lineHeight: 1, marginTop: 4 }}>+1</div>
        </div>
      ) : null}
    </div>
  );
};

export const Round: React.FC<{ content: Content; scene: RoundScene; lines: TimedLine[]; number: number }> = ({
  content,
  scene,
  lines,
  number,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const compareAt = beatFrame(lines, "compare", 1);
  const winAt = afterBeat(lines, compareAt, beatFrame(lines, "winner", -1));
  const { a, b } = content.meta.sides;

  const hIn = pop(frame, fps, 0, 13);
  const dock = ramp(frame, compareAt - 10, 12, easeInOut); // header moves up
  const titleText = scene.title.toUpperCase();
  const titleSize = fitSize(titleText, 920, 210, "display", 0.02);

  // Tug meter: knob slides toward the winner.
  const meterIn = ramp(frame, compareAt + 8, 14);
  const lean = ramp(frame, winAt, 18, easeInOut) * (scene.winner === "a" ? -1 : 1);
  const winColor = content.meta.sides[scene.winner].colors.primary;

  return (
    <AbsoluteFill>
      {/* Header: icon, ROUND N, title. Big at first, then docks at the top. */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: mix(470, 350, dock),
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          scale: String(mix(1, 0.56, dock)),
          transformOrigin: "center top",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: -120,
            fontFamily: DISPLAY,
            fontSize: 560,
            lineHeight: 1,
            color: "transparent",
            WebkitTextStroke: `4px rgba(255,255,255,${0.16 * (1 - dock)})`,
            scale: String(interpolate(hIn, [0, 1], [1.5, 1])),
            opacity: hIn,
          }}
        >
          {String(number).padStart(2, "0")}
        </div>
        <Icon
          kind={scene.icon}
          progress={ramp(frame, 2, 22)}
          size={Math.max(1, 150 * (1 - dock))}
          color={content.meta.subtitleHighlight}
          strokeWidth={6}
          style={{ opacity: 1 - dock }}
        />
        <div
          style={{
            marginTop: 18,
            fontFamily: BODY,
            fontWeight: 900,
            fontSize: 46,
            letterSpacing: "0.35em",
            color: content.meta.subtitleHighlight,
            opacity: ramp(frame, 3, 10),
            translate: `${interpolate(ramp(frame, 3, 14), [0, 1], [-80, 0])}px 0px`,
          }}
        >
          ROUND {(NUMBER_WORDS[number] ?? String(number)).toUpperCase()}
        </div>
        <div style={{ display: "flex", marginTop: 6 }}>
          {titleText.split("").map((ch, i) => {
            const cp = pop(frame, fps, 5 + i * 1.5, 12);
            return (
              <span
                key={i}
                style={{
                  fontFamily: DISPLAY,
                  fontSize: titleSize,
                  lineHeight: 1.05,
                  color: "#fff",
                  whiteSpace: "pre",
                  display: "inline-block",
                  opacity: interpolate(cp, [0, 0.3], [0, 1], clamp),
                  translate: `0px ${interpolate(cp, [0, 1], [90, 0])}px`,
                }}
              >
                {ch}
              </span>
            );
          })}
        </div>
      </div>

      <SideCard content={content} scene={scene} k="a" top={600} at={compareAt + 3} winAt={winAt} />
      <SideCard content={content} scene={scene} k="b" top={880} at={compareAt + 8} winAt={winAt} />

      {/* Tug meter */}
      <div style={{ position: "absolute", left: 100, right: 100, top: 1172, height: 26, opacity: meterIn }}>
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: 13,
            overflow: "hidden",
            display: "flex",
            scale: `${meterIn} 1`,
          }}
        >
          <div style={{ width: `${50 + lean * 32}%`, background: a.colors.primary }} />
          <div style={{ flex: 1, background: b.colors.primary }} />
        </div>
        <div
          style={{
            position: "absolute",
            top: -15,
            left: `calc(${50 + lean * 32}% - 28px)`,
            width: 56,
            height: 56,
            borderRadius: 28,
            background: "#fff",
            border: `6px solid ${Math.abs(lean) > 0.5 ? winColor : "#fff"}`,
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
