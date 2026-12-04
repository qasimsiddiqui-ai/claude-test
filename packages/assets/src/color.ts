// Colours for restyling (ADR-0002): parse what an SVG or a glTF material says,
// compare colours as people see them (OKLab), and snap them to a style's
// palette. Web APIs only.

/** sRGB channels 0..1 and alpha 0..1. */
export type Rgba = [number, number, number, number];
export type Rgb = [number, number, number];

/** CSS named colours an SVG commonly uses (the rest are left as they are). */
const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00",
  orange: "#ffa500", purple: "#800080", pink: "#ffc0cb", brown: "#a52a2a", gray: "#808080", grey: "#808080",
  silver: "#c0c0c0", gold: "#ffd700", navy: "#000080", teal: "#008080", maroon: "#800000", olive: "#808000",
  lime: "#00ff00", aqua: "#00ffff", cyan: "#00ffff", fuchsia: "#ff00ff", magenta: "#ff00ff", beige: "#f5f5dc",
  ivory: "#fffff0", tan: "#d2b48c", khaki: "#f0e68c", salmon: "#fa8072", coral: "#ff7f50", tomato: "#ff6347",
  crimson: "#dc143c", indigo: "#4b0082", violet: "#ee82ee", orchid: "#da70d6", turquoise: "#40e0d0",
  skyblue: "#87ceeb", steelblue: "#4682b4", royalblue: "#4169e1", darkblue: "#00008b", darkgreen: "#006400",
  darkred: "#8b0000", darkgray: "#a9a9a9", darkgrey: "#a9a9a9", lightgray: "#d3d3d3", lightgrey: "#d3d3d3",
  dimgray: "#696969", dimgrey: "#696969", slategray: "#708090", slategrey: "#708090", whitesmoke: "#f5f5f5",
  gainsboro: "#dcdcdc", wheat: "#f5deb3", chocolate: "#d2691e", sienna: "#a0522d", peru: "#cd853f",
  goldenrod: "#daa520", forestgreen: "#228b22", seagreen: "#2e8b57", limegreen: "#32cd32", firebrick: "#b22222",
  cream: "#fffdd0",
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Parses a CSS colour: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb()/rgba(), hsl()/hsla() or a common name. Null for none, currentColor, url() or anything else. */
export function parseColor(input: string): Rgba | null {
  const s = input.trim().toLowerCase();
  if (NAMED[s]) return parseColor(NAMED[s]);
  let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (m) {
    const h = m[1]!;
    const short = h.length <= 4;
    const ch = (i: number) => (short ? parseInt(h[i]! + h[i]!, 16) : parseInt(h.slice(i * 2, i * 2 + 2), 16)) / 255;
    const n = short ? h.length : h.length / 2;
    return [ch(0), ch(1), ch(2), n === 4 ? ch(3) : 1];
  }
  m = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(s);
  if (!m) return null;
  const parts = m[2]!.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const num = (p: string, scale: number) => (p.endsWith("%") ? (parseFloat(p) / 100) * scale : parseFloat(p));
  const alpha = parts[3] !== undefined ? clamp01(num(parts[3], 1)) : 1;
  if (m[1]!.startsWith("rgb")) {
    const c = parts.slice(0, 3).map((p) => clamp01(num(p, 255) / 255));
    return c.some((v) => !Number.isFinite(v)) ? null : [c[0]!, c[1]!, c[2]!, alpha];
  }
  const h = ((parseFloat(parts[0]!) % 360) + 360) % 360;
  const sat = clamp01(num(parts[1]!, 1));
  const lig = clamp01(num(parts[2]!, 1));
  if (![h, sat, lig].every(Number.isFinite)) return null;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => lig - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4), alpha];
}

export const toHex = (c: Rgb | Rgba) =>
  `#${c
    .slice(0, 3)
    .map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase();

/** Linear-light channel (glTF baseColorFactor) to sRGB. */
export const linearToSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
export const srgbToLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

/** OKLab of an sRGB colour: L 0..1, a and b about -0.4..0.4. Distances in it follow what people see. */
export function oklab(c: Rgb | Rgba): Rgb {
  const [r, g, b] = [srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2])];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Lightness, chroma and hue (degrees) in OKLCh. */
export function oklch(c: Rgb | Rgba): { l: number; c: number; h: number } {
  const [l, a, b] = oklab(c);
  return { l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
}

export const colorDistance = (x: Rgb | Rgba, y: Rgb | Rgba) => {
  const p = oklab(x);
  const q = oklab(y);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

/** A palette prepared for many lookups. */
export type Palette = { hex: string[]; lab: Rgb[] };
export const makePalette = (hex: readonly string[]): Palette => ({ hex: [...hex], lab: hex.map((h) => oklab(parseColor(h)!)) });

/** Index of the palette colour nearest to `c` (OKLab distance). */
export function nearestIndex(c: Rgb | Rgba, palette: Palette): number {
  const p = oklab(c);
  let best = 0;
  let bestD = Infinity;
  palette.lab.forEach((q, i) => {
    const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

export const nearestColor = (c: Rgb | Rgba, palette: Palette) => palette.hex[nearestIndex(c, palette)]!;
