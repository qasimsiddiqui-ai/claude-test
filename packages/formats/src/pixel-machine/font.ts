// Pixel Machine type: two hand-made bitmap faces (5x7 for the HUD, ribbons
// and labels; 3x5 for tiny plates and superscripts) and the "pixel slab" title
// face (DejaVu Serif Bold baked to 1-bit in ./slab-font.ts). Pure data and
// measuring: the renderer draws with these glyphs and the text-fit checks
// measure with them, so both read the same widths.

import { SLAB_GLYPHS, SLAB_SIZES, type SlabSize } from "./slab-font";

type Glyphs = Record<string, string>;

// rows separated by "|", '#' = ink
const F5: Glyphs = {
  A: " ### |#   #|#   #|#####|#   #|#   #|#   #",
  B: "#### |#   #|#   #|#### |#   #|#   #|#### ",
  C: " ### |#   #|#    |#    |#    |#   #| ### ",
  D: "#### |#   #|#   #|#   #|#   #|#   #|#### ",
  E: "#####|#    |#    |#### |#    |#    |#####",
  F: "#####|#    |#    |#### |#    |#    |#    ",
  G: " ### |#   #|#    |# ###|#   #|#   #| ####",
  H: "#   #|#   #|#   #|#####|#   #|#   #|#   #",
  I: "###| # | # | # | # | # |###",
  J: "  ###|   # |   # |   # |#  # |#  # | ##  ",
  K: "#   #|#  # |# #  |##   |# #  |#  # |#   #",
  L: "#    |#    |#    |#    |#    |#    |#####",
  M: "#   #|## ##|# # #|# # #|#   #|#   #|#   #",
  N: "#   #|##  #|# # #|#  ##|#   #|#   #|#   #",
  O: " ### |#   #|#   #|#   #|#   #|#   #| ### ",
  P: "#### |#   #|#   #|#### |#    |#    |#    ",
  Q: " ### |#   #|#   #|#   #|# # #|#  # | ## #",
  R: "#### |#   #|#   #|#### |# #  |#  # |#   #",
  S: " ####|#    |#    | ### |    #|    #|#### ",
  T: "#####|  #  |  #  |  #  |  #  |  #  |  #  ",
  U: "#   #|#   #|#   #|#   #|#   #|#   #| ### ",
  V: "#   #|#   #|#   #|#   #|#   #| # # |  #  ",
  W: "#   #|#   #|#   #|# # #|# # #|# # #| # # ",
  X: "#   #|#   #| # # |  #  | # # |#   #|#   #",
  Y: "#   #|#   #| # # |  #  |  #  |  #  |  #  ",
  Z: "#####|    #|   # |  #  | #   |#    |#####",
  "0": " ### |#   #|#  ##|# # #|##  #|#   #| ### ",
  "1": "  #  | ##  |  #  |  #  |  #  |  #  | ### ",
  "2": " ### |#   #|    #|   # |  #  | #   |#####",
  "3": "#####|   # |  #  |   # |    #|#   #| ### ",
  "4": "   # |  ## | # # |#  # |#####|   # |   # ",
  "5": "#####|#    |#### |    #|    #|#   #| ### ",
  "6": "  ## | #   |#    |#### |#   #|#   #| ### ",
  "7": "#####|    #|   # |  #  | #   | #   | #   ",
  "8": " ### |#   #|#   #| ### |#   #|#   #| ### ",
  "9": " ### |#   #|#   #| ####|    #|   # | ##  ",
  " ": "   |   |   |   |   |   |   ",
  "?": " ### |#   #|    #|   # |  #  |     |  #  ",
  "!": "#|#|#|#|#| |#",
  ".": " | | | | | |#",
  ",": "  |  |  |  |  | #|# ",
  ":": " |#|#| |#|#| ",
  "'": "#|#| | | | | ",
  "-": "    |    |    |####|    |    |    ",
  "=": "     |     |#####|     |#####|     |     ",
  "+": "     |  #  |  #  |#####|  #  |  #  |     ",
  "×": "     |#   #| # # |  #  | # # |#   #|     ",
  "/": "    #|    #|   # |  #  | #   |#    |#    ",
  "(": "  #| # |#  |#  |#  | # |  #",
  ")": "#  | # |  #|  #|  #| # |#  ",
  "@": " ### |#   #|# ###|# # #|# ###|#    | ####",
  "&": " ##  |#  # |# #  | #   |# # #|#  # | ## #",
  "≈": "     | ## #|# ## |     | ## #|# ## |     ",
  "≠": "    #|   # |#####|  #  |#####| #   |#    ",
  "#": " # # | # # |#####| # # |#####| # # | # # ",
};

const F3: Glyphs = {
  "0": "###|# #|# #|# #|###",
  "1": " # |## | # | # |###",
  "2": "###|  #|###|#  |###",
  "3": "###|  #|###|  #|###",
  "4": "# #|# #|###|  #|  #",
  "5": "###|#  |###|  #|###",
  "6": "###|#  |###|# #|###",
  "7": "###|  #|  #| # | # ",
  "8": "###|# #|###|# #|###",
  "9": "###|# #|###|  #|###",
  A: "###|# #|###|# #|# #",
  B: "## |# #|## |# #|## ",
  C: "###|#  |#  |#  |###",
  D: "## |# #|# #|# #|## ",
  E: "###|#  |## |#  |###",
  F: "###|#  |## |#  |#  ",
  G: "###|#  |# #|# #|###",
  H: "# #|# #|###|# #|# #",
  I: "###| # | # | # |###",
  J: "  #|  #|  #|# #|###",
  K: "# #|# #|## |# #|# #",
  L: "#  |#  |#  |#  |###",
  M: "# #|###|###|# #|# #",
  N: "###|# #|# #|# #|# #",
  O: "###|# #|# #|# #|###",
  P: "###|# #|###|#  |#  ",
  Q: "###|# #|# #|###|  #",
  R: "###|# #|## |# #|# #",
  S: "###|#  |###|  #|###",
  T: "###| # | # | # | # ",
  U: "# #|# #|# #|# #|###",
  V: "# #|# #|# #|# #| # ",
  W: "# #|# #|###|###|# #",
  X: "# #|# #| # |# #|# #",
  Y: "# #|# #|###| # | # ",
  Z: "###|  #| # |#  |###",
  "-": "   |   |###|   |   ",
  ".": " | | | |#",
  " ": "  |  |  |  |  ",
  "@": "###|# #|# #|#  |###",
  "^": " # |# #|   |   |   ",
  "≈": "   |## |  #|## |  #",
};

export type Bitmap = { w: number; h: number; rows: boolean[][] };

const parse = (g: Glyphs): Record<string, Bitmap> => {
  const out: Record<string, Bitmap> = {};
  for (const [ch, s] of Object.entries(g)) {
    const rows = s.split("|").map((r) => [...r].map((c) => c === "#"));
    out[ch] = { w: rows[0]!.length, h: rows.length, rows };
  }
  return out;
};

export const FONT5 = parse(F5);
export const FONT3 = parse(F3);

/** Characters the 5x7 face draws (anything else draws as a space). */
export const FONT5_CHARS = Object.keys(F5).join("");

export type Seg = { text: string; sup: boolean };

/** Splits "65^17 MOD 3233" into normal and superscript runs (^ applies to the following run of digits or capitals). */
export const parseSup = (s: string): Seg[] => {
  const out: Seg[] = [];
  let buf = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "^") {
      if (buf) out.push({ text: buf, sup: false });
      buf = "";
      let j = i + 1;
      while (j < s.length && /[0-9A-Z]/.test(s[j]!)) j++;
      out.push({ text: s.slice(i + 1, j), sup: true });
      i = j - 1;
    } else buf += s[i];
  }
  if (buf) out.push({ text: buf, sup: false });
  return out;
};

export const glyph5 = (ch: string, sup = false): Bitmap => (sup ? (FONT3[ch] ?? FONT5[ch]) : FONT5[ch]) ?? FONT5[" "]!;
export const glyph3 = (ch: string): Bitmap => FONT3[ch] ?? FONT3[" "]!;

/** Width in font pixels of a text in the 5x7 face (superscripts in the 3x5 face). */
export const measure5 = (s: string, gap = 1) => {
  let w = 0;
  for (const seg of parseSup(s)) for (const ch of seg.text) w += glyph5(ch, seg.sup).w + gap;
  return Math.max(0, w - gap);
};

/** Width in font pixels of a text in the 3x5 face. */
export const measure3 = (s: string, gap = 1) => {
  let w = 0;
  for (const ch of s) w += glyph3(ch).w + gap;
  return Math.max(0, w - gap);
};

// ------------------------------------------------------------- pixel slab

export { SLAB_SIZES, type SlabSize };

export type SlabGlyph = { adv: number; left: number; width: number; rows: boolean[][] };

const slabCache = new Map<string, SlabGlyph>();

/** One slab glyph at a baked size; unknown characters draw as a space. */
export const slabGlyph = (ch: string, size: SlabSize): SlabGlyph => {
  const key = `${size}:${ch}`;
  let g = slabCache.get(key);
  if (!g) {
    const table = SLAB_GLYPHS[size];
    const [adv, left, width, hex] = table[ch] ?? table[" "]!;
    const rows = hex.split(".").map((r) => {
      const bits = [...r].map((h) => parseInt(h, 16).toString(2).padStart(4, "0")).join("");
      return Array.from({ length: width }, (_, i) => bits[i] === "1");
    });
    g = { adv, left, width, rows };
    slabCache.set(key, g);
  }
  return g;
};

/** Cell height (rows) of the slab face at a size. */
export const slabHeight = (size: SlabSize) => Math.ceil(size * 1.3);

/** Pen positions (font px, rounded) of each character of a slab text. */
export const slabPens = (text: string, size: SlabSize): number[] => {
  const pens: number[] = [];
  let x = 0;
  for (const ch of text) {
    pens.push(Math.round(x));
    x += slabGlyph(ch, size).adv;
  }
  return pens;
};

/** Ink width of a slab text in font pixels (first inked column to last). */
export const slabWidth = (text: string, size: SlabSize): number => {
  const pens = slabPens(text, size);
  let lo = Infinity;
  let hi = -Infinity;
  [...text].forEach((ch, i) => {
    const g = slabGlyph(ch, size);
    if (!g.width) return;
    lo = Math.min(lo, pens[i]! + g.left);
    hi = Math.max(hi, pens[i]! + g.left + g.width);
  });
  return Number.isFinite(lo) ? hi - lo : 0;
};

/** Leftmost inked column of a slab text relative to its pen origin. */
export const slabInkLeft = (text: string, size: SlabSize): number => {
  const pens = slabPens(text, size);
  let lo = Infinity;
  [...text].forEach((ch, i) => {
    const g = slabGlyph(ch, size);
    if (g.width) lo = Math.min(lo, pens[i]! + g.left);
  });
  return Number.isFinite(lo) ? lo : 0;
};
