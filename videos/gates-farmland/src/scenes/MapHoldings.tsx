// Lines 7-9: the holdings on the tilted 3D map. 275,000 acres in 17 states
// (no states filled: the full list is not published), then the camera pushes
// in as Louisiana, Arkansas and Nebraska rise in coral with their 2021 acreages
// and the crops are named, then slides north to North Dakota.

import React from "react";
import { AbsoluteFill } from "remotion";
import { BigStat, MonoTag, SerifLabel, countUp } from "../../../vox-kit/LineArt";
import { SourceLine } from "../../../vox-kit/charts";
import { C, FONT, easeInOutCubic, easeOutQuart, ramp } from "../../../vox-kit/tokens";
import { lerpRig, orbitRig, project, type Rig } from "../../../vox-kit/three/Stage";
import { T } from "../timeline";
import { ACRES_2021, BASE_FILL, BASE_H, GEOM, ST, mixHex } from "../map";
import { Backdrop, MapStage, type SceneProps } from "./common";
import { CropIcon } from "./icons";

const RISE = 0.42;

const StateLabel: React.FC<{ rig: Rig; id: string; h: number; name: string; sub?: string; t: number; at: number; out?: number; dx?: number; dy?: number; align?: "left" | "right" | "center" }> = ({
  rig,
  id,
  h,
  name,
  sub,
  t,
  at,
  out,
  dx = 0,
  dy = -70,
  align = "center",
}) => {
  const p = project(rig, GEOM.center(id, h));
  const a = ramp(t, at, 0.4, easeOutQuart) * (out === undefined ? 1 : 1 - ramp(t, out, 0.35));
  if (a <= 0) return null;
  const tx = align === "center" ? "-50%" : align === "right" ? "-100%" : "0";
  return (
    <div style={{ position: "absolute", left: p.x + dx, top: p.y + dy, transform: `translate(${tx}, calc(-100% + ${(1 - a) * 12}px))`, opacity: a, textAlign: align, whiteSpace: "nowrap" }}>
      <div style={{ display: "inline-block", background: "rgba(28,28,28,0.78)", padding: "6px 14px 8px", borderLeft: `4px solid ${C.coral}` }}>
        <div style={{ fontFamily: FONT.serif, fontWeight: 600, fontSize: 44, color: C.white }}>{name}</div>
        {sub ? <div style={{ fontFamily: FONT.mono, fontWeight: 500, fontSize: 24, letterSpacing: 2, color: C.pink, marginTop: 2 }}>{sub}</div> : null}
      </div>
    </div>
  );
};

export const MapHoldings: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  // cue times
  const reportAt = T.w(7, "Land") - 0.1;
  const countFrom = T.w(7, "two");
  const countTo = T.wEnd(7, "acres");
  const mostlyAt = T.w(7, "mostly");
  const statesAt = T.w(7, "seventeen");
  const l8 = T.line(8).t0;
  const cottonAt = T.w(8, "Cottonwood") - 0.1;
  const laAt = T.w(8, "manages") - 0.1;
  const arAt = laAt + 0.35;
  const neAt = laAt + 0.7;
  const soyAt = T.w(8, "soybeans");
  const riceAt = T.w(8, "rice");
  const potAt = T.w(8, "potatoes");
  const l9 = T.line(9).t0;
  const ndAt = T.w(9, "North");
  const legalAt = T.w(9, "legal");

  // camera: overview -> push toward the south-central states -> slide north to ND
  const wide = orbitRig([0, 0, -0.35 + 0.2 * ramp(time, s0, l8 - s0)], 44 - 2 * ramp(time, s0, l8 - s0), 50, 0, 24);
  const [sx, , sz] = GEOM.toWorld(545, 320);
  const south = orbitRig([sx, 0, sz + 0.55], 25 - 1.5 * ramp(time, l8 + 1.6, 5), 46, -8, 24);
  const [nx, , nz] = GEOM.toWorld(480, 150);
  const north = orbitRig([nx, 0, nz + 0.1], 26 - 1.5 * ramp(time, l9 + 1, 3), 52, 4, 24);
  const k1 = ramp(time, l8 - 0.3, 1.9, easeInOutCubic);
  const k2 = ramp(time, l9 - 0.4, 1.6, easeInOutCubic);
  const rig = lerpRig(lerpRig(wide, south, k1), north, k2);

  const rise = (at: number) => ramp(time, at, 0.7, easeInOutCubic);
  const accents: Record<string, number> = { [ST.LA]: rise(laAt), [ST.AR]: rise(arAt), [ST.NE]: rise(neAt), [ST.ND]: rise(ndAt) };
  const styleOf = (id: string) => {
    const k = accents[id] ?? 0;
    return { h: BASE_H + RISE * k, fill: mixHex(BASE_FILL, C.coral, k), edgeOpacity: 0.85 };
  };
  const hAt = (id: string) => BASE_H + RISE * (accents[id] ?? 0);

  const textOut = l8 - 0.2;
  const l8Out = l9 - 0.3;
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={1} />
      <MapStage rig={rig} styleOf={styleOf} />

      {/* L7: the count */}
      <MonoTag text="THE LAND REPORT 100 · 2026" x={540} y={300} align="center" t={time} at={reportAt} out={textOut} size={26} color={C.greyText} cps={50} />
      <BigStat value={countUp(time, countFrom, countTo - countFrom, 275000)} unit="acres" x={540} y={430} t={time} at={countFrom - 0.1} out={textOut} size={150} />
      <MonoTag text="MOSTLY FARMLAND" x={540} y={545} align="center" t={time} at={mostlyAt} out={textOut} size={26} color={C.greyText} />
      <SerifLabel text={<>in <b>17</b> states</>} x={540} y={625} t={time} at={statesAt} out={textOut} size={62} italic />
      <SourceLine text="The Land Report, 2026 Land Report 100" y={1250} align="center" t={time} at={countFrom + 0.4} out={textOut} />

      {/* L8: Cottonwood Ag, three states, crops */}
      <SerifLabel text="Cottonwood Ag" x={540} y={300} t={time} at={cottonAt} out={l8Out} size={76} weight={600} />
      <MonoTag text="CASCADE UNIT · FARM MANAGER" x={540} y={372} align="center" t={time} at={cottonAt + 0.2} out={l8Out} size={24} color={C.greyText} cps={50} />
      <StateLabel rig={rig} id={ST.LA} h={hAt(ST.LA)} name="Louisiana" sub={`${ACRES_2021.LA} ACRES`} t={time} at={laAt + 0.2} out={l8Out} dx={70} dy={150} align="left" />
      <StateLabel rig={rig} id={ST.AR} h={hAt(ST.AR)} name="Arkansas" sub={`${ACRES_2021.AR} ACRES`} t={time} at={arAt + 0.2} out={l8Out} dx={90} dy={-10} align="left" />
      <StateLabel rig={rig} id={ST.NE} h={hAt(ST.NE)} name="Nebraska" sub={`${ACRES_2021.NE} ACRES`} t={time} at={neAt + 0.2} out={l8Out} dx={-40} dy={-70} align="center" />
      <MonoTag text="ACRES AS OF 2021" x={540} y={445} align="center" t={time} at={neAt + 0.5} out={l8Out} size={22} color={C.pink} />
      <CropIcon kind="soybeans" label="soybeans" x={230} y={1170} t={time} at={soyAt - 0.1} out={l8Out} />
      <CropIcon kind="rice" label="rice" x={540} y={1170} t={time} at={riceAt - 0.1} out={l8Out} />
      <CropIcon kind="potatoes" label="potatoes" x={850} y={1170} t={time} at={potAt - 0.1} out={l8Out} />
      <SourceLine text="GeekWire / The Land Report, Jan 2021; NBC News, 2021" y={1295} align="center" t={time} at={laAt + 0.5} out={l8Out} />

      {/* L9: North Dakota */}
      <StateLabel rig={rig} id={ST.ND} h={hAt(ST.ND)} name="North Dakota" t={time} at={ndAt + 0.15} dy={-60} />
      <SerifLabel text="how it’s farmed" x={540} y={330} t={time} at={T.w(9, "how") - 0.1} size={58} italic />
      {(() => {
        const p = project(rig, GEOM.center(ST.ND, hAt(ST.ND)));
        const k = ramp(time, legalAt - 0.15, 0.45, easeOutQuart);
        return k > 0 ? (
          <div style={{ position: "absolute", left: p.x + 190, top: p.y - 40, transform: `translate(-50%, -50%) scale(${0.8 + 0.2 * k})`, opacity: k, textAlign: "center" }}>
            <div style={{ fontFamily: FONT.serif, fontWeight: 600, fontSize: 230, lineHeight: 0.9, color: C.coral, textShadow: "0 8px 30px rgba(0,0,0,0.5)" }}>§</div>
          </div>
        ) : null;
      })()}
      <MonoTag text="A LEGAL QUESTION" x={540} y={420} align="center" t={time} at={legalAt - 0.1} size={30} color={C.body} boxed cps={40} />
    </AbsoluteFill>
  );
};
