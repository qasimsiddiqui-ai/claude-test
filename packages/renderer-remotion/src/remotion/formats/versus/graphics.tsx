import React from "react";
import { BODY } from "../../shared/fonts";
import type { IconKey, MotifKey, Side } from "./types";

// Original abstract illustrations, drawn in SVG. No game art.

type MotifProps = { side: Side; progress: number; t: number; size: number; style?: React.CSSProperties };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const SunMesa: React.FC<MotifProps> = ({ side, progress, t, size, style }) => {
  const { primary, secondary, deep } = side.colors;
  const rise = (1 - progress) * 120;
  const id = `sunmask-${side.tag}`;
  return (
    <svg width={size} height={size} viewBox="0 0 400 400" style={style}>
      <defs>
        <mask id={id}>
          <rect width="400" height="400" fill="white" />
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={i} x="0" y={190 + i * 22 - ((t * 0.4) % 22)} width="400" height={4 + i * 2.2} fill="black" />
          ))}
        </mask>
      </defs>
      <circle cx="200" cy={200 + rise} r="120" fill={secondary} mask={`url(#${id})`} opacity={0.95} />
      <path
        d={`M0 ${300 + rise * 0.5} L70 ${300 + rise * 0.5} L90 ${255 + rise * 0.5} L150 ${255 + rise * 0.5} L170 ${300 + rise * 0.5} L400 ${300 + rise * 0.5} L400 400 L0 400 Z`}
        fill={primary}
      />
      <path
        d={`M120 ${330 + rise * 0.3} L230 ${330 + rise * 0.3} L250 ${285 + rise * 0.3} L330 ${285 + rise * 0.3} L350 ${330 + rise * 0.3} L400 ${330 + rise * 0.3} L400 400 L0 400 L0 ${345 + rise * 0.3} Z`}
        fill={deep}
      />
    </svg>
  );
};

const MoonPines: React.FC<MotifProps> = ({ side, progress, t, size, style }) => {
  const { primary, secondary, deep } = side.colors;
  const rise = (1 - progress) * 120;
  const id = `moonmask-${side.tag}`;
  const pines = (y: number, h: number, count: number, offset: number) => {
    let d = `M0 400 L0 ${y}`;
    const w = 400 / count;
    for (let i = 0; i < count; i++) {
      const x = i * w + offset;
      const hh = h * (0.75 + 0.25 * Math.abs(Math.sin(i * 2.3 + offset)));
      d += ` L${x + w * 0.5} ${y - hh} L${x + w} ${y}`;
    }
    return d + " L400 400 Z";
  };
  return (
    <svg width={size} height={size} viewBox="0 0 400 400" style={style}>
      <defs>
        <mask id={id}>
          <rect width="400" height="400" fill="white" />
          <circle cx="245" cy={135 + rise} r="78" fill="black" />
        </mask>
      </defs>
      {[
        [60, 70],
        [330, 60],
        [300, 150],
        [90, 170],
        [360, 220],
        [40, 240],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={3 + (i % 2)} fill={secondary} opacity={0.4 + 0.5 * Math.abs(Math.sin(t / 14 + i))} />
      ))}
      <circle cx="200" cy={160 + rise} r="95" fill={secondary} mask={`url(#${id})`} />
      <path d={pines(330 + rise * 0.5, 110, 7, 0)} fill={primary} opacity={0.85} />
      <path d={pines(370 + rise * 0.3, 90, 9, -20)} fill={deep} />
    </svg>
  );
};

const Waves: React.FC<MotifProps> = ({ side, progress, t, size, style }) => {
  const { primary, secondary } = side.colors;
  return (
    <svg width={size} height={size} viewBox="0 0 400 400" style={style}>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        let d = "";
        for (let x = 0; x <= 400; x += 10) {
          const y = 110 + i * 40 + Math.sin(x / 40 + t / 12 + i) * 16;
          d += `${x === 0 ? "M" : "L"}${x} ${y}`;
        }
        return (
          <path
            key={i}
            d={d}
            stroke={i % 2 ? primary : secondary}
            strokeWidth={10}
            fill="none"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={1 - clamp01(progress * 1.6 - i * 0.12)}
          />
        );
      })}
    </svg>
  );
};

const Grid: React.FC<MotifProps> = ({ side, progress, t, size, style }) => {
  const { primary, secondary } = side.colors;
  const cells = [];
  for (let r = 0; r < 5; r++)
    for (let c = 0; c < 5; c++) {
      const k = r * 5 + c;
      const on = clamp01(progress * 2.2 - k * 0.05);
      cells.push(
        <rect
          key={k}
          x={30 + c * 70}
          y={30 + r * 70}
          width={56}
          height={56}
          rx={8}
          fill={(r + c + Math.floor(t / 20)) % 3 === 0 ? secondary : primary}
          opacity={on * 0.9}
        />,
      );
    }
  return (
    <svg width={size} height={size} viewBox="0 0 400 400" style={style}>
      {cells}
    </svg>
  );
};

export const Motif: React.FC<MotifProps & { kind: MotifKey }> = ({ kind, ...p }) => {
  switch (kind) {
    case "sunMesa":
      return <SunMesa {...p} />;
    case "moonPines":
      return <MoonPines {...p} />;
    case "waves":
      return <Waves {...p} />;
    case "grid":
      return <Grid {...p} />;
  }
};

// Line icons, drawn on with stroke-dashoffset as `progress` goes 0 -> 1.
const ICON_PATHS: Record<IconKey, string[]> = {
  book: [
    "M50 28 C40 20 22 20 12 24 L12 78 C22 74 40 74 50 82",
    "M50 28 C60 20 78 20 88 24 L88 78 C78 74 60 74 50 82",
    "M50 28 L50 82",
  ],
  compass: ["M50 10 A40 40 0 1 1 49.9 10", "M50 22 L60 50 L50 78 L40 50 Z", "M40 50 L60 50"],
  swords: [
    "M18 14 L70 66",
    "M62 74 L78 58",
    "M74 70 L86 82",
    "M82 14 L30 66",
    "M38 74 L22 58",
    "M26 70 L14 82",
  ],
  scroll: [
    "M26 18 L78 18 C86 18 86 32 78 32 L70 32",
    "M30 18 C22 18 22 32 30 32 L30 76 C30 86 44 86 44 76 L44 70 L82 70 L82 76 C82 86 70 86 44 86",
    "M42 40 L66 40",
    "M42 52 L62 52",
  ],
  crown: ["M14 74 L18 30 L36 50 L50 20 L64 50 L82 30 L86 74 Z", "M14 84 L86 84"],
  bolt: ["M58 8 L22 56 L48 56 L40 92 L78 40 L52 40 Z"],
  ruler: ["M10 64 L64 10 L90 36 L36 90 Z", "M28 46 L36 54", "M38 36 L44 42", "M48 26 L56 34", "M58 16 L64 22"],
  eye: ["M8 50 C26 20 74 20 92 50 C74 80 26 80 8 50 Z", "M50 36 A14 14 0 1 1 49.9 36"],
  star: ["M50 8 L61 38 L93 38 L67 58 L77 90 L50 70 L23 90 L33 58 L7 38 L39 38 Z"],
};

export const Icon: React.FC<{ kind: IconKey; progress: number; size: number; color: string; strokeWidth?: number; style?: React.CSSProperties }> = ({
  kind,
  progress,
  size,
  color,
  strokeWidth = 6,
  style,
}) => {
  const paths = ICON_PATHS[kind];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" style={style}>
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
          strokeDashoffset={1 - clamp01(progress * (1 + paths.length * 0.25) - i * 0.25)}
        />
      ))}
    </svg>
  );
};

export const CommentBubble: React.FC<{ size: number; color: string; fill: string; progress: number }> = ({ size, color, fill, progress }) => (
  <svg width={size} height={size} viewBox="0 0 100 100">
    <path
      d="M14 18 L86 18 C90 18 92 20 92 24 L92 64 C92 68 90 70 86 70 L42 70 L24 86 L26 70 L14 70 C10 70 8 68 8 64 L8 24 C8 20 10 18 14 18 Z"
      fill={fill}
      stroke={color}
      strokeWidth={5}
      strokeLinejoin="round"
      pathLength={1}
      strokeDasharray={1}
      strokeDashoffset={1 - clamp01(progress)}
    />
    <text x="50" y="57" textAnchor="middle" fontSize="40" fontWeight={900} fill={color} opacity={clamp01(progress * 2 - 1)} fontFamily={BODY}>
      ?
    </text>
  </svg>
);
