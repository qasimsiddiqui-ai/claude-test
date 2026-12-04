// Number blocks: the big stat with its count-up and ring, the line chart,
// bars (vertical, horizontal, ranked, paired) and shares (stacked, donut,
// pie). Numbers come from the data asset or the inline rows (resolveRows);
// each element lands on its beat from the schedule.

import React from "react";
import { paperStyle as pp } from "@studio/formats";
import { accentOf, appear, at as box, DrawPath, F, HatchDefs, hatchId, inOut, outQuart, progress, SourceLine, Tag, toneOf, useScene, type SceneCtx } from "../kit";

type Of<T extends pp.PaperScene["type"]> = pp.PaperSceneOf<T>;

const accentInk = (c: SceneCtx) => (c.mode === "dark" ? accentOf(c).hot : accentOf(c).base);
const decimalsOf = (fmt: pp.NumberFormat | undefined, values: number[]) => fmt?.decimals ?? pp.decimalsFor(values);

// ---------------------------------------------------------------------------
// Stat

export const StatBlock: React.FC<{ scene: Of<"stat"> }> = ({ scene }) => {
  const c = useScene();
  const { L, R, sched, fps } = c;
  const wide = L.size === "16:9";
  const dec = decimalsOf(scene.format, [scene.value]);
  const k = progress(c.frame, sched.beats.count!, sched.beats.countEnd!, outQuart);
  const v = (scene.from ?? 0) + (scene.value - (scene.from ?? 0)) * k;
  const final = pp.formatValue(scene.value, scene.format, dec);
  // The ring sits beside the figure in 16:9 and 1:1 (under it in 9:16, where the figure gives up some size so both fit).
  const { r: ringR, thick, beside: ringBeside } = pp.statRing(L);
  const beside = Boolean(scene.ring) && ringBeside;
  const colW = pp.statColumn(L, Boolean(scene.ring));
  const vf = pp.fit(final, scene.ring && !beside ? { ...R.stat.value, max: Math.min(R.stat.value.max, Math.round(L.type.stat * 1.2)) } : { ...R.stat.value, width: Math.min(R.stat.value.width, colW) });
  const accent = accentInk(c);
  const la = appear(c, sched.beats.label!, 0.5);
  const sa = appear(c, sched.beats.sub!, 0.5);
  const lf = scene.label ? pp.fit(scene.label, R.stat.label) : null;
  const ring = scene.ring;
  const ringAt = sched.beats.ring;
  const groupH = (lf ? lf.height + 20 : 0) + vf.size * 1.05 + (scene.sub ? L.type.sub * 2.4 : 0) + (ring && !beside ? ringR * 2 + thick + 120 : 0);
  // Centred in the stage (the source line sits at its foot), so a tall frame has no empty half.
  const top = L.stage.y + Math.max(0, (L.stage.h - groupH - 60) * 0.5);
  const underline = progress(c.frame, sched.beats.countEnd! - fps * 0.2, sched.beats.countEnd! + fps * 0.5);
  const ringEl = ring && ringAt !== undefined ? <Ring share={ring.share} label={ring.label} r={ringR} thick={thick} at={ringAt} /> : null;
  // 16:9 and 1:1 put the figure left of its ring; without a ring it stands centred.
  const center = !beside;
  return (
    <>
      <div style={{ position: "absolute", left: wide ? (center ? (L.width - colW) / 2 : 160) : L.stage.x, width: colW, top, textAlign: center ? "center" : "left" }}>
        {lf ? (
          <div style={{ fontFamily: F.serif, fontWeight: 600, fontSize: lf.size, lineHeight: 1.12, color: c.ink.head, opacity: la, transform: `translateY(${(1 - la) * 14}px)`, marginBottom: 14 }}>{scene.label}</div>
        ) : null}
        <div style={{ display: "flex", alignItems: "center", gap: 28, justifyContent: center ? "center" : "flex-start" }}>
          <div style={{ fontFamily: F.grotesk, fontWeight: 800, fontSize: vf.size, lineHeight: 1.02, letterSpacing: -vf.size * 0.03, color: accent, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", opacity: appear(c, sched.beats.count!, 0.25) }}>
            {pp.formatValue(v, scene.format, dec)}
          </div>
          {scene.estimate ? <Tag text="ESTIMATE" at={sched.beats.countEnd!} /> : null}
        </div>
        <div style={{ height: 6, width: Math.min(colW, vf.width) * underline, background: accent, opacity: 0.85, marginTop: 10, marginLeft: center ? "auto" : 0, marginRight: center ? "auto" : 0 }} />
        {scene.sub ? (
          <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: R.stat.sub.max, letterSpacing: 3, color: c.ink.grey, marginTop: 26, opacity: sa }}>{scene.sub.toUpperCase()}</div>
        ) : null}
        {ringEl && !beside ? <div style={{ position: "relative", height: ringR * 2 + thick + 110, marginTop: 50, display: "flex", justifyContent: "center" }}>{ringEl}</div> : null}
      </div>
      {ringEl && beside ? (
        <div style={{ position: "absolute", left: wide ? 1180 : L.stage.x + L.stage.w - 2 * (ringR + thick), width: wide ? 560 : 2 * (ringR + thick), top: L.stage.y + L.stage.h / 2 - ringR - thick - 30, display: "flex", justifyContent: "center" }}>{ringEl}</div>
      ) : null}
      <SourceLine text={scene.source} at={sched.beats.countEnd!} style={{ position: "absolute", left: center || !wide ? L.stage.x : 160, top: L.stage.y + L.stage.h - 50, textAlign: center ? "center" : "left" }} width={center || !wide ? L.stage.w : undefined} />
    </>
  );
};

const Ring: React.FC<{ share: number; label?: string; r: number; thick: number; at: number }> = ({ share, label, r, thick, at }) => {
  const c = useScene();
  const a = appear(c, at, 0.35);
  if (a <= 0) return null;
  const restK = progress(c.frame, at, at + c.fps * 0.5);
  const k = progress(c.frame, at + c.fps * 0.3, at + c.fps * 1.2);
  const circ = 2 * Math.PI * r;
  const size = 2 * (r + thick);
  const accent = accentInk(c);
  return (
    <div style={{ position: "relative", width: size, opacity: a }}>
      <svg width={size} height={size}>
        <g transform={`translate(${r + thick} ${r + thick}) rotate(-90)`}>
          <circle r={r} fill="none" stroke={c.mode === "dark" ? "#454545" : "#D6D6D6"} strokeWidth={thick} strokeDasharray={`${circ * restK} ${circ}`} />
          <circle r={r} fill="none" stroke={accent} strokeWidth={thick + 2} strokeDasharray={`${circ * (share / 100) * k} ${circ}`} />
        </g>
      </svg>
      <div style={{ position: "absolute", left: 0, top: 0, width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: F.grotesk, fontWeight: 800, fontSize: r * 0.46, color: c.ink.head, letterSpacing: -1 }}>
        {pp.formatValue(share * k, { suffix: "%" }, share % 1 ? 1 : 0)}
      </div>
      {label ? (
        <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: c.R.stat.ring.max, letterSpacing: 2, color: c.ink.grey, textAlign: "center", marginTop: 16, width: size, opacity: appear(c, at + c.fps * 0.6, 0.4) }}>{label.toUpperCase()}</div>
      ) : null}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Chart frame: title, unit, legend, ILLUSTRATIVE tag, source.

type ChartScene = Of<"line"> | Of<"bars"> | Of<"share">;

const ChartHead: React.FC<{ scene: ChartScene; legend?: { name: string; color: string }[] }> = ({ scene, legend }) => {
  const c = useScene();
  const { L, R, sched } = c;
  const t0 = sched.start;
  const a = appear(c, t0, 0.5);
  const tf = pp.fit(scene.title, R.chart.title);
  return (
    <div style={{ ...box(L.head), opacity: a, transform: `translateY(${(1 - a) * 16}px)` }}>
      <div style={{ fontFamily: F.grotesk, fontWeight: 700, fontSize: tf.size, lineHeight: 1.1, color: c.ink.head, letterSpacing: -0.5, maxWidth: L.head.w - (scene.illustrative ? 260 : 0) }}>{scene.title}</div>
      <div style={{ display: "flex", gap: 28, alignItems: "center", marginTop: 14 }}>
        {scene.unit ? <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: L.type.sub - 2, letterSpacing: 3, color: c.ink.grey }}>{scene.unit.toUpperCase()}</div> : null}
        {legend?.map((l) => (
          <div key={l.name} style={{ display: "flex", alignItems: "center", gap: 10, fontFamily: F.grotesk, fontWeight: 600, fontSize: L.type.sub, color: c.ink.body }}>
            <div style={{ width: L.type.sub * 0.7, height: L.type.sub * 0.7, background: l.color }} />
            {l.name}
          </div>
        ))}
      </div>
      {scene.illustrative ? <Tag text="ILLUSTRATIVE" at={t0} dashed={false} color={c.ink.grey} style={{ position: "absolute", right: 0, top: 6 }} /> : null}
    </div>
  );
};

/** The plot area under the head: room for axis labels and the source line. */
const plotBox = (c: SceneCtx, opts: { left: number; bottom: number; top?: number }) => {
  const b = c.L.body;
  const top = opts.top ?? 60;
  return { x: b.x + opts.left, y: b.y + top, w: b.w - opts.left - 20, h: b.h - top - opts.bottom - 56 };
};

const ChartSource: React.FC<{ scene: ChartScene; at: number }> = ({ scene, at }) => {
  const c = useScene();
  return <SourceLine text={scene.source} at={at} style={{ position: "absolute", left: c.L.body.x, top: c.L.body.y + c.L.body.h - 40 }} width={c.L.body.w} />;
};

const shortLabel = (label: string) => {
  const m = /^(\d{4})-(\d{2})$/.exec(label);
  if (m) return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1]} '${m[1]!.slice(2)}`;
  const q = /^(\d{4})\s*Q([1-4])$/i.exec(label);
  if (q) return `Q${q[2]} '${q[1]!.slice(2)}`;
  return label;
};

const seriesTone = (i: number): pp.Tone => (["accent", "a", "b", "neutral"] as const)[i] ?? "neutral";

const rowsOf = (c: SceneCtx, data: pp.ChartData) => pp.resolveRows(data, data.table ? (c.loaded.tables[data.table.replace(/^asset:/, "")] ?? null) : null);

// ---------------------------------------------------------------------------
// Line chart

export const LineBlock: React.FC<{ scene: Of<"line"> }> = ({ scene }) => {
  const c = useScene();
  const { L, sched, fps } = c;
  const { rows } = rowsOf(c, scene.data);
  const series = scene.series ?? [{ name: "", tone: "accent" as const }];
  const axisW = L.size === "16:9" ? 130 : 118;
  const P = plotBox(c, { left: axisW, bottom: 56, top: 90 });
  if (rows.length < 2) return <ChartHead scene={scene} />;
  const xs = rows.map((r) => pp.xValue(r.label));
  const pos = xs.every((x) => x !== null) ? (xs as number[]) : rows.map((_, i) => i);
  const x0 = Math.min(...pos);
  const x1 = Math.max(...pos);
  const marks = scene.marks ?? [];
  const values = [...rows.flatMap((r) => r.values.filter((v): v is number => v !== null)), ...marks.map((m) => m.value).filter((v): v is number => v !== undefined)];
  const vmin = Math.min(...values);
  const vmax = Math.max(...values);
  const lo = scene.yMin ?? (vmin > 0 && vmin > vmax * 0.35 ? vmin * 0.8 : Math.min(0, vmin));
  const ticks = pp.niceTicks(lo, scene.yMax ?? vmax * 1.08, 4);
  const y0 = Math.min(lo, ticks[0]!);
  const y1 = Math.max(scene.yMax ?? vmax * 1.1, ticks[ticks.length - 1]!);
  const sx = (v: number) => ((v - x0) / Math.max(1e-9, x1 - x0)) * P.w;
  const sy = (v: number) => P.h - ((v - y0) / Math.max(1e-9, y1 - y0)) * P.h;
  const dec = decimalsOf(scene.format, values);
  const fmt = (v: number) => pp.formatValue(v, scene.format, dec);
  const axisA = appear(c, sched.beats.axis!, 0.6);
  const drawP = progress(c.frame, sched.beats.draw!, sched.beats.drawEnd!, inOut);
  // X labels at least ~120 px apart (the last one always shown, the one before it dropped if too close).
  const labelGap = L.size === "16:9" ? 150 : 130;
  const shownX = (() => {
    const keep: number[] = [];
    rows.forEach((_, i) => {
      const x = ((pos[i]! - Math.min(...pos)) / Math.max(1e-9, Math.max(...pos) - Math.min(...pos))) * P.w;
      const last = keep[keep.length - 1];
      if (last === undefined || x - last >= labelGap) keep.push(x);
    });
    return keep;
  })();
  const lastX = P.w;
  const showLabel = (i: number) => {
    const x = ((pos[i]! - Math.min(...pos)) / Math.max(1e-9, Math.max(...pos) - Math.min(...pos))) * P.w;
    if (i === rows.length - 1) return true;
    return shownX.includes(x) && lastX - x >= labelGap;
  };
  const pointOf = (label: string, si = 0, value?: number) => {
    const i = rows.findIndex((r) => r.label === label);
    if (i < 0) return null;
    const v = value ?? rows[i]!.values[si];
    return v === null || v === undefined ? null : { x: sx(pos[i]!), y: sy(v), v };
  };
  return (
    <>
      <ChartHead scene={scene} legend={series.length > 1 ? series.map((s, i) => ({ name: s.name, color: toneOf(c, s.tone, seriesTone(i)) })) : undefined} />
      <div style={box(P)}>
        <svg width={P.w} height={P.h} style={{ position: "absolute", overflow: "visible" }}>
          {ticks.map((t) => (
            <line key={t} x1={0} x2={P.w * axisA} y1={sy(t)} y2={sy(t)} stroke={c.ink.grid} strokeWidth={2} />
          ))}
          <line x1={0} x2={P.w * axisA} y1={P.h} y2={P.h} stroke={c.ink.rule} strokeWidth={3} />
          {series.map((s, si) => {
            const color = toneOf(c, s.tone, seriesTone(si));
            const pts = rows.map((r, i) => (r.values[si] === null || r.values[si] === undefined ? null : ([sx(pos[i]!), sy(r.values[si]!)] as [number, number]))).filter((p): p is [number, number] => p !== null);
            const head = partial(pts, drawP);
            const d = head.pts.map((p, i) => `${i ? "L" : "M"} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
            const areaD = s.area && head.pts.length > 1 ? `${d} L ${head.pts[head.pts.length - 1]![0]} ${P.h} L ${head.pts[0]![0]} ${P.h} Z` : null;
            return (
              <g key={si}>
                {areaD ? <path d={areaD} fill={color} opacity={0.16} /> : null}
                {drawP > 0 ? <path d={d} stroke={color} strokeWidth={L.size === "16:9" ? 6 : 7} fill="none" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? "14 10" : undefined} /> : null}
                {drawP > 0 && drawP < 1 ? <circle cx={head.at[0]} cy={head.at[1]} r={11} fill={color} /> : null}
              </g>
            );
          })}
          {marks.map((m, i) => {
            const p = pointOf(m.label, (m.series ?? 1) - 1, m.value);
            const a = appear(c, sched.beats[`mark:${i}`], 0.4);
            if (!p || a <= 0) return null;
            const color = accentInk(c);
            return (
              <g key={i} opacity={a}>
                <circle cx={p.x} cy={p.y} r={14 * (1.3 + 0.7 * a)} fill="none" stroke={color} strokeWidth={3} opacity={0.5} />
                <circle cx={p.x} cy={p.y} r={11 * a} fill={color} />
                <circle cx={p.x} cy={p.y} r={4} fill={c.ink.paper} />
              </g>
            );
          })}
          {scene.change ? <ChangeBracket scene={scene} pointOf={pointOf} w={P.w} /> : null}
        </svg>
        {ticks.map((t) => (
          <div key={t} style={{ position: "absolute", left: -18, top: sy(t), transform: "translate(-100%, -50%)", fontFamily: F.grotesk, fontWeight: 600, fontSize: L.type.axis - 4, color: c.ink.grey, opacity: axisA, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
            {fmt(t)}
          </div>
        ))}
        {rows.map((r, i) =>
          showLabel(i) ? (
            <div key={r.label} style={{ position: "absolute", left: sx(pos[i]!), top: P.h + 16, transform: `translateX(${i === rows.length - 1 ? "-80%" : i === 0 ? "-20%" : "-50%"})`, fontFamily: F.grotesk, fontWeight: 600, fontSize: L.type.axis - 4, color: c.ink.grey, opacity: axisA, whiteSpace: "nowrap" }}>
              {shortLabel(r.label)}
            </div>
          ) : null,
        )}
        {drawP > 0.02 && drawP < 1 && series.length === 1 ? <HeadValue rows={rows} pos={pos} sx={sx} sy={sy} p={drawP} fmt={fmt} /> : null}
        {marks.map((m, i) => {
          const p = pointOf(m.label, (m.series ?? 1) - 1, m.value);
          const beat = sched.beats[`mark:${i}`];
          const a = appear(c, beat, 0.45);
          if (!p || a <= 0) return null;
          const prev = marks.slice(0, i).map((q) => pointOf(q.label, (q.series ?? 1) - 1, q.value)).filter((q): q is NonNullable<typeof q> => q !== null);
          const crowded = prev.some((q) => Math.abs(q.x - p.x) < (L.size === "16:9" ? 420 : 280) && q.y <= p.y + 40);
          const above = p.y > 140 && !crowded;
          const alignRight = p.x > P.w * 0.7;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: p.x + (alignRight ? -24 : 24),
                top: above ? p.y - 22 : p.y + 26,
                transform: `translate(${alignRight ? "-100%" : "0"}, ${above ? "-100%" : "0"}) translateY(${(1 - a) * 12}px)`,
                opacity: a,
                textAlign: alignRight ? "right" : "left",
                whiteSpace: "nowrap",
              }}
            >
              <div style={{ fontFamily: F.grotesk, fontWeight: 800, fontSize: c.R.chart.mark.max, color: c.ink.head, lineHeight: 1, letterSpacing: -1, fontVariantNumeric: "tabular-nums" }}>{m.text ?? fmt(p.v)}</div>
              {m.sub ? <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: c.R.chart.markSub.max, letterSpacing: 2, color: c.ink.grey, marginTop: 8 }}>{m.sub.toUpperCase()}</div> : null}
            </div>
          );
        })}
      </div>
      <ChartSource scene={scene} at={sched.beats.axis!} />
    </>
  );
};

/** The first `p` of a polyline (by length), and where its head is. */
const partial = (pts: [number, number][], p: number) => {
  if (pts.length < 2) return { pts, at: pts[0] ?? [0, 0] };
  const seg = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i]![0], q[1] - pts[i]![1]));
  const total = seg.reduce((a, b) => a + b, 0);
  let left = total * Math.min(1, Math.max(0, p));
  const out: [number, number][] = [pts[0]!];
  for (let i = 0; i < seg.length; i++) {
    if (left >= seg[i]!) {
      out.push(pts[i + 1]!);
      left -= seg[i]!;
    } else {
      const k = seg[i]! ? left / seg[i]! : 0;
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const h: [number, number] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      out.push(h);
      return { pts: out, at: h };
    }
  }
  return { pts: out, at: out[out.length - 1]! };
};

/** The value at the line's travelling head, written beside it. */
const HeadValue: React.FC<{ rows: pp.ResolvedRow[]; pos: number[]; sx: (v: number) => number; sy: (v: number) => number; p: number; fmt: (v: number) => string }> = ({ rows, pos, sx, sy, p, fmt }) => {
  const c = useScene();
  const pts = rows.map((r, i) => [sx(pos[i]!), sy(r.values[0] ?? 0)] as [number, number]);
  const h = partial(pts, p).at;
  // Interpolate the value at the head from the x position.
  const xs = pts.map((q) => q[0]);
  let i = xs.findIndex((x) => x >= h[0]);
  if (i <= 0) i = 1;
  const a = pts[i - 1]!;
  const b = pts[i]!;
  const k = b[0] === a[0] ? 0 : (h[0] - a[0]) / (b[0] - a[0]);
  const v = (rows[i - 1]!.values[0] ?? 0) + ((rows[i]!.values[0] ?? 0) - (rows[i - 1]!.values[0] ?? 0)) * k;
  return (
    <div style={{ position: "absolute", left: h[0] + 20, top: h[1] - 20, transform: "translate(-50%, -100%)", fontFamily: F.grotesk, fontWeight: 700, fontSize: c.L.type.value, color: c.ink.head, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", background: c.mode === "dark" ? "rgba(36,36,36,0.85)" : "rgba(255,255,255,0.85)", padding: "2px 10px" }}>
      {fmt(v)}
    </div>
  );
};

const ChangeBracket: React.FC<{ scene: Of<"line">; pointOf: (label: string, si?: number, value?: number) => { x: number; y: number; v: number } | null; w: number }> = ({ scene, pointOf, w }) => {
  const c = useScene();
  const ch = scene.change!;
  const markFor = (label: string) => (scene.marks ?? []).find((m) => m.label === label);
  const a = pointOf(ch.from, 0, markFor(ch.from)?.value);
  const b = pointOf(ch.to, 0, markFor(ch.to)?.value);
  const beat = c.sched.beats.change;
  if (!a || !b || beat === undefined) return null;
  const p = progress(c.frame, beat, beat + c.fps * 0.8);
  const la = appear(c, beat + c.fps * 0.5, 0.4);
  const bx = Math.min(w - 10, b.x + 34);
  const color = c.ink.head;
  const left = bx > w - 220;
  return (
    <g>
      <DrawPath d={`M ${a.x} ${a.y} L ${bx} ${a.y}`} p={p} stroke={color} width={3} dash="10 8" opacity={0.7} />
      <DrawPath d={`M ${bx - 12} ${a.y} L ${bx} ${a.y} L ${bx} ${b.y} L ${bx - 12} ${b.y}`} p={Math.max(0, p * 1.6 - 0.6)} stroke={color} width={4} />
      <text x={left ? bx - 22 : bx + 18} y={a.y + (b.y - a.y) * 0.62 + 14} textAnchor={left ? "end" : "start"} fontFamily={F.grotesk} fontWeight={800} fontSize={c.R.chart.mark.max} fill={color} opacity={la} style={{ paintOrder: "stroke", stroke: c.ink.paper, strokeWidth: 10 }}>
        {ch.text}
      </text>
    </g>
  );
};

// ---------------------------------------------------------------------------
// Bars

export const BarsBlock: React.FC<{ scene: Of<"bars"> }> = ({ scene }) => {
  const c = useScene();
  const { L, sched, fps } = c;
  const r = rowsOf(c, scene.data);
  let rows = r.rows.map((row, i) => ({ ...row, beat: sched.rows[i] ?? sched.start }));
  if (scene.sort === "desc") rows = [...rows].sort((a, b) => (b.values[0] ?? 0) - (a.values[0] ?? 0));
  if (scene.sort === "asc") rows = [...rows].sort((a, b) => (a.values[0] ?? 0) - (b.values[0] ?? 0));
  const series = scene.series ?? [{ name: "", tone: undefined }];
  const paired = series.length > 1;
  const vertical = scene.orientation ? scene.orientation === "vertical" : rows.length <= 6 && rows.every((x) => pp.xValue(x.label) !== null);
  const values = rows.flatMap((x) => x.values.filter((v): v is number => v !== null));
  const dec = decimalsOf(scene.format, values);
  const fmt = (v: number) => pp.formatValue(v, scene.format, dec);
  const max = Math.max(0, ...values, scene.reference?.value ?? 0);
  const min = Math.min(0, ...values);
  const legend = paired ? series.map((s, i) => ({ name: s.name, color: toneOf(c, s.tone, i === 0 ? "a" : "b") })) : undefined;
  const colorOf = (row: (typeof rows)[number], si: number) => toneOf(c, row.tone ?? series[si]?.tone, paired ? (si === 0 ? "a" : "b") : "accent");
  const hatches = [...new Set(rows.flatMap((row) => series.map((_, si) => colorOf(row, si))))];
  const grow = (beat: number) => progress(c.frame, beat, beat + fps * 0.7);

  if (vertical) {
    const P = plotBox(c, { left: 0, bottom: 64, top: 110 });
    const slot = P.w / rows.length;
    const bw = slot * (paired ? 0.72 : 0.58);
    const sy = (v: number) => P.h - (v / (max * 1.1 || 1)) * P.h;
    return (
      <>
        <ChartHead scene={scene} legend={legend} />
        <div style={box(P)}>
          <svg width={P.w} height={P.h} style={{ position: "absolute", overflow: "visible" }}>
            {hatches.map((h) => (
              <HatchDefs key={h} color={h} />
            ))}
            <line x1={0} x2={P.w * appear(c, sched.start, 0.6)} y1={P.h} y2={P.h} stroke={c.ink.rule} strokeWidth={3} />
            {rows.map((row, i) =>
              series.map((_, si) => {
                const v = row.values[si];
                if (v === null || v === undefined) return null;
                const k = grow(row.beat + si * Math.round(fps * 0.15));
                if (k <= 0) return null;
                const w = paired ? bw / series.length : bw;
                const x = i * slot + (slot - bw) / 2 + si * w;
                const h = (v / (max * 1.1 || 1)) * P.h * k;
                const color = colorOf(row, si);
                return (
                  <rect key={`${i}-${si}`} x={x + 2} y={P.h - h} width={w - 4} height={h} fill={row.estimate ? `url(#${hatchId(color)})` : color} stroke={row.estimate ? color : "none"} strokeWidth={row.estimate ? 4 : 0} />
                );
              }),
            )}
            {scene.reference && sched.beats.reference !== undefined ? (
              <DrawPath d={`M -10 ${sy(scene.reference.value)} L ${P.w + 10} ${sy(scene.reference.value)}`} p={progress(c.frame, sched.beats.reference, sched.beats.reference + fps * 0.8)} stroke={c.ink.head} width={4} dash="14 10" />
            ) : null}
          </svg>
          {rows.map((row, i) => {
            const la = appear(c, row.beat, 0.35);
            const cx = i * slot + slot / 2;
            return (
              <React.Fragment key={row.label}>
                <div style={{ position: "absolute", left: cx, top: P.h + 14, width: slot - 8, transform: "translateX(-50%)", textAlign: "center", lineHeight: 1.1, fontFamily: F.grotesk, fontWeight: 700, fontSize: L.type.axis, color: c.ink.head, opacity: la }}>{shortLabel(row.label)}</div>
                {series.map((_, si) => {
                  const v = row.values[si];
                  if (v === null || v === undefined) return null;
                  const k = grow(row.beat + si * Math.round(fps * 0.15));
                  const w = paired ? bw / series.length : bw;
                  const x = i * slot + (slot - bw) / 2 + si * w + w / 2;
                  return (
                    <div key={si} style={{ position: "absolute", left: x, top: sy(v * k) - 10, transform: "translate(-50%, -100%)", fontFamily: F.grotesk, fontWeight: 700, fontSize: paired ? L.type.value - 6 : L.type.value, color: c.ink.head, opacity: appear(c, row.beat + fps * 0.15, 0.3), whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                      {row.note && si === 0 && k >= 1 ? row.note : fmt(v * k)}
                    </div>
                  );
                })}
                {row.estimate ? <Tag text="ESTIMATE" at={row.beat + fps * 0.5} style={{ position: "absolute", left: cx, top: sy((row.values[0] ?? 0) * 1) - 80, transform: "translateX(-50%)" }} /> : null}
              </React.Fragment>
            );
          })}
          {scene.reference && sched.beats.reference !== undefined ? (
            <div style={{ position: "absolute", right: 0, top: sy(scene.reference.value) - 12, transform: "translateY(-100%)", fontFamily: F.mono, fontWeight: 500, fontSize: L.type.sub - 4, letterSpacing: 2, color: c.ink.head, background: c.mode === "dark" ? "rgba(30,30,30,0.85)" : "rgba(255,255,255,0.85)", padding: "4px 10px", opacity: appear(c, sched.beats.reference + fps * 0.5, 0.4) }}>
              {scene.reference.label.toUpperCase()}
            </div>
          ) : null}
        </div>
        <ChartSource scene={scene} at={sched.start} />
      </>
    );
  }

  // Horizontal (and ranked) bars.
  const labelW = Math.min(c.R.chart.rowLabel.width, Math.max(...rows.map((x) => pp.textWidth(x.label, c.R.chart.rowLabel.font, L.type.axis + 2))) + 30);
  const P = plotBox(c, { left: 0, bottom: 20, top: 110 });
  const rowH = Math.min(L.size === "16:9" ? 92 : 120, P.h / Math.max(1, rows.length));
  const valueW = L.size === "16:9" ? 200 : 170;
  const plotW = P.w - labelW - valueW;
  const sx = (v: number) => labelW + ((v - min) / Math.max(1e-9, max - min)) * plotW;
  const zero = sx(0);
  const top0 = P.y + Math.max(0, (P.h - rowH * rows.length) / 2);
  return (
    <>
      <ChartHead scene={scene} legend={legend} />
      <div style={{ position: "absolute", left: P.x, top: top0, width: P.w, height: rowH * rows.length }}>
        <svg width={P.w} height={rowH * rows.length} style={{ position: "absolute", overflow: "visible" }}>
          {hatches.map((h) => (
            <HatchDefs key={h} color={h} />
          ))}
          <line x1={zero} x2={zero} y1={-8} y2={rowH * rows.length + 8} stroke={c.ink.rule} strokeWidth={3} opacity={appear(c, sched.start, 0.5)} />
          {rows.map((row, i) =>
            series.map((_, si) => {
              const v = row.values[si];
              if (v === null || v === undefined) return null;
              const k = grow(row.beat + si * Math.round(fps * 0.15));
              if (k <= 0) return null;
              const color = v < 0 && !row.tone ? toneOf(c, "neutral") : colorOf(row, si);
              const x1 = sx(Math.min(0, v * k));
              const x2 = sx(Math.max(0, v * k));
              const hh = (rowH * 0.56) / series.length;
              return (
                <rect key={`${i}-${si}`} x={x1} y={i * rowH + rowH * 0.22 + si * hh} width={Math.max(0, x2 - x1)} height={hh - 2} fill={row.estimate ? `url(#${hatchId(color)})` : color} stroke={row.estimate ? color : "none"} strokeWidth={row.estimate ? 3 : 0} />
              );
            }),
          )}
        </svg>
        {rows.map((row, i) => {
          const la = appear(c, row.beat, 0.35);
          const v = row.values[0] ?? 0;
          const k = grow(row.beat);
          const vx = v < 0 ? sx(v * k) - 14 : sx(v * k) + 14;
          return (
            <React.Fragment key={row.label}>
              <div style={{ position: "absolute", left: 0, top: i * rowH + rowH / 2, transform: "translateY(-50%)", width: labelW - 20, fontFamily: F.grotesk, fontWeight: 700, fontSize: L.type.axis + 2, color: c.ink.head, opacity: la, whiteSpace: "nowrap", overflow: "hidden" }}>{row.label}</div>
              <div style={{ position: "absolute", left: vx, top: i * rowH + rowH / 2, transform: `translate(${v < 0 ? "-100%" : "0"}, -50%)`, fontFamily: F.grotesk, fontWeight: 700, fontSize: L.type.value - 2, color: c.ink.body, opacity: appear(c, row.beat + fps * 0.2, 0.3), whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                {row.note && k >= 1 ? row.note : fmt(v * k)}
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <ChartSource scene={scene} at={sched.start} />
    </>
  );
};

// ---------------------------------------------------------------------------
// Shares: stacked bar, donut, pie.

export const ShareBlock: React.FC<{ scene: Of<"share"> }> = ({ scene }) => {
  const c = useScene();
  const { L, sched, fps } = c;
  const r = rowsOf(c, scene.data);
  const rows = r.rows.map((row, i) => ({ ...row, v: Math.max(0, row.values[0] ?? 0), beat: sched.rows[i] ?? sched.start }));
  const total = rows.reduce((s, x) => s + x.v, 0) || 1;
  const dec = decimalsOf(scene.format, rows.map((x) => x.v));
  const fmt = (v: number) => pp.formatValue(v, scene.format, dec);
  const tones: pp.Tone[] = ["accent", "neutral", "a", "b", "muted"];
  const colorOf = (row: (typeof rows)[number], i: number) => toneOf(c, row.tone, tones[i % tones.length]);
  const grow = (beat: number) => progress(c.frame, beat, beat + fps * 0.75);
  const shape = scene.shape ?? "stacked";
  const wide = L.size === "16:9";

  if (shape === "stacked" && L.size === "9:16") {
    // Tall frames: one tall column filling the stage, segments stacking up from its foot, each labelled beside its middle.
    const P = plotBox(c, { left: 0, bottom: 30, top: 70 });
    const colW = 330;
    const colX = P.x + 40;
    const colTop = P.y + 30;
    const colH = P.h - 30;
    const labelX = colX + colW + 50;
    let acc = 0;
    const segs = rows.map((row, i) => {
      const h = (row.v / total) * colH;
      const y0 = colTop + colH - (acc / total) * colH - h;
      acc += row.v;
      return { row, i, h, y0, color: colorOf(row, i), k: grow(row.beat), cy: y0 + h / 2 };
    });
    // Labels of thin neighbouring segments keep apart (segments stack upwards, so each label stays above the last).
    for (let j = 1; j < segs.length; j++) segs[j]!.cy = Math.min(segs[j]!.cy, segs[j - 1]!.cy - 170);
    return (
      <>
        <ChartHead scene={scene} />
        <svg width={L.width} height={L.height} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
          {segs.map((g) => (g.row.estimate ? <HatchDefs key={g.i} color={g.color} gap={18} width={5} /> : null))}
          <rect x={colX} y={colTop + colH * (1 - appear(c, sched.start, 0.6))} width={colW} height={colH * appear(c, sched.start, 0.6)} fill="none" stroke={c.ink.grid} strokeWidth={3} />
          {segs.map((g) =>
            g.k > 0 ? <rect key={g.i} x={colX} y={g.y0 + g.h * (1 - g.k)} width={colW} height={g.h * g.k} fill={g.row.estimate ? `url(#${hatchId(g.color)})` : g.color} stroke={g.row.estimate ? g.color : c.ink.paper} strokeWidth={g.row.estimate ? 5 : 4} /> : null,
          )}
          {segs.map((g) => {
            const la = appear(c, g.row.beat + fps * 0.35, 0.4);
            return la > 0 ? <polyline key={`l${g.i}`} points={`${colX + colW + 8},${g.y0 + g.h / 2} ${colX + colW + 8 + 20 * la},${g.y0 + g.h / 2} ${colX + colW + 8 + 34 * la},${g.cy}`} fill="none" stroke={c.ink.rule} strokeWidth={3} /> : null;
          })}
        </svg>
        {segs.map((g) => {
          const la = appear(c, g.row.beat + fps * 0.35, 0.4);
          if (la <= 0) return null;
          return (
            <div key={g.i} style={{ position: "absolute", left: labelX, top: g.cy, width: P.x + P.w - labelX, transform: `translateY(-50%) translateX(${(1 - la) * 16}px)`, opacity: la }}>
              <div style={{ fontFamily: F.grotesk, fontWeight: 800, fontSize: Math.round(c.R.chart.segment.max * 1.5), lineHeight: 1.02, color: g.row.estimate ? g.color : c.ink.head, letterSpacing: -1 }}>{g.row.note ?? fmt(g.row.v)}</div>
              <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: L.type.sub, letterSpacing: 2, color: c.ink.grey, marginTop: 8 }}>{g.row.label.toUpperCase()}</div>
              {g.row.estimate ? (
                <div style={{ display: "flex", marginTop: 12 }}>
                  <Tag text="ESTIMATE" at={g.row.beat + fps * 0.5} />
                </div>
              ) : null}
            </div>
          );
        })}
        {scene.total ? (
          <div style={{ position: "absolute", left: colX, width: colW, top: colTop - 16, transform: "translateY(-100%)", textAlign: "center", fontFamily: F.grotesk, fontWeight: 700, fontSize: L.type.value, color: c.ink.body, opacity: appear(c, (rows[rows.length - 1]?.beat ?? sched.start) + fps * 0.7, 0.4) }}>
            Total {scene.total}
          </div>
        ) : null}
        <ChartSource scene={scene} at={sched.start} />
      </>
    );
  }

  if (shape === "stacked") {
    const P = plotBox(c, { left: 0, bottom: 40, top: 80 });
    const barH = wide ? 130 : L.size === "1:1" ? 110 : 170;
    const top = P.y + (wide ? P.h * 0.3 : L.size === "1:1" ? P.h * 0.25 : P.h * 0.32);
    let acc = 0;
    return (
      <>
        <ChartHead scene={scene} />
        <div style={{ position: "absolute", left: P.x, top, width: P.w, height: barH }}>
          <svg width={P.w} height={barH} style={{ position: "absolute", overflow: "visible" }}>
            {rows.map((row, i) => (row.estimate ? <HatchDefs key={i} color={colorOf(row, i)} /> : null))}
            <rect x={0} y={0} width={P.w * appear(c, sched.start, 0.6)} height={barH} fill="none" stroke={c.ink.grid} strokeWidth={2} />
            {rows.map((row, i) => {
              const x0 = (acc / total) * P.w;
              acc += row.v;
              const k = grow(row.beat);
              const color = colorOf(row, i);
              return k > 0 ? <rect key={i} x={x0} y={0} width={(row.v / total) * P.w * k} height={barH} fill={row.estimate ? `url(#${hatchId(color)})` : color} stroke={row.estimate ? color : c.ink.paper} strokeWidth={row.estimate ? 4 : 3} /> : null;
            })}
          </svg>
          {(() => {
            let a2 = 0;
            return rows.map((row, i) => {
              const x0 = (a2 / total) * P.w;
              a2 += row.v;
              const la = appear(c, row.beat + fps * 0.35, 0.4);
              const color = colorOf(row, i);
              const right = x0 > P.w * 0.6;
              return (
                <div key={i} style={{ position: "absolute", left: right ? undefined : x0, right: right ? 0 : undefined, top: barH + 24 + (i % 2 === 1 && (row.v / total) * P.w < 300 ? 120 : 0), opacity: la, transform: `translateY(${(1 - la) * 10}px)`, whiteSpace: "nowrap", textAlign: right ? "right" : "left" }}>
                  <div style={{ fontFamily: F.grotesk, fontWeight: 800, fontSize: c.R.chart.segment.max, color: row.estimate ? color : c.ink.head, letterSpacing: -0.5 }}>{row.note ?? fmt(row.v)}</div>
                  <div style={{ display: "flex", gap: 14, alignItems: "center", justifyContent: right ? "flex-end" : "flex-start", marginTop: 4 }}>
                    <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: L.type.sub, letterSpacing: 2, color: c.ink.grey }}>{row.label.toUpperCase()}</div>
                    {row.estimate ? <Tag text="ESTIMATE" at={row.beat + fps * 0.5} /> : null}
                  </div>
                </div>
              );
            });
          })()}
          {scene.total ? (
            <div style={{ position: "absolute", right: 0, top: -16, transform: "translateY(-100%)", fontFamily: F.grotesk, fontWeight: 700, fontSize: L.type.value, color: c.ink.body, opacity: appear(c, (rows[rows.length - 1]?.beat ?? sched.start) + fps * 0.7, 0.4) }}>
              Total {scene.total}
            </div>
          ) : null}
        </div>
        <ChartSource scene={scene} at={sched.start} />
      </>
    );
  }

  // Donut or pie, legend beside (16:9) or below.
  const P = plotBox(c, { left: 0, bottom: 30, top: 50 });
  const r0 = wide ? Math.min(P.h * 0.42, 260) : Math.min(P.w * 0.32, P.h * 0.28);
  const cx = wide ? P.x + P.w * 0.3 : P.x + P.w / 2;
  const cy = wide ? P.y + P.h / 2 : P.y + r0 + 20;
  const thick = shape === "donut" ? r0 * 0.36 : r0;
  const rm = shape === "donut" ? r0 - thick / 2 : r0 / 2;
  let a0 = -Math.PI / 2;
  const legendX = wide ? P.x + P.w * 0.58 : P.x + 40;
  const legendY = wide ? cy - rows.length * 44 : cy + r0 + 60;
  return (
    <>
      <ChartHead scene={scene} />
      <svg width={L.width} height={L.height} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        {rows.map((row, i) => (row.estimate ? <HatchDefs key={i} color={colorOf(row, i)} /> : null))}
        {rows.map((row, i) => {
          const span = (row.v / total) * Math.PI * 2;
          const start = a0;
          a0 += span;
          const k = grow(row.beat);
          const end = start + span * k;
          if (k <= 0) return null;
          const large = end - start > Math.PI ? 1 : 0;
          const color = colorOf(row, i);
          const p = (ang: number, rad: number) => `${cx + rad * Math.cos(ang)} ${cy + rad * Math.sin(ang)}`;
          const d = `M ${p(start, rm)} A ${rm} ${rm} 0 ${large} 1 ${p(end, rm)}`;
          return <path key={i} d={d} fill="none" stroke={row.estimate ? `url(#${hatchId(color)})` : color} strokeWidth={thick} />;
        })}
      </svg>
      {scene.total && shape === "donut" ? (
        <div style={{ position: "absolute", left: cx - r0, width: r0 * 2, top: cy, transform: "translateY(-50%)", textAlign: "center", fontFamily: F.grotesk, fontWeight: 800, fontSize: r0 * 0.3, color: c.ink.head, opacity: appear(c, sched.start + fps * 0.6, 0.5) }}>
          {scene.total}
        </div>
      ) : null}
      <div style={{ position: "absolute", left: legendX, top: legendY }}>
        {rows.map((row, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 18, height: 88, opacity: appear(c, row.beat + fps * 0.3, 0.4) }}>
            <div style={{ width: 30, height: 30, background: colorOf(row, i) }} />
            <div style={{ fontFamily: F.grotesk, fontWeight: 800, fontSize: c.R.chart.segment.max, color: c.ink.head, minWidth: wide ? 200 : 180 }}>{row.note ?? fmt(row.v)}</div>
            <div style={{ fontFamily: F.mono, fontWeight: 500, fontSize: L.type.sub, letterSpacing: 2, color: c.ink.grey }}>{row.label.toUpperCase()}</div>
            {row.estimate ? <Tag text="ESTIMATE" at={row.beat + fps * 0.5} /> : null}
          </div>
        ))}
      </div>
      <ChartSource scene={scene} at={sched.start} />
    </>
  );
};
