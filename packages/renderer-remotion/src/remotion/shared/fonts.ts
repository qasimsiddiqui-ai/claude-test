import { loadFont as loadAnton } from "@remotion/google-fonts/Anton";
import { loadFont as loadAlfa } from "@remotion/google-fonts/AlfaSlabOne";
import { loadFont as loadCinzel } from "@remotion/google-fonts/Cinzel";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";
export type FontKey = "display" | "slab" | "serif" | "sans" | "mono";

// A fixed type palette. Content files pick from it by key.
const anton = loadAnton("normal", { weights: ["400"], subsets: ["latin"] }).fontFamily;
const alfa = loadAlfa("normal", { weights: ["400"], subsets: ["latin"] }).fontFamily;
const cinzel = loadCinzel("normal", { weights: ["700", "900"], subsets: ["latin"] }).fontFamily;
const inter = loadInter("normal", { weights: ["600", "700", "800", "900"], subsets: ["latin"] }).fontFamily;
const mono = loadMono("normal", { weights: ["700", "800"], subsets: ["latin"] }).fontFamily;

export const FONTS: Record<FontKey, { family: string; weight: number; charWidth: number }> = {
  // charWidth: rough average uppercase glyph width in em, used to fit text.
  display: { family: anton, weight: 400, charWidth: 0.5 },
  slab: { family: alfa, weight: 400, charWidth: 0.78 },
  serif: { family: cinzel, weight: 900, charWidth: 0.82 },
  sans: { family: inter, weight: 900, charWidth: 0.72 },
  mono: { family: mono, weight: 800, charWidth: 0.62 },
};

export const DISPLAY = FONTS.display.family;
export const BODY = inter;

// Largest font size (px) at which `text` fits in `width` on one line.
export const fitSize = (text: string, width: number, max: number, font: FontKey, letterSpacingEm = 0) => {
  const f = FONTS[font];
  const n = Math.max(1, text.length);
  return Math.min(max, Math.floor(width / (n * (f.charWidth + letterSpacingEm))));
};
