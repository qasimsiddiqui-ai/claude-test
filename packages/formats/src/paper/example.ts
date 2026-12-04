// Paper's example: a short gold-themed slice of the gold story that uses every
// block once (the asset ids are fixtures of packages/renderer-remotion), with
// word anchors on the beats. It renders in all three sizes: paperExample(size).

import { SIZE_DIMENSIONS, type Size } from "@studio/video-spec";
import { PAPER_ID, PAPER_VERSION, type PaperSpec } from "./schema";

/** Fixture asset ids the example uses (packages/renderer-remotion/fixtures/<id>.<ext>). */
export const EXAMPLE_ASSETS = { price: "paper-gold-price", vault: "paper-vault", photo: "paper-bullion" } as const;

const WGC = "World Gold Council";

export function paperExample(size: Size = "9:16"): PaperSpec {
  return {
    specVersion: 1,
    format: { id: PAPER_ID, version: PAPER_VERSION },
    meta: {
      title: "Gold crashed. China kept buying.",
      fps: 24,
      ...SIZE_DIMENSIONS[size],
      timing: { wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.25, endHoldSeconds: 2.2 },
      voice: { provider: "kokoro", voiceId: "am_michael", settings: { speed: 1.1 } },
      accent: "gold",
      handle: "@SHORTS.STUDIO",
    },
    scenes: [
      {
        id: "s1",
        type: "stat",
        value: 7,
        format: { prefix: "−", suffix: "%" },
        label: "Gold in October",
        sub: "SPOT PRICE · OCT 2026",
        source: "Reuters via Kitco, Nov 5, 2026",
        countAt: { line: "s1l1", word: "gold" },
        lines: [{ id: "s1l1", text: "In October, gold fell seven percent.", display: "In October, gold fell 7%." }],
      },
      {
        id: "s2",
        type: "objects",
        object: "gold-bar",
        per: 1,
        unit: "t",
        perLabel: "1 BAR = 1 TONNE",
        stacks: [{ value: 26, label: "People's Bank of China", text: "+26 t", sub: "MOST IN A MONTH SINCE 2023", at: { line: "s2l1", word: "biggest" } }],
        source: `${WGC}, China market update, Nov 17, 2026`,
        lines: [{ id: "s2l1", text: "That month, China's central bank made its biggest purchase in three years." }],
      },
      {
        id: "s3",
        type: "title",
        title: "Gold crashed. *China* kept buying.",
        kicker: "WHY?",
        holdSeconds: 0.3,
        lines: [{ id: "s3l1", text: "Why buy while it's falling? Rewind to twenty twenty-two.", display: "Why buy while it's falling? Rewind to 2022." }],
      },
      {
        id: "s4",
        type: "world",
        title: "Russian reserves held abroad",
        source: "Reuters via Kitco, Nov 27, 2025",
        view: { center: [22, 52], span: 62 },
        countries: [
          { country: "Russia", tone: "neutral", hatch: true, label: "Russia", sub: "~$300 BN FROZEN", raise: 0.35, at: { line: "s4l1", word: "Russia" } },
          { country: "Germany", tone: "a", raise: 0.25, at: { line: "s4l1", word: "West" } },
          { country: "France", tone: "a", raise: 0.25, at: { line: "s4l1", word: "West" } },
          { country: "United Kingdom", tone: "a", label: "The West", raise: 0.25, at: { line: "s4l1", word: "froze" } },
        ],
        flows: [{ from: "Russia", to: "Germany", tone: "accent", at: { line: "s4l1", word: "froze" } }],
        camera: { move: "push", amount: 0.22 },
        lines: [{ id: "s4l1", text: "When Russia invaded Ukraine, the West froze about three hundred billion dollars of Russian assets.", display: "When Russia invaded Ukraine, the West froze about $300 billion of Russian assets." }],
      },
      {
        id: "s5",
        type: "illustration",
        svg: `asset:${EXAMPLE_ASSETS.vault}`,
        caption: "Gold in your own vault",
        sub: "CANNOT BE FROZEN",
        labels: [{ text: "the vault door", x: 0.2, y: 0.12, side: "left", at: { line: "s5l1", word: "vault" } }],
        magnify: { x: 0.5, y: 0.5, zoom: 2.4, label: "locked from inside", at: { line: "s5l1", word: "couldn't" } },
        lines: [{ id: "s5l1", text: "Money held abroad could be frozen. Gold in your own vault couldn't." }],
      },
      {
        id: "s6",
        type: "bars",
        title: "Central banks' net gold buying",
        unit: "TONNES PER YEAR",
        source: `${WGC}, Gold Demand Trends`,
        format: { decimals: 0 },
        data: {
          rows: [
            { label: "2022", value: 1082, tone: "accent", at: { line: "s6l1", word: "twenty", nth: 1 } },
            { label: "2023", value: 1051, tone: "accent" },
            { label: "2024", value: 1092, tone: "accent", at: { line: "s6l1", word: "twenty-four" } },
            { label: "2025", value: 863, tone: "neutral" },
            { label: "2026", value: 675, tone: "neutral", note: "675 · JAN-SEP" },
          ],
        },
        reference: { value: 473, label: "2010-21 AVERAGE · 473", at: { line: "s6l1", word: "double" } },
        lines: [
          {
            id: "s6l1",
            text: "So central banks bought over a thousand tonnes a year, twenty twenty-two to twenty twenty-four: double their old pace.",
            display: "So central banks bought over 1,000 tonnes a year, 2022 to 2024: double their old pace.",
          },
        ],
      },
      {
        id: "s7",
        type: "line",
        title: "The gold price",
        unit: "US$ PER OUNCE",
        source: `${WGC} (LBMA averages); Reuters; CNBC`,
        data: { table: `asset:${EXAMPLE_ASSETS.price}`, label: "period", columns: ["usd"] },
        format: { prefix: "$" },
        series: [{ name: "Gold", tone: "accent", area: true }],
        drawUntil: { line: "s7l1", word: "peaked" },
        marks: [
          { label: "2026 Q1", value: 5595, text: "$5,595", sub: "29 JAN 2026 · RECORD", at: { line: "s7l1", word: "five" } },
          { label: "2026-12", text: "$3,664", sub: "2 DEC 2026 · SPOT", at: { line: "s7l2", word: "three" } },
        ],
        change: { from: "2026 Q1", to: "2026-12", text: "−34.5%", at: { line: "s7l2", word: "down" } },
        lines: [
          { id: "s7l1", text: "Investors piled in. In January, gold peaked near five thousand six hundred dollars.", display: "Investors piled in. In January, gold peaked near $5,600." },
          { id: "s7l2", text: "Now it's about three thousand six hundred and sixty: down a third.", display: "Now it's about $3,660: down a third." },
        ],
      },
      {
        id: "s8",
        type: "headline",
        outlet: "Reuters",
        date: "Nov 30, 2026",
        headline: "Gold's bullish outlook remains bright, but rebound likely to be slow",
        highlight: "rebound likely to be slow",
        highlightAt: { line: "s8l1", word: "slow", offsetSeconds: -0.5 },
        body: "Bullion has fallen more than 34 percent since hitting a record high…",
        bodyHighlight: "fallen more than 34 percent",
        lines: [{ id: "s8l1", text: "Analysts still see a rebound, but a slow one." }],
      },
      {
        id: "s9",
        type: "share",
        title: "Central-bank buying, Q3 2026",
        source: `${WGC}, Gold Demand Trends Q3 2026`,
        shape: "stacked",
        format: { suffix: " t" },
        total: "321 t",
        data: {
          rows: [
            { label: "Reported", value: 120, tone: "accent", at: { line: "s9l1", word: "buying" } },
            { label: "Unreported", value: 201, estimate: true, note: "~201 t", at: { line: "s9l1", word: "unreported" } },
          ],
        },
        lines: [{ id: "s9l1", text: "But most central-bank buying goes unreported, the World Gold Council estimates." }],
      },
      {
        id: "s10",
        type: "quote",
        quote: "I see no reason why we should stop buying gold",
        highlight: "no reason why we should stop",
        highlightAt: { line: "s10l1", word: "no" },
        speaker: "Adam Glapiński, Polish central bank",
        outlet: "Reuters via Kitco News",
        date: "Nov 5, 2026",
        headline: "Poland central bank chief leaves door open to more gold buying",
        lines: [{ id: "s10l1", text: "Poland's central bank sees no reason to stop." }],
      },
      {
        id: "s11",
        type: "usmap",
        title: "Where America keeps its gold",
        source: "US Treasury, Status Report of U.S. Government Gold Reserve",
        states: [
          { state: "Kentucky", label: "Fort Knox", sub: "~4,580 T", raise: 0.8, at: { line: "s11l1", word: "Fort" } },
          { state: "New York", tone: "neutral", label: "West Point", raise: 0.4, at: { line: "s11l1", word: "rest" } },
          { state: "Colorado", tone: "neutral", label: "Denver", raise: 0.3, at: { line: "s11l1", word: "rest" } },
        ],
        camera: { move: "rack", focus: [{ place: "Kentucky", zoom: 1.4, at: { line: "s11l1", word: "Fort" } }, { place: "Missouri", zoom: 1.05, at: { line: "s11l1", word: "rest" } }] },
        lines: [{ id: "s11l1", text: "America keeps more than half of its gold at Fort Knox, the rest in mints and vaults." }],
      },
      {
        id: "s12",
        type: "photo",
        photos: [{ src: `asset:${EXAMPLE_ASSETS.photo}`, focus: "40% 60%", credit: "Render: Shorts Studio (own work), CC0", label: "Bullion in a vault", sub: "WHAT CENTRAL BANKS BUY" }],
        lines: [{ id: "s12l1", text: "Central banks want an asset nobody can freeze." }],
      },
      {
        id: "s13",
        type: "ending",
        title: "Gold crashed. *China* kept buying.",
        question: "How much gold does China really hold?",
        sources: [
          `${WGC}: Gold Demand Trends; China market update, Nov 17, 2026`,
          "Reuters via Kitco: Nov 5, 2026; Nov 27, 2025",
          "Reuters: Nov 30, 2026; CNBC: Dec 2, 2026",
          "US Treasury: Status Report of U.S. Government Gold Reserve",
          "Map: Natural Earth; US Census Bureau",
        ],
        lines: [{ id: "s13l1", text: "What isn't clear is how much gold China really holds." }],
      },
    ],
  };
}

export const paperExampleSpec: PaperSpec = paperExample("9:16");
