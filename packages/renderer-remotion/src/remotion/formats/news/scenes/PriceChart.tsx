import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, pop, ramp } from "../../../shared/anim";
import type { NewsChartScene } from "../types";
import { Backdrop } from "../drawn";
import type { SceneProps } from "../NewsShort";
import { bodyStyle, displayStyle, fitDisplay, Kicker, Logo, panelStyle, Rich, SIDE, STAGE_BOTTOM, STAGE_TOP, useTheme } from "../ui";

// Plot area inside the chart panel (SVG units = px).
const PW = 880;
const PH = 540;
const X0 = 96;
const X1 = PW - 24;
const Y0 = 34;
const Y1 = PH - 30;

// 1, 2, 5 x 10^k step giving about four gridlines over the range.
const niceStep = (range: number) => {
  const raw = range / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
};

// A price chart with labelled points and a dashed reference line. A readout
// above it shows the latest point. Values are revealed (fade and slide), never
// counted, so no frame shows a number that was not reported.
export const PriceChart: React.FC<SceneProps<NewsChartScene>> = ({ scene, lines }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const pts = scene.points;
  const prefix = scene.prefix ?? "";

  // When each point arrives: its cued line, else 1 s after the previous one.
  const arrive: number[] = [];
  pts.forEach((_, i) => {
    const cue = lines.find((l) => l.cue === `item${i + 1}`);
    if (cue) arrive.push(cue.start);
    else if (i === 0) arrive.push(lines.length > 1 ? lines[1].start : Math.round((lines[0].start + lines[0].end) / 2));
    else arrive.push(arrive[i - 1] + fps);
  });
  const refAt = 4;
  // The point (dot, chip, readout) shows when the line reaches it.
  const shown = arrive.map((a, i) => (i === 0 ? a : a + 10));

  // Scales.
  const values = [...pts.map((p) => p.value), ...(scene.reference ? [scene.reference.value] : [])];
  const vmin = Math.min(...values);
  const vmax = Math.max(...values);
  const step = niceStep(vmax - vmin || 1);
  const lo = Math.floor(vmin / step) * step;
  const hi = Math.ceil(vmax / step) * step;
  const y = (v: number) => Y1 - ((v - lo) / (hi - lo || 1)) * (Y1 - Y0);
  const inset = 70;
  const x = (i: number) => (pts.length === 1 ? (X0 + X1) / 2 : X0 + inset + (i * (X1 - X0 - 2 * inset)) / (pts.length - 1));
  const grid: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) grid.push(v);

  // The drawn path so far: whole segments, plus the one drawing now.
  const xy = pts.map((p, i) => [x(i), y(p.value)] as const);
  const path: (readonly [number, number])[] = [];
  xy.forEach((p, i) => {
    if (i === 0) {
      if (frame >= arrive[0]) path.push(p);
      return;
    }
    const k = ramp(frame, arrive[i] - 2, 12);
    if (k <= 0) return;
    const [ax, ay] = xy[i - 1];
    path.push([ax + (p[0] - ax) * k, ay + (p[1] - ay) * k]);
  });
  const d = path.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join(" ");
  const area = path.length > 1 ? `${d} L${path[path.length - 1][0].toFixed(1)} ${Y1} L${path[0][0].toFixed(1)} ${Y1} Z` : "";

  // Chip above a local high, below a local low.
  const above = (i: number) => {
    const n = [pts[i - 1]?.value, pts[i + 1]?.value].filter((v): v is number => v !== undefined);
    const avg = n.length ? n.reduce((a, b) => a + b, 0) / n.length : vmin;
    return pts[i].value >= avg;
  };

  // Readout stops: the reference first, then each point.
  const stops = [
    ...(scene.reference ? [{ ...scene.reference, at: refAt, ref: true }] : []),
    ...pts.map((p, i) => ({ ...p, at: shown[i], ref: false })),
  ];
  let active = 0;
  stops.forEach((s, i) => {
    if (frame >= s.at) active = i;
  });

  const titleSize = fitDisplay(scene.title, scene.logo ? 700 : 940, 110);
  const latest = pts.reduce((acc, _, i) => (frame >= shown[i] ? i : acc), -1);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Backdrop t={frame} seed="chart" />
      <AbsoluteFill style={{ background: `radial-gradient(80% 50% at 50% 60%, ${t.deep}aa 0%, ${t.bg}66 60%, ${t.bg}cc 100%)` }} />

      <div style={{ position: "absolute", top: STAGE_TOP + 20, left: SIDE, right: SIDE, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        {scene.kicker ? <Kicker text={scene.kicker} progress={ramp(frame, 0, 14)} /> : <div />}
        {scene.source ? <div style={{ ...bodyStyle(24, 700), color: t.light, opacity: 0.85 * ramp(frame, 8, 10) }}>{scene.source}</div> : null}
      </div>
      <div style={{ position: "absolute", top: STAGE_TOP + 76, left: SIDE, right: SIDE, display: "flex", alignItems: "center", gap: 24, opacity: ramp(frame, 2, 10) }}>
        {scene.logo ? <Logo path={scene.logo} height={Math.round(titleSize * 0.62)} /> : null}
        <div style={{ ...displayStyle(titleSize), textShadow: "0 8px 24px rgba(0,0,0,0.5)" }}>
          <Rich text={scene.title} />
        </div>
      </div>

      {/* Readout: the latest value, its label and note. */}
      <div style={{ position: "absolute", left: SIDE, right: SIDE, top: 500, height: 200 }}>
        {stops.map((s, i) => {
          const enter = pop(frame, fps, s.at, 16);
          const next = stops[i + 1];
          const leave = next ? ramp(frame, next.at, 8) : 0;
          if (frame < s.at || leave >= 1) return null;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                gap: 34,
                opacity: interpolate(enter, [0, 0.4], [0, 1], clamp) * (1 - leave),
                translate: `0px ${interpolate(enter, [0, 1], [60, 0]) - leave * 50}px`,
              }}
            >
              <div style={{ ...displayStyle(190), lineHeight: 1, color: s.ref ? t.light : t.accent, textShadow: "0 12px 36px rgba(0,0,0,0.5)", whiteSpace: "nowrap" }}>{s.text}</div>
              <div>
                <div style={{ ...bodyStyle(38, 800), letterSpacing: "0.12em", textTransform: "uppercase" }}>{s.label}</div>
                {s.note ? <div style={{ ...bodyStyle(32, 700), color: s.ref ? t.light : t.accent, marginTop: 4 }}>{s.note}</div> : null}
              </div>
            </div>
          );
        })}
        {/* Faint stop markers: how far through the day we are. */}
        <div style={{ position: "absolute", left: 0, bottom: -18, display: "flex", gap: 10 }}>
          {stops.map((_, i) => (
            <div key={i} style={{ width: i === active ? 44 : 14, height: 8, borderRadius: 4, background: i <= active ? t.accent : "rgba(255,255,255,0.25)" }} />
          ))}
        </div>
      </div>

      {/* The chart panel. */}
      <div
        style={{
          ...panelStyle(t),
          position: "absolute",
          left: SIDE,
          right: SIDE,
          top: 740,
          bottom: 1920 - STAGE_BOTTOM + 14,
          padding: "26px 30px 20px",
          opacity: ramp(frame, 0, 12),
          translate: `0px ${interpolate(ramp(frame, 0, 16), [0, 1], [40, 0])}px`,
        }}
      >
        <svg width={PW} height={PH} viewBox={`0 0 ${PW} ${PH}`} style={{ overflow: "visible" }}>
          <defs>
            <linearGradient id="chart-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={t.accent} stopOpacity="0.32" />
              <stop offset="1" stopColor={t.accent} stopOpacity="0" />
            </linearGradient>
          </defs>
          {grid.map((v) => (
            <g key={v}>
              <line x1={X0} x2={X1} y1={y(v)} y2={y(v)} stroke="#ffffff" strokeOpacity={0.1} strokeWidth={2} />
              <text x={X0 - 16} y={y(v) + 9} textAnchor="end" style={{ ...bodyStyle(26, 700), fill: "rgba(255,255,255,0.55)" } as React.CSSProperties}>
                {prefix}
                {v}
              </text>
            </g>
          ))}
          {scene.reference ? (
            <g opacity={ramp(frame, refAt, 12)}>
              <line
                x1={X0}
                x2={X0 + (X1 - X0) * ramp(frame, refAt, 20)}
                y1={y(scene.reference.value)}
                y2={y(scene.reference.value)}
                stroke={t.light}
                strokeWidth={4}
                strokeDasharray="14 12"
              />
              <text x={X0 + 12} y={y(scene.reference.value) - 16} textAnchor="start" style={{ ...bodyStyle(28, 800), fill: t.light, letterSpacing: "0.06em" } as React.CSSProperties}>
                {scene.reference.label.toUpperCase()} {scene.reference.text}
              </text>
            </g>
          ) : null}
          {area ? <path d={area} fill="url(#chart-area)" /> : null}
          {path.length > 1 ? <path d={d} fill="none" stroke={t.accent} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" /> : null}
          {xy.map(([px, py], i) => {
            const k = pop(frame, fps, shown[i], 13);
            if (frame < shown[i]) return null;
            const up = above(i);
            const cw = 190;
            const ch = 84;
            const cy = up ? py - 26 - ch : py + 26;
            const cx = Math.max(X0 - 40, Math.min(X1 + 10 - cw, px - cw / 2));
            const isLatest = i === latest;
            return (
              <g key={i} opacity={interpolate(k, [0, 0.3], [0, 1], clamp)}>
                {isLatest ? <circle cx={px} cy={py} r={18 + 10 * (0.5 + 0.5 * Math.sin(frame / 6))} fill={t.accent} opacity={0.25} /> : null}
                <circle cx={px} cy={py} r={13 * k} fill={t.bg} stroke={t.accent} strokeWidth={6} />
                <g transform={`translate(0 ${interpolate(k, [0, 1], [up ? 16 : -16, 0])})`}>
                  <rect x={cx} y={cy} width={cw} height={ch} rx={14} fill={isLatest ? t.accent : t.deep} stroke="rgba(255,255,255,0.18)" strokeWidth={2} />
                  <text x={cx + cw / 2} y={cy + 30} textAnchor="middle" style={{ ...bodyStyle(22, 800), fill: isLatest ? t.bg : t.light, letterSpacing: "0.14em" } as React.CSSProperties}>
                    {pts[i].label.toUpperCase()}
                  </text>
                  <text x={cx + cw / 2} y={cy + 68} textAnchor="middle" style={{ ...bodyStyle(34, 800), fill: isLatest ? t.bg : "#ffffff" } as React.CSSProperties}>
                    {pts[i].text}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
        {scene.caption ? <div style={{ ...bodyStyle(24, 600), color: t.light, opacity: 0.75, marginTop: 10, textAlign: "center" }}>{scene.caption}</div> : null}
      </div>
    </AbsoluteFill>
  );
};
