// Lines 13-14 (3D map): Poland rises in gold (700 t held, Oct 2026) and the
// Reuters card with the governor's quote; then the camera pulls back east as
// the Q3 2026 buyers extrude by tonnes bought (China, Poland, Kazakhstan,
// Uzbekistan, Czechia) and Russia goes grey and hatched (a seller), with the
// ranked bars above.

import React from "react";
import { AbsoluteFill } from "remotion";
import { ArticleCard } from "../../../vox-kit/ArticleCard";
import { BigStat, SerifLabel } from "../../../vox-kit/LineArt";
import { ChartTitle, SourceLine } from "../../../vox-kit/charts";
import { RankBars } from "../../../vox-kit/dataviz";
import { C, easeInOutCubic, ramp } from "../../../vox-kit/tokens";
import { Stage, lerpRig, orbitRig } from "../../../vox-kit/three/Stage";
import { WorldMap3D } from "../../../vox-kit/three/WorldMap3D";
import { T } from "../timeline";
import { BASE_FILL, BASE_H, Backdrop, ID, MAP_BBOX, PinLabel, WGEOM, mixHex, pre, type SceneProps } from "./common";

/** Q3 2026 net purchases, tonnes (WGC Gold Demand Trends Q3 2026). */
const Q3 = { CN: 63, PL: 40, KZ: 14, UZ: 14, CZ: 5, RU: -19 };
const H_PER_T = 0.012;
const ACTIVE = [ID.RU, ID.PL, ID.CZ, ID.KZ, ID.UZ, ID.CN];

export const Buyers: React.FC<SceneProps> = ({ time, s0, s1 }) => {
  const t = time - s0;
  const plAt = T.w(13, "Poland");
  const sevenAt = T.w(13, "seven");
  const govAt = T.w(13, "its") - 0.25;
  const noAt = T.w(13, "no");
  const l14 = T.line(14).t0;
  const kzAt = T.w(14, "Kazakhstan");
  const uzAt = T.w(14, "Uzbekistan");
  const czAt = T.w(14, "Czech");
  const ruAt = T.w(14, "Russia");

  const near = orbitRig(WGEOM.toWorld(21, 55.5), 14, 52, -6, 24);
  const far = orbitRig(WGEOM.toWorld(66, 55), 44, 56, 0, 24);
  const k = ramp(time, l14 - 0.6, 1.6, easeInOutCubic);
  const rig = lerpRig(lerpRig(orbitRig(WGEOM.toWorld(23, 56), 15.5, 52, -10, 24), near, ramp(time, s0, l14 - s0, easeInOutCubic)), far, k);

  const rise = (at: number) => ramp(time, at - 0.1, 0.7, easeInOutCubic);
  const lvl: Record<string, number> = {
    [ID.PL]: rise(plAt),
    [ID.CN]: rise(l14 - 0.2),
    [ID.KZ]: rise(kzAt),
    [ID.UZ]: rise(uzAt),
    [ID.CZ]: rise(czAt),
  };
  const tonnes: Record<string, number> = { [ID.PL]: Q3.PL, [ID.CN]: Q3.CN, [ID.KZ]: Q3.KZ, [ID.UZ]: Q3.UZ, [ID.CZ]: Q3.CZ };
  const ru = ramp(time, ruAt - 0.1, 0.5);
  const styleOf = (id: string) => {
    if (id === ID.RU) return { h: BASE_H, fill: mixHex(BASE_FILL, "#5E5E5E", ru), hatch: 0.6 * ru, hatchColor: "#BBBBBB", edgeOpacity: 0.6 + 0.3 * ru };
    const v = lvl[id] ?? 0;
    return { h: BASE_H + tonnes[id] * H_PER_T * v, fill: mixHex(BASE_FILL, C.goldHot, v), wall: mixHex(BASE_FILL, C.goldDeep, v), edgeOpacity: 0.95 };
  };
  const h = (id: string) => BASE_H + (tonnes[id] ?? 0) * H_PER_T * (lvl[id] ?? 0);
  const cardOut = l14 - 0.15;
  return (
    <AbsoluteFill>
      <Backdrop t={t + 9} layout={2} />
      <Stage rig={rig}>
        <WorldMap3D geom={WGEOM} active={ACTIVE} styleOf={styleOf} base={{ h: BASE_H, fill: BASE_FILL, edgeOpacity: 0.4 }} bbox={MAP_BBOX} />
      </Stage>

      {/* map labels */}
      <PinLabel rig={rig} at3={WGEOM.toWorld(19.4, 52.1, h(ID.PL))} name="Poland" sub={time < l14 ? "700 t HELD" : "+40 t"} t={time} at={plAt + 0.1} size={time < l14 ? 44 : 30} dy={-24} />
      <PinLabel rig={rig} at3={WGEOM.toWorld(15.3, 49.8, h(ID.CZ))} name="Czechia" t={time} at={czAt} size={26} dx={-30} dy={36} align="right" />
      <PinLabel rig={rig} at3={WGEOM.toWorld(67, 48.5, h(ID.KZ))} name="Kazakhstan" t={time} at={kzAt} size={30} dy={-14} />
      <PinLabel rig={rig} at3={WGEOM.toWorld(63.5, 41.4, h(ID.UZ))} name="Uzbekistan" t={time} at={uzAt} size={26} dx={-20} dy={44} align="right" />
      <PinLabel rig={rig} at3={WGEOM.toWorld(103, 35.5, h(ID.CN))} name="China" t={time} at={l14} size={32} dy={-10} />
      <PinLabel rig={rig} at3={WGEOM.toWorld(88, 54, BASE_H)} name="Russia" sub="SELLER" t={time} at={ruAt} accent="#9A9A9A" size={30} />

      {/* L13: Poland */}
      <SerifLabel text="Who else is buying?" x={540} y={400} t={time} at={pre(s0)} out={plAt - 0.15} size={76} weight={600} />
      <BigStat value="700 t" sub="POLAND’S GOLD RESERVES · OCT 2026" x={540} y={420} t={time} at={sevenAt - 0.1} out={govAt - 0.1} size={160} color={C.goldHot} />
      <SourceLine text="Source: Reuters via Kitco News, Nov 5, 2026" y={540} align="center" t={time} at={sevenAt + 0.3} out={govAt - 0.1} />
      <ArticleCard
        t={time - govAt}
        exitAt={cardOut - govAt}
        y={470}
        headline="Poland central bank chief leaves door open to more gold buying after hitting 700-ton target"
        outlet="Reuters via Kitco News"
        date="Nov 5, 2026"
        headlineSize={46}
        quote="“I see no reason why we should stop buying gold.”"
        quoteHighlight="no reason why we should stop buying gold."
        quoteHighlightAt={noAt - govAt}
        band="rgba(34,34,34,0.94)"
      />

      {/* L14: the ranking */}
      <div style={{ position: "absolute", inset: 0, opacity: ramp(time, l14 - 0.15, 0.3) }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 170, height: 640, background: "rgba(34,34,34,0.9)" }} />
        <ChartTitle title="Central-bank net buying, Q3 2026" source="Source: World Gold Council, Gold Demand Trends Q3 2026 · tonnes" y={225} t={time} at={l14 - 0.15} />
        <RankBars
          x={90}
          y={400}
          w={900}
          rowH={60}
          labelW={250}
          min={-25}
          max={70}
          t={time}
          size={32}
          format={(v) => `${v > 0 ? "+" : "−"}${Math.abs(v)} t`}
          rows={[
            { label: "China", value: Q3.CN, at: l14 - 0.1 },
            { label: "Poland", value: Q3.PL, at: l14 + 0.05 },
            { label: "Kazakhstan", value: Q3.KZ, at: kzAt - 0.1 },
            { label: "Uzbekistan", value: Q3.UZ, at: uzAt - 0.1 },
            { label: "Czech Rep.", value: Q3.CZ, at: czAt - 0.1 },
            { label: "Russia", value: Q3.RU, at: ruAt - 0.1 },
          ]}
        />
      </div>
    </AbsoluteFill>
  );
};

