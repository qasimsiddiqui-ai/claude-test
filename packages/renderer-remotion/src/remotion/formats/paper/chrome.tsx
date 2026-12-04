// What sits around the blocks: the paper (bands, circle and wedge that drift
// and morph between scenes), the 2D camera layer, the arc swoosh, the
// word-synced captions, the handle and the closing fade.

import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { paperStyle as pp } from "@studio/formats";
import type { CaptionPage } from "@studio/video-spec";
import { captionAt } from "@studio/video-spec";
import { F, inOut, lerp, outQuart, progress, clamp01 } from "./kit";

// ---------------------------------------------------------------------------
// The paper

type Arrangement = { bandY: number; bandH: number; lowY: number; circleX: number; circleY: number; circleR: number; wedge: number };

/** Four arrangements; consecutive scenes use different ones and the paper morphs between them. */
const ARRANGEMENTS: Arrangement[] = [
  { bandY: 0.34, bandH: 0.22, lowY: 0.72, circleX: -0.15, circleY: 0.92, circleR: 0.62, wedge: 0.18 },
  { bandY: 0.46, bandH: 0.18, lowY: 0.78, circleX: 1.1, circleY: 0.08, circleR: 0.5, wedge: -0.12 },
  { bandY: 0.26, bandH: 0.3, lowY: 0.66, circleX: 1.05, circleY: 0.95, circleR: 0.7, wedge: 0.25 },
  { bandY: 0.52, bandH: 0.14, lowY: 0.82, circleX: -0.2, circleY: 0.12, circleR: 0.55, wedge: -0.2 },
];
const mixArr = (a: Arrangement, b: Arrangement, k: number): Arrangement =>
  Object.fromEntries(Object.keys(a).map((key) => [key, lerp(a[key as keyof Arrangement], b[key as keyof Arrangement], k)])) as Arrangement;

let grainUrl: string | null = null;
const grain = () => {
  if (grainUrl || typeof document === "undefined") return grainUrl;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(256, 256);
  let s = 987654321;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const v = s >>> 24;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  grainUrl = c.toDataURL();
  return grainUrl;
};

export const PaperBackground: React.FC<{ schedule: pp.PaperSchedule; frame: number; L: pp.PaperLayout }> = ({ schedule, frame, L }) => {
  const scene = pp.sceneAt(schedule, frame);
  const prev = scene ? schedule.scenes[scene.index - 1] : undefined;
  const mode = scene?.mode ?? "dark";
  const target = ARRANGEMENTS[(scene?.layout ?? 0) % ARRANGEMENTS.length]!;
  // The paper re-arranges over the first second of a scene on the same paper.
  const k = scene && prev && prev.mode === mode ? progress(frame, scene.start, scene.start + schedule.fps * 1.1) : 1;
  const A = prev && prev.mode === mode ? mixArr(ARRANGEMENTS[prev.layout % ARRANGEMENTS.length]!, target, k) : target;
  const { width: W, height: H } = L;
  const t = frame / schedule.fps;
  const drift = t * 3.2;
  const dark = mode === "dark";
  const grainSrc = useMemo(grain, []);
  const unit = Math.max(W, H);
  const cx = A.circleX * W + Math.sin(t * 0.1) * 12;
  const cy = A.circleY * H - drift * 0.6;
  const r = A.circleR * unit * (L.size === "16:9" ? 0.62 : 1);
  return (
    <AbsoluteFill style={{ backgroundColor: dark ? pp.PALETTE.paper : pp.PALETTE.light, overflow: "hidden" }}>
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        <rect x={-40} y={A.bandY * H - drift * 0.5} width={W + 80} height={A.bandH * H} fill={dark ? "rgba(255,255,255,0.035)" : "rgba(255,255,255,0.8)"} />
        <rect x={-40} y={A.lowY * H + drift * 0.3} width={W + 80} height={H} fill={dark ? "rgba(0,0,0,0.16)" : "rgba(0,0,0,0.035)"} />
        <circle cx={cx} cy={cy} r={r} fill={dark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.028)"} />
        <polygon points={`${W * (0.55 + A.wedge) + drift},0 ${W + 40},0 ${W + 40},${H * 0.42}`} fill={dark ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.6)"} />
      </svg>
      {grainSrc ? <AbsoluteFill style={{ backgroundImage: `url(${grainSrc})`, opacity: dark ? 0.022 : 0.016, mixBlendMode: dark ? "screen" : "multiply" }} /> : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// The 2D camera: zoom about the stage's centre, focus shifted towards a point.

export const cameraTransform = (pose: pp.Pose, L: pp.PaperLayout, origin?: { x: number; y: number }) => {
  const O = origin ?? { x: L.stage.x + L.stage.w / 2, y: L.stage.y + L.stage.h / 2 };
  // The focus is relative to the origin: (0.5, 0.5) is the origin itself.
  const fx = O.x + (pose.x - 0.5) * L.width;
  const fy = O.y + (pose.y - 0.5) * L.height;
  // Bring the focus point 60% of the way towards the origin, at the pose's zoom, but never further than
  // the zoom has room for (plus a little), so a gentle rack re-frames without sliding the title off-frame.
  const roomX = Math.max(0, pose.zoom - 1) * (L.width / 2) + 24;
  const roomY = Math.max(0, pose.zoom - 1) * (L.height / 2) + 24;
  const tx = Math.max(-roomX, Math.min(roomX, (O.x - fx) * 0.6 * pose.zoom));
  const ty = Math.max(-roomY, Math.min(roomY, (O.y - fy) * 0.6 * pose.zoom));
  return { transform: `translate(${tx}px, ${ty}px) scale(${pose.zoom})`, transformOrigin: `${O.x}px ${O.y}px` };
};

export const CameraLayer: React.FC<{ pose: pp.Pose; L: pp.PaperLayout; children: React.ReactNode; origin?: { x: number; y: number } }> = ({ pose, L, children, origin }) => (
  <AbsoluteFill style={cameraTransform(pose, L, origin)}>{children}</AbsoluteFill>
);

// ---------------------------------------------------------------------------
// The swoosh: a short gradient arc that draws on and flies off.

export const Swoosh: React.FC<{ frame: number; fps: number; at: number; L: pp.PaperLayout; colorA: string; colorB: string; flip?: boolean }> = ({ frame, fps, at, L, colorA, colorB, flip }) => {
  const t = (frame - at) / fps;
  if (t < 0 || t > 1.6) return null;
  const draw = outQuart(t / 0.55);
  const tail = inOut((t - 0.25) / 0.7);
  const fade = 1 - inOut((t - 0.8) / 0.6);
  const w = L.size === "16:9" ? 720 : L.size === "1:1" ? 560 : 640;
  const h = w * 0.22;
  const x = L.size === "16:9" ? L.width * 0.62 : L.width / 2 + 60;
  const y = L.size === "9:16" ? L.stage.y - 10 : L.stage.y + 10;
  const d = flip ? `M ${w} ${h} Q ${w * 0.5} ${-h * 0.7} 0 ${h * 0.6}` : `M 0 ${h} Q ${w * 0.5} ${-h * 0.7} ${w} ${h * 0.6}`;
  const id = `sw${at}`;
  return (
    <svg width={w + 40} height={h + 40} style={{ position: "absolute", left: x - w / 2 - 20, top: y - h / 2 - 20, opacity: fade, overflow: "visible" }}>
      <defs>
        <linearGradient id={id} x1={flip ? 1 : 0} x2={flip ? 0 : 1} y1={0} y2={0}>
          <stop offset="0" stopColor={colorA} />
          <stop offset="1" stopColor={colorB} />
        </linearGradient>
      </defs>
      <g transform="translate(20,20)">
        <path d={d} pathLength={1} fill="none" stroke={`url(#${id})`} strokeWidth={L.size === "9:16" ? 11 : 9} strokeLinecap="round" strokeDasharray={`${Math.max(0, draw - tail * 0.85)} 2`} strokeDashoffset={-tail * 0.85} />
      </g>
    </svg>
  );
};

// ---------------------------------------------------------------------------
// Captions: word-synced pages (captionPages / captionAt), the spoken word lit.

export const Captions: React.FC<{ pages: CaptionPage[]; frame: number; fps: number; L: pp.PaperLayout; mode: pp.PaperMode; accent: string; hidden?: boolean }> = ({ pages, frame, fps, L, mode, accent, hidden }) => {
  if (hidden) return null;
  const now = captionAt(pages, frame);
  if (!now) return null;
  const { page, current } = now;
  const age = (frame - page.startFrame) / fps;
  const a = clamp01((age + 0.02) / 0.12);
  const dark = mode === "dark";
  const size = L.captions.size;
  const lh = size * 1.2;
  const rows = page.rows.length ? page.rows : [page.words];
  let k = 0;
  return (
    <div style={{ position: "absolute", left: (L.width - L.captions.maxWidth) / 2, width: L.captions.maxWidth, top: L.captions.y - (rows.length * lh) / 2, opacity: a, transform: `translateY(${(1 - a) * 8}px)` }}>
      <div
        style={{
          position: "absolute",
          inset: `-${size * 0.5}px -${size * 0.4}px`,
          background: dark ? "radial-gradient(closest-side, rgba(24,24,24,0.72), rgba(24,24,24,0.45) 70%, rgba(24,24,24,0))" : "radial-gradient(closest-side, rgba(250,250,250,0.85), rgba(250,250,250,0.55) 70%, rgba(250,250,250,0))",
        }}
      />
      {rows.map((row, r) => (
        <div key={r} style={{ position: "relative", textAlign: "center", fontFamily: F.grotesk, fontWeight: 700, fontSize: size, lineHeight: `${lh}px`, letterSpacing: -0.3, whiteSpace: "nowrap" }}>
          {row.map((w, i) => {
            const idx = k++;
            const spoken = idx <= current;
            const base = dark ? "255,255,255" : "28,28,28";
            const color = w.key ? accent : spoken ? `rgb(${base})` : `rgba(${base},0.42)`;
            return (
              <span key={i} style={{ color, textShadow: dark ? "0 2px 12px rgba(0,0,0,0.5)" : undefined }}>
                {w.text}
                {i < row.length - 1 ? " " : ""}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
};

// ---------------------------------------------------------------------------

export const Handle: React.FC<{ L: pp.PaperLayout; text: string; mode: pp.PaperMode; opacity?: number }> = ({ L, text, mode, opacity = 1 }) => (
  <div
    style={{
      position: "absolute",
      right: L.handle.right,
      top: L.handle.y,
      fontFamily: F.serif,
      fontStyle: "italic",
      fontWeight: 700,
      fontSize: L.handle.size,
      letterSpacing: 1,
      color: mode === "dark" ? "rgba(255,255,255,0.6)" : "rgba(60,60,60,0.4)",
      opacity,
    }}
  >
    {text}
  </div>
);
