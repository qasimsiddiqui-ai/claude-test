// Paper's colours: charcoal or off-white paper, white line art, one accent for
// the thing that matters, the yellow highlighter, and the two-party chart pair
// (steel blue vs lavender pink) with a neutral grey. Scenes and data never
// carry colours: they name a tone, and the style maps it here (ADR-0002).

import { z } from "zod";

export const PALETTE = {
  // dark paper
  paper: "#2D2D2D",
  paperBand: "#353535",
  paperLow: "#242424",
  paperDeep: "#1E1E1E",
  // light paper
  light: "#F4F4F4",
  lightHi: "#FDFDFD",
  lightLow: "#E9E9E9",
  // ink
  white: "#FFFFFF",
  body: "#E8E8E8",
  grey: "#A3A3A3",
  greyDim: "#7C7C7C",
  inkOnLight: "#4A4A4A",
  bodyOnLight: "#3A3A3A",
  headOnLight: "#242424",
  // accents
  highlighter: "#EEF702",
  motion: "#F2E200",
  coral: "#CB5F68",
  coralHot: "#E0464E",
  gold: "#D4A72C",
  goldHot: "#F2C744",
  goldDeep: "#8A6A12",
  goldPale: "#F1E2B0",
  safe: "#8FC3D9",
  ice: "#CFE6F5",
  blueprint: "#F3F1C4",
  // two-party chart pair and neutral
  blue: "#689BC5",
  pink: "#DDC1E1",
  neutral: "#5A5A5A",
  swoosh: "#F3B9E6",
} as const;

/** The video's one accent: the colour that marks the thing that matters. Gold stories use gold. */
export const ACCENTS = {
  coral: { base: PALETTE.coral, hot: PALETTE.coralHot, deep: "#7A3138", pale: "#F2C9CC" },
  gold: { base: PALETTE.gold, hot: PALETTE.goldHot, deep: PALETTE.goldDeep, pale: PALETTE.goldPale },
  blue: { base: PALETTE.blue, hot: "#8DB8DD", deep: "#34587A", pale: PALETTE.ice },
} as const;
export type AccentName = keyof typeof ACCENTS;
export const ACCENT_NAMES = Object.keys(ACCENTS) as AccentName[];

/** What a data element, country, bar or object is drawn as. */
export const TONES = ["accent", "a", "b", "neutral", "muted"] as const;
export type Tone = (typeof TONES)[number];
export const ToneSchema = z
  .enum(TONES)
  .describe(
    "How it is coloured: accent (the video's one accent: the thing that matters), a (steel blue: side A of a comparison), b (lavender pink: side B), neutral (grey: others, comparisons), muted (dark grey: context)",
  );

export type PaperMode = "dark" | "light";

/** A tone's fill colour on dark or light paper. */
export function toneColor(tone: Tone, accent: AccentName, mode: PaperMode = "dark"): string {
  switch (tone) {
    case "accent":
      return ACCENTS[accent].base;
    case "a":
      return PALETTE.blue;
    case "b":
      return PALETTE.pink;
    case "neutral":
      return mode === "dark" ? "#8A8A8A" : "#9C9C9C";
    case "muted":
      return mode === "dark" ? PALETTE.neutral : "#C9C9C9";
  }
}

/** Ink colours per paper mode. */
export function inks(mode: PaperMode) {
  return mode === "dark"
    ? { paper: PALETTE.paper, head: PALETTE.white, body: PALETTE.body, grey: PALETTE.grey, dim: PALETTE.greyDim, line: PALETTE.white, rule: "rgba(255,255,255,0.45)", grid: "rgba(255,255,255,0.09)", fill: "#3A3A3A" }
    : { paper: PALETTE.light, head: PALETTE.headOnLight, body: PALETTE.bodyOnLight, grey: "#7E7E7E", dim: "#A0A0A0", line: PALETTE.inkOnLight, rule: "rgba(0,0,0,0.4)", grid: "rgba(0,0,0,0.08)", fill: PALETTE.white };
}
