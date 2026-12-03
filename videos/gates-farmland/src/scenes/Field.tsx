// Lines 11-15, one continuous 3D world (register: DIAGRAM -> CHART):
//  L11 a line-art farm parcel with a tractor; a corporate building slides in
//      and a coral barrier drops between them (ND anti-corporate farming law).
//  L12 (after card E) a TRUST box and a yellow arrow: "leased back" to farmers.
//  (after L12) the camera pulls back; the parcel becomes one square of a
//      100 x 100 grid of blocks that rises around it, seen tilted in 3D.
//      (L13 "Now, zoom out." is voiced but cut; the move says it.)
//  L14 the grid turns steel blue: 874 million acres of US farmland.
//  L15 three squares (0.03 %) turn pink; a magnifier shows them.

import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import * as THREE from "three";
import { BigStat, CurvedArrow, MonoTag, SerifLabel } from "../../../vox-kit/LineArt";
import { ChartTitle, Magnifier, SourceLine } from "../../../vox-kit/charts";
import { C, easeInOutCubic, easeOutQuart, lerp, ramp } from "../../../vox-kit/tokens";
import { Stage, orbitRig, project, type Rig, type Vec3 } from "../../../vox-kit/three/Stage";
import { FatLine, Outlined } from "../../../vox-kit/three/lines";
import { T, pre } from "../timeline";
import { mixHex } from "../map";
import { Backdrop, type SceneProps } from "./common";

// ---- grid layout ------------------------------------------------------------
const N = 100;
const PITCH = 1.14;
const PI_ = 84; // parcel tile column (x)
const PJ = 22; // parcel tile row (z)
const PINK = new Set([`${PI_ + 1},${PJ}`, `${PI_},${PJ + 1}`]);
const tileCenter = (i: number, j: number): Vec3 => [(i - PI_) * PITCH, 0, (j - PJ) * PITCH];
const GRID_CENTER: Vec3 = tileCenter(49.5, 49.5);

// ---- timing -----------------------------------------------------------------
const cue = () => {
  const zoomAt = T.line(12).t1 + 0.15;
  return {
    corpAt: T.line(11).t0 - 0.1,
    barrierAt: T.w(11, "corporations") + 0.15,
    lawLabelAt: T.w(11, "corporations") + 0.55,
    farmlandAt: T.w(11, "farmland"),
    trustAt: T.w(12, "because") - 0.1,
    leaseAt: T.w(12, "leased") - 0.1,
    farmersAt: T.w(12, "farmers"),
    zoomAt,
    zoomEnd: T.line(14).t0 + 1.0,
    blueAt: T.w(14, "eight") - 0.25,
    titleAt: T.line(14).t0 + 0.1,
    pinkAt: T.w(15, "share") - 0.1,
    lensAt: T.w(15, "three") - 0.25,
  };
};

// ---- 3D pieces --------------------------------------------------------------
const box = (w: number, h: number, d: number, y0 = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, y0 + h / 2, 0);
  return g;
};
const cyl = (r: number, w: number) => {
  const g = new THREE.CylinderGeometry(r, r, w, 18, 1);
  g.rotateX(Math.PI / 2);
  return g;
};

const Tractor: React.FC<{ position: Vec3; opacity?: number }> = ({ position, opacity = 1 }) => {
  const g = useMemo(
    () => ({ body: box(0.22, 0.08, 0.12, 0.05), hood: box(0.1, 0.05, 0.09, 0.13), cab: box(0.09, 0.11, 0.11, 0.13), big: cyl(0.075, 0.04), small: cyl(0.045, 0.03), stack: cyl(0.008, 0.08) }),
    [],
  );
  const fill = "#2F2F2F";
  return (
    <group position={position} rotation={[0, 0.5, 0]} scale={1.25}>
      <Outlined geometry={g.body} fill={fill} edgeWidth={1.8} opacity={opacity} />
      <Outlined geometry={g.hood} fill={fill} edgeWidth={1.8} position={[0.05, 0, 0]} opacity={opacity} />
      <Outlined geometry={g.cab} fill={fill} edgeWidth={1.8} position={[-0.06, 0, 0]} opacity={opacity} />
      <Outlined geometry={g.big} fill={fill} edgeWidth={1.8} position={[-0.07, 0.075, 0.085]} opacity={opacity} threshold={50} />
      <Outlined geometry={g.big} fill={fill} edgeWidth={1.8} position={[-0.07, 0.075, -0.085]} opacity={opacity} threshold={50} />
      <Outlined geometry={g.small} fill={fill} edgeWidth={1.8} position={[0.08, 0.045, 0.07]} opacity={opacity} threshold={50} />
      <Outlined geometry={g.small} fill={fill} edgeWidth={1.8} position={[0.08, 0.045, -0.07]} opacity={opacity} threshold={50} />
    </group>
  );
};

const Building: React.FC<{ x: number; opacity: number }> = ({ x, opacity }) => {
  const g = useMemo(() => box(0.3, 0.7, 0.3), []);
  const windows = useMemo(() => {
    const rows: Vec3[][] = [];
    for (let r = 1; r < 7; r++) rows.push([[-0.15, r * 0.1, 0.151], [0.15, r * 0.1, 0.151]]);
    for (let c = -1; c <= 1; c++) rows.push([[c * 0.075, 0.05, 0.151], [c * 0.075, 0.65, 0.151]]);
    for (let r = 1; r < 7; r++) rows.push([[-0.151, r * 0.1, -0.15], [-0.151, r * 0.1, 0.15]]);
    return rows;
  }, []);
  if (opacity <= 0) return null;
  return (
    <group position={[x, 0, -0.05]}>
      <Outlined geometry={g} fill="#2F2F2F" edgeWidth={2.2} opacity={opacity} />
      {windows.map((pts, i) => (
        <FatLine key={i} points={pts} width={1.2} opacity={0.55 * opacity} />
      ))}
    </group>
  );
};

/** The 100x100 grid as one InstancedMesh (the parcel's own square is drawn separately). */
const Grid: React.FC<{ time: number; c: ReturnType<typeof cue> }> = ({ time, c }) => {
  const mesh = useMemo(() => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
    const m = new THREE.InstancedMesh(geo, mat, N * N - 1);
    m.frustumCulled = false;
    return m;
  }, []);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), col: new THREE.Color(), grey: new THREE.Color("#474747"), blue: new THREE.Color(C.blue), pink: new THREE.Color(C.pink) }), []);
  let k = 0;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      if (i === PI_ && j === PJ) continue;
      const d = Math.hypot(i - PI_, j - PJ);
      const up = ramp(time, c.zoomAt + 0.35 + d * 0.011, 0.5, easeOutQuart);
      const h = TILE_H * up;
      const [x, , z] = tileCenter(i, j);
      tmp.m.makeScale(1, Math.max(h, 1e-4), 1);
      tmp.m.setPosition(x, 0, z);
      mesh.setMatrixAt(k, tmp.m);
      // blue sweeps from the top-left corner
      const blue = ramp(time, c.blueAt + (i + j) * 0.0045, 0.35);
      const pink = PINK.has(`${i},${j}`) ? ramp(time, c.pinkAt, 0.4) : 0;
      tmp.col.copy(tmp.grey).lerp(tmp.blue, blue).lerp(tmp.pink, pink);
      mesh.setColorAt(k, tmp.col);
      k++;
    }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.visible = time > c.zoomAt + 0.3;
  return <primitive object={mesh} />;
};

// ---- camera -----------------------------------------------------------------
const GRID_DIST = 610;
const GRID_TILT = 50;
const GRID_YAW = -14;
const TILE_H = 0.42;
const rigAt = (time: number, c: ReturnType<typeof cue>): Rig => {
  const l11 = T.line(11).t0;
  const parcel = orbitRig([0.32, 0.12, 0.05], 6.2 - 0.5 * ramp(time, l11 - 0.2, 3.8), 34, -24, 30);
  if (time < c.trustAt - 0.6) return parcel;
  const leaseDist = 5.6 - 0.5 * ramp(time, c.trustAt, 3.5);
  const close = orbitRig([-0.25, 0.1, 0.05], leaseDist, 40, 18, 30);
  const k = ramp(time, c.zoomAt, c.zoomEnd - c.zoomAt, easeInOutCubic);
  if (k <= 0) return close;
  const gridTarget: Vec3 = [GRID_CENTER[0], 0, GRID_CENTER[2] + 4];
  const settle = ramp(time, c.zoomEnd, 8);
  // pull back on a log scale so the move feels even
  const dist = Math.exp(lerp(Math.log(leaseDist), Math.log(GRID_DIST - 25 * settle), k));
  const tk = easeInOutCubic(Math.min(1, k * 1.15));
  const target: Vec3 = [lerp(close.target[0], gridTarget[0], tk), 0.05 * (1 - tk), lerp(close.target[2], gridTarget[2], tk)];
  return orbitRig(target, dist, lerp(40, GRID_TILT, k), lerp(18, GRID_YAW, k), lerp(30, 24, k));
};

export const FieldScene: React.FC<SceneProps> = ({ time, s0 }) => {
  const c = cue();
  const t = time - s0;
  const rig = rigAt(time, c);
  const geo = useMemo(() => ({ slab: box(1, 0.08, 1), trust: box(0.3, 0.2, 0.24) }), []);
  const furrows = useMemo(() => {
    const out: Vec3[][] = [];
    for (let k = -4; k <= 4; k++) out.push([[-0.46, 0.082, k * 0.1], [0.46, 0.082, k * 0.1]]);
    return out;
  }, []);
  const barrierPts = useMemo<Vec3[]>(() => [[0.64, 0, -0.5], [0.64, 0.42, -0.5], [0.64, 0.42, 0.5], [0.64, 0, 0.5]], []);
  const barrierGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 0.42);
    g.rotateY(Math.PI / 2);
    g.translate(0.64, 0.21, 0);
    return g;
  }, []);

  // L11
  const corpX = lerp(2.2, 0.98, ramp(time, c.corpAt, 1.6, easeInOutCubic));
  const leasePhase = time >= c.trustAt - 0.6;
  const corpO = leasePhase ? 0 : 1;
  const drop = ramp(time, c.barrierAt, 0.55, easeOutQuart);
  const barrierY = (1 - drop) * 1.2;
  // L12b / L13
  const trustA = ramp(time, c.trustAt, 0.5, easeOutQuart);
  const detail = 1 - ramp(time, c.zoomAt + 0.2, 0.7);
  const coral = leasePhase ? ramp(time, c.trustAt + 0.2, 0.6) : 0;
  const pinkK = ramp(time, c.pinkAt, 0.4);
  const slabFill = mixHex(mixHex("#3A3A3A", C.coral, coral), C.pink, pinkK);
  const slabEdge = 1 - ramp(time, c.zoomAt + 0.4, 0.8);

  const trustPos: Vec3 = [-0.95, 0, -0.15];
  const tractorPos: Vec3 = [0.12, 0.08, 0.08];
  const pTrust = project(rig, [trustPos[0], 0.32, trustPos[2]]);
  const pTractor = project(rig, [tractorPos[0], 0.36, tractorPos[2]]);
  const pLaw = project(rig, [0.64, 0.42 + barrierY + 0.08, 0]);
  const pField = project(rig, [-0.1, 0.1, 0.55]);
  const pCorp = project(rig, [corpX, 0.78, -0.05]);
  const pTile = project(rig, tileCenter(PI_ + 0.5, PJ + 0.5));

  const gridPhase = time > c.zoomAt + 0.5;
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={gridPhase ? 3 : 2} />
      <Stage rig={rig}>
        {/* the parcel */}
        <Outlined geometry={geo.slab} fill={slabFill} edgeWidth={2.2} edgeOpacity={slabEdge} scale={[1, lerp(1, TILE_H / 0.08, ramp(time, c.zoomAt + 1.0, 0.6, easeOutQuart)), 1]} />
        {furrows.map((pts, i) => (
          <FatLine key={i} points={pts} width={1.6} opacity={0.5 * detail} color={coral > 0.5 ? "#F3D3D6" : "#FFFFFF"} />
        ))}
        {detail > 0 ? <Tractor position={tractorPos} opacity={detail} /> : null}
        <Building x={corpX} opacity={corpO} />
        {!leasePhase && drop > 0 ? (
          <group position={[0, barrierY, 0]}>
            <mesh geometry={barrierGeo}>
              <meshBasicMaterial color={C.coral} transparent opacity={0.32} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
            <FatLine points={barrierPts} closed color={C.coral} width={4} />
          </group>
        ) : null}
        {leasePhase && detail > 0 ? <Outlined geometry={geo.trust} fill="#2F2F2F" edgeWidth={2.2} position={trustPos} opacity={trustA * detail} /> : null}
        <Grid time={time} c={c} />
      </Stage>

      {/* L11 labels */}
      {!leasePhase ? (
        <>
          <MonoTag text="CORPORATION" x={pCorp.x} y={pCorp.y - 30} align="center" t={time} at={T.w(11, "corporations")} size={24} color={C.body} />
          {drop > 0.6 ? (
            <MonoTag text="ANTI-CORPORATE FARMING LAW · 1932" x={Math.min(Math.max(pLaw.x, 470), 610)} y={pLaw.y - 40} align="center" t={time} at={c.lawLabelAt} size={26} color={C.coral} bg="rgba(30,30,30,0.85)" cps={50} />
          ) : null}
          <SerifLabel text="farmland" x={pField.x} y={pField.y + 60} t={time} at={c.farmlandAt - 0.1} size={52} italic />
          <SerifLabel text="North Dakota" x={540} y={330} t={time} at={pre(s0)} size={60} weight={600} />
        </>
      ) : null}

      {/* L12b: trust -> leased back -> farmers */}
      {leasePhase && detail > 0 ? (
        <div style={{ position: "absolute", inset: 0, opacity: detail }}>
          <MonoTag text="TRUST" x={pTrust.x} y={pTrust.y - 30} align="center" t={time} at={c.trustAt + 0.1} size={32} color={C.white} boxed />
          <SerifLabel text="Gates-linked" x={pTrust.x} y={pTrust.y - 95} t={time} at={c.trustAt + 0.3} size={36} italic color={C.pink} />
          <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
            <CurvedArrow x1={pTrust.x + 50} y1={pTrust.y - 60} x2={pTractor.x - 10} y2={pTractor.y - 40} bend={-150} t={time} at={c.leaseAt} dur={0.8} color={C.motion} width={7} />
          </svg>
          <SerifLabel text="leased back" x={(pTrust.x + pTractor.x) / 2 + 20} y={Math.min(pTrust.y, pTractor.y) - 150} t={time} at={c.leaseAt + 0.3} size={58} italic color={C.motion} />
          <SerifLabel text="farmers" x={pTractor.x + 40} y={pTractor.y + 150} t={time} at={c.farmersAt - 0.1} size={48} italic />
          <SerifLabel text="North Dakota" x={540} y={330} t={time} at={c.trustAt} size={60} weight={600} />
        </div>
      ) : null}

      {/* L14: the whole of US farmland */}
      {gridPhase ? (
        <>
          <ChartTitle title="US land in farms, 2025" source="USDA NASS, Feb 2026" x={90} y={175} t={time} at={c.titleAt} />
          <BigStat value="874" unit="million acres" x={540} y={890} t={time} at={c.blueAt + 0.1} out={c.lensAt} size={190} />
          <MonoTag text="EACH SQUARE = 0.01%" x={540} y={1020} align="center" t={time} at={c.blueAt + 0.8} out={c.lensAt} size={26} color={C.white} bg="rgba(30,30,30,0.6)" />
          <Magnifier x={pTile.x - 20} y={pTile.y + 40} r={170} t={time} at={c.lensAt} handle>
            <svg width={340} height={340} viewBox="0 0 340 340">
              <rect width={340} height={340} fill={C.paper} />
              {Array.from({ length: 9 * 9 }).map((_, n) => {
                const i = (n % 9) - 4;
                const j = Math.floor(n / 9) - 4;
                const pink = (i === 0 && j === 0) || (i === 1 && j === 0) || (i === 0 && j === 1);
                const s = 46;
                return <rect key={n} x={170 + (i - 0.5) * s * 1.14 + 2} y={170 + (j - 0.5) * s * 1.14 + 2} width={s} height={s} fill={pink ? C.pink : C.blue} />;
              })}
            </svg>
          </Magnifier>
          <div style={{ position: "absolute", left: 270, top: 790, width: 540, height: 200, background: "rgba(30,30,30,0.72)", opacity: ramp(time, c.lensAt + 0.2, 0.4) }} />
          <BigStat value="≈0.03%" sub="GATES' SHARE" x={540} y={880} t={time} at={c.lensAt + 0.3} size={130} color={C.pink} />
          <SourceLine text="The Land Report; USDA NASS" y={1300} align="center" t={time} at={c.lensAt + 0.5} />
          <MonoTag text="GATES" x={pTile.x - 215} y={pTile.y + 40} align="right" t={time} at={c.lensAt + 0.4} size={26} color={C.pink} bg="rgba(30,30,30,0.8)" />
        </>
      ) : null}
    </AbsoluteFill>
  );
};
