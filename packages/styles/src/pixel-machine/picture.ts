// Pictures: how Pixel Machine restyles an SVG (ADR-0002). The renderer
// rasterises the SVG (normalised: crisp edges, strokes at least a pixel) at
// the style's pixel size, then this turns the pixels into the style's pixel
// art: every colour snapped to the palette, half-transparent pixels dropped,
// and a one-pixel ink outline around the shape. Pure: it works on RGBA
// bytes, so the tests run it without a browser.

import { makePalette, nearestIndex, parseColor, type Palette } from "@studio/assets";
import { PALETTE } from "./palette";

const P = PALETTE;

/** Colours an SVG's pixels may become: the role ramps, the screen mint, sparks, white and ink. */
export const SVG_PIXEL_COLORS: readonly string[] = [
  ...new Set([
    ...P.yellow,
    ...P.gun,
    ...P.chrome,
    ...P.red,
    ...P.blue,
    ...P.cream,
    ...P.gold,
    ...P.copper,
    ...P.green,
    ...P.navy.slice(1),
    P.mint,
    P.white,
    P.spark,
    P.maroon,
    P.teal,
    P.tick,
    P.ink,
  ]),
];

let cached: Palette | null = null;
export const pixelPalette = (): Palette => (cached ??= makePalette(SVG_PIXEL_COLORS));

const rgbOf = (hex: string) => parseColor(hex)!.slice(0, 3).map((v) => Math.round(v * 255)) as [number, number, number];

/**
 * Pixel art from RGBA pixels (in place): pixels under half opacity become
 * transparent, the rest opaque in the nearest palette colour, and transparent
 * pixels touching the shape (4-neighbours) become the ink outline. Returns
 * how many distinct palette colours it used.
 */
export function pixelate(rgba: Uint8ClampedArray, width: number, height: number, opts: { outline?: string | null; palette?: Palette } = {}): { colors: number } {
  const palette = opts.palette ?? pixelPalette();
  const rgb = palette.hex.map(rgbOf);
  const memo = new Map<number, number>();
  const used = new Set<number>();
  const n = width * height;
  const solid = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (rgba[o + 3]! < 128) {
      rgba[o] = rgba[o + 1] = rgba[o + 2] = rgba[o + 3] = 0;
      continue;
    }
    // Un-premultiplied colour, snapped.
    const key = (rgba[o]! << 16) | (rgba[o + 1]! << 8) | rgba[o + 2]!;
    let k = memo.get(key);
    if (k === undefined) {
      k = nearestIndex([rgba[o]! / 255, rgba[o + 1]! / 255, rgba[o + 2]! / 255], palette);
      memo.set(key, k);
    }
    used.add(k);
    const c = rgb[k]!;
    rgba[o] = c[0];
    rgba[o + 1] = c[1];
    rgba[o + 2] = c[2];
    rgba[o + 3] = 255;
    solid[i] = 1;
  }
  const outline = opts.outline === undefined ? P.ink : opts.outline;
  if (outline) {
    const ink = rgbOf(outline);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (solid[i]) continue;
        const near = (x > 0 && solid[i - 1]) || (x < width - 1 && solid[i + 1]) || (y > 0 && solid[i - width]) || (y < height - 1 && solid[i + width]);
        if (!near) continue;
        const o = i * 4;
        rgba[o] = ink[0];
        rgba[o + 1] = ink[1];
        rgba[o + 2] = ink[2];
        rgba[o + 3] = 255;
      }
  }
  return { colors: used.size };
}
