// Chart scenes (HTML/SVG over the paper), all real series from RESEARCH.md §8:
//   CbBars  (L6)    central banks' net buying by year, with the 2010-21 average
//   Price   (L7-8)  gold price: LBMA PM period averages + the spot record and today,
//                   then the Reuters card ("fallen more than 34 percent")
//   Stairs  (L9)    PBoC official reserves, monthly staircase, 24-month streak in gold

import React from "react";
import { AbsoluteFill } from "remotion";
import { ArticleCard } from "../../../vox-kit/ArticleCard";
import { BigStat, MonoTag } from "../../../vox-kit/LineArt";
import { ChartTitle, SourceLine } from "../../../vox-kit/charts";
import { Annotation, DataLine, Dot, VBars } from "../../../vox-kit/dataviz";
import { C, FONT, easeInOutCubic, easeOutQuart, ramp } from "../../../vox-kit/tokens";
import { T } from "../timeline";
import { Backdrop, pre, type SceneProps } from "./common";

// ---- L6: central-bank buying ---------------------------------------------------

export const CbBars: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  const thouAt = T.w(6, "thousand");
  const doubleAt = T.w(6, "double");
  const paceAt = T.w(6, "pace");
  const bars = [
    { label: "2022", value: 1081.9, at: pre(s0) + 0.2, valueLabel: "1,082" },
    { label: "2023", value: 1050.8, at: pre(s0) + 0.5, valueLabel: "1,051" },
    { label: "2024", value: 1092.4, at: pre(s0) + 0.8, valueLabel: "1,092" },
    { label: "2025", value: 863.3, at: paceAt - 0.25, valueLabel: "863" },
    { label: "2026", value: 675.2, at: paceAt - 0.05, valueLabel: "675", outline: true, sub: "JAN–SEP" },
  ];
  const later = ramp(time, paceAt - 0.25, 0.3);
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={2} />
      <ChartTitle title="Central banks’ net gold buying" source="Source: World Gold Council, Gold Demand Trends (FY2023, FY2024, FY2025, Q3 2026)" y={250} t={time} at={pre(s0)} />
      <MonoTag text="TONNES PER YEAR" x={90} y={470} t={time} at={pre(s0)} size={22} color={C.greyText} cps={80} />
      <VBars
        bars={bars}
        max={1250}
        x={110}
        y={560}
        w={860}
        h={640}
        t={time}
        color={C.gold}
        refLines={[
          { value: 1000, label: "1,000 t", at: thouAt, color: "rgba(255,255,255,0.55)" },
          { value: 473, label: "2010–2021 AVERAGE · 473 t", at: doubleAt - 0.35, color: C.white },
        ]}
        dim={(i) => (i >= 3 ? 0.35 * later : 0)}
      />
      <BigStat value="×2.3" sub="2022–24 VS 2010–21 AVG" x={810} y={455} t={time} at={doubleAt + 0.1} size={84} color={C.goldHot} />
    </AbsoluteFill>
  );
};

// ---- L7-8: the price -------------------------------------------------------------

const AVG: [number, number][] = [
  [2022.5, 1800.09],
  [2023.5, 1940.54],
  [2024.5, 2386.2],
  [2025.5, 3431.5],
  [2025.875, 4135.2],
  [2026.125, 4873],
  [2026.375, 4506.29],
  [2026.625, 4262],
];
const PEAK: [number, number] = [2026.08, 5594.82];
const NOW: [number, number] = [2026.92, 3663.71];

export const Price: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  const janAt = T.w(7, "January");
  const peakAt = T.w(7, "peaked");
  const l8 = T.line(8).t0;
  const nowAt = T.w(8, "three");
  const downAt = T.w(8, "down");
  const cardAt = T.w(8, "sixty") - 0.05;
  const topOut = cardAt - 0.1;
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={0} />
      <div style={{ position: "absolute", inset: 0, opacity: 1 - ramp(time, topOut, 0.3) }}>
        <ChartTitle title="The gold price" source="Source: World Gold Council (LBMA PM averages); Reuters; CNBC" y={250} t={time} at={pre(s0)} />
      </div>
      <div style={{ position: "absolute", left: 90, top: 420, opacity: ramp(time, pre(s0), 0.4) * (1 - ramp(time, topOut, 0.3)), fontFamily: FONT.mono, fontSize: 22, letterSpacing: 1.5, color: C.greyText, lineHeight: 1.7 }}>
        <div>
          <span style={{ display: "inline-block", width: 44, height: 6, background: C.gold, verticalAlign: "middle", marginRight: 14 }} />
          LBMA PM AVERAGE (YEAR, THEN QUARTER)
        </div>
        <div>
          <span style={{ display: "inline-block", width: 18, height: 18, borderRadius: 9, background: C.goldHot, verticalAlign: "middle", margin: "0 26px 0 13px" }} />
          SPOT PRICE ON THE DAY
        </div>
      </div>
      <div style={{ position: "absolute", inset: 0 }}>
        <DataLine
          x={190}
          y={850}
          w={800}
          h={420}
          xDomain={[2022, 2027.6]}
          yDomain={[1000, 6000]}
          yTicks={[2000, 4000, 6000]}
          yFormat={(v) => `$${v.toLocaleString("en-US")}`}
          xTicks={[2022, 2023, 2024, 2025, 2026].map((y) => ({ v: y + 0.5, label: String(y) }))}
          t={time}
          axisAt={pre(s0)}
          series={[{ points: AVG, color: C.gold, width: 7, at: pre(s0), dur: janAt - pre(s0) + 0.3, area: "rgba(212,167,44,0.10)" }]}
          overlay={({ sx, sy }) => {
            const br = ramp(time, nowAt + 0.25, 0.6, easeInOutCubic);
            const guide = ramp(time, nowAt, 0.5, easeInOutCubic);
            return (
              <g>
                {guide > 0 ? <line x1={sx(PEAK[0])} x2={sx(PEAK[0]) + (sx(NOW[0]) - sx(PEAK[0])) * guide} y1={sy(PEAK[1])} y2={sy(PEAK[1])} stroke="rgba(255,255,255,0.4)" strokeWidth={3} strokeDasharray="8 8" /> : null}
                {br > 0 ? (
                  <g>
                    <line x1={sx(NOW[0])} x2={sx(NOW[0])} y1={sy(PEAK[1])} y2={sy(PEAK[1]) + (sy(NOW[1]) - sy(PEAK[1])) * br} stroke={C.white} strokeWidth={4} />
                    <path d={`M ${sx(NOW[0]) - 12} ${sy(NOW[1]) - 22} L ${sx(NOW[0])} ${sy(NOW[1]) - 4} L ${sx(NOW[0]) + 12} ${sy(NOW[1]) - 22}`} stroke={C.white} strokeWidth={4} fill="none" opacity={br >= 0.98 ? 1 : 0} />
                  </g>
                ) : null}
                <Dot cx={sx(PEAK[0])} cy={sy(PEAK[1])} t={time} at={peakAt - 0.1} color={C.goldHot} r={13} />
                <Dot cx={sx(NOW[0])} cy={sy(NOW[1])} t={time} at={nowAt} color={C.white} r={12} />
              </g>
            );
          }}
          labels={({ sx, sy }) => (
            <>
              <Annotation x={sx(PEAK[0]) - 20} y={sy(PEAK[1]) - 26} align="right" value="$5,595" sub="29 JAN 2026 · RECORD" t={time} at={peakAt} color={C.goldHot} size={52} />
              <Annotation x={sx(NOW[0]) - 26} y={sy(NOW[1]) + 20} align="right" anchor="below" value="$3,664" sub="2 DEC 2026" t={time} at={nowAt + 0.1} size={46} />
              <Annotation x={sx(NOW[0]) + 16} y={(sy(PEAK[1]) + sy(NOW[1])) / 2 + 20} align="left" value="−34.5%" t={time} at={nowAt + 0.7} size={40} />
            </>
          )}
        />
      </div>
      <SourceLine text="Prices: WGC (LBMA PM averages) · Reuters (record, spot) · CNBC (Dec 2, 9 a.m. ET)" y={1318} align="center" t={time} at={topOut} />
      <ArticleCard
        t={time - cardAt}
        y={480}
        headline="Gold’s bullish outlook remains bright, but rebound likely to be slow"
        outlet="Reuters via The Standard"
        date="Nov 30, 2026"
        headlineSize={50}
        quote="Bullion has fallen more than 34 percent since hitting a record high at US$5,594.82 in January."
        quoteHighlight="fallen more than 34 percent"
        quoteHighlightAt={downAt - cardAt}
      />
    </AbsoluteFill>
  );
};

// ---- L9: the PBoC staircase ----------------------------------------------------------

/** PBoC official gold reserves, tonnes, month-end Jan 2022 .. Oct 2026 (SAFE; RESEARCH.md Table 5C). */
const PBOC_T = [
  1948.3, 1948.3, 1948.3, 1948.3, 1948.3, 1948.3, 1948.3, 1948.3, 1948.3, 1948.3, 1980.4, 2010.5, // 2022
  2025.5, 2050.3, 2068.4, 2076.5, 2092.3, 2113.5, 2136.5, 2165.4, 2191.6, 2214.6, 2226.4, 2235.4, // 2023
  2245.4, 2257.5, 2262.5, 2264.3, 2264.3, 2264.3, 2264.3, 2264.3, 2264.3, 2264.3, 2269.3, 2279.6, // 2024
  2284.6, 2289.5, 2292.3, 2294.5, 2296.4, 2298.5, 2300.4, 2302.3, 2303.5, 2304.5, 2305.4, 2306.3, // 2025
  2307.6, 2308.5, 2313.5, 2321.6, 2331.5, 2346.4, 2366.4, 2386.6, 2409.6, 2435.4, // 2026 to Oct
];
const OCT24 = 33;

export const Stairs: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  const keptAt = T.w(9, "kept");
  const endAt = T.wEnd(9, "straight");
  const grey: [number, number][] = PBOC_T.slice(0, OCT24 + 1).map((v, i) => [i, v]);
  const gold: [number, number][] = PBOC_T.slice(OCT24).map((v, i) => [i + OCT24, v]);
  const goldFrom = keptAt - 0.5;
  const goldDur = T.w(9, "twenty-four") + 0.25 - goldFrom;
  const months = Math.min(24, Math.max(0, Math.round(24 * ramp(time, goldFrom, goldDur, (x) => x))));
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={3} />
      <ChartTitle title="China’s official gold reserves" source="Source: PBoC / SAFE monthly data; World Gold Council, Nov 17, 2026" y={250} t={time} at={pre(s0)} />
      <MonoTag text="TONNES, MONTH-END · AXIS STARTS AT 1,900 t" x={90} y={470} t={time} at={pre(s0)} size={22} color={C.greyText} cps={90} />
      <DataLine
        x={190}
        y={560}
        w={790}
        h={600}
        xDomain={[0, 58]}
        yDomain={[1900, 2500]}
        yTicks={[2000, 2200, 2400]}
        yFormat={(v) => v.toLocaleString("en-US")}
        xTicks={[0, 12, 24, 36, 48].map((v, i) => ({ v: v + 5.5, label: String(2022 + i) }))}
        t={time}
        axisAt={pre(s0)}
        series={[
          { points: grey, color: "#8E8E8E", width: 5, step: true, at: pre(s0), dur: 0.9 },
          { points: gold, color: C.goldHot, width: 8, step: true, at: goldFrom, dur: goldDur },
        ]}
        labels={({ sx, sy }) => (
          <>
            <Annotation x={sx(16)} y={sy(2240) - 26} value="18 months" sub="NOV 2022–APR 2024" t={time} at={pre(s0) + 0.5} color="#B5B5B5" size={30} />
            <Annotation x={sx(30.5)} y={sy(2264) + 18} anchor="below" value="pause" sub="6 MONTHS" t={time} at={pre(s0) + 0.7} color="#B5B5B5" size={28} />
            <Annotation x={sx(57) + 10} y={sy(2435.4) - 20} align="right" value="2,435 t" sub="OCT 2026" t={time} at={endAt - 0.2} color={C.goldHot} size={42} />
          </>
        )}
      />
      <BigStat value={`${months}`} unit={months === 1 ? "month" : "months in a row"} x={540} y={1292} t={time} at={goldFrom} size={80} color={C.goldHot} />
    </AbsoluteFill>
  );
};
