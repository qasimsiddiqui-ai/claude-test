// The timeline block: a replay of dated events. The rail draws itself on, a
// dot travels from one event to the next as each is named, the event lands
// (date, serif label, mono sub) and the earlier ones dim. Vertical in tall
// frames (it fills the 9:16 stage), horizontal in 16:9.

import React from "react";
import { paperStyle as pp } from "@studio/formats";
import { accentOf, appear, F, inOut, lerp, progress, SourceLine, toneOf, useScene } from "../kit";

type Of<T extends pp.PaperScene["type"]> = pp.PaperSceneOf<T>;

/** Seconds the dot takes from one event to the next (the schedule lands each event after it). */
const TRAVEL = 0.6;

export const TimelineBlock: React.FC<{ scene: Of<"timeline"> }> = ({ scene }) => {
  const c = useScene();
  const { L, R, sched, fps } = c;
  const wide = L.size === "16:9";
  const accent = c.mode === "dark" ? accentOf(c).hot : accentOf(c).base;
  const n = scene.events.length;
  const beats = scene.events.map((_, i) => sched.beats[`event:${i}`]!);
  const ta = appear(c, sched.start, 0.5);
  const tf = scene.title ? pp.fit(scene.title, R.timeline.title) : null;

  // Where each event sits on the rail.
  const top = tf ? L.body.y + (wide ? 10 : 20) : L.stage.y + 40;
  const bottom = L.stage.y + L.stage.h - (scene.source ? 80 : 30);
  const railX = wide ? 0 : L.stage.x + 34;
  const railY = wide ? Math.round(top + (bottom - top) * 0.5) : 0;
  const left = 170;
  const right = L.width - 170;
  const pos = (i: number) => (wide ? left + ((right - left) * (i + 0.5)) / n : top + ((bottom - top) * (i + 0.5)) / n);
  const first = pos(0);

  // The dot: at the first event from its beat, then travelling to each next one as it is named.
  let dot = first;
  for (let i = 1; i < n; i++) dot = lerp(dot, pos(i), progress(c.frame, beats[i]! - fps * TRAVEL, beats[i]!, inOut));
  const dotA = appear(c, beats[0]!, 0.4);
  const railP = progress(c.frame, sched.start, sched.start + fps * 0.9);
  const railFrom = wide ? left : top;
  const railTo = wide ? right : bottom;
  const current = beats.reduce((k, b, i) => (c.frame >= b - fps * 0.1 ? i : k), -1);

  const line = (a: number, b: number, color: string, width: number, opacity = 1) =>
    wide ? <line x1={a} y1={railY} x2={b} y2={railY} stroke={color} strokeWidth={width} opacity={opacity} strokeLinecap="round" /> : <line x1={railX} y1={a} x2={railX} y2={b} stroke={color} strokeWidth={width} opacity={opacity} strokeLinecap="round" />;
  const point = (p: number) => (wide ? { cx: p, cy: railY } : { cx: railX, cy: p });

  return (
    <>
      {tf ? (
        <div style={{ position: "absolute", left: L.head.x, top: L.head.y, width: L.head.w, fontFamily: F.grotesk, fontWeight: 700, fontSize: tf.size, lineHeight: 1.1, color: c.ink.head, letterSpacing: -0.5, opacity: ta, transform: `translateY(${(1 - ta) * 14}px)` }}>{scene.title}</div>
      ) : null}
      <svg width={L.width} height={L.height} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        {line(railFrom, lerp(railFrom, railTo, railP), c.ink.rule, 3, 0.7)}
        {dotA > 0 ? line(first, dot, accent, 7) : null}
        {scene.events.map((e, i) => {
          const landed = progress(c.frame, beats[i]! - fps * 0.05, beats[i]! + fps * 0.25);
          const color = toneOf(c, e.tone);
          const p = point(pos(i));
          return (
            <g key={i} opacity={railP}>
              <circle {...p} r={wide ? 15 : 14} fill={c.ink.paper} stroke={landed > 0 ? color : c.ink.rule} strokeWidth={4} />
              <circle {...p} r={9 * landed} fill={color} />
            </g>
          );
        })}
        {dotA > 0 ? (
          <g opacity={dotA}>
            <circle {...point(dot)} r={30} fill={accent} opacity={0.18} />
            <circle {...point(dot)} r={13} fill={accent} stroke={c.ink.paper} strokeWidth={4} />
          </g>
        ) : null}
      </svg>
      {scene.events.map((e, i) => {
        const a = appear(c, beats[i]!, 0.5);
        if (a <= 0) return null;
        // Earlier events dim once the dot has moved on.
        const past = i < current ? 0.5 : 1;
        const df = pp.fit(e.date, R.timeline.date);
        const lf = pp.fit(e.label, R.timeline.label);
        const color = toneOf(c, e.tone);
        const above = wide && i % 2 === 0;
        const style: React.CSSProperties = wide
          ? { left: pos(i) - pp.timelineColumn(L) / 2, width: pp.timelineColumn(L), textAlign: "center", ...(above ? { bottom: L.height - railY + 46 } : { top: railY + 46 }) }
          : { left: railX + 70, width: pp.timelineColumn(L), top: pos(i), transform: `translateY(-50%) translateX(${(1 - a) * 24}px)` };
        return (
          <div key={i} style={{ position: "absolute", ...style, opacity: a * past, ...(wide ? { transform: `translateY(${(1 - a) * (above ? 16 : -16)}px)` } : {}) }}>
            <div style={{ fontFamily: F.grotesk, fontWeight: 800, fontSize: df.size, lineHeight: 1.05, letterSpacing: -df.size * 0.01, color: i === current ? accent : c.ink.head, fontVariantNumeric: "tabular-nums" }}>{e.date}</div>
            <div style={{ fontFamily: F.serif, fontWeight: 600, fontSize: lf.size, lineHeight: 1.12, color: c.ink.head, marginTop: 6 }}>{e.label}</div>
            {e.sub ? <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: R.timeline.sub.max, letterSpacing: 2.5, color: e.tone && e.tone !== "accent" ? color : c.ink.grey, marginTop: 10 }}>{e.sub.toUpperCase()}</div> : null}
          </div>
        );
      })}
      <SourceLine text={scene.source} at={sched.start} style={{ position: "absolute", left: L.body.x, top: L.stage.y + L.stage.h - 46 }} width={L.body.w} />
    </>
  );
};
