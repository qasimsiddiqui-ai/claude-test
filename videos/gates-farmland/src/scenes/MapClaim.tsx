// Lines 3-4: "Soon, posts claimed he owned most of it. / So what does he own, and why?"
// A grey hatched "claim" floods most of the 3D map west to east, then drains;
// one coral question mark is left.

import React from "react";
import { AbsoluteFill } from "remotion";
import { C, FONT, easeInOutCubic, easeOutQuart, ramp } from "../../../vox-kit/tokens";
import { MonoTag } from "../../../vox-kit/LineArt";
import { SourceLine } from "../../../vox-kit/charts";
import { orbitRig, project } from "../../../vox-kit/three/Stage";
import { US_STATES } from "../../../vox-kit/geo/us-states";
import { T } from "../timeline";
import { BASE_FILL, BASE_H, GEOM, mixHex } from "../map";
import { Backdrop, MapStage, type SceneProps } from "./common";

// states the "claim" leaves untouched, so it reads as "most", not "all"
const SPARED = new Set(["23", "33", "50", "25", "44", "09", "12", "36", "34", "10", "24", "11"]);

const xs = US_STATES.map((s) => GEOM.center(s.id)[0]);
const minX = Math.min(...xs);
const maxX = Math.max(...xs);

export const MapClaim: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  const floodAt = T.w(3, "claimed");
  const drainAt = T.w(4, "what");
  const whyAt = T.w(4, "own") ;
  const intro = ramp(time, s0, 0.9, easeOutQuart);
  const rig = orbitRig([0, 0, 0.9 - 0.25 * ramp(time, s0, 4.5)], 45 - 3 * ramp(time, s0, 4.5), 52 + 6 * (1 - intro), 0, 24);
  const styleOf = (id: string) => {
    const x = (GEOM.center(id)[0] - minX) / (maxX - minX);
    const on = SPARED.has(id) ? 0 : ramp(time, floodAt + x * 0.9, 0.35);
    const off = ramp(time, drainAt + (1 - x) * 0.6, 0.35);
    const k = on * (1 - off);
    return { h: BASE_H * intro + 0.1 * k, fill: k > 0 ? mixHex(BASE_FILL, "#565656", k) : BASE_FILL, hatch: 0.7 * k, hatchColor: "#D8D8D8", edgeOpacity: 0.85 * intro };
  };
  const center = project(rig, GEOM.toWorld(487, 300, 0.1));
  const qa = ramp(time, whyAt, 0.5, easeOutQuart);
  const claimA = ramp(time, floodAt + 0.2, 0.5) * (1 - ramp(time, drainAt, 0.4));
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={1} />
      <MapStage rig={rig} styleOf={styleOf} />
      {/* the claim label */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 360, textAlign: "center", opacity: claimA, transform: `translateY(${(1 - claimA) * 14}px)` }}>
        <div style={{ fontFamily: FONT.serif, fontStyle: "italic", fontSize: 66, color: C.white }}>“most of America’s farmland”</div>
      </div>
      <MonoTag text="CLAIM" x={540} y={470} align="center" t={time} at={floodAt + 0.35} out={drainAt} boxed color="#C9C9C9" size={26} />
      <MonoTag text="REUTERS FACT CHECK, MAY 2022: FALSE" x={540} y={420} align="center" t={time} at={drainAt + 0.2} cps={55} size={26} color={C.body} />
      {qa > 0 ? (
        <div
          style={{
            position: "absolute",
            left: center.x,
            top: center.y - 40,
            transform: `translate(-50%, -100%) scale(${0.85 + 0.15 * easeInOutCubic(qa)})`,
            opacity: qa,
            fontFamily: FONT.serif,
            fontWeight: 600,
            fontSize: 190,
            lineHeight: 1,
            color: C.coral,
            textShadow: "0 6px 24px rgba(0,0,0,0.4)",
          }}
        >
          ?
        </div>
      ) : null}
      <SourceLine text="Claim checked by Reuters, May 2022" y={1235} align="center" t={time} at={drainAt + 0.4} />
    </AbsoluteFill>
  );
};
