import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, easeInOut, mix, pop, ramp } from "../../../shared/anim";
import { BODY, DISPLAY, FONTS, fitSize } from "../../../shared/fonts";
import { Icon, Motif } from "../graphics";
import { SideName } from "../SideName";
import { afterBeat, beatFrame, type TimedLine } from "../../../shared/timeline";
import type { Content, SideKey, VerdictScene } from "../types";

export const Verdict: React.FC<{
  content: Content;
  scene: VerdictScene;
  lines: TimedLine[];
  score: Record<SideKey, number>;
}> = ({ content, scene, lines, score }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const hasTb = !!scene.tiebreaker;
  const tbAt = hasTb ? beatFrame(lines, "tiebreaker", 1) : 1e5;
  const itemsAt = hasTb ? beatFrame(lines, "items", 2) : 1e5;
  const winAt = afterBeat(lines, hasTb ? itemsAt : beatFrame(lines, "score", 0), beatFrame(lines, "winner", -1));
  const winner = content.meta.sides[scene.winner];
  const wf = FONTS[winner.font];

  const scoreIn = pop(frame, fps, 0, 12);
  const scoreDock = hasTb ? ramp(frame, tbAt - 3, 16, easeInOut) : 0;
  const tbIn = pop(frame, fps, tbAt, 13);
  const flood = ramp(frame, winAt - 2, 16, easeInOut);
  const crown = pop(frame, fps, winAt + 8, 11);
  const name = pop(frame, fps, winAt + 4, 12);
  const head = pop(frame, fps, winAt + 10, 12);

  const sideScore = (k: SideKey, delay: number) => {
    const s = content.meta.sides[k];
    const p = pop(frame, fps, delay, 11);
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 330,
            lineHeight: 0.9,
            color: s.colors.primary,
            scale: String(interpolate(p, [0, 1], [2, 1])),
            opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
          }}
        >
          {score[k]}
        </div>
        <div
          style={{
            background: s.colors.primary,
            color: s.colors.deep,
            fontFamily: BODY,
            fontWeight: 900,
            fontSize: 40,
            letterSpacing: "0.08em",
            padding: "8px 22px",
            borderRadius: 12,
            opacity: p,
          }}
        >
          {s.tag}
        </div>
      </div>
    );
  };

  return (
    <AbsoluteFill>
      {/* Final score */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: mix(520, 250, scoreDock),
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 50,
          scale: String(mix(interpolate(scoreIn, [0, 1], [0.8, 1]), 0.55, scoreDock)),
          transformOrigin: "center top",
          opacity: 1 - flood,
        }}
      >
        {sideScore("a", 0)}
        <div style={{ fontFamily: DISPLAY, fontSize: 200, color: "rgba(255,255,255,0.6)", marginBottom: 80 }}>-</div>
        {sideScore("b", 5)}
      </div>

      {/* Tiebreaker */}
      {hasTb ? (
        <div
          style={{
            position: "absolute",
            left: 60,
            right: 60,
            top: 640,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            opacity: Math.min(interpolate(tbIn, [0, 0.3], [0, 1], clamp), 1 - flood),
          }}
        >
          <div
            style={{
              fontFamily: BODY,
              fontWeight: 900,
              fontSize: 44,
              letterSpacing: "0.32em",
              color: "#111",
              background: content.meta.subtitleHighlight,
              padding: "10px 20px 10px 34px",
              borderRadius: 10,
              scale: String(tbIn),
            }}
          >
            TIEBREAKER
          </div>
          <div
            style={{
              marginTop: 20,
              fontFamily: DISPLAY,
              fontSize: fitSize(scene.tiebreaker!.title.toUpperCase(), 940, 170, "display", 0.02),
              lineHeight: 1,
              color: "#fff",
              letterSpacing: "0.02em",
              translate: `0px ${interpolate(tbIn, [0, 1], [60, 0])}px`,
            }}
          >
            {scene.tiebreaker!.title.toUpperCase()}
          </div>
          <div style={{ marginTop: 34, display: "flex", flexDirection: "column", gap: 20, alignItems: "center" }}>
            {scene.tiebreaker!.items.map((it, i) => {
              const p = pop(frame, fps, itemsAt + i * 6, 12);
              const owner = content.meta.sides[scene.winner];
              return (
                <div
                  key={i}
                  style={{
                    fontFamily: FONTS[owner.font].family,
                    fontWeight: FONTS[owner.font].weight,
                    fontSize: fitSize(it.toUpperCase(), 800, 58, owner.font),
                    color: owner.colors.secondary,
                    border: `3px solid ${owner.colors.primary}`,
                    background: `${owner.colors.deep}`,
                    borderRadius: 18,
                    padding: "14px 34px",
                    whiteSpace: "nowrap",
                    opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                    translate: `${interpolate(p, [0, 1], [i % 2 ? 500 : -500, 0])}px 0px`,
                  }}
                >
                  {it.toUpperCase()}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Winner flood */}
      <AbsoluteFill
        style={{
          clipPath: `circle(${flood * 130}% at 50% 45%)`,
          background: `radial-gradient(90% 60% at 50% 40%, ${winner.colors.primary}, ${winner.colors.deep} 100%)`,
          opacity: flood > 0 ? 1 : 0,
        }}
      >
        <Motif
          kind={winner.motif}
          side={winner}
          progress={ramp(frame, winAt + 2, 30)}
          t={frame}
          size={1100}
          style={{ position: "absolute", left: -10, top: 380, opacity: 0.22 }}
        />
        <div style={{ position: "absolute", left: 60, right: 60, top: 330, display: "flex", flexDirection: "column", alignItems: "center" }}>
          <Icon kind="crown" progress={crown} size={220} color={winner.colors.secondary} strokeWidth={6} style={{ scale: String(interpolate(crown, [0, 1], [0.5, 1])) }} />
          <div style={{ marginTop: 40, scale: String(interpolate(name, [0, 1], [1.6, 1])), opacity: interpolate(name, [0, 0.3], [0, 1], clamp) }}>
            <SideName side={winner} width={940} max={190} color="#fff" style={{ textShadow: `0 10px 0 ${winner.colors.deep}` }} />
          </div>
          <div
            style={{
              marginTop: 30,
              fontFamily: DISPLAY,
              fontSize: fitSize(scene.headline.toUpperCase(), 900, 180, "display", 0.05),
              lineHeight: 1,
              letterSpacing: "0.05em",
              color: winner.colors.deep,
              background: winner.colors.secondary,
              padding: "10px 40px 4px",
              borderRadius: 14,
              rotate: `${interpolate(head, [0, 1], [8, -3])}deg`,
              scale: String(head),
            }}
          >
            {scene.headline.toUpperCase()}
          </div>
          <div
            style={{
              marginTop: 36,
              fontFamily: wf.family,
              fontWeight: wf.weight,
              fontSize: 36,
              letterSpacing: "0.12em",
              color: winner.colors.secondary,
              opacity: ramp(frame, winAt + 18, 12),
            }}
          >
            {`${score.a} - ${score.b}`}
            {hasTb ? ` + ${scene.tiebreaker!.title.toUpperCase()}` : ""}
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
