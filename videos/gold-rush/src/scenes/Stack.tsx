// Lines 10-12 (3D set piece): China's official reserves as a stack of bars
// (1 bar = 50 t) that grows while "two thousand four hundred and thirty-five
// tonnes" is spoken; the 8.1% donut; then what is not reported: the WGC's Q3
// split (hatched = estimate) and Goldman's May estimate, while a ghost stack
// (outline only, size unknown) appears on top.
// Line 17 (close): the same stack and ghost, "nobody can freeze" / "how much".

import React from "react";
import { AbsoluteFill } from "remotion";
import { BigStat, SerifLabel } from "../../../vox-kit/LineArt";
import { ChartTitle, SourceLine } from "../../../vox-kit/charts";
import { Donut, EstimateTag, StackedBar, VBars } from "../../../vox-kit/dataviz";
import { C, FONT, easeInOutCubic, easeOutCubic, easeOutQuart, ramp } from "../../../vox-kit/tokens";
import { Stage, orbitRig, type Rig } from "../../../vox-kit/three/Stage";
import { GoldBars3D, stackTop } from "../../../vox-kit/three/GoldBars3D";
import { T } from "../timeline";
import { Backdrop, Padlock, PinLabel, STACK, pre, type SceneProps } from "./common";

const OFFICIAL = 2435.4 / 50; // 48.7 bars
const GHOST = 18;

const ChinaStack: React.FC<{ rig: Rig; count: number; ghost: number; pulse?: number }> = ({ rig, count, ghost, pulse = 0 }) => (
  <Stage rig={rig}>
    <GoldBars3D count={count} max={49} layout={STACK} fill={C.goldHot} drop={1.8} />
    <GoldBars3D count={ghost} max={GHOST} skip={49} layout={STACK} ghost fill={C.goldPale} edge={C.goldPale} edgeWidth={1.6} opacity={0.75 + 0.25 * pulse} drop={0.9} />
  </Stage>
);

const Panel: React.FC<{ t: number; at: number; out: number; children: React.ReactNode }> = ({ t, at, out, children }) => {
  const a = ramp(t, at, 0.35, easeOutQuart) * (1 - ramp(t, out, 0.3));
  if (a <= 0) return null;
  return <div style={{ position: "absolute", inset: 0, opacity: a, transform: `translateY(${(1 - a) * 18}px)` }}>{children}</div>;
};

export const StackScene: React.FC<SceneProps> = ({ time, s0, s1 }) => {
  const t = time - s0;
  const twoAt = T.w(10, "two");
  const tonAt = T.wEnd(10, "tonnes");
  const onlyAt = T.w(10, "Only");
  const l11 = T.line(11).t0;
  const cbAt = T.w(11, "central-bank");
  const unrepAt = T.w(11, "unreported");
  const wgcAt = T.w(11, "World");
  const l12 = T.line(12).t0;
  const estAt = T.w(12, "estimated");
  const fiveAt = T.w(12, "five");
  const anAt = T.w(12, "An");

  // bars track the spoken number (1 bar = 50 t); the count starts just before the cut so the first frame already has a stack
  const cFrom = s0 - 0.6;
  const cK = ramp(time, cFrom, tonAt + 0.1 - cFrom, easeOutCubic);
  const count = OFFICIAL * cK;
  const ghost = GHOST * ramp(time, estAt, 1.6, easeInOutCubic);
  const yaw = -34 + 58 * ramp(time, s0, s1 - s0, (x) => x);
  const rig = orbitRig([0, 0.85 + 0.75 * ramp(time, estAt - 0.3, 1.5, easeInOutCubic), 0], 23 + 2 * ramp(time, estAt - 0.3, 1.5, easeInOutCubic), 22, yaw, 24);
  const topY = stackTop(Math.max(1, Math.min(49, count)), STACK);
  const pulse = 0.5 + 0.5 * Math.sin((time - anAt) * 6) * ramp(time, anAt, 0.2);
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={0} />
      <ChinaStack rig={rig} count={count} ghost={ghost} pulse={time > anAt ? pulse : 0} />

      {/* L10: official holdings */}
      <Panel t={time} at={pre(s0)} out={l11 - 0.2}>
        <SerifLabel text="People’s Bank of China" x={90} y={290} align="left" t={time} at={pre(s0)} size={54} weight={600} />
        <BigStat value={Math.round(2435 * cK).toLocaleString("en-US")} unit="t" sub="OFFICIAL · END-OCT 2026" x={90} y={440} align="left" t={time} at={pre(s0)} size={150} color={C.goldHot} />
        <Donut share={0.081} cx={850} cy={450} r={96} thick={30} color={C.goldHot} t={time} at={onlyAt - 0.15} label="8.1%" sub="OF FX RESERVES" />
      </Panel>
      <PinLabel rig={rig} at3={[0, topY, 0]} name="Reported" sub="1 BAR = 50 t" t={time} at={tonAt} out={estAt} size={34} dx={-150} dy={-20} align="right" />
      <SourceLine text="Source: World Gold Council, China market update, Nov 17, 2026" y={1310} align="center" t={time} at={pre(s0)} out={l11 - 0.2} />

      {/* L11: global split, Q3 2026 */}
      <Panel t={time} at={l11 - 0.15} out={l12 - 0.2}>
        <ChartTitle title="All central-bank buying, Q3 2026" source="Source: World Gold Council, Gold Demand Trends Q3 2026, Nov 3, 2026" y={250} t={time} at={l11 - 0.15} />
        <StackedBar
          x={90}
          y={470}
          w={900}
          h={86}
          total={321.2}
          t={time}
          segments={[
            { value: 120, color: C.goldHot, label: "120 t", sub: "REPORTED", at: cbAt - 0.1 },
            { value: 201.2, color: C.goldPale, hatch: true, label: "~201 t", sub: "UNREPORTED", at: unrepAt - 0.1 },
          ]}
        />
        <EstimateTag x={990} y={440} align="right" t={time} at={unrepAt + 0.3} />
        <div style={{ position: "absolute", left: 90, top: 680, fontFamily: FONT.grotesk, fontWeight: 700, fontSize: 40, color: C.white, opacity: ramp(time, wgcAt - 0.1, 0.4) }}>
          ~63% unreported <span style={{ fontFamily: FONT.mono, fontWeight: 500, fontSize: 24, letterSpacing: 2, color: C.greyText, marginLeft: 12 }}>WGC ESTIMATE</span>
        </div>
      </Panel>

      {/* L12: China, May 2026: reported vs Goldman's estimate */}
      <Panel t={time} at={l12 - 0.15} out={s1 + 1}>
        <ChartTitle title="China’s gold buying, May 2026" source="Source: Goldman Sachs note, as reported by InvestingLive, Jul 19, 2026" y={250} t={time} at={l12 - 0.15} />
        <VBars
          x={240}
          y={440}
          w={600}
          h={240}
          max={52}
          t={time}
          bars={[
            { label: "Reported", sub: "PBoC", value: 10, at: l12 - 0.1, valueLabel: "10 t", color: C.goldHot },
            { label: "Estimate", sub: "GOLDMAN SACHS", value: 48, at: fiveAt - 0.2, valueLabel: ">48 t", hatch: true, color: C.goldPale },
          ]}
        />
        <EstimateTag x={808} y={600} align="left" t={time} at={fiveAt + 0.3} size={anAt < time ? 26 : 22} />
      </Panel>
      <PinLabel rig={rig} at3={[0, stackTop(49 + GHOST * 0.9, STACK), 0]} name="Unreported?" sub="SIZE UNKNOWN" t={time} at={estAt + 1.2} accent={C.goldPale} size={32} dx={150} dy={-10} align="left" />
    </AbsoluteFill>
  );
};

export const End: React.FC<SceneProps> = ({ time, s0, s1 }) => {
  const t = time - s0;
  const freezeAt = T.w(17, "freeze");
  const notAt = T.w(17, "What's", 1);
  const chinaAt = T.w(17, "China");
  const k = ramp(time, s0, s1 - s0, easeInOutCubic);
  const rig = orbitRig([0, 1.25 - 0.15 * k, 0], 25 - 2.5 * k, 20 + 4 * k, 24 + 18 * k, 24);
  const pulse = 0.5 + 0.5 * Math.sin((time - chinaAt) * 6) * ramp(time, chinaAt, 0.3);
  return (
    <AbsoluteFill>
      <Backdrop t={t + 20} layout={0} />
      <ChinaStack rig={rig} count={49} ghost={GHOST} pulse={time > chinaAt ? pulse : 0} />
      <SerifLabel text="What’s clear" x={90} y={270} align="left" t={time} at={pre(s0)} size={46} italic color={C.greyText} />
      <div style={{ position: "absolute", left: 90, top: 310, width: 640, fontFamily: FONT.grotesk, fontWeight: 800, fontSize: 64, lineHeight: 1.08, color: C.white, opacity: ramp(time, pre(s0) + 0.2, 0.4) }}>
        An asset nobody can freeze
      </div>
      <Padlock x={880} y={380} s={0.8} t={time} at={pre(s0) + 0.3} struck={ramp(time, freezeAt, 0.4, easeOutQuart)} />
      <SerifLabel text="What isn’t" x={90} y={560} align="left" t={time} at={notAt - 0.1} size={46} italic color={C.greyText} />
      <div style={{ position: "absolute", left: 90, top: 600, width: 900, fontFamily: FONT.grotesk, fontWeight: 800, fontSize: 64, lineHeight: 1.08, color: C.goldPale, opacity: ramp(time, notAt, 0.4) }}>
        How much gold China really holds
      </div>
      <PinLabel rig={rig} at3={[0, stackTop(49, STACK) * 0.6, 0]} name="2,435 t reported" t={time} at={notAt + 0.3} size={32} dx={-190} dy={30} align="right" />
      <PinLabel rig={rig} at3={[0, stackTop(49 + GHOST, STACK), 0]} name="Real total: unknown" t={time} at={chinaAt - 0.2} size={34} accent={C.goldPale} dx={140} dy={-10} align="left" />
    </AbsoluteFill>
  );
};
