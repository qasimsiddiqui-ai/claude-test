// Line 4 (3D map): "After Russia invaded Ukraine, the West froze about $300
// billion of Russian assets." Russia rises in grey, Western Europe lights up
// as "the West", a padlock snaps shut over it and the ~$300 bn tag lands,
// while Russia's top takes a hatch (frozen).
// Line 5 (split): money held abroad (padlocked documents) vs gold in your own
// vault (a 3D stack in a line-art vault frame).

import React from "react";
import { AbsoluteFill } from "remotion";
import { BigStat, DrawPath, MonoTag, SerifLabel } from "../../../vox-kit/LineArt";
import { SourceLine } from "../../../vox-kit/charts";
import { C, easeInOutCubic, easeOutQuart, ramp } from "../../../vox-kit/tokens";
import { Stage, lerpRig, orbitRig, project } from "../../../vox-kit/three/Stage";
import { WorldMap3D } from "../../../vox-kit/three/WorldMap3D";
import { GoldBars3D } from "../../../vox-kit/three/GoldBars3D";
import { T } from "../timeline";
import { BASE_FILL, BASE_H, Backdrop, DocStack, ID, MAP_BBOX, PinLabel, Padlock, STACK, WEST, WGEOM, mixHex, pre, type SceneProps } from "./common";

const ACTIVE = [ID.RU, ID.UA, ...WEST];

export const Freeze: React.FC<SceneProps> = ({ time, s0, s1 }) => {
  const t = time - s0;
  const ruAt = T.w(4, "Russia");
  const uaAt = T.w(4, "Ukraine");
  const westAt = T.w(4, "West");
  const frozeAt = T.w(4, "froze");
  const numAt = T.w(4, "three");

  const a = orbitRig(WGEOM.toWorld(38, 54), 25, 56, -4, 24);
  const b = orbitRig(WGEOM.toWorld(22, 51), 21, 52, 4, 24);
  const rig = lerpRig(a, b, ramp(time, s0, s1 - s0, easeInOutCubic));

  const ru = ramp(time, ruAt - 0.1, 0.7, easeInOutCubic);
  const west = ramp(time, westAt - 0.1, 0.6, easeInOutCubic);
  const frozen = ramp(time, frozeAt + 0.2, 0.6);
  const styleOf = (id: string) => {
    if (id === ID.RU) return { h: BASE_H + 0.22 * ru, fill: mixHex(BASE_FILL, "#6A6A6A", ru), hatch: 0.55 * frozen, hatchColor: "#CFCFCF", edgeOpacity: 0.9 };
    if (id === ID.UA) return { h: BASE_H, fill: mixHex(BASE_FILL, "#4A4A4A", ramp(time, uaAt, 0.4)), edgeOpacity: 0.7 };
    return { h: BASE_H + 0.08 * west, fill: mixHex(BASE_FILL, "#8C8C8C", west), edgeOpacity: 0.85 };
  };
  const lockP = project(rig, WGEOM.toWorld(7, 49, 0.1));
  return (
    <AbsoluteFill>
      <Backdrop t={t + 3} layout={1} />
      <Stage rig={rig}>
        <WorldMap3D geom={WGEOM} active={ACTIVE} styleOf={styleOf} base={{ h: BASE_H, fill: BASE_FILL, edgeOpacity: 0.4 }} bbox={MAP_BBOX} />
      </Stage>
      <PinLabel rig={rig} at3={WGEOM.toWorld(46, 57, 0.25)} name="Russia" t={time} at={ruAt} accent="#9A9A9A" size={48} />
      <PinLabel rig={rig} at3={WGEOM.toWorld(31, 49, 0.05)} name="Ukraine" t={time} at={uaAt} accent="#9A9A9A" size={34} dy={10} />
      <PinLabel rig={rig} at3={WGEOM.toWorld(2, 47, 0.1)} name="The West" t={time} at={westAt} accent={C.white} size={40} dx={-70} dy={-110} />
      <Padlock x={lockP.x} y={lockP.y - 10} s={0.9} t={time} at={westAt + 0.1} lockAt={frozeAt + 0.1} />
      <BigStat value="~$300 bn" sub="RUSSIAN ASSETS FROZEN" x={540} y={420} t={time} at={numAt - 0.1} size={150} color={C.white} />
      <MonoTag text="FEBRUARY 2022 →" x={540} y={290} align="center" t={time} at={pre(s0)} size={28} color={C.greyText} cps={60} />
      <SourceLine text="Reuters via Kitco News, Nov 27, 2025" y={1290} align="center" t={time} at={numAt + 0.4} />
    </AbsoluteFill>
  );
};


export const Abroad: React.FC<SceneProps> = ({ time, s0, s1 }) => {
  const t = time - s0;
  const goldAt = T.w(5, "Gold");
  const frozenAt = T.w(5, "frozen");
  const vaultAt = T.w(5, "vault");
  // the stack sits low in frame: camera target is raised above it
  const rig = orbitRig([0, 1.45, 0], 25 - 1.5 * ramp(time, s0, s1 - s0, easeInOutCubic), 22, -24 + 16 * ramp(time, s0, s1 - s0), 24);
  const g = 0.35 + 0.65 * ramp(time, goldAt - 0.1, 0.5, easeOutQuart);
  // vault frame (2D, drawn on around the 3D stack)
  const vx = 150, vy = 930, vw = 780, vh = 420;
  const vaultD = `M ${vx} ${vy + vh} L ${vx} ${vy + 40} Q ${vx} ${vy} ${vx + 40} ${vy} L ${vx + vw - 40} ${vy} Q ${vx + vw} ${vy} ${vx + vw} ${vy + 40} L ${vx + vw} ${vy + vh}`;
  return (
    <AbsoluteFill>
      <Backdrop t={t + 6} layout={3} />
      {/* top half: held abroad */}
      <DocStack x={330} y={470} s={0.95} t={time} at={pre(s0)} />
      <Padlock x={470} y={560} s={0.75} t={time} at={pre(s0)} lockAt={frozenAt} />
      <SerifLabel text="Held abroad" x={640} y={400} align="left" t={time} at={pre(s0)} size={58} weight={600} />
      <MonoTag text="CAN BE FROZEN" x={642} y={480} t={time} at={frozenAt - 0.1} size={28} color={C.greyText} boxed />
      {/* divider */}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <DrawPath d="M 120 770 L 960 770" t={time} at={pre(s0)} dur={0.5} stroke="rgba(255,255,255,0.25)" width={3} dash="10 10" />
        <DrawPath d={vaultD} t={time} at={pre(s0)} dur={0.7} stroke={C.gold} width={6} opacity={0.4 + 0.6 * ramp(time, goldAt - 0.1, 0.4)} />
      </svg>
      {/* bottom half: gold in your own vault */}
      <div style={{ position: "absolute", inset: 0, opacity: g }}>
        <Stage rig={rig}>
          <GoldBars3D count={24} max={24} layout={STACK} fill={mixHex("#6E5F38", C.goldHot, ramp(time, goldAt - 0.1, 0.5))} />
        </Stage>
      </div>
      <SerifLabel text="Gold in your own vault" x={540} y={870} t={time} at={goldAt} size={58} weight={600} color={C.goldPale} />
      <MonoTag text="CAN’T BE FROZEN" x={540} y={1300} align="center" t={time} at={vaultAt} size={28} color={C.goldHot} boxed />
    </AbsoluteFill>
  );
};
