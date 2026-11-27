import React, { useMemo } from "react";
import { random } from "remotion";
import type { NewsIconKey } from "./types";
import { useAssetSrc } from "../../shared/assets";
import { useTheme } from "./ui";

// Illustrations drawn in code. All take `t` (frame) for idle motion and
// `progress` (0-1) for their entrance.

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// A generic astronaut with a closed, mirrored visor: stands for a person when
// there is no photo of them. It shows no face. Optional flag patch on the arm.
export const Astronaut: React.FC<{ size: number; t: number; flag?: string; style?: React.CSSProperties; wave?: boolean }> = ({ size, t, flag, style, wave = true }) => {
  const th = useTheme();
  const src = useAssetSrc();
  const bob = Math.sin(t / 22) * 10;
  const tilt = Math.sin(t / 34) * 4;
  const armA = wave ? -18 + Math.sin(t / 7) * 14 : 0;
  const suit = "#f3f5f9";
  const line = "#aab4c4";
  const id = "astro";
  return (
    <svg width={size} height={size * 1.4} viewBox="0 0 400 560" style={{ overflow: "visible", ...style }}>
      <defs>
        <linearGradient id={`${id}-visor`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe08a" />
          <stop offset="0.45" stopColor="#d99a1e" />
          <stop offset="1" stopColor="#3a2508" />
        </linearGradient>
        <linearGradient id={`${id}-suit`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d6dce6" />
        </linearGradient>
        <clipPath id={`${id}-patch`}>
          <rect x="0" y="0" width="54" height="36" rx="4" />
        </clipPath>
      </defs>
      <g transform={`translate(0 ${bob}) rotate(${tilt} 200 280)`}>
        {/* backpack */}
        <rect x="88" y="168" width="224" height="238" rx="34" fill="#c3cbd8" stroke={line} strokeWidth="4" />
        {/* legs */}
        <path d="M168 390 L150 500" stroke={line} strokeWidth="70" strokeLinecap="round" />
        <path d="M232 390 L256 500" stroke={line} strokeWidth="70" strokeLinecap="round" />
        <path d="M168 390 L150 500" stroke={suit} strokeWidth="62" strokeLinecap="round" />
        <path d="M232 390 L256 500" stroke={suit} strokeWidth="62" strokeLinecap="round" />
        <rect x="112" y="492" width="78" height="44" rx="16" fill="#5d6779" />
        <rect x="220" y="492" width="78" height="44" rx="16" fill="#5d6779" />
        {/* left arm (viewer's left), hanging */}
        <path d="M122 236 L84 330 L96 390" fill="none" stroke={line} strokeWidth="62" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M122 236 L84 330 L96 390" fill="none" stroke={suit} strokeWidth="54" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="98" cy="398" r="30" fill="#e4e8ef" stroke={line} strokeWidth="4" />
        {/* torso */}
        <rect x="112" y="196" width="176" height="220" rx="62" fill={`url(#${id}-suit)`} stroke={line} strokeWidth="4" />
        <rect x="158" y="272" width="84" height="56" rx="12" fill="#dfe4ec" stroke={line} strokeWidth="3" />
        <circle cx="178" cy="292" r="7" fill={th.accent} />
        <circle cx="200" cy="292" r="7" fill={th.accent2} />
        <rect x="170" y="308" width="60" height="8" rx="4" fill="#9aa5b6" />
        {/* flag patch on the upper arm */}
        {flag ? (
          <g transform="translate(96 238) rotate(-8)">
            <image href={src(flag)} x="0" y="0" width="54" height="36" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id}-patch)`} />
            <rect x="0" y="0" width="54" height="36" rx="4" fill="none" stroke="#ffffff" strokeWidth="3" />
          </g>
        ) : null}
        {/* right arm, waving */}
        <g transform={`rotate(${armA} 280 236)`}>
          <path d="M278 236 L336 170 L352 104" fill="none" stroke={line} strokeWidth="62" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M278 236 L336 170 L352 104" fill="none" stroke={suit} strokeWidth="54" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="354" cy="96" r="30" fill="#e4e8ef" stroke={line} strokeWidth="4" />
        </g>
        {/* helmet */}
        <circle cx="200" cy="128" r="100" fill="#ffffff" stroke={line} strokeWidth="5" />
        <path d="M128 132 C128 78 272 78 272 132 C272 186 238 200 200 200 C162 200 128 186 128 132 Z" fill={`url(#${id}-visor)`} stroke="#5b4a2a" strokeWidth="4" />
        {/* visor reflections */}
        <path d="M146 112 C156 92 182 84 206 86" fill="none" stroke="#fff" strokeOpacity="0.75" strokeWidth="9" strokeLinecap="round" />
        <path d="M244 160 C236 176 222 184 206 186" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="6" strokeLinecap="round" />
        <circle cx="232" cy="104" r="7" fill="#fff" fillOpacity="0.6" />
      </g>
    </svg>
  );
};

// Deterministic starfield that twinkles and drifts.
export const Stars: React.FC<{ t: number; count?: number; seed?: string; opacity?: number }> = ({ t, count = 170, seed = "stars", opacity = 1 }) => {
  const stars = useMemo(
    () =>
      new Array(count).fill(0).map((_, i) => ({
        x: random(`${seed}x${i}`) * 1080,
        y: random(`${seed}y${i}`) * 1920,
        r: 0.8 + random(`${seed}r${i}`) * 2.2,
        p: random(`${seed}p${i}`) * Math.PI * 2,
        s: 0.3 + random(`${seed}s${i}`) * 0.7,
      })),
    [count, seed],
  );
  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0, opacity }}>
      {stars.map((s, i) => (
        <circle
          key={i}
          cx={(s.x - t * 0.25 * s.s + 1080) % 1080}
          cy={s.y}
          r={s.r}
          fill="#ffffff"
          opacity={0.25 + 0.6 * (0.5 + 0.5 * Math.sin(t / 18 + s.p))}
        />
      ))}
    </svg>
  );
};

// The curve of the Earth at the bottom of the frame, with a lit atmosphere.
export const Earth: React.FC<{ t: number; top?: number }> = ({ t, top = 1250 }) => {
  const r = 1500;
  const cy = top + r;
  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0 }}>
      <defs>
        <radialGradient id="earth-fill" cx="0.5" cy="0" r="0.6">
          <stop offset="0" stopColor="#3f8ee0" />
          <stop offset="0.35" stopColor="#1a4f97" />
          <stop offset="1" stopColor="#06162e" />
        </radialGradient>
        <radialGradient id="earth-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.94" stopColor="#7fd1ff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#7fd1ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={540} cy={cy} r={r + 60} fill="url(#earth-glow)" />
      <circle cx={540} cy={cy} r={r} fill="url(#earth-fill)" />
      {[0, 1, 2, 3, 4].map((i) => (
        <ellipse
          key={i}
          cx={((i * 260 + t * 0.6) % 1500) - 200}
          cy={top + 60 + i * 34}
          rx={180 + i * 30}
          ry={14}
          fill="#ffffff"
          opacity={0.12}
        />
      ))}
    </svg>
  );
};

// A tilted orbit with a craft moving along it.
export const Orbit: React.FC<{ t: number; progress: number; cx?: number; cy?: number; rx?: number; ry?: number; color?: string }> = ({
  t,
  progress,
  cx = 540,
  cy = 820,
  rx = 470,
  ry = 150,
  color,
}) => {
  const th = useTheme();
  const c = color ?? th.accent;
  const a = t / 40;
  const px = Math.cos(a) * rx;
  const py = Math.sin(a) * ry;
  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0 }}>
      <g transform={`rotate(-16 ${cx} ${cy})`}>
        <ellipse
          cx={cx}
          cy={cy}
          rx={rx}
          ry={ry}
          fill="none"
          stroke={c}
          strokeOpacity={0.55}
          strokeWidth={3}
          strokeDasharray="10 14"
          pathLength={1000}
          strokeDashoffset={1000 * (1 - clamp01(progress))}
        />
        <circle cx={cx + px} cy={cy + py} r={10} fill={c} opacity={clamp01(progress * 2 - 1)} />
        <circle cx={cx + px} cy={cy + py} r={22} fill={c} opacity={0.25 * clamp01(progress * 2 - 1)} />
      </g>
    </svg>
  );
};

// Line icons on a 100x100 grid, drawn on as progress goes 0 -> 1.
const ICONS: Record<NewsIconKey, string[]> = {
  algae: [
    "M30 30 A14 14 0 1 1 29.9 30",
    "M66 24 A12 12 0 1 1 65.9 24",
    "M54 62 A16 16 0 1 1 53.9 62",
    "M24 70 A9 9 0 1 1 23.9 70",
    "M30 42 L30 46",
    "M66 34 L66 38",
    "M54 76 L54 80",
  ],
  seed: [
    "M50 88 C26 88 20 62 32 46 C42 32 58 32 68 46 C80 62 74 88 50 88 Z",
    "M50 46 C50 34 52 22 60 12",
    "M60 12 C70 10 80 16 82 26 C72 30 62 24 60 12",
    "M42 62 C46 58 54 58 58 62",
  ],
  dish: ["M10 52 L90 52 C88 74 70 86 50 86 C30 86 12 74 10 52 Z", "M36 40 C30 32 42 26 36 16", "M52 40 C46 32 58 26 52 16", "M68 40 C62 32 74 26 68 16"],
  rocket: ["M50 8 C66 22 70 44 66 66 L34 66 C30 44 34 22 50 8 Z", "M34 54 L20 70 L34 70", "M66 54 L80 70 L66 70", "M42 74 L50 92 L58 74", "M50 30 A6 6 0 1 1 49.9 30"],
  orbit: ["M50 36 A14 14 0 1 1 49.9 36", "M8 58 C8 40 92 30 92 46 C92 62 8 72 8 58 Z"],
  helmet: ["M50 12 A38 38 0 1 1 49.9 12", "M24 46 C24 32 76 32 76 46 C76 62 66 68 50 68 C34 68 24 62 24 46 Z"],
  calendar: ["M14 22 L86 22 L86 88 L14 88 Z", "M14 40 L86 40", "M32 12 L32 30", "M68 12 L68 30", "M30 56 L40 56", "M50 56 L60 56", "M30 72 L40 72"],
  clock: ["M50 10 A40 40 0 1 1 49.9 10", "M50 26 L50 50 L66 60"],
  flag: ["M20 90 L20 10", "M20 14 C40 4 56 24 80 14 L80 50 C56 60 40 40 20 50"],
  chart: ["M10 88 L90 88", "M10 88 L10 10", "M18 70 L38 50 L54 60 L86 22", "M72 22 L86 22 L86 36"],
  building: ["M18 90 L18 20 L56 10 L56 90", "M56 40 L84 40 L84 90", "M10 90 L92 90", "M28 32 L44 32", "M28 48 L44 48", "M28 64 L44 64"],
  person: ["M50 14 A16 16 0 1 1 49.9 14", "M18 90 C18 62 34 52 50 52 C66 52 82 62 82 90"],
  quote: ["M18 56 C18 36 28 26 42 22", "M18 56 A12 12 0 1 0 30 44", "M58 56 C58 36 68 26 82 22", "M58 56 A12 12 0 1 0 70 44"],
  comment: [
    "M14 18 L86 18 C90 18 92 20 92 24 L92 64 C92 68 90 70 86 70 L42 70 L24 86 L26 70 L14 70 C10 70 8 68 8 64 L8 24 C8 20 10 18 14 18 Z",
  ],
};

export const LineIcon: React.FC<{ kind: NewsIconKey; size: number; color: string; progress: number; strokeWidth?: number }> = ({
  kind,
  size,
  color,
  progress,
  strokeWidth = 6,
}) => {
  const paths = ICONS[kind];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={{ overflow: "visible" }}>
      {paths.map((d, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={1 - clamp01(progress * (1 + paths.length * 0.2) - i * 0.2)}
        />
      ))}
    </svg>
  );
};

// A small line chart that draws on (for share prices etc).
export const Sparkline: React.FC<{ points: number[]; width: number; height: number; progress: number; color: string }> = ({ points, width, height, progress, color }) => {
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((v, i) => [(i / Math.max(1, points.length - 1)) * width, height - ((v - min) / span) * height * 0.9 - height * 0.05]);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const p = clamp01(progress);
  const last = xy[Math.min(xy.length - 1, Math.floor(p * (xy.length - 1)))];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ overflow: "visible" }}>
      <path d={`${d} L${width} ${height} L0 ${height} Z`} fill={color} opacity={0.12 * p} />
      <path d={d} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - p} />
      <circle cx={last[0]} cy={last[1]} r={10} fill={color} opacity={p > 0.02 ? 1 : 0} />
    </svg>
  );
};

// A grid of dots that light up in order: one dot per unit of a big count.
export const DotGrid: React.FC<{ count: number; cols: number; size: number; gap: number; progress: number; color: string }> = ({ count, cols, size, gap, progress, color }) => {
  const rows = Math.ceil(count / cols);
  const lit = Math.round(clamp01(progress) * count);
  return (
    <svg width={cols * (size + gap)} height={rows * (size + gap)}>
      {new Array(count).fill(0).map((_, i) => (
        <circle
          key={i}
          cx={(i % cols) * (size + gap) + size / 2}
          cy={Math.floor(i / cols) * (size + gap) + size / 2}
          r={size / 2}
          fill={i < lit ? color : "rgba(255,255,255,0.12)"}
        />
      ))}
    </svg>
  );
};

// Circuit-board backdrop: a faint grid, traces with 45-degree bends ending in
// pads, and pulses of the accent colour running along them. For tech and
// business stories in place of the starfield.
type Trace = { d: string; end: [number, number]; speed: number; phase: number; w: number };
export const Circuit: React.FC<{ t: number; seed?: string; opacity?: number }> = ({ t, seed = "circuit", opacity = 1 }) => {
  const th = useTheme();
  const traces = useMemo(() => {
    const out: Trace[] = [];
    const n = 22;
    for (let i = 0; i < n; i++) {
      const r = (k: string) => random(`${seed}${k}${i}`);
      const fromLeft = i % 2 === 0;
      const dir = fromLeft ? 1 : -1;
      let x = fromLeft ? -20 : 1100;
      let y = 120 + ((i + r("j")) / n) * 1700;
      const pts: [number, number][] = [[x, y]];
      const segs = 2 + Math.floor(r("s") * 3);
      for (let k = 0; k < segs; k++) {
        x += dir * (80 + r(`h${k}`) * 260);
        pts.push([x, y]);
        if (k < segs - 1) {
          const dy = (r(`v${k}`) < 0.5 ? -1 : 1) * (40 + r(`d${k}`) * 120);
          x += dir * Math.abs(dy);
          y += dy;
          pts.push([x, y]);
        }
      }
      out.push({
        d: pts.map(([px, py], k) => `${k ? "L" : "M"}${px.toFixed(0)} ${py.toFixed(0)}`).join(" "),
        end: pts[pts.length - 1],
        speed: 0.004 + r("v") * 0.006,
        phase: r("p"),
        w: r("w") < 0.3 ? 4 : 2.5,
      });
    }
    return out;
  }, [seed]);
  const gid = `${seed}-glow`;
  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{ position: "absolute", inset: 0, opacity }}>
      <defs>
        <pattern id={`${seed}-grid`} width="54" height="54" patternUnits="userSpaceOnUse">
          <path d="M54 0 L0 0 L0 54" fill="none" stroke="#ffffff" strokeOpacity="0.045" strokeWidth="1.5" />
        </pattern>
        <radialGradient id={gid} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={th.accent} stopOpacity="0.22" />
          <stop offset="1" stopColor={th.accent} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1080" height="1920" fill={`url(#${seed}-grid)`} />
      <circle cx={900 + Math.sin(t / 60) * 30} cy={520} r={620} fill={`url(#${gid})`} />
      <circle cx={160} cy={1450 + Math.cos(t / 70) * 30} r={560} fill={`url(#${gid})`} />
      {traces.map((tr, i) => {
        const head = (tr.phase + t * tr.speed) % 1;
        return (
          <g key={i}>
            <path d={tr.d} fill="none" stroke={th.accent} strokeOpacity={0.16} strokeWidth={tr.w} strokeLinejoin="round" />
            <path
              d={tr.d}
              fill="none"
              stroke={th.accent}
              strokeOpacity={0.85}
              strokeWidth={tr.w + 1}
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray="0.08 0.92"
              strokeDashoffset={-head}
            />
            <circle cx={tr.end[0]} cy={tr.end[1]} r={tr.w * 2.6} fill={th.bg} stroke={th.accent} strokeOpacity={0.45} strokeWidth={2.5} />
          </g>
        );
      })}
    </svg>
  );
};

// The theme's drawn backdrop (starfield by default).
export const Backdrop: React.FC<{ t: number; seed?: string; opacity?: number; count?: number }> = ({ t, seed, opacity, count }) => {
  const th = useTheme();
  return th.backdrop === "circuit" ? <Circuit t={t} seed={seed} opacity={opacity} /> : <Stars t={t} seed={seed} opacity={opacity} count={count} />;
};
