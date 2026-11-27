import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import { BODY, DISPLAY } from "../../../shared/fonts";
import { Motif } from "../graphics";
import { SideName } from "../SideName";
import { beatFrame, type TimedLine } from "../../../shared/timeline";
import type { Content, HookScene } from "../types";

// Split-screen face-off. The split runs from (0, 1040) to (1080, 840).
const SPLIT_L = 1040;
const SPLIT_R = 840;
const ANGLE = (Math.atan2(SPLIT_L - SPLIT_R, 1080) * 180) / Math.PI;

export const Hook: React.FC<{ content: Content; scene: HookScene; lines: TimedLine[] }> = ({ content, scene, lines }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { a, b } = content.meta.sides;
  const kickerAt = beatFrame(lines, "kicker", 1);

  // Panels are already moving on frame 0, so the hook reads instantly.
  const inA = pop(frame + 4, fps, 0, 16);
  const inB = pop(frame + 2, fps, 0, 16);
  const titleA = pop(frame, fps, 3, 11);
  const titleB = pop(frame, fps, 8, 11);
  const vs = pop(frame, fps, 12, 9);
  const kick = pop(frame, fps, kickerAt, 13);
  const drift = interpolate(frame, [0, 120], [0, 1], clamp);

  return (
    <AbsoluteFill>
      {/* Side A panel */}
      <AbsoluteFill
        style={{
          clipPath: `polygon(0 0, 100% 0, 100% ${SPLIT_R - 12}px, 0 ${SPLIT_L - 12}px)`,
          translate: `${interpolate(inA, [0, 1], [-1080, 0])}px 0px`,
          background: `linear-gradient(160deg, ${a.colors.deep} 10%, ${a.colors.primary} 120%)`,
          overflow: "hidden",
        }}
      >
        <Motif
          kind={a.motif}
          side={a}
          progress={ramp(frame, 2, 30)}
          t={frame}
          size={760}
          style={{ position: "absolute", right: -140, top: 120 + drift * 30, opacity: 0.55 }}
        />
      </AbsoluteFill>
      {/* Side B panel */}
      <AbsoluteFill
        style={{
          clipPath: `polygon(0 ${SPLIT_L + 12}px, 100% ${SPLIT_R + 12}px, 100% 100%, 0 100%)`,
          translate: `${interpolate(inB, [0, 1], [1080, 0])}px 0px`,
          background: `linear-gradient(200deg, ${b.colors.primary}cc -20%, ${b.colors.deep} 55%)`,
          overflow: "hidden",
        }}
      >
        <Motif
          kind={b.motif}
          side={b}
          progress={ramp(frame, 6, 30)}
          t={frame}
          size={760}
          style={{ position: "absolute", left: -160, top: 860 - drift * 30, opacity: 0.5 }}
        />
      </AbsoluteFill>

      {/* Names */}
      <div
        style={{
          position: "absolute",
          left: 80,
          right: 80,
          top: 470,
          opacity: interpolate(titleA, [0, 0.3], [0, 1], clamp),
          scale: String(interpolate(titleA, [0, 1], [1.12, 1])),
          translate: `${interpolate(titleA, [0, 1], [-260, 0]) + interpolate(drift, [0, 1], [0, -16])}px 0px`,
          transformOrigin: "left center",
        }}
      >
        <SideName side={a} width={900} max={170} style={{ textShadow: `0 8px 0 ${a.colors.deep}` }} />
        <div style={{ fontFamily: BODY, fontWeight: 800, fontSize: 38, letterSpacing: "0.18em", color: a.colors.secondary, opacity: 0.85, marginTop: 18 }}>
          {a.studio?.toUpperCase()}
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 80,
          right: 80,
          top: 1060,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-end",
          opacity: interpolate(titleB, [0, 0.3], [0, 1], clamp),
          scale: String(interpolate(titleB, [0, 1], [1.12, 1])),
          translate: `${interpolate(titleB, [0, 1], [260, 0]) + interpolate(drift, [0, 1], [0, 16])}px 0px`,
          transformOrigin: "right center",
        }}
      >
        <SideName side={b} width={900} max={170} style={{ textShadow: `0 8px 0 ${b.colors.deep}` }} />
        <div style={{ fontFamily: BODY, fontWeight: 800, fontSize: 38, letterSpacing: "0.18em", color: b.colors.secondary, opacity: 0.85, marginTop: 18 }}>
          {b.studio?.toUpperCase()}
        </div>
      </div>

      {/* Kicker band along the split */}
      {scene.kicker ? (
        <div
          style={{
            position: "absolute",
            left: -100,
            right: -100,
            top: (SPLIT_L + SPLIT_R) / 2 - 52,
            height: 104,
            rotate: `${-ANGLE}deg`,
            background: content.meta.subtitleHighlight,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            clipPath: `inset(0 ${interpolate(kick, [0, 1], [50, 0], clamp)}% 0 ${interpolate(kick, [0, 1], [50, 0], clamp)}%)`,
          }}
        >
          <div style={{ fontFamily: DISPLAY, fontSize: 76, color: "#111", letterSpacing: "0.04em", whiteSpace: "nowrap" }}>
            {scene.kicker.toUpperCase().split("/").map((s, i, arr) => (
              <span key={i}>
                {s.trim()}
                {i < arr.length - 1 ? <span style={{ display: "inline-block", width: 260 }} /> : null}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* VS badge */}
      <div
        style={{
          position: "absolute",
          left: 540 - 105,
          top: (SPLIT_L + SPLIT_R) / 2 - 105,
          width: 210,
          height: 210,
          borderRadius: 105,
          background: "#0d0b0a",
          border: `8px solid ${content.meta.subtitleHighlight}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          scale: String(vs),
          rotate: `${interpolate(vs, [0, 1], [-140, -ANGLE])}deg`,
        }}
      >
        <div style={{ fontFamily: DISPLAY, fontSize: 110, color: "#fff", lineHeight: 1, marginTop: 6 }}>VS</div>
      </div>
    </AbsoluteFill>
  );
};
