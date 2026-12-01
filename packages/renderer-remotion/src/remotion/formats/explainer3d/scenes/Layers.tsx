import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { clamp, easeInOut, pop, ramp } from "../../../shared/anim";
import { bodyStyle, displayStyle, fitDisplay, ImageLabel, SIDE, STAGE_BOTTOM } from "../../news/ui";
import { layerBeat } from "../beats";
import { SceneTitle, sceneTitleBottom, Void } from "../overlay";
import { ContactShadow, Dust, Floor, project, pxPerUnit, slabGeometry, Stage, useDisposable, worldYAt, type Rig } from "../three";
import type { E3SceneProps, E3Theme } from "../types";

const SLAB_W = 1.5;
const SLAB_D = 1.05;
const THICK = 0.15;
const STACK_X = -0.95;
const LABEL_LEFT = 590;

// Exploded view: the parts start as one tight stack; on each part's beat the
// stack opens around it, that slab glows and slides towards the camera, and
// its label is drawn at the end of a leader line. The stack turns slowly.
export const Layers: React.FC<E3SceneProps<"layers">> = ({ scene, duration, lines, t }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const n = scene.layers.length;
  const beats = scene.layers.map((_, k) => layerBeat(lines, n, k));
  const open = beats.map((b) => pop(frame, fps, b, 16, 0.9));
  // A part is highlighted from its beat until the next part's beat.
  const hold = beats.map((b) => {
    const later = beats.filter((x) => x > b);
    return ramp(frame, b, 10) - (later.length ? ramp(frame, Math.min(...later), 10) : 0);
  });

  const slab = useDisposable(() => slabGeometry(SLAB_W, SLAB_D, THICK - 0.04, 0.2, 0.02).rotateX(-Math.PI / 2), []); // lies flat: thickness along Y
  const slabEdges = useDisposable(() => new THREE.EdgesGeometry(slab, 25), [slab]);

  const k = interpolate(frame, [0, duration], [0, 1], { ...clamp, easing: easeInOut });
  const enter = pop(frame, fps, 0, 18, 0.9);
  const rig: Rig = { pos: [2.2 - k * 0.5, 3.3 - k * 0.2, 10.8 - k * 0.5], target: [-0.15, -0.2, 0], fov: 30 };

  // Layout: the opened stack fills the band between the title and the bottom
  // of the stage (less the slabs' top faces, ~110 px, seen from above).
  const bandTop = sceneTitleBottom(scene.title) + 40;
  const bandBottom = STAGE_BOTTOM - (scene.source ? 70 : 30);
  const ppu = pxPerUnit(rig);
  const centerY = worldYAt(rig, (bandTop + bandBottom) / 2 + 30);
  // Gaps open around a slab when it (or its neighbour) is revealed, so the
  // slabs never pass through each other whatever order the beats come in.
  const exploded = Math.max(0.1, Math.min(0.66, (bandBottom - bandTop - 110) / (ppu * 0.95) / Math.max(1, n - 1)) - THICK);
  const gaps = Array.from({ length: n - 1 }, (_, m) => interpolate(Math.max(open[m]!, open[m + 1]!), [0, 1], [0.05, exploded]));
  const ys: number[] = [];
  let y = 0;
  for (let m = 0; m < n; m++) {
    ys.push(y);
    y -= THICK + (gaps[m] ?? 0);
  }
  const mid = (ys[0]! + ys[n - 1]!) / 2;
  const slabY = ys.map((v) => v - mid + centerY + (1 - enter) * -0.6);
  const rotY = -0.45 + k * 0.3 + (1 - enter) * 0.8;
  const slide = hold.map((h) => h * 0.22);

  // Leader-line anchors: the right edge of each slab, turned with the stack.
  const anchors = slabY.map((sy, m) => {
    const p = new THREE.Vector3(SLAB_W / 2 + slide[m]!, sy, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    p.x += STACK_X;
    return project(rig, p);
  });
  const bottomY = slabY[n - 1]! - THICK / 2;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Void t={t} glowY={58} />
      <Stage rig={rig} t={t} keyX={interpolate(frame, [0, duration], [-5, 3])}>
        <Dust t={frame} seed={scene.id} color={t.light} count={160} />
        <Floor t={t} y={bottomY - 0.55} opacity={0.85} />
        <ContactShadow position={[STACK_X, bottomY - 0.54, 0]} scale={[SLAB_W * 1.6, SLAB_D * 1.6]} opacity={0.6} />
        <group position={[STACK_X, 0, 0]} rotation={[0, rotY, 0]}>
          {scene.layers.map((_, m) => (
            <Slab key={m} t={t} geom={slab} edges={slabEdges} y={slabY[m]!} x={slide[m]!} tone={n === 1 ? 1 : 1 - m / (n - 1)} glow={hold[m]!} />
          ))}
        </group>
      </Stage>

      <SceneTitle text={scene.title} t={t} />

      {/* Leader lines and labels */}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {anchors.map((a, m) => {
          const o = ramp(frame, beats[m]!, 8);
          if (o <= 0) return null;
          const x2 = interpolate(o, [0, 1], [a.x, LABEL_LEFT - 16]);
          const strong = hold[m]! > 0.5;
          return (
            <g key={m} opacity={strong ? 1 : 0.55 + 0.45 * hold[m]!}>
              <line x1={a.x} y1={a.y} x2={x2} y2={a.y} stroke={strong ? t.accent : t.light} strokeWidth={3} strokeOpacity={0.85} />
              <circle cx={a.x} cy={a.y} r={9} fill={t.bg} stroke={strong ? t.accent : t.light} strokeWidth={4} />
            </g>
          );
        })}
      </svg>
      {scene.layers.map((layer, m) => {
        const o = ramp(frame, beats[m]! + 4, 10);
        if (o <= 0) return null;
        const a = anchors[m]!;
        const strong = hold[m]!;
        const size = fitDisplay(layer.label, 1080 - SIDE - LABEL_LEFT, 76);
        return (
          <div
            key={m}
            style={{
              position: "absolute",
              left: LABEL_LEFT,
              right: SIDE - 20,
              top: a.y - size * 0.62,
              opacity: o * (0.6 + 0.4 * strong),
              translate: `${interpolate(o, [0, 1], [-24, 0])}px 0px`,
            }}
          >
            <div style={{ ...displayStyle(size), color: strong > 0.5 ? t.accent : "#fff", textShadow: "0 6px 18px rgba(0,0,0,0.6)" }}>{layer.label}</div>
            {layer.detail ? <div style={{ ...bodyStyle(28, 700), marginTop: 6, color: t.light, textShadow: "0 4px 12px rgba(0,0,0,0.7)" }}>{layer.detail}</div> : null}
          </div>
        );
      })}
      {scene.source ? <ImageLabel text={scene.source} style={{ left: SIDE, top: STAGE_BOTTOM - 44 }} opacity={ramp(frame, 12, 10)} /> : null}
    </AbsoluteFill>
  );
};

/** One part: a thick rounded slab lying flat (shared geometry), with lit edges; `tone` 1 is the top (lightest). */
const Slab: React.FC<{ t: E3Theme; geom: THREE.BufferGeometry; edges: THREE.BufferGeometry; y: number; x: number; tone: number; glow: number }> = ({ t, geom, edges, y, x, tone, glow }) => {
  const color = useMemo(() => new THREE.Color(t.deep).lerp(new THREE.Color(t.accent), 0.08 + 0.2 * tone), [t.deep, t.accent, tone]);
  return (
    <group position={[x, y, 0]}>
      <mesh geometry={geom}>
        <meshStandardMaterial color={color} metalness={0.7} roughness={0.28} emissive={t.accent} emissiveIntensity={0.03 + 0.5 * glow} />
      </mesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={glow > 0.5 ? "#ffffff" : t.accent} transparent opacity={0.35 + 0.6 * glow} />
      </lineSegments>
    </group>
  );
};
