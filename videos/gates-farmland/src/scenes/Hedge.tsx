// Lines 17-18, one 3D shot (register: DIAGRAM). No chart: RESEARCH.md has no
// farmland-vs-stocks series, so the economist's point is drawn as a metaphor.
//  L17 "farmland tends to hold its value when stocks fall": a coral farm
//      parcel holds its level (yellow marker) while the top of a stack of
//      share certificates slides off and falls.
//  L18 "For a fortune built on Microsoft, that's a hedge": a balance scale
//      assembles under them; the rebuilt stock stack tips it, the land lifts
//      onto the other pan and levels it.

import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import * as THREE from "three";
import { CurvedArrow, DrawPath, MonoTag, SerifLabel } from "../../../vox-kit/LineArt";
import { C, easeInOutCubic, easeOutQuart, lerp, ramp } from "../../../vox-kit/tokens";
import { Stage, lerpRig, orbitRig, project, type Vec3 } from "../../../vox-kit/three/Stage";
import { FatLine, Outlined } from "../../../vox-kit/three/lines";
import { T, pre } from "../timeline";
import { Backdrop, type SceneProps } from "./common";

const PIVOT: Vec3 = [0, 1.55, 0];
const ARM = 1.05;
const DROP = 0.75;
const CERT_H = 0.045;
const N_CERT = 7;
const KEEP = 3; // certificates left after the fall

const boxG = (w: number, h: number, d: number) => {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  return g;
};

export const Hedge: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  const p0 = pre(s0);
  const farmAt = T.w(17, "farmland") - 0.1;
  const holdAt = T.w(17, "hold");
  const fallAt = T.w(17, "stocks") - 0.05;
  const l18 = T.line(18).t0;
  const buildAt = l18 - 0.15;
  const stockAt = T.w(18, "fortune") - 0.1;
  const msftAt = T.w(18, "Microsoft");
  const landAt = T.w(18, "that's") - 0.15;
  const hedgeAt = T.w(18, "hedge") - 0.1;

  const g = useMemo(
    () => ({
      base: boxG(1.0, 0.1, 0.55),
      post: boxG(0.09, PIVOT[1] - 0.1, 0.09),
      beam: new THREE.BoxGeometry(ARM * 2 + 0.1, 0.06, 0.08),
      pan: new THREE.CylinderGeometry(0.42, 0.34, 0.06, 32),
      cert: boxG(0.5, CERT_H * 0.8, 0.34),
      land: boxG(0.56, 0.12, 0.56),
      ground: [[-2.2, 0, 0.45], [2.2, 0, 0.45]] as Vec3[],
    }),
    [],
  );
  const furrows: Vec3[][] = useMemo(() => [-0.2, -0.1, 0, 0.1, 0.2].map((z) => [[-0.25, 0.121, z], [0.25, 0.121, z]] as Vec3[]), []);

  // ---- the scale assembling (L18)
  const build = ramp(time, buildAt, 0.9, easeInOutCubic);
  const tip = ramp(time, stockAt + 0.1, 0.7, easeInOutCubic) * (1 - ramp(time, landAt + 0.3, 1.1, easeInOutCubic));
  const ang = 0.2 * tip;
  const end = (side: -1 | 1): Vec3 => [PIVOT[0] + side * ARM * Math.cos(ang), PIVOT[1] - side * ARM * Math.sin(ang), 0];
  const L = end(-1);
  const R = end(1);
  const panL: Vec3 = [L[0], L[1] - DROP, 0];
  const panR: Vec3 = [R[0], R[1] - DROP, 0];
  // ground spots used in L17 (directly under the pans)
  const groundL: Vec3 = [-0.72, 0, 0];
  const groundR: Vec3 = [0.72, 0, 0];
  const lift = build;
  const leftBase: Vec3 = [lerp(groundL[0], panL[0], lift), lerp(groundL[1], panL[1] + 0.03, lift), 0];
  const landLift = ramp(time, landAt, 0.7, easeInOutCubic);
  const rightBase: Vec3 = [lerp(groundR[0], panR[0], landLift), lerp(groundR[1], panR[1] + 0.03, landLift), 0];

  // ---- certificates: all 7 stacked; the top ones fall in L17, come back in L18
  const certs = Array.from({ length: N_CERT }, (_, k) => {
    const fallen = k >= KEEP;
    const f = fallen ? ramp(time, fallAt + (N_CERT - 1 - k) * 0.09, 0.55, easeInOutCubic) : 0;
    const back = fallen ? ramp(time, stockAt + (k - KEEP) * 0.08, 0.35, easeOutQuart) : 0;
    const stackPos: Vec3 = [leftBase[0] + (k % 2 ? 0.025 : -0.02), leftBase[1] + k * CERT_H, 0];
    const fallPos: Vec3 = [groundL[0] - 0.45 - (k - KEEP) * 0.1, 0.002 + (k - KEEP) * 0.004, 0.25 + (k - KEEP) * 0.08];
    let pos: Vec3 = stackPos;
    let opacity = 1;
    if (fallen) {
      if (back > 0) {
        pos = [stackPos[0], stackPos[1] + (1 - back) * 0.35, 0];
        opacity = back;
      } else {
        pos = [lerp(stackPos[0], fallPos[0], f), lerp(stackPos[1], fallPos[1], f) + Math.sin(Math.PI * f) * 0.12, lerp(0, fallPos[2], f)];
        opacity = 1 - 0.55 * f;
      }
    }
    const rot: Vec3 = [0, (k - 3) * 0.1, fallen && back === 0 ? 0.9 * f * Math.sin(Math.PI * Math.min(1, f * 1.2)) : 0];
    return { pos, opacity, rot };
  });

  // ---- camera: close on the two objects, then out to the whole scale
  const close = orbitRig([0, 0.3, 0], 8.4 - 0.4 * ramp(time, s0, 3), 17, -14, 30);
  const wide = orbitRig([0, 1.05, 0], 11.6 - 0.4 * ramp(time, l18, 3), 13, -10, 30);
  const rig = lerpRig(close, wide, ramp(time, buildAt - 0.1, 1.1, easeInOutCubic));

  const pStock = project(rig, [groundL[0], 0, 0.3]);
  const pLand = project(rig, [groundR[0], 0, 0.3]);
  const pStockTop = project(rig, [groundL[0] - 0.4, N_CERT * CERT_H + 0.1, 0]);
  const pLandTop = project(rig, [groundR[0], 0.12, 0]);
  const pL = project(rig, [panL[0], panL[1] - 0.15, 0.2]);
  const pR = project(rig, [panR[0], panR[1] - 0.15, 0.2]);
  const phaseA = time < buildAt;
  const markerK = ramp(time, holdAt - 0.1, 0.6);
  const markerY = 0.121;

  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={1} />
      <Stage rig={rig}>
        {phaseA ? <FatLine points={g.ground} width={1.5} opacity={0.35} /> : null}
        {build > 0 ? (
          <group>
            <Outlined geometry={g.base} fill="#333" edgeWidth={2} opacity={build} />
            <Outlined geometry={g.post} fill="#333" edgeWidth={2} scale={[1, Math.max(0.001, build), 1]} opacity={build} />
            <Outlined geometry={g.beam} fill="#333" edgeWidth={2} position={PIVOT} rotation={[0, 0, -ang]} opacity={ramp(time, buildAt + 0.4, 0.4)} />
            {[[L, panL], [R, panR]].map(([e, p], i) => (
              <group key={i}>
                {[[e, [p[0] - 0.36, p[1] + 0.03, 0]], [e, [p[0] + 0.36, p[1] + 0.03, 0]], [e, [p[0], p[1] + 0.03, 0.3]]].map((pts, k) => (
                  <FatLine key={k} points={pts as Vec3[]} width={1.6} opacity={0.8 * ramp(time, buildAt + 0.5, 0.4)} />
                ))}
                <Outlined geometry={g.pan} fill="#333" edgeWidth={2} position={p} threshold={50} opacity={ramp(time, buildAt + 0.3, 0.4)} />
              </group>
            ))}
          </group>
        ) : null}
        {certs.map((c, k) => (
          <Outlined key={k} geometry={g.cert} fill="#3d3d3d" edgeWidth={1.6} position={c.pos} rotation={c.rot} opacity={c.opacity} />
        ))}
        <group position={rightBase}>
          <Outlined geometry={g.land} fill={C.coral} edgeWidth={2} />
          {furrows.map((pts, k) => (
            <FatLine key={k} points={pts} width={1.4} opacity={0.7} color="#F7DDE0" />
          ))}
        </group>
        {phaseA && markerK > 0 ? (
          <FatLine points={[[groundR[0] - 0.55, markerY, 0.3], [groundR[0] + 0.55, markerY, 0.3]]} color={C.motion} width={4} progress={markerK} dashed dashSize={0.06} gapSize={0.04} />
        ) : null}
      </Stage>

      {/* L17 */}
      <SerifLabel text="A plainer reason" x={540} y={330} t={time} at={p0} out={buildAt} size={70} weight={600} />
      <MonoTag text="ECONOMIST DANIEL BIGELOW · MONTANA STATE U." x={540} y={410} align="center" t={time} at={p0 + 0.1} out={buildAt} size={22} color={C.greyText} cps={80} />
      <MonoTag text="TO NBC NEWS, 2021" x={540} y={444} align="center" t={time} at={p0 + 0.3} out={buildAt} size={22} color={C.greyText} cps={60} />
      <SerifLabel text="stocks" x={pStock.x} y={pStock.y + 70} t={time} at={p0 + 0.1} out={buildAt} size={54} italic />
      <SerifLabel text="farmland" x={pLand.x} y={pLand.y + 70} t={time} at={farmAt} out={buildAt} size={54} italic color={C.coral} />
      <SerifLabel text="holds its value" x={pLandTop.x} y={pLandTop.y - 150} t={time} at={holdAt} out={buildAt} size={46} italic color={C.motion} />
      {phaseA ? (
        <>
          <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
            <CurvedArrow x1={pStockTop.x - 40} y1={pStockTop.y - 60} x2={pStockTop.x - 80} y2={pStockTop.y + 170} bend={60} t={time} at={fallAt + 0.15} dur={0.6} color={C.coral} width={7} />
          </svg>
          <SerifLabel text="when stocks fall" x={pStockTop.x - 90} y={pStockTop.y - 110} t={time} at={T.w(17, "fall") - 0.15} size={46} italic color={C.coral} />
        </>
      ) : null}

      {/* L18 */}
      <SerifLabel text="tech stock" x={pL.x} y={pL.y + 80} t={time} at={stockAt + 0.2} size={50} italic />
      <MonoTag text="MICROSOFT" x={pL.x} y={pL.y + 140} align="center" t={time} at={msftAt} size={26} color={C.greyText} />
      <SerifLabel text="land" x={pR.x} y={pR.y + 80} t={time} at={landAt + 0.2} size={50} italic color={C.coral} />
      <SerifLabel text="hedge" x={540} y={400} t={time} at={hedgeAt} size={120} weight={600} />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <DrawPath d="M 400 470 Q 540 456 680 470" t={time} at={hedgeAt + 0.25} dur={0.5} stroke={C.motion} width={7} />
      </svg>
    </AbsoluteFill>
  );
};
