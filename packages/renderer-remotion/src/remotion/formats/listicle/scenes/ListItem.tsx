import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import { beatFrame } from "../../../shared/timeline";
import { Backdrop, LineIcon } from "../../news/drawn";
import { bodyStyle, displayStyle, fitDisplay, ImageLabel, panelStyle, Photo, Rich, SIDE, STAGE_BOTTOM, STAGE_TOP, useTheme } from "../../news/ui";
import type { ListItemScene, ListSceneProps } from "../types";

const CARD_TOP = 660;
const CARD_H = 500;

// One entry: a huge rank numeral beside the title, a photo card (or a cut-out
// on a glow, or a drawn icon panel), then the detail and fact chips on their
// beat (fact chips come in with the card so the lower stage is never empty).
// Number one is drawn in accent2.
export const ListItem: React.FC<ListSceneProps<ListItemScene> & { total: number }> = ({ scene, duration, lines, total }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const tone = scene.rank === 1 ? t.accent2 : t.accent;
  const detailAt = lines.length > 1 ? beatFrame(lines, "detail", 1) : Math.round((lines[0].start + lines[0].end) / 2);
  const num = pop(frame, fps, 0, 12, 0.8);
  const card = pop(frame, fps, 6, 16);
  const facts = scene.facts ?? [];
  const img = scene.image;
  const cutout = img?.treatment === "cutout";
  const numSize = 330;
  const numWidth = String(scene.rank).length * numSize * 0.5 + 30;
  const titleWidth = 940 - numWidth;
  const titleLines = scene.title.split("\n");

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {img && !cutout ? (
        <div style={{ position: "absolute", inset: -60, filter: "blur(24px)" }}>
          <Photo image={{ ...img, treatment: "duotone", zoom: [1.15, 1.25] }} duration={duration} style={{ inset: 0 }} grade={false} />
        </div>
      ) : (
        <Backdrop t={frame} seed={`item${scene.rank}`} />
      )}
      <AbsoluteFill style={{ background: `linear-gradient(180deg, ${t.bg}d9 0%, ${t.bg}80 45%, ${t.bg}e6 100%)` }} />

      {/* Countdown ladder: where we are in the list. */}
      <div style={{ position: "absolute", top: STAGE_TOP + 4, right: SIDE, display: "flex", gap: 10, opacity: ramp(frame, 4, 10) }}>
        {Array.from({ length: total }, (_, i) => total - i).map((r) => (
          <div
            key={r}
            style={{
              width: 18,
              height: 18,
              borderRadius: 9,
              background: r === scene.rank ? tone : r > scene.rank ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.18)",
              boxShadow: r === scene.rank ? `0 0 16px ${tone}` : undefined,
            }}
          />
        ))}
      </div>

      {/* Rank and title */}
      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: STAGE_TOP + 20, height: 340, display: "flex", alignItems: "center", gap: 30 }}>
        <div
          style={{
            ...displayStyle(numSize),
            lineHeight: 0.86,
            color: tone,
            width: numWidth - 30,
            textAlign: "center",
            opacity: interpolate(num, [0, 0.2], [0, 1], clamp),
            scale: String(interpolate(num, [0, 1], [1.35, 1])),
            textShadow: "0 14px 40px rgba(0,0,0,0.5)",
          }}
        >
          {scene.rank}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ ...bodyStyle(26, 800), letterSpacing: "0.16em", color: tone, textTransform: "uppercase", opacity: ramp(frame, 4, 10) }}>
            {`Number ${scene.rank}`}
          </div>
          {titleLines.map((ln, i) => {
            const p = pop(frame, fps, 4 + i * 4, 14);
            return (
              <div
                key={i}
                style={{
                  ...displayStyle(fitDisplay(ln, titleWidth, 130)),
                  marginTop: i === 0 ? 8 : 0,
                  opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                  translate: `${interpolate(p, [0, 1], [60, 0])}px 0px`,
                  textShadow: "0 8px 24px rgba(0,0,0,0.5)",
                }}
              >
                <Rich text={ln} color={tone} />
              </div>
            );
          })}
        </div>
      </div>

      {/* Card: photo, cut-out on a glow, or drawn icon */}
      <div
        style={{
          position: "absolute",
          left: SIDE,
          right: SIDE,
          top: CARD_TOP,
          height: CARD_H,
          opacity: interpolate(card, [0, 0.3], [0, 1], clamp),
          translate: `0px ${interpolate(card, [0, 1], [70, 0])}px`,
        }}
      >
        {img && !cutout ? (
          <div style={{ position: "absolute", inset: 0, borderRadius: 30, overflow: "hidden", boxShadow: "0 30px 70px rgba(0,0,0,0.5)", border: "2px solid rgba(255,255,255,0.12)" }}>
            <Photo image={img} duration={duration} style={{ inset: 0 }} grade={false} />
          </div>
        ) : (
          <div style={{ ...panelStyle(t), position: "absolute", inset: 0, overflow: "hidden" }}>
            <div style={{ position: "absolute", inset: 0, background: `radial-gradient(60% 70% at 50% 55%, ${tone}33 0%, transparent 70%)` }} />
            {img ? (
              <Photo image={img} duration={duration} style={{ left: 40, right: 40, top: 24, bottom: 24 }} grade={false} />
            ) : (
              <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <LineIcon kind={scene.icon ?? "chart"} size={260} color={tone} progress={ramp(frame, 8, 34)} strokeWidth={4} />
              </div>
            )}
          </div>
        )}
        {img?.label ? <ImageLabel text={img.label} style={{ left: 20, bottom: 20 }} opacity={ramp(frame, 14, 10)} /> : null}
        {scene.source ? <ImageLabel text={scene.source} style={{ right: 20, top: 20 }} opacity={ramp(frame, 14, 10)} /> : null}
      </div>

      {/* Detail and facts, on their beat */}
      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: CARD_TOP + CARD_H + 36, bottom: 1920 - STAGE_BOTTOM, display: "flex", flexDirection: "column", gap: 22 }}>
        {facts.length ? (
          <div style={{ display: "flex", gap: 18 }}>
            {facts.map((f, i) => {
              const p = pop(frame, fps, 12 + i * 5, 15);
              return (
                <div
                  key={i}
                  style={{
                    ...panelStyle(t),
                    flex: 1,
                    padding: "14px 20px",
                    opacity: interpolate(p, [0, 0.3], [0, 1], clamp),
                    translate: `0px ${interpolate(p, [0, 1], [30, 0])}px`,
                  }}
                >
                  <div style={{ ...bodyStyle(20, 800), letterSpacing: "0.14em", color: tone, textTransform: "uppercase" }}>{f.label}</div>
                  <div style={{ ...bodyStyle(30, 800), marginTop: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{f.value}</div>
                </div>
              );
            })}
          </div>
        ) : null}
        {scene.detail ? (
          <div
            style={{
              ...bodyStyle(40, 700),
              lineHeight: 1.22,
              opacity: Math.max(0.0, ramp(frame, detailAt, 12)),
              translate: `0px ${interpolate(ramp(frame, detailAt, 12), [0, 1], [24, 0])}px`,
              textShadow: "0 6px 20px rgba(0,0,0,0.5)",
            }}
          >
            {scene.detail}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
