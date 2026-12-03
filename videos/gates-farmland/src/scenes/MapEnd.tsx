// Line 19b: Washington, Benton County: line-art pivot circles fill coral one
// by one, with the 2025 deal's figures. Line 21: the full map again, the five
// named states in coral, the paper trail stacked in a corner; fade to black and
// the sources card.

import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import * as THREE from "three";
import { MonoTag, SerifLabel } from "../../../vox-kit/LineArt";
import { SourceLine } from "../../../vox-kit/charts";
import { HANDLE } from "../../../vox-kit/LogoBug";
import { C, FONT, easeInOutCubic, easeOutQuart, ramp } from "../../../vox-kit/tokens";
import { US_STATES } from "../../../vox-kit/geo/us-states";
import { lerpRig, orbitRig, project, type Vec3 } from "../../../vox-kit/three/Stage";
import { FatLine } from "../../../vox-kit/three/lines";
import { T } from "../timeline";
import { BASE_FILL, BASE_H, GEOM, ST, mixHex } from "../map";
import { MapStage, Backdrop, type SceneProps } from "./common";
import { Deed } from "./paperwork";

const wa = US_STATES.find((s) => s.id === ST.WA)!;
const waPts = wa.rings.flat();
const WA_BOX = {
  x0: Math.min(...waPts.map((p) => p[0])),
  x1: Math.max(...waPts.map((p) => p[0])),
  y0: Math.min(...waPts.map((p) => p[1])),
  y1: Math.max(...waPts.map((p) => p[1])),
};
// Benton County sits in south-central Washington (Tri-Cities area)
const BENTON = [WA_BOX.x0 + 0.6 * (WA_BOX.x1 - WA_BOX.x0), WA_BOX.y0 + 0.8 * (WA_BOX.y1 - WA_BOX.y0)];
const CIRCLES: [number, number][] = [
  [-1, -1], [0, -1], [1, -1], [-1.5, 0], [-0.5, 0], [0.5, 0], [1.5, 0], [0, 1],
];
const R_ALBERS = 3.3;

const OTHER_ACCENTS = [ST.LA, ST.AR, ST.NE, ST.ND];

const Circles: React.FC<{ time: number; at: number }> = ({ time, at }) => {
  const geo = useMemo(() => new THREE.CylinderGeometry(R_ALBERS * GEOM.scale, R_ALBERS * GEOM.scale, 0.03, 40), []);
  const rings = useMemo(
    () =>
      CIRCLES.map(([cx, cy]) =>
        Array.from({ length: 40 }, (_, k) => {
          const a = (k / 40) * Math.PI * 2;
          return GEOM.toWorld(BENTON[0] + cx * R_ALBERS * 2.2 + Math.cos(a) * R_ALBERS, BENTON[1] + cy * R_ALBERS * 2.1 + Math.sin(a) * R_ALBERS, 0) as Vec3;
        }),
      ),
    [],
  );
  return (
    <group>
      {CIRCLES.map(([cx, cy], i) => {
        const k = ramp(time, at + i * 0.17, 0.35, easeOutQuart);
        if (k <= 0) return null;
        const [x, , z] = GEOM.toWorld(BENTON[0] + cx * R_ALBERS * 2.2, BENTON[1] + cy * R_ALBERS * 2.1);
        const top = BASE_H + 0.12 * k;
        return (
          <group key={i}>
            <mesh geometry={geo} position={[x, top - 0.015, z]} scale={[k, 1, k]}>
              <meshLambertMaterial color={C.coral} />
            </mesh>
            <group position={[0, top + 0.001, 0]}>
              <FatLine points={rings[i]} closed width={1.6} opacity={k} progress={k} />
            </group>
          </group>
        );
      })}
    </group>
  );
};

export const WaScene: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  const paidAt = T.w(19, "paid");
  const acresAt = T.w(19, 16); // "eight"
  const waAt = T.w(19, "Washington") - 0.1;
  const [bx, , bz] = GEOM.toWorld(BENTON[0], BENTON[1]);
  const [wx, , wz] = GEOM.toWorld((WA_BOX.x0 + WA_BOX.x1) / 2, (WA_BOX.y0 + WA_BOX.y1) / 2);
  const from = orbitRig([wx + 0.6, 0, wz + 1.3], 19, 50, 0, 24);
  const to = orbitRig([bx * 0.4 + wx * 0.6 + 0.2, 0, bz * 0.4 + wz * 0.6 + 0.12], 7.2, 46, -8, 24);
  const rig = lerpRig(from, to, ramp(time, s0, 2.6, easeInOutCubic));
  const waK = ramp(time, waAt, 0.6, easeInOutCubic);
  const styleOf = (id: string) => {
    if (id === ST.WA) return { h: BASE_H + 0.05 * waK, fill: mixHex(BASE_FILL, C.coral, 0.8 * waK), edgeOpacity: 1, edgeWidth: 2.4 };
    if (OTHER_ACCENTS.includes(id as (typeof OTHER_ACCENTS)[number])) return { h: BASE_H + 0.18, fill: C.coral, edgeOpacity: 0.85 };
    return { h: BASE_H, fill: BASE_FILL, edgeOpacity: 0.8 };
  };
  const pB = project(rig, GEOM.toWorld(BENTON[0], BENTON[1] + R_ALBERS * 4.5, 0.15));
  const pW = project(rig, GEOM.toWorld((WA_BOX.x0 + WA_BOX.x1) / 2 - 10, WA_BOX.y0 + 25, 0.1));
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={3} />
      <MapStage rig={rig} styleOf={styleOf}>
        <Circles time={time} at={acresAt - 0.05} />
      </MapStage>
      <SerifLabel text="Washington" x={pW.x} y={pW.y} t={time} at={s0 + 0.6} size={60} weight={600} />
      <SerifLabel text="Benton County" x={pB.x} y={pB.y + 30} t={time} at={acresAt + 0.4} size={42} italic />
      <div style={{ position: "absolute", left: 90, top: 1080, display: "flex", gap: 60 }}>
        {[
          ["PRICE", "$131.4M", paidAt],
          ["ACRES", "8,080", acresAt],
          ["CLOSED", "2025", acresAt + 0.6],
        ].map(([label, value, at]) => {
          const a = ramp(time, at as number, 0.45, easeOutQuart);
          return (
            <div key={label as string} style={{ opacity: a, transform: `translateY(${(1 - a) * 18}px)` }}>
              <div style={{ fontFamily: FONT.mono, fontSize: 22, letterSpacing: 3, color: C.greyText, marginBottom: 6 }}>{label}</div>
              <div style={{ fontFamily: FONT.grotesk, fontWeight: 800, fontSize: 70, letterSpacing: -1.5, color: C.white, borderLeft: `5px solid ${C.coral}`, paddingLeft: 16, lineHeight: 1 }}>{value}</div>
            </div>
          );
        })}
      </div>
      <SourceLine text="Tri-City Business News, Jun 12, 2025 · circles not to scale" y={1240} t={time} at={paidAt + 0.3} />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- outro

const SOURCES = ["The Land Report", "USDA NASS", "The Associated Press", "NBC News", "Reuters", "Tri-City Business News", "GeekWire", "AgFunderNews", "Agweek"];

const MiniCard: React.FC<{ title: string; light?: boolean }> = ({ title, light }) => (
  <div style={{ width: 300, height: 190, background: light ? C.light : "#3A3A3A", border: `2px solid ${light ? "#cfcfcf" : "#555"}`, padding: 22, boxSizing: "border-box" }}>
    <div style={{ fontFamily: FONT.grotesk, fontWeight: 700, fontSize: 24, lineHeight: 1.15, color: light ? "#2A2A2A" : "#fff" }}>{title}</div>
    <div style={{ marginTop: 14, height: 10, width: 140, background: C.highlighter }} />
    <div style={{ marginTop: 12, height: 8, width: 200, background: light ? "#ccc" : "#666" }} />
  </div>
);

export const Outro: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  const paperAt = T.w(21, "paper") - 0.05;
  const steadyAt = T.w(21, "steady");
  const blackAt = T.line(21).t1 + 0.35;
  const settle = ramp(time, s0, steadyAt - s0, easeInOutCubic);
  const rig = orbitRig([0, 0, 1.6 - 0.2 * settle], 47 - 4 * settle, 54 - 4 * settle, 0, 24);
  const styleOf = (id: string) => {
    const accent = Object.values(ST).includes(id as (typeof ST)[keyof typeof ST]);
    return accent ? { h: BASE_H + 0.2, fill: C.coral, edgeOpacity: 0.9 } : { h: BASE_H, fill: BASE_FILL, edgeOpacity: 0.75 };
  };
  const labels: [string, string][] = [
    [ST.WA, "WA"],
    [ST.ND, "ND"],
    [ST.NE, "NE"],
    [ST.AR, "AR"],
    [ST.LA, "LA"],
  ];
  const black = ramp(time, blackAt, 0.7, easeInOutCubic);
  const docs = [0, 1, 2, 3].map((k) => ramp(time, paperAt + k * 0.18, 0.5, easeOutQuart));
  const endA = ramp(time, blackAt + 0.6, 0.6, easeOutQuart);
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={0} />
      <MapStage rig={rig} styleOf={styleOf} />
      {labels.map(([id, ab], i) => {
        const p = project(rig, GEOM.center(id, BASE_H + 0.2));
        return <MonoTag key={id} text={ab} x={p.x} y={p.y - 30} align="center" t={time} at={s0 + 0.3 + i * 0.1} size={24} color={C.white} bg="rgba(30,30,30,0.7)" />;
      })}
      {/* the paper trail, stacked in the lower-left corner */}
      <div style={{ position: "absolute", left: 90, top: 1110 }}>
        {[
          <div key="d" style={{ transform: "scale(0.3)", transformOrigin: "0 0" }}>
            <Deed t={99} at={0} strikeAt={0} />
          </div>,
          <MiniCard key="a" title="Farmer Bill" />,
          <MiniCard key="b" title="North Dakota AG clears farmland purchase…" />,
          <MiniCard key="c" title="“There isn't some grand scheme involved.”" light />,
        ].map((el, k) => (
          <div
            key={k}
            style={{
              position: "absolute",
              left: k * 34,
              top: -k * 26 + (1 - docs[k]) * 60,
              opacity: docs[k],
              transform: `rotate(${[-6, 4, -3, 5][k]}deg)`,
              filter: "drop-shadow(0 10px 18px rgba(0,0,0,0.45))",
            }}
          >
            {el}
          </div>
        ))}
      </div>
      <SerifLabel text="the paper trail" x={520} y={1215} t={time} at={paperAt + 0.5} size={48} italic align="left" />
      <SourceLine text="Acreage: The Land Report, 2021 and 2026" y={1290} x={520} t={time} at={s0 + 0.6} />
      {/* fade to black, then the sources card */}
      <AbsoluteFill style={{ background: "#000", opacity: black }} />
      {endA > 0 ? (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: endA }}>
          <div style={{ textAlign: "center", padding: "0 100px", transform: "translateY(-120px)" }}>
            <div style={{ fontFamily: FONT.mono, fontSize: 26, letterSpacing: 6, color: C.greyText, marginBottom: 34 }}>SOURCES</div>
            {SOURCES.map((s) => (
              <div key={s} style={{ fontFamily: FONT.grotesk, fontWeight: 600, fontSize: 44, color: C.ice, lineHeight: 1.45 }}>
                {s}
              </div>
            ))}
            <div style={{ marginTop: 70, fontFamily: FONT.serif, fontStyle: "italic", fontWeight: 700, fontSize: 46, color: "rgba(255,255,255,0.75)" }}>{HANDLE}</div>
          </div>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};
