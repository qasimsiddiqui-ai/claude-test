// The article-card scenes (register: CARD). Headlines are verbatim from
// RESEARCH.md, re-typeset neutrally with "Outlet · date"; no mastheads.

import React from "react";
import { AbsoluteFill } from "remotion";
import { ArticleCard } from "../../../vox-kit/ArticleCard";
import { MonoTag, SerifLabel } from "../../../vox-kit/LineArt";
import { SourceLine } from "../../../vox-kit/charts";
import { C, FONT, easeOutQuart, ramp } from "../../../vox-kit/tokens";
import { T, pre } from "../timeline";
import { Backdrop, type SceneProps } from "./common";

const HOOK = "Why does Bill Gates own so much American farmland?";

export const Hook: React.FC<SceneProps> = ({ time, s0 }) => {
  const t = time - s0;
  const words = HOOK.split(" ");
  const cardAt = T.w(1, "headline") - 0.2;
  return (
    <AbsoluteFill>
      <Backdrop t={t} layout={0} />
      <div style={{ position: "absolute", left: 90, right: 90, top: 270, fontFamily: FONT.grotesk, fontWeight: 800, fontSize: 84, lineHeight: 1.08, letterSpacing: -1.5, color: C.white }}>
        {words.map((w, i) => {
          const a = ramp(time, -0.3 + i * 0.08, 0.35, easeOutQuart);
          const accent = w === "farmland?";
          return (
            <span key={i} style={{ opacity: a, display: "inline-block", transform: `translateY(${(1 - a) * 18}px)`, marginRight: 22, color: accent ? C.ice : undefined }}>
              {w}
            </span>
          );
        })}
      </div>
      <MonoTag text="2021" x={90} y={760} t={time} at={T.w(1, "twenty") - 0.05} size={30} color={C.greyText} cps={20} />
      <ArticleCard t={time - cardAt} y={1010} headline="Farmer Bill" outlet="The Land Report" date="Jan 11, 2021" highlight="Farmer Bill" highlightAt={0.5} headlineSize={124} />
    </AbsoluteFill>
  );
};

export const CardA: React.FC<SceneProps> = ({ time, s0 }) => (
  <AbsoluteFill>
    <Backdrop t={time - s0 + 4} layout={0} />
    <ArticleCard
      t={time - pre(s0)}
      y={800}
      headline="Report: Bill Gates is largest owner of private farmland in U.S., with acreage across 18 states"
      outlet="GeekWire"
      date="Jan 15, 2021"
      highlight="largest owner of private farmland"
      highlightAt={T.w(2, "largest") - pre(s0) - 0.05}
      headlineSize={64}
    />
  </AbsoluteFill>
);

const Tag: React.FC<{ value: string; label: string; x: number; y: number; t: number; at: number }> = ({ value, label, x, y, t, at }) => {
  const a = ramp(t, at, 0.45, easeOutQuart);
  if (a <= 0) return null;
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity: a, transform: `translateY(${(1 - a) * 20}px)` }}>
      <div style={{ fontFamily: FONT.mono, fontSize: 24, letterSpacing: 3, color: C.greyText, marginBottom: 8 }}>{label}</div>
      <div style={{ fontFamily: FONT.grotesk, fontWeight: 800, fontSize: 96, letterSpacing: -2, color: C.white, borderLeft: `6px solid ${C.coral}`, paddingLeft: 22, lineHeight: 1 }}>{value}</div>
    </div>
  );
};

export const CardD: React.FC<SceneProps> = ({ time, s0 }) => (
  <AbsoluteFill>
    <Backdrop t={time - s0} layout={2} />
    <ArticleCard
      t={time - pre(s0)}
      y={560}
      headline="North Dakota farmland purchase tied to Gates stirs emotion"
      outlet="The Associated Press"
      date="Jun 23, 2022"
      highlight="stirs emotion"
      highlightAt={T.w(10, "some") - pre(s0)}
      headlineSize={74}
    />
    <Tag value="$13.5M" label="PRICE" x={90} y={930} t={time} at={T.w(10, "thirteen")} />
    <Tag value="2,100" label="ACRES" x={590} y={930} t={time} at={T.w(10, "twenty-one")} />
    <SourceLine text="Agweek, Jun 9, 2022" y={1120} t={time} at={T.w(10, "twenty-one") + 0.3} />
  </AbsoluteFill>
);

export const CardE: React.FC<SceneProps> = ({ time, s0 }) => (
  <AbsoluteFill>
    <Backdrop t={time - s0} layout={2} />
    <ArticleCard
      t={time - pre(s0)}
      y={760}
      headline="North Dakota AG clears farmland purchase tied to Bill Gates"
      outlet="The Associated Press"
      date="Jun 30, 2022"
      highlight="AG clears farmland purchase"
      highlightAt={T.w(12, "general") - pre(s0)}
      headlineSize={80}
    />
  </AbsoluteFill>
);

export const QuoteF: React.FC<SceneProps> = ({ time, s0 }) => (
  <AbsoluteFill>
    <Backdrop mode="light" t={time - s0} layout={1} />
    <SerifLabel text="Why buy it?" x={90} y={330} align="left" t={time} at={pre(s0)} size={72} color="#2A2A2A" shadow={false} italic />
    <MonoTag text="REDDIT AMA · MARCH 2021" x={90} y={420} t={time} at={T.w(16, "Reddit")} size={24} color="#7A7A7A" />
    <ArticleCard
      variant="light"
      t={time - pre(s0)}
      y={820}
      quote="“My investment group chose to do this. It is not connected to climate.”"
      quoteHighlight="My investment group chose to do this."
      quoteHighlightAt={T.w(16, "My") - pre(s0)}
      headline="Bill Gates tells Reddit why he's bought so much farmland"
      outlet="AgFunderNews"
      date="Mar 22, 2021"
    />
  </AbsoluteFill>
);

export const CardH: React.FC<SceneProps> = ({ time, s0 }) => {
  const at = T.w(19, "twenty-five") - 0.25;
  return (
    <AbsoluteFill>
      <Backdrop t={time - s0} layout={3} />
      <ArticleCard
        t={time - pre(s0)}
        y={600}
        headline="Company with Gates ties buys huge swath of Benton County farmland"
        outlet="Tri-City Business News"
        date="Jun 12, 2025"
        highlight="buys huge swath"
        highlightAt={T.w(19, "continues") - pre(s0)}
        headlineSize={72}
      />
      <SerifLabel text="2025" x={90} y={1030} align="left" t={time} at={at} size={120} weight={600} />
      <MonoTag text="BENTON COUNTY │ WASHINGTON" x={94} y={1120} t={time} at={at + 0.25} size={26} color={C.greyText} cps={45} />
    </AbsoluteFill>
  );
};

export const QuoteG: React.FC<SceneProps> = ({ time, s0 }) => (
  <AbsoluteFill>
    <Backdrop mode="light" t={time - s0} layout={3} />
    <SerifLabel text="Gates’ own summary" x={90} y={360} align="left" t={time} at={pre(s0)} size={64} color="#2A2A2A" shadow={false} italic />
    <ArticleCard
      variant="light"
      t={time - pre(s0)}
      y={780}
      quote="“There isn't some grand scheme involved.”"
      quoteHighlight="There isn't some grand scheme"
      quoteHighlightAt={T.w(20, "There") - pre(s0)}
      headline="Bill Gates Talks Farmland"
      outlet="The Land Report"
      date="Jan 17, 2023"
      note="Quote: Bill Gates, Reddit AMA, Jan 11, 2023"
    />
  </AbsoluteFill>
);
