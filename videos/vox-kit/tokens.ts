// Palette, type and motion tokens for the "investigative explainer" look:
// charcoal / off-white paper, white line art with one accent, yellow
// highlighter, lavender-pink vs steel-blue charts. Plain data, no React.

export const C = {
  // dark paper
  paper: "#2D2D2D",
  paperBand: "#353535",
  paperLow: "#242424",
  paperDeep: "#1E1E1E",
  // light paper
  light: "#F4F4F4",
  lightHi: "#FDFDFD",
  lightLow: "#EFEFEF",
  // ink
  white: "#FFFFFF",
  body: "#E8E8E8",
  greyText: "#9A9A9A",
  inkOnLight: "#4A4A4A",
  bodyOnLight: "#3A3A3A",
  // accents
  highlighter: "#EEF702",
  motion: "#F2E200", // arrows, underlines
  coral: "#CB5F68", // the one accent: the thing that matters
  coralHot: "#E0464E",
  safe: "#8FC3D9",
  ice: "#CFE6F5", // big key-term type
  blueprint: "#F3F1C4",
  // chart two-party palette
  blue: "#689BC5",
  pink: "#DDC1E1",
  neutral: "#5A5A5A",
  swooshA: "#F3B9E6",
  swooshB: "#FFFFFF",
  // gold accent set (for stories where gold is the one accent instead of coral)
  gold: "#D4A72C",
  goldHot: "#F2C744",
  goldDeep: "#8A6A12",
  goldPale: "#F1E2B0",
} as const;

export const FONT = {
  grotesk: "'Kit Grotesk', 'Inter Tight', 'DejaVu Sans', sans-serif",
  serif: "'Kit Serif', 'Source Serif 4', Georgia, 'DejaVu Serif', serif",
  mono: "'Kit Mono', 'IBM Plex Mono', 'DejaVu Sans Mono', monospace",
} as const;

// ---- motion ---------------------------------------------------------------

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const easeInOutCubic = (x: number) => {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
export const easeOutQuart = (x: number) => 1 - Math.pow(1 - clamp01(x), 4);
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);

/** 0 -> 1 over [t0, t0 + dur] (seconds or frames, as long as both match), eased. */
export const ramp = (t: number, t0: number, dur: number, ease: (x: number) => number = easeInOutCubic) =>
  dur <= 0 ? (t >= t0 ? 1 : 0) : ease((t - t0) / dur);

/** Fade in over `inDur` from `t0`, fade out over `outDur` ending at `t1`. */
export const window01 = (t: number, t0: number, t1: number, inDur = 0.3, outDur = 0.3) =>
  Math.min(ramp(t, t0, inDur, easeOutCubic), 1 - ramp(t, t1 - outDur, outDur, easeInOutCubic));

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const mix = (a: number[], b: number[], k: number) => a.map((v, i) => lerp(v, b[i], k));
