import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { clamp, easeInOut, pop, ramp } from "../../../shared/anim";
import { bodyStyle, displayStyle, fitDisplay, ImageLabel, SIDE, STAGE_BOTTOM } from "../../news/ui";
import { beatFrame } from "../../../shared/timeline";
import { barText } from "../beats";
import { SceneTitle, sceneTitleBottom, Void } from "../overlay";
import { columnGeometry, Dust, Floor, Glow, project, Stage, useDisposable, type Rig } from "../three";
import type { E3SceneProps, E3Theme } from "../types";


/** The camera circles in over the scene (`k` 0 -> 1) and leans towards the highlighted column. */
const rigAt = (k: number, lean: number): Rig => ({ pos: [1.2 - k + lean, 2.2, 10.9 - k * 0.5], target: [lean * 0.5, 0.8, 0], fov: 30 });

// 3D column chart: columns rise out of a lit grid floor one after another on
// the first line; each value appears on top once its column has fully grown
// (never counted up). On the "highlight" beat the highlighted column glows in
// accent2, the others dim, and the camera leans towards it.
export const Bars: React.FC<E3SceneProps<"bars">> = ({ scene, duration, lines, t }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const bars = scene.bars;
  const n = bars.length;
  const max = Math.max(...bars.map((b) => b.value), 1e-9);
  const spacing = Math.min(0.78, 2.3 / Math.max(1, n - 1));
  const foot = spacing * 0.58;
  const xs = bars.map((_, k) => (k - (n - 1) / 2) * spacing);
  const hlIndex = bars.findIndex((b) => b.highlight);
  const hl = hlIndex < 0 ? 0 : ramp(frame, beatFrame(lines, "highlight", -1) + 2, 14);

  const growStart = 6;
  const grow = bars.map((_, k) => pop(frame, fps, growStart + k * 6, 20, 1.1));
  // The tallest column (and its value) must stay clear of the title: measured
  // with the camera at its closest, at the end of the scene.
  const closest = rigAt(1, 0);
  const floorPx = project(closest, [0, 0, 0]).y;
  const maxH = Math.min(2.2, (floorPx - sceneTitleBottom(scene.title, scene.unit) - 120) / (floorPx - project(closest, [0, 1, 0]).y));
  const heights = bars.map((b, k) => Math.max(0.03, (b.value / max) * maxH) * grow[k]!);

  const k = interpolate(frame, [0, duration], [0, 1], { ...clamp, easing: easeInOut });
  const lean = hlIndex < 0 ? 0 : xs[hlIndex]! * 0.18 * hl;
  const rig = rigAt(k, lean);

  const spacingPx = n > 1 ? Math.abs(project(rig, [xs[1]!, 0, 0]).x - project(rig, [xs[0]!, 0, 0]).x) : 300;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Void t={t} glowY={66} glow={hl > 0 ? t.accent2 : t.accent} />
      <Stage rig={rig} t={t} keyX={interpolate(frame, [0, duration], [-5, 4])}>
        <Dust t={frame} seed={scene.id} color={t.light} count={140} />
        <Floor t={t} y={0} size={14} />
        {bars.map((b, i) => (
          <Column key={i} t={t} x={xs[i]!} size={foot} height={heights[i]!} highlight={i === hlIndex} hl={hl} />
        ))}
        {hlIndex >= 0 ? <Glow position={[xs[hlIndex]!, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} size={foot * 4} color={t.accent2} opacity={0.6 * hl} /> : null}
      </Stage>

      <SceneTitle text={scene.title} t={t} sub={scene.unit} />

      {bars.map((b, i) => {
        const top = project(rig, [xs[i]!, heights[i]! + 0.1, 0]);
        const base = project(rig, [xs[i]!, 0, foot / 2 + 0.22]);
        const v = ramp(frame, growStart + i * 6 + 16, 8);
        const text = barText(b);
        const size = fitDisplay(text, spacingPx * 1.05, i === hlIndex ? 92 : 80);
        const dim = i === hlIndex ? 1 : 1 - 0.35 * hl;
        const color = i === hlIndex && hl > 0.5 ? t.accent2 : "#fff";
        return (
          <React.Fragment key={i}>
            <div
              style={{
                position: "absolute",
                left: top.x - 200,
                width: 400,
                top: top.y - size * 1.05,
                textAlign: "center",
                ...displayStyle(size),
                color,
                opacity: v * dim,
                scale: String(interpolate(v, [0, 1], [0.7, 1])),
                textShadow: "0 6px 18px rgba(0,0,0,0.6)",
              }}
            >
              {text}
            </div>
            <div
              style={{
                position: "absolute",
                left: base.x - spacingPx / 2 - 10,
                width: spacingPx + 20,
                top: base.y + 6,
                textAlign: "center",
                ...bodyStyle(Math.min(30, Math.floor((spacingPx + 10) / (Math.max(4, b.label.length) * 0.66))), 800),
                textTransform: "uppercase",
                letterSpacing: "0.06em",
                lineHeight: 1.1,
                color: i === hlIndex && hl > 0.5 ? t.accent2 : t.light,
                opacity: ramp(frame, growStart + i * 6, 10) * dim,
                textShadow: "0 3px 10px rgba(0,0,0,0.8)",
              }}
            >
              {b.label}
            </div>
          </React.Fragment>
        );
      })}
      {scene.source ? <ImageLabel text={scene.source} style={{ left: SIDE, top: STAGE_BOTTOM - 44 }} opacity={ramp(frame, 12, 10)} /> : null}
    </AbsoluteFill>
  );
};

const Column: React.FC<{ t: E3Theme; x: number; size: number; height: number; highlight: boolean; hl: number }> = ({ t, x, size, height, highlight, hl }) => {
  const geom = useDisposable(() => columnGeometry(size, size * 0.14), [size]);
  const base = highlight ? t.accent2 : t.accent;
  const color = new THREE.Color(base).lerp(new THREE.Color(t.deep), highlight ? 0.15 : 0.35 + 0.35 * hl);
  return (
    <group position={[x, 0, 0]}>
      <mesh geometry={geom} scale={[1, height, 1]}>
        <meshStandardMaterial color={color} metalness={0.55} roughness={0.28} emissive={base} emissiveIntensity={highlight ? 0.08 + 0.45 * hl : 0.06 * (1 - hl * 0.6)} />
      </mesh>
      {/* Bright cap on top */}
      <mesh position={[0, height + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[size * 0.86, size * 0.86]} />
        <meshBasicMaterial color={highlight ? "#ffffff" : base} transparent opacity={highlight ? 0.35 + 0.4 * hl : 0.35} />
      </mesh>
    </group>
  );
};
