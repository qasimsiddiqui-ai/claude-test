// Lines 15-16: the ECB's shares of world official reserves at end-2025 market
// prices (gold 27%, US Treasuries 22%, euro 15%); then the Fed note's card
// ("a misleading comparison") while the same bars re-value at end-2023 gold
// prices (Treasuries 26%, gold 16%, euro 16%), the ECB's own correction.
// Plus the closing sources card.

import React from "react";
import { AbsoluteFill } from "remotion";
import { ArticleCard } from "../../../vox-kit/ArticleCard";
import { MonoTag } from "../../../vox-kit/LineArt";
import { ChartTitle, SourceLine } from "../../../vox-kit/charts";
import { RankBars } from "../../../vox-kit/dataviz";
import { C, FONT, easeInOutCubic, easeOutQuart, lerp, ramp } from "../../../vox-kit/tokens";
import { HANDLE } from "../../../vox-kit/LogoBug";
import { T } from "../timeline";
import { Backdrop, pre, type SceneProps } from "./common";

export const Reserves: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  const goldAt = T.w(15, "gold");
  const outAt = T.w(15, "outweighed");
  const l16 = T.line(16).t0;
  const misAt = T.w(16, "misleading");
  const priceAt = T.w(16, "price");
  const move = ramp(time, l16 - 0.2, 0.7, easeInOutCubic);
  const m = ramp(time, priceAt - 0.2, 0.9, easeInOutCubic);
  const glow = ramp(time, outAt - 0.1, 0.4);
  const rows = [
    { label: "Gold", value: lerp(27, 16, m), at: pre(s0), color: mixGold(glow * (1 - m)) },
    { label: "US Treasuries", value: lerp(22, 26, m), at: pre(s0) + 0.15, color: "#8E8E8E" },
    { label: "Euro", value: lerp(15, 16, m), at: pre(s0) + 0.3, color: "#8E8E8E" },
  ];
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={1} />
      <div style={{ position: "absolute", inset: 0, opacity: 1 - move }}>
        <ChartTitle title="Share of the world’s official reserves" source="Source: ECB, The international role of the euro, June 2026" y={250} t={time} at={pre(s0)} />
      </div>
      <div style={{ position: "absolute", inset: 0, transform: `translateY(${move * 260}px)` }}>
        <div style={{ position: "absolute", left: 90, top: 560, fontFamily: FONT.mono, fontWeight: 500, fontSize: 26, letterSpacing: 2.5, color: m > 0.5 ? C.white : C.greyText, opacity: ramp(time, pre(s0), 0.4) }}>
          {m > 0.5 ? "SAME RESERVES AT END-2023 GOLD PRICES" : "END-2025 · AT MARKET PRICES"}
        </div>
        <RankBars
          x={90}
          y={630}
          w={900}
          rowH={140}
          labelW={330}
          min={0}
          max={30}
          size={40}
          t={time}
          format={(v) => `${Math.round(v)}%`}
          rows={rows}
        />
      </div>
      <SourceLine text="Re-valued shares: ECB, June 2026 (correcting for the gold price)" y={1332} align="center" t={time} at={priceAt + 0.3} />
      <ArticleCard
        t={time - (l16 - 0.15)}
        y={500}
        headline="Why Gold Didn’t Actually Overtake Treasury Securities as the World’s “Favorite” Reserve Asset"
        outlet="Federal Reserve Board, FEDS Notes (Colin Weiss)"
        date="Sep 3, 2026"
        headlineSize={46}
        quote="“…is a misleading comparison of the importance of gold and Treasury securities in international reserve portfolios.”"
        quoteHighlight="a misleading comparison of the importance of gold"
        quoteHighlightAt={misAt - 0.15 - (l16 - 0.15)}
      />
    </AbsoluteFill>
  );
};

const mixGold = (k: number) => {
  // gold, a touch brighter while "outweighed" is spoken, dimmer once re-valued
  const a = [0xd4, 0xa7, 0x2c];
  const b = [0xf2, 0xc7, 0x44];
  return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, "0")).join("");
};

const SOURCES = [
  ["World Gold Council", "Gold Demand Trends FY2023–FY2025, Q1–Q3 2026; China market update, Nov 17, 2026"],
  ["Reuters", "via Kitco News (Jan 29, Nov 5, 2026; Nov 27, 2025) and The Standard (Nov 30, 2026)"],
  ["CNBC", "Price of gold, Dec 2, 2026, 9 a.m. ET"],
  ["PBoC / SAFE", "Official reserve data, monthly"],
  ["Goldman Sachs", "note reported by InvestingLive, Jul 19, 2026 (estimate)"],
  ["ECB", "The international role of the euro, June 2026"],
  ["Federal Reserve Board", "FEDS Notes, C. Weiss, Sep 3, 2026"],
  ["Map", "Natural Earth, via world-atlas"],
];

export const Sources: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  return (
    <AbsoluteFill>
      <Backdrop t={t + 30} layout={3} />
      <div style={{ position: "absolute", left: 90, right: 90, top: 260 }}>
        <div style={{ fontFamily: FONT.grotesk, fontWeight: 800, fontSize: 72, color: C.white, letterSpacing: -1 }}>
          Gold crashed. <span style={{ color: C.goldHot }}>China kept buying.</span>
        </div>
        <div style={{ height: 6, width: 120, background: C.gold, margin: "34px 0 40px" }} />
        <div style={{ fontFamily: FONT.mono, fontSize: 26, letterSpacing: 3, color: C.greyText, marginBottom: 22 }}>SOURCES · AS OF DEC 2, 2026</div>
        {SOURCES.map(([who, what], i) => {
          const a = ramp(time, s0 - 0.2 + i * 0.05, 0.3, easeOutQuart);
          return (
            <div key={who} style={{ opacity: a, marginBottom: 20, fontFamily: FONT.grotesk, fontSize: 32, lineHeight: 1.3, color: C.body }}>
              <b style={{ color: C.white }}>{who}</b> <span style={{ color: C.greyText }}>· {what}</span>
            </div>
          );
        })}
        <div style={{ marginTop: 34, fontFamily: FONT.mono, fontSize: 24, letterSpacing: 2, color: C.goldPale }}>HATCHED / “ESTIMATE” = ANALYST ESTIMATE, NOT OFFICIAL DATA</div>
      </div>
      <MonoTag text={HANDLE} x={540} y={1690} align="center" t={time} at={s0} size={34} color={C.white} cps={60} />
    </AbsoluteFill>
  );
};
