// Hand-made bitmap fonts (no font files): a 5x7 face for the HUD, ribbons and
// labels, a 3x5 face for tiny plates and superscripts. Plus a "pixel slab"
// title face: DejaVu Serif Bold rasterised small and thresholded to 1-bit.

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
    out[ch] = { w: rows[0].length, h: rows.length, rows };
  }
  return out;
};

export const FONT5 = parse(F5);
export const FONT3 = parse(F3);

export type Seg = { text: string; color?: string; sup?: boolean };

/** Splits "65^17 MOD 3233" into normal and superscript runs (^ applies to the following run of digits). */
export const parseSup = (s: string): Seg[] => {
  const out: Seg[] = [];
  let buf = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "^") {
      if (buf) out.push({ text: buf });
      buf = "";
      let j = i + 1;
      while (j < s.length && /[0-9A-Z]/.test(s[j])) j++;
      out.push({ text: s.slice(i + 1, j), sup: true });
      i = j - 1;
    } else buf += s[i];
  }
  if (buf) out.push({ text: buf });
  return out;
};

/** Width in font pixels of a text in the 5x7 face (with superscripts in the 3x5 face). */
export const measure5 = (s: string, gap = 1) => {
  let w = 0;
  for (const seg of parseSup(s)) {
    const f = seg.sup ? FONT3 : FONT5;
    for (const ch of seg.text) w += (f[ch] ?? f[" "] ?? FONT5[" "]).w + gap;
  }
  return Math.max(0, w - gap);
};

export const measure3 = (s: string, gap = 1) => {
  let w = 0;
  for (const ch of s) w += (FONT3[ch] ?? FONT3[" "]).w + gap;
  return Math.max(0, w - gap);
};

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const blit = (ctx: Ctx, g: Bitmap, x: number, y: number, s: number) => {
  for (let r = 0; r < g.h; r++)
    for (let c = 0; c < g.w; c++) if (g.rows[r][c]) ctx.fillRect(x + c * s, y + r * s, s, s);
};

/** Draws 5x7 text with optional superscripts at pixel size `s`; top-left at (x, y). Returns width in px. */
export const draw5 = (ctx: Ctx, s: string, x: number, y: number, px: number, color: string, gap = 1) => {
  ctx.fillStyle = color;
  let cx = x;
  for (const seg of parseSup(s)) {
    const f = seg.sup ? FONT3 : FONT5;
    for (const ch of seg.text) {
      const g = f[ch] ?? FONT5[ch] ?? FONT5[" "];
      blit(ctx, g, cx, seg.sup ? y - 2 * px : y, px);
      cx += (g.w + gap) * px;
    }
  }
  return cx - x - gap * px;
};

export const draw3 = (ctx: Ctx, s: string, x: number, y: number, px: number, color: string, gap = 1) => {
  ctx.fillStyle = color;
  let cx = x;
  for (const ch of s) {
    const g = FONT3[ch] ?? FONT3[" "];
    blit(ctx, g, cx, y, px);
    cx += (g.w + gap) * px;
  }
  return cx - x - gap * px;
};

// ------------------------------------------------------------- pixel slab titles

export const TITLE_FONT = '"DejaVu Serif"';

const slabCache = new Map<string, { w: number; h: number; mask: Uint8Array; base: number }>();

/**
 * Rasterises `text` in DejaVu Serif Bold at `size` font pixels (no smoothing:
 * alpha thresholded), returns a 1-bit mask in font pixels.
 */
export const slabMask = (text: string, size: number) => {
  const key = `${text}@${size}`;
  const hit = slabCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = `bold ${size}px ${TITLE_FONT}`;
  const w = Math.ceil(ctx.measureText(text).width) + 4;
  const h = Math.ceil(size * 1.3);
  c.width = w;
  c.height = h;
  ctx.font = `bold ${size}px ${TITLE_FONT}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#000";
  const base = Math.round(size * 0.98);
  ctx.fillText(text, 2, base);
  const data = ctx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = data[i * 4 + 3] > 110 ? 1 : 0;
  const out = { w, h, mask, base };
  slabCache.set(key, out);
  return out;
};

/** Draws slab text; returns width in px. `outline` draws a 1-pixel ring in another colour. */
export const drawSlab = (
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  size: number,
  px: number,
  color: string,
  outline?: string,
) => {
  const m = slabMask(text, size);
  if (outline) {
    ctx.fillStyle = outline;
    for (let r = 0; r < m.h; r++)
      for (let c = 0; c < m.w; c++) {
        if (m.mask[r * m.w + c]) continue;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++)
          for (let dx = -1; dx <= 1 && !near; dx++) {
            const rr = r + dy;
            const cc = c + dx;
            if (rr >= 0 && rr < m.h && cc >= 0 && cc < m.w && m.mask[rr * m.w + cc]) near = true;
          }
        if (near) ctx.fillRect(x + (c - 2) * px, y + r * px, px, px);
      }
  }
  ctx.fillStyle = color;
  for (let r = 0; r < m.h; r++) {
    let c = 0;
    while (c < m.w) {
      if (!m.mask[r * m.w + c]) {
        c++;
        continue;
      }
      let e = c;
      while (e < m.w && m.mask[r * m.w + e]) e++;
      ctx.fillRect(x + (c - 2) * px, y + r * px, (e - c) * px, px);
      c = e;
    }
  }
  return slabWidth(text, size) * px;
};

/** Ink width (trimmed) of slab text, in font pixels. */
export const slabWidth = (text: string, size: number) => {
  const m = slabMask(text, size);
  let maxC = 0;
  for (let r = 0; r < m.h; r++) for (let c = 0; c < m.w; c++) if (m.mask[r * m.w + c] && c > maxC) maxC = c;
  return maxC + 1 - 2;
};
