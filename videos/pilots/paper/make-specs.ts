// The Paper pilots' scripts: the gold story in 9:16 (#21), 16:9 (#22) and
// 1:1 (#23), each its own cut (length, pacing, blocks and layout per size),
// from the one research pass in research.md. Asset ids are the ones
// upload_asset and add_image returned on each video (asset-ids.json). The
// output is what was sent to validate_script and save_script over MCP.
//
//   npx tsx videos/pilots/paper/make-specs.ts   # writes spec-9x16.json, spec-16x9.json, spec-1x1.json

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { paperStyle as pp } from "@studio/formats";
import { SIZE_DIMENSIONS, type Anchor, type Size } from "@studio/video-spec";

type Scene = pp.PaperScene;
type Ids = Record<string, string>;
const here = path.dirname(fileURLToPath(import.meta.url));
const ids = JSON.parse(readFileSync(path.join(here, "asset-ids.json"), "utf8")) as Record<string, Ids>;

// Sources, as printed under figures and listed in the ending.
const SRC = {
  reutersOct: "Reuters via Kitco, Nov 5, 2026",
  wgcChina: "World Gold Council, China market update, Nov 17, 2026",
  wgcChinaSafe: "World Gold Council, Nov 17, 2026; SAFE",
  safe: "SAFE: official reserve assets; World Gold Council",
  freeze: "Reuters via Kitco, Nov 27, 2025",
  wgcYears: "World Gold Council, Gold Demand Trends",
  price: "World Bank Pink Sheet (monthly average); Reuters (record); CNBC (Dec 4 spot)",
  wgcQ3: "World Gold Council, Gold Demand Trends Q3 2026",
  wgcQ3Pol: "World Gold Council, Gold Demand Trends Q3 2026; Reuters",
  goldman: "Goldman Sachs via InvestingLive, Jul 19, 2026; SAFE",
  ecb: "ECB, The international role of the euro, June 2026",
  photo: "U.S. Post Office Department, 1941 (public domain)",
};
const ENDING_SOURCES = [
  "World Gold Council: Gold Demand Trends FY2023-FY2025, Q3 2026; China market update, Nov 17, 2026; central-bank update, Dec 3, 2026",
  "SAFE: official reserve assets, monthly, 2022-2026",
  "World Bank Pink Sheet, Dec 2, 2026",
  "Reuters via Kitco: Nov 5, 2026; Nov 27, 2025; Jan 29, 2026",
  "Reuters via The Standard, Nov 30, 2026",
  "CNBC: gold price, Dec 4, 2026",
  "Goldman Sachs via InvestingLive, Jul 19, 2026",
  "ECB: The international role of the euro, June 2026",
  "Federal Reserve: FEDS Notes, Sep 3, 2026",
];

const FED = {
  outlet: "Federal Reserve · FEDS Notes",
  date: "Sep 3, 2026",
  headline: "Why Gold Didn't Actually Overtake Treasury Securities as the World's “Favorite” Reserve Asset",
  quote: "…is a misleading comparison of the importance of gold and Treasury securities in international reserve portfolios.",
};

// ---------------------------------------------------------------------------
// Shared scenes (each size tunes them)

const coldOpen = (size: Size): Scene[] => [
  {
    id: "s1",
    type: "stat",
    value: 7,
    format: { prefix: "−", suffix: "%" },
    label: "Gold in October",
    sub: "SPOT PRICE · OCT 2026",
    source: SRC.reutersOct,
    countAt: { line: "s1l1", word: "fell" },
    countSeconds: 0.9,
    lines: [{ id: "s1l1", text: "In October, gold fell seven percent.", display: "In October, gold fell 7%." }],
  },
  {
    id: "s2",
    type: "objects",
    object: "gold-bar",
    per: 1,
    unit: "t",
    perLabel: "1 BAR = 1 TONNE",
    stacks: [{ value: 26, label: "People's Bank of China", text: "+26 t", sub: size === "1:1" ? "OCT 2026" : "OCT 2026 · MOST IN 3 YEARS", at: { line: "s2l1", word: "bought" } }],
    source: SRC.wgcChina,
    countSeconds: 1.4,
    lines: [{ id: "s2l1", text: "That month, China's central bank bought twenty-six tonnes: its most in three years.", display: "That month, China's central bank bought 26 tonnes: its most in three years." }],
  },
];

const hookTitle = (text: string, display: string, sub?: { sub: string; subAt: Anchor }): Scene => ({
  id: "s3",
  type: "title",
  title: "Gold crashed. *China* kept buying.",
  kicker: "WHY?",
  ...(sub ?? {}),
  holdSeconds: 0.3,
  lines: [{ id: "s3l1", text, display }],
});

const freezeMap = (size: Size, lines: Scene["lines"]): Scene => ({
  id: "s4",
  type: "world",
  title: "Russian reserves held abroad",
  source: SRC.freeze,
  view: size === "16:9" ? { center: [28, 52], span: 70 } : { center: [26, 53], span: size === "9:16" ? 46 : 56 },
  countries: [
    { country: "Russia", tone: "neutral", hatch: true, label: "Russia", sub: "~$300 BN FROZEN", raise: 0.35, at: { line: "s4l1", word: "Russia" } },
    { country: "Ukraine", tone: "muted", raise: 0.12, at: { line: "s4l1", word: "Ukraine" } },
    { country: "Germany", tone: "a", raise: 0.25, at: { line: "s4l1", word: "West" } },
    { country: "France", tone: "a", raise: 0.25, at: { line: "s4l1", word: "West" } },
    { country: "United Kingdom", tone: "a", label: "The West", raise: 0.25, at: { line: "s4l1", word: "froze" } },
  ],
  flows: [{ from: "Russia", to: "Germany", tone: "accent", at: { line: "s4l1", word: "froze" } }],
  camera: lines.length > 1 ? { move: "rack", focus: [{ place: "Russia", zoom: 1.1, at: { line: "s4l2", word: "Moscow" } }] } : { move: "push", amount: size === "9:16" ? 0.16 : 0.2 },
  lines,
});

const vault = (v: Ids, size: Size, lines: Scene["lines"], last: string): Scene => ({
  id: "s5",
  type: "illustration",
  svg: v.vault!,
  caption: "Gold in your own vault",
  sub: "CANNOT BE FROZEN",
  drawAt: { line: "s5l1", word: "Money" },
  drawSeconds: 1.4,
  labels: [{ text: "locking bars", x: 0.3, y: 0.3, side: size === "16:9" ? "left" : "above", at: { line: last, word: "vault" } }],
  magnify: { x: 0.5, y: 0.5, zoom: 2.2, label: "locked from inside", at: { line: last, word: "can't" } },
  lines,
});

const yearlyBars = (v: Ids, size: Size, extra: Scene["lines"] = []): Scene => ({
  id: "s6",
  type: "bars",
  title: "Central banks' net gold buying",
  unit: "TONNES PER YEAR",
  source: SRC.wgcYears,
  data: {
    table: v["cb-net-purchases-yearly"]!,
    label: "period",
    columns: ["net_purchases_tonnes"],
    from: "2022",
    rowStyle: [
      { label: "2022", tone: "accent", at: { line: "s6l1", word: "thousand" } },
      { label: "2023", tone: "accent", at: { line: "s6l1", word: "twenty-two" } },
      { label: "2024", tone: "accent", at: { line: "s6l1", word: "twenty-four" } },
      { label: "2025", tone: "neutral", at: size === "16:9" ? { line: "s6l3", word: "slowed" } : { line: "s6l2", word: "more" } },
      { label: "2026 Jan-Sep", tone: "neutral", note: size === "9:16" ? "675" : "675 · JAN-SEP", at: size === "16:9" ? { line: "s6l3", word: "year" } : { line: "s6l2", word: "their" } },
    ],
  },
  format: { decimals: 0 },
  ...(size === "16:9" ? {} : { orientation: "vertical" as const }),
  reference: { value: 473, label: "2010-21 AVERAGE · 473", at: { line: "s6l2", word: "double" } },
  lines: [
    { id: "s6l1", text: "So central banks bought over a thousand tonnes a year, from twenty twenty-two to twenty twenty-four.", display: "So central banks bought over 1,000 tonnes a year, from 2022 to 2024." },
    { id: "s6l2", text: "That's more than double their old pace." },
    ...extra,
  ],
});

const priceLine = (v: Ids, size: Size, lines: Scene["lines"], at: { record: Anchor; now: Anchor; change: Anchor; invasion?: Anchor; swoosh?: Anchor }): Scene => ({
  id: "s7",
  type: "line",
  title: "The gold price",
  unit: size === "1:1" ? "US$ PER OUNCE" : "US$ PER OUNCE · MONTHLY AVERAGE",
  source: SRC.price,
  data: { table: v["gold-price-monthly"]!, label: "month", columns: ["avg_usd_oz"] },
  series: [{ name: "Gold", area: true }],
  format: { prefix: "$", decimals: 0 },
  drawUntil: at.record,
  marks: [
    { label: "2026-01", value: 5594.82, text: "$5,595", sub: "29 JAN 2026 · RECORD", at: at.record },
    ...(at.invasion ? [{ label: "2022-02", text: "$1,856", sub: "FEB 2022 · INVASION", at: at.invasion }] : []),
    { label: "2026-11", value: 3707.23, text: "$3,707", sub: "4 DEC 2026 · SPOT", at: at.now },
  ],
  change: { from: "2026-01", to: "2026-11", text: "−34%", at: at.change },
  yMin: 0,
  ...(at.swoosh ? { swoosh: at.swoosh } : {}),
  lines,
});

const ending = (credits?: string): Scene => ({
  id: "s99",
  type: "ending",
  title: "An asset nobody can *freeze*",
  question: "How much gold does China really hold?",
  sources: ENDING_SOURCES,
  ...(credits ? { credits } : {}),
  lines: [
    { id: "s99l1", text: "What's clear: central banks want an asset nobody can freeze." },
    { id: "s99l2", text: "What isn't: how much gold China really holds." },
  ],
});

const pbocStat = (size: Size, lines: Scene["lines"], ringWord: { line: string; word: string }, countWord: { line: string; word: string }): Scene => ({
  id: "s10",
  type: "stat",
  value: 2435,
  from: 2264,
  format: { suffix: " t" },
  label: "People's Bank of China",
  sub: "OFFICIAL GOLD · END-OCT 2026",
  source: SRC.wgcChinaSafe,
  countAt: countWord,
  countSeconds: 1.3,
  ring: { share: 8.1, label: size === "16:9" ? "OF CHINA'S FX RESERVES" : "OF ITS FX RESERVES", at: ringWord },
  lines,
});

const unreported = (v: Ids, size: Size, lines: Scene["lines"], at: { reported: Anchor; unreported: Anchor; swoosh?: Anchor }): Scene => ({
  id: "s11",
  type: "share",
  shape: "stacked",
  title: "Central-bank gold buying, Q3 2026",
  unit: "TONNES",
  source: SRC.wgcQ3,
  total: "321 t",
  data: {
    table: v["cb-q3-2026-reported"]!,
    label: "part",
    columns: ["tonnes"],
    rowStyle: [
      { label: "Reported", tone: "accent", at: at.reported },
      { label: "Unreported", tone: "neutral", estimate: true, note: size === "16:9" ? "~201 t (63%)" : "~201 t", at: at.unreported },
    ],
  },
  format: { suffix: " t", decimals: 0 },
  camera: { move: "drift" },
  ...(at.swoosh ? { swoosh: at.swoosh } : {}),
  lines,
});

const goldman = (lines: Scene["lines"], at: { reported: { line: string; word: string }; estimate: { line: string; word: string } }): Scene => ({
  id: "s12",
  type: "objects",
  object: "gold-bar",
  per: 1,
  unit: "t",
  perLabel: "1 BAR = 1 TONNE · MAY 2026",
  stacks: [
    { value: 10, label: "Reported", text: "10 t", sub: "PBOC, MAY", at: at.reported },
    { value: 48, label: "Goldman estimate", text: ">48 t", sub: "LONDON TRADE", estimate: true, at: at.estimate },
  ],
  source: SRC.goldman,
  countSeconds: 1.6,
  lines,
});

const othersMap = (size: Size, lines: Scene["lines"], w: Record<string, Anchor>): Scene => ({
  id: "s13",
  type: "world",
  title: size === "16:9" ? "Central-bank gold, Q3 2026" : "Buyers and sellers, Q3 2026",
  source: SRC.wgcQ3Pol,
  view: size === "16:9" ? { center: [58, 47], span: 95 } : { center: [52, 48], span: size === "9:16" ? 70 : 80 },
  countries: [
    { country: "China", label: "China", sub: "+63 T", raise: 0.7, at: w.China },
    { country: "Poland", label: "Poland", sub: size === "16:9" ? "+40 T · 700 T HELD" : "+40 T", raise: 0.55, at: w.Poland },
    { country: "Kazakhstan", label: "Kazakhstan", sub: "+14 T", raise: 0.3, at: w.Kazakhstan },
    { country: "Uzbekistan", raise: 0.3, at: w.Uzbekistan },
    { country: "Czech Republic", raise: 0.2, at: w.Czech },
    { country: "Russia", tone: "neutral", hatch: true, label: "Russia", sub: "−19 T", raise: 0.2, at: w.Russia },
  ],
  camera:
    size === "16:9"
      ? { move: "rack", focus: [{ place: "Poland", zoom: 1.5, at: w.Poland }, { place: "Kazakhstan", zoom: 1.3, at: w.Kazakhstan }, { place: "China", zoom: 1.2, at: w.China }] }
      : { move: "rack", focus: [{ place: "Poland", zoom: 1.2, at: w.Poland }, { place: "Kazakhstan", zoom: 1.1, at: w.Kazakhstan }, { place: "Russia", zoom: 1.0, at: w.Russia }] },
  lines,
});

const fedCard = (lines: Scene["lines"], highlightAt: Anchor, swoosh?: Anchor): Scene => ({
  id: "s14",
  type: "quote",
  quote: FED.quote,
  highlight: "a misleading comparison",
  highlightAt,
  speaker: "Colin Weiss, Federal Reserve Board",
  outlet: FED.outlet,
  date: FED.date,
  headline: FED.headline,
  ...(swoosh ? { swoosh } : {}),
  lines,
});

const glapinski = (lines: Scene["lines"], highlightAt: Anchor, swoosh?: Anchor): Scene => ({
  id: "s13b",
  type: "quote",
  quote: "I see no reason why we should stop buying gold.",
  highlight: "no reason why we should stop buying gold",
  highlightAt,
  speaker: "Adam Glapiński, Polish central bank governor",
  outlet: "Reuters via Kitco",
  date: "Nov 5, 2026",
  headline: "Poland central bank chief leaves door open to more gold buying after hitting 700-ton target",
  ...(swoosh ? { swoosh } : {}),
  lines,
});

// ---------------------------------------------------------------------------
// 9:16: the Short (about 85 s)

function short(v: Ids): Scene[] {
  return [
    ...coldOpen("9:16"),
    hookTitle("Why keep buying while the price falls? Rewind to twenty twenty-two.", "Why keep buying while the price falls? Rewind to 2022."),
    freezeMap("9:16", [{ id: "s4l1", text: "When Russia invaded Ukraine, the West froze about three hundred billion dollars of Russian assets.", display: "When Russia invaded Ukraine, the West froze about $300 billion of Russian assets." }]),
    vault(v, "9:16", [
      { id: "s5l1", text: "Money held abroad can be frozen." },
      { id: "s5l2", text: "Gold in your own vault can't." },
    ], "s5l2"),
    yearlyBars(v, "9:16"),
    priceLine(
      v,
      "9:16",
      [
        { id: "s7l1", text: "Investors piled in, and in January gold hit a record near five thousand six hundred dollars.", display: "Investors piled in, and in January gold hit a record near $5,600." },
        { id: "s7l2", text: "Now it's about three thousand seven hundred: down a third.", display: "Now it's about $3,700: down a third." },
      ],
      { record: { line: "s7l1", word: "record" }, now: { line: "s7l2", word: "Now" }, change: { line: "s7l2", word: "third" } },
    ),
    {
      id: "s9",
      type: "timeline",
      title: "China's central bank",
      source: SRC.safe,
      events: [
        { date: "Nov 2022", label: "Starts buying", at: { line: "s9l2", word: "bought" } },
        { date: "May 2024", label: "Pauses at 2,264 t", tone: "neutral", at: { line: "s9l2", word: "paused" } },
        { date: "Nov 2024", label: "Buys again", at: { line: "s9l2", word: "again" } },
        { date: "Oct 2026", label: "24 months in a row", sub: "2,435 T OFFICIAL", at: { line: "s9l3", word: "twenty-four" } },
      ],
      lines: [
        { id: "s9l2", text: "China's central bank bought for eighteen months, paused for six, then started again.", display: "China's central bank bought for 18 months, paused for 6, then started again." },
        { id: "s9l3", text: "October made it twenty-four months in a row.", display: "October made it 24 months in a row." },
      ],
    },
    pbocStat("9:16", [
      { id: "s10l1", text: "Officially, it holds two thousand four hundred and thirty-five tonnes.", display: "Officially, it holds 2,435 tonnes." },
      { id: "s10l2", text: "That's only about eight percent of its reserves.", display: "That's only about 8% of its reserves." },
    ], { line: "s10l2", word: "eight" }, { line: "s10l1", word: "holds" }),
    unreported(v, "9:16", [
      { id: "s11l1", text: "But most central-bank gold buying is never reported." },
      { id: "s11l2", text: "Last quarter, almost two thirds went unreported, the World Gold Council estimates." },
    ], { reported: { line: "s11l1", word: "reported" }, unreported: { line: "s11l2", word: "unreported" } }),
    goldman(
      [
        { id: "s12l1", text: "Goldman Sachs estimated China bought nearly five times its official figure in May." },
        { id: "s12l2", text: "An estimate, not a disclosure." },
      ],
      { reported: { line: "s12l1", word: "official" }, estimate: { line: "s12l1", word: "five" } },
    ),
    othersMap(
      "9:16",
      [
        { id: "s13l1", text: "China isn't alone: Poland just hit its target of seven hundred tonnes.", display: "China isn't alone: Poland just hit its target of 700 tonnes." },
        { id: "s13l2", text: "Kazakhstan, Uzbekistan and others bought too. Russia sold." },
      ],
      { China: { line: "s13l1", word: "China" }, Poland: { line: "s13l1", word: "Poland" }, Kazakhstan: { line: "s13l2", word: "Kazakhstan" }, Uzbekistan: { line: "s13l2", word: "Uzbekistan" }, Czech: { line: "s13l2", word: "others" }, Russia: { line: "s13l2", word: "Russia" } },
    ),
    glapinski([{ id: "s13bl1", text: "Poland's governor sees no reason to stop." }], { line: "s13bl1", word: "reason" }),
    ending(),
  ];
}

// ---------------------------------------------------------------------------
// 16:9: the deeper YouTube cut (about 3 minutes, in four parts)

function long(v: Ids): Scene[] {
  const chapter = (id: string, n: number, title: string, text: string): Scene => ({ id, type: "title", kind: "chapter", number: n, title, holdSeconds: 0.4, lines: [{ id: `${id}l1`, text }] });
  return [
    ...coldOpen("16:9"),
    hookTitle("Why would anyone keep buying gold while its price is falling? To answer that, rewind to twenty twenty-two.", "Why would anyone keep buying gold while its price is falling? To answer that, rewind to 2022.", { sub: "Rewind to 2022", subAt: { line: "s3l1", word: "rewind" } }),
    chapter("c1", 1, "The freeze", "Part one: the freeze."),
    freezeMap("16:9", [
      { id: "s4l1", text: "When Russia invaded Ukraine, the West froze about three hundred billion dollars of Russian assets.", display: "When Russia invaded Ukraine, the West froze about $300 billion of Russian assets." },
      { id: "s4l2", text: "Reserves that Moscow had kept abroad were suddenly out of reach." },
    ]),
    vault(v, "16:9", [
      { id: "s5l1", text: "Every central bank took note: money held abroad can be frozen." },
      { id: "s5l2", text: "Gold in your own vault can't." },
    ], "s5l2"),
    {
      id: "s5b",
      type: "photo",
      photos: [
        { src: v["photo-trains"]!, credit: "Photo: U.S. Post Office Department, 1941 · Wikimedia Commons, public domain", label: "Gold bound for Fort Knox", sub: "ARCHIVE · 1941", at: { line: "s5bl1", word: "old" } },
        { src: v["photo-platform"]!, credit: "Photo: U.S. Post Office Department, 1941 · public domain", at: { line: "s5bl2", word: "train" } },
        { src: v["photo-assay"]!, credit: "Photo: U.S. Post Office Department, 1941 · public domain", at: { line: "s5bl2", word: "vault" } },
      ],
      lines: [
        { id: "s5bl1", text: "It's an old idea." },
        { id: "s5bl2", text: "In nineteen forty-one, America moved its gold by train and truck to its own vault at Fort Knox.", display: "In 1941, America moved its gold by train and truck to its own vault at Fort Knox." },
      ],
    },
    yearlyBars(v, "16:9", [{ id: "s6l3", text: "Buying slowed in twenty twenty-five, but this year it's still far above the old average.", display: "Buying slowed in 2025, but this year it's still far above the old average." }]),
    chapter("c2", 2, "The crash", "Part two: the crash."),
    priceLine(
      v,
      "16:9",
      [
        { id: "s7l1", text: "Investors piled in behind them, and in January gold hit a record near five thousand six hundred dollars an ounce.", display: "Investors piled in behind them, and in January gold hit a record near $5,600 an ounce." },
        { id: "s7l2", text: "Since then it has slid for months: seven percent in October, about six more in November.", display: "Since then it has slid for months: 7% in October, about 6% more in November." },
        { id: "s7l3", text: "This morning it traded near three thousand seven hundred dollars: down a third.", display: "This morning it traded near $3,700: down a third." },
      ],
      { record: { line: "s7l1", word: "record" }, now: { line: "s7l3", word: "morning" }, change: { line: "s7l3", word: "third" }, invasion: { line: "s7l1", word: "Investors" }, swoosh: { line: "s7l2", word: "slid" } },
    ),
    {
      id: "s8",
      type: "headline",
      outlet: "Reuters",
      date: "Nov 30, 2026",
      headline: "Gold's bullish outlook remains bright, but rebound likely to be slow",
      highlight: "rebound likely to be slow",
      highlightAt: { line: "s8l2", word: "Analysts" },
      body: "Bullion has fallen more than 34 percent since hitting a record high at US$5,594.82 in January.",
      bodyHighlight: "fallen more than 34 percent",
      bodyHighlightAt: { line: "s8l2", word: "slow" },
      stack: [
        { outlet: "Reuters via Kitco", date: "Nov 30, 2026", headline: "Gold price heads for third monthly drop on higher dollar and rate-hike bets", at: { line: "s8l1", word: "Three" } },
        { outlet: "CNBC", date: "Dec 3, 2026", headline: "Gold jumps almost 3% as bitcoin slides on latest encryption panic", at: { line: "s8l1", word: "strong" } },
      ],
      lines: [
        { id: "s8l1", text: "Three monthly drops in a row, on a strong dollar and bets on higher U.S. rates." },
        { id: "s8l2", text: "Analysts still see a rebound, but a slow one." },
      ],
    },
    chapter("c3", 3, "China", "Part three: China."),
    {
      id: "s9",
      type: "timeline",
      title: "China's central bank and its gold",
      source: SRC.safe,
      events: [
        { date: "Nov 2022", label: "Starts buying", at: { line: "s9l2", word: "bought" } },
        { date: "May 2024", label: "Pauses at 2,264 t", tone: "neutral", at: { line: "s9l2", word: "paused" } },
        { date: "Nov 2024", label: "Buys again", at: { line: "s9l2", word: "again" } },
        { date: "Oct 2026", label: "24 months in a row", sub: "+26 T IN OCTOBER", at: { line: "s9l3", word: "twenty-four" } },
      ],
      lines: [
        { id: "s9l1", text: "While the price fell, China's central bank never really stopped." },
        { id: "s9l2", text: "It bought for eighteen months, paused for six, then started buying again.", display: "It bought for 18 months, paused for 6, then started buying again." },
        { id: "s9l3", text: "October was its twenty-fourth month in a row, and its biggest in three years.", display: "October was its 24th month in a row, and its biggest in three years." },
      ],
    },
    pbocStat("16:9", [
      { id: "s10l1", text: "Officially, it now holds two thousand four hundred and thirty-five tonnes.", display: "Officially, it now holds 2,435 tonnes." },
      { id: "s10l2", text: "That's still only about eight percent of China's foreign reserves.", display: "That's still only about 8% of China's foreign reserves." },
    ], { line: "s10l2", word: "eight" }, { line: "s10l1", word: "holds" }),
    unreported(v, "16:9", [
      { id: "s11l1", text: "But much of the world's central-bank gold buying is never reported." },
      { id: "s11l2", text: "In the third quarter, the World Gold Council could match only a third of it to reported purchases." },
      { id: "s11l3", text: "Almost two thirds went unreported." },
    ], { reported: { line: "s11l1", word: "buying" }, unreported: { line: "s11l3", word: "Almost" }, swoosh: { line: "s11l2", word: "match" } }),
    goldman(
      [
        { id: "s12l1", text: "Analysts try to fill the gap from trade data." },
        { id: "s12l2", text: "Goldman Sachs estimated China really bought nearly five times its official figure in May." },
        { id: "s12l3", text: "An estimate, not a disclosure." },
      ],
      { reported: { line: "s12l1", word: "gap" }, estimate: { line: "s12l2", word: "five" } },
    ),
    chapter("c4", 4, "Everyone else", "Part four: everyone else."),
    othersMap(
      "16:9",
      [
        { id: "s13l1", text: "China isn't alone: Poland just reached its target of seven hundred tonnes.", display: "China isn't alone: Poland just reached its target of 700 tonnes." },
        { id: "s13l2", text: "In the third quarter, Kazakhstan, Uzbekistan and the Czech Republic bought too, while China added sixty-three tonnes.", display: "In the third quarter, Kazakhstan, Uzbekistan and the Czech Republic bought too, while China added 63 tonnes." },
        { id: "s13l3", text: "Russia, meanwhile, sold." },
      ],
      { China: { line: "s13l2", word: "sixty-three" }, Poland: { line: "s13l1", word: "Poland" }, Kazakhstan: { line: "s13l2", word: "Kazakhstan" }, Uzbekistan: { line: "s13l2", word: "Uzbekistan" }, Czech: { line: "s13l2", word: "Czech" }, Russia: { line: "s13l3", word: "Russia" } },
    ),
    glapinski(
      [
        { id: "s13bl1", text: "Its governor says he sees no reason to stop." },
        { id: "s13bl2", text: "This week he named a new aim: a thousand tonnes by the end of next year.", display: "This week he named a new aim: 1,000 tonnes by the end of next year." },
      ],
      { line: "s13bl1", word: "reason" },
      { line: "s13bl2", word: "thousand" },
    ),
    {
      id: "s13c",
      type: "share",
      shape: "donut",
      title: "Share of world official reserves, end-2025",
      unit: "AT MARKET PRICES",
      source: SRC.ecb,
      data: {
        table: v["reserve-shares-end-2025"]!,
        label: "asset",
        columns: ["share_pct"],
        rowStyle: [
          { label: "Gold", tone: "accent", at: { line: "s13cl1", word: "gold" } },
          { label: "US Treasuries", tone: "a", at: { line: "s13cl1", word: "Treasuries" } },
          { label: "Euro", tone: "b", at: { line: "s13cl1", word: "euro" } },
        ],
      },
      format: { suffix: "%", decimals: 0 },
      swoosh: { line: "s13cl1", word: "European" },
      lines: [
        { id: "s13cl1", text: "By the end of twenty twenty-five, the European Central Bank found gold outweighed U.S. Treasuries and the euro in world reserves.", display: "By the end of 2025, the European Central Bank found gold outweighed U.S. Treasuries and the euro in world reserves." },
      ],
    },
    fedCard(
      [
        { id: "s14l1", text: "A Federal Reserve note calls that comparison misleading." },
        { id: "s14l2", text: "Much of gold's rise in reserves is price, not new buying." },
      ],
      { line: "s14l1", word: "misleading" },
      { line: "s14l2", word: "price" },
    ),
    ending("Archive photos: U.S. Post Office Department, 1941, public domain (Wikimedia Commons)"),
  ];
}

// ---------------------------------------------------------------------------
// 1:1: the compact cut (about 60 s)

function square(v: Ids): Scene[] {
  return [
    {
      ...(coldOpen("1:1")[0] as Scene),
      lines: [{ id: "s1l1", text: "In October, gold fell seven percent, yet China's central bank bought more.", display: "In October, gold fell 7%, yet China's central bank bought more." }],
    } as Scene,
    hookTitle("Why buy while it falls? Rewind to twenty twenty-two.", "Why buy while it falls? Rewind to 2022."),
    freezeMap("1:1", [{ id: "s4l1", text: "When Russia invaded Ukraine, the West froze about three hundred billion dollars of Russian assets.", display: "When Russia invaded Ukraine, the West froze about $300 billion of Russian assets." }]),
    vault(v, "1:1", [{ id: "s5l1", text: "Money held abroad can be frozen. Gold in your own vault can't." }], "s5l1"),
    yearlyBars(v, "1:1"),
    priceLine(
      v,
      "1:1",
      [
        { id: "s7l1", text: "Gold hit a record near five thousand six hundred dollars in January.", display: "Gold hit a record near $5,600 in January." },
        { id: "s7l2", text: "Now it's about three thousand seven hundred: down a third.", display: "Now it's about $3,700: down a third." },
      ],
      { record: { line: "s7l1", word: "record" }, now: { line: "s7l2", word: "Now" }, change: { line: "s7l2", word: "third" } },
    ),
    pbocStat("1:1", [
      { id: "s10l1", text: "China kept buying for twenty-four months straight: officially two thousand four hundred and thirty-five tonnes.", display: "China kept buying for 24 months straight: officially 2,435 tonnes." },
      { id: "s10l2", text: "Only about eight percent of its reserves.", display: "Only about 8% of its reserves." },
    ], { line: "s10l2", word: "eight" }, { line: "s10l1", word: "officially" }),
    unreported(v, "1:1", [{ id: "s11l1", text: "And most central-bank buying goes unreported, the World Gold Council estimates." }], { reported: { line: "s11l1", word: "buying" }, unreported: { line: "s11l1", word: "unreported" } }),
    othersMap(
      "1:1",
      [{ id: "s13l1", text: "Poland, Kazakhstan, Uzbekistan and the Czech Republic bought too. Russia sold." }],
      { China: { line: "s13l1" }, Poland: { line: "s13l1", word: "Poland" }, Kazakhstan: { line: "s13l1", word: "Kazakhstan" }, Uzbekistan: { line: "s13l1", word: "Uzbekistan" }, Czech: { line: "s13l1", word: "Czech" }, Russia: { line: "s13l1", word: "Russia" } },
    ),
    ending(),
  ];
}

export function pilotSpec(size: Size): pp.PaperSpec {
  const v = ids[size === "9:16" ? "21" : size === "16:9" ? "22" : "23"]!;
  const scenes = size === "9:16" ? short(v) : size === "16:9" ? long(v) : square(v);
  return {
    specVersion: 1,
    format: { id: pp.PAPER_ID, version: pp.PAPER_VERSION },
    meta: {
      title: "Gold crashed. China kept buying.",
      fps: 24,
      ...SIZE_DIMENSIONS[size],
      timing: { wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.25, endHoldSeconds: 2.2 },
      accent: "gold",
      handle: "@SHORTS.STUDIO",
    },
    scenes,
  } as pp.PaperSpec;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  for (const size of ["9:16", "16:9", "1:1"] as const) {
    const file = path.join(here, `spec-${size.replace(":", "x")}.json`);
    writeFileSync(file, `${JSON.stringify(pilotSpec(size), null, 1)}\n`);
    console.log(file);
  }
}
