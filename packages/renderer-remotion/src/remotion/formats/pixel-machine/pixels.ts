// Drawing the style's bitmap faces on a 2D canvas, in whole pixels. The glyph
// data and the measures come from @studio/formats (the same widths the
// text-fit checks use).

import { pixelMachineStyle as pm } from "@studio/formats";

export type Ctx = CanvasRenderingContext2D;

const blit = (ctx: Ctx, rows: boolean[][], x: number, y: number, px: number) => {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    let c = 0;
    while (c < row.length) {
      if (!row[c]) {
        c++;
        continue;
      }
      let e = c;
      while (e < row.length && row[e]) e++;
      ctx.fillRect(x + c * px, y + r * px, (e - c) * px, px);
      c = e;
    }
  }
};

/** 5×7 text (superscripts after ^ in the 3×5 face), top-left at (x, y). Returns the width in px. */
export const draw5 = (ctx: Ctx, s: string, x: number, y: number, px: number, color: string, gap = 1) => {
  ctx.fillStyle = color;
  let cx = x;
  for (const seg of pm.parseSup(s)) {
    for (const ch of seg.text) {
      const g = pm.glyph5(ch, seg.sup);
      blit(ctx, g.rows, cx, seg.sup ? y - 2 * px : y, px);
      cx += (g.w + gap) * px;
    }
  }
  return cx - x - gap * px;
};

export const draw3 = (ctx: Ctx, s: string, x: number, y: number, px: number, color: string, gap = 1) => {
  ctx.fillStyle = color;
  let cx = x;
  for (const ch of s) {
    const g = pm.glyph3(ch);
    blit(ctx, g.rows, cx, y, px);
    cx += (g.w + gap) * px;
  }
  return cx - x - gap * px;
};

/**
 * Pixel slab text with its ink's left edge at x and the top of the glyph cell
 * at y. `outline` draws a one-pixel ring around the letters first.
 */
export const drawSlab = (ctx: Ctx, text: string, x: number, y: number, size: pm.SlabSize, px: number, color: string, outline?: string) => {
  const pens = pm.slabPens(text, size);
  const left = pm.slabInkLeft(text, size);
  const glyphs = [...text].map((ch, i) => ({ g: pm.slabGlyph(ch, size), x: x + (pens[i]! - left) * px }));
  if (outline) {
    ctx.fillStyle = outline;
    for (const { g, x: gx } of glyphs)
      for (let r = 0; r < g.rows.length; r++)
        for (let c = 0; c < g.width; c++) {
          if (!g.rows[r]![c]) continue;
          ctx.fillRect(gx + (g.left + c - 1) * px, y + (r - 1) * px, 3 * px, 3 * px);
        }
  }
  ctx.fillStyle = color;
  for (const { g, x: gx } of glyphs) blit(ctx, g.rows, gx + g.left * px, y, px);
  return pm.slabWidth(text, size) * px;
};

/** Slab text in coloured runs (e.g. one red word), measured as one string so the pens match the width the checks use. */
export const drawSlabRuns = (ctx: Ctx, runs: { text: string; color: string }[], x: number, y: number, size: pm.SlabSize, px: number) => {
  const text = runs.map((r) => r.text).join("");
  const pens = pm.slabPens(text, size);
  const left = pm.slabInkLeft(text, size);
  let i = 0;
  for (const r of runs) {
    ctx.fillStyle = r.color;
    for (const ch of r.text) {
      const g = pm.slabGlyph(ch, size);
      blit(ctx, g.rows, x + (pens[i]! - left + g.left) * px, y, px);
      i++;
    }
  }
  return pm.slabWidth(text, size) * px;
};

export const rect = (ctx: Ctx, x: number, y: number, w: number, h: number, c: string) => {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};

/** A bordered pixel panel: ink outline with cut corners, fill, optional top highlight and bottom shade. */
export const panel = (ctx: Ctx, x: number, y: number, w: number, h: number, S: number, fill: string, hi?: string, lo?: string, ink: string = pm.PALETTE.cardInk) => {
  rect(ctx, x + S, y, w - 2 * S, h, ink);
  rect(ctx, x, y + S, w, h - 2 * S, ink);
  rect(ctx, x + S, y + S, w - 2 * S, h - 2 * S, fill);
  if (hi) rect(ctx, x + 2 * S, y + S, w - 4 * S, S, hi);
  if (lo) rect(ctx, x + 2 * S, y + h - 2 * S, w - 4 * S, S, lo);
};

/** A 2D canvas of w × h with smoothing off. */
export const makeCanvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return { canvas: c, ctx };
};
