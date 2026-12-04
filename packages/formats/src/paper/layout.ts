// Paper's frame per size and the text measures. The renderer draws every block
// in these boxes and picks type sizes with `fit`; checks.ts measures the same
// text with the same rules, so a text-fit error means the drawing would clip.
// Widths come from the bundled fonts (metrics.ts), so the check and the
// browser agree to within kerning.

import type { Size } from "@studio/video-spec";
import { METRICS } from "./metrics";

export type Box = { x: number; y: number; w: number; h: number };
export type Face = "grotesk" | "serif" | "serifItalic" | "mono";
export type FontSpec = { face: Face; weight: number; tracking?: number };

/** Font stacks the renderer uses (the bundled faces first). */
export const FONT_FAMILY: Record<Face, string> = {
  grotesk: "'Paper Grotesk', 'Inter Tight', 'DejaVu Sans', sans-serif",
  serif: "'Paper Serif', 'Source Serif 4', Georgia, serif",
  serifItalic: "'Paper Serif', 'Source Serif 4', Georgia, serif",
  mono: "'Paper Mono', 'IBM Plex Mono', 'DejaVu Sans Mono', monospace",
};

const nearestWeight = (face: Face, weight: number): Record<string, number> => {
  const keys = Object.keys(METRICS).filter((k) => k.replace(/\d+$/, "") === face);
  let best = keys[0]!;
  for (const k of keys) if (Math.abs(Number(k.replace(/^\D+/, "")) - weight) < Math.abs(Number(best.replace(/^\D+/, "")) - weight)) best = k;
  return METRICS[best]!;
};

const AVERAGE = new Map<Record<string, number>, number>();
const avgOf = (m: Record<string, number>) => {
  let a = AVERAGE.get(m);
  if (a === undefined) {
    const v = Object.values(m);
    a = v.reduce((s, x) => s + x, 0) / v.length;
    AVERAGE.set(m, a);
  }
  return a;
};

/** Width in px of one line of text at `size` px (markup asterisks are not drawn). */
export function textWidth(text: string, font: FontSpec, size: number): number {
  const m = nearestWeight(font.face, font.weight);
  let units = 0;
  let n = 0;
  for (const ch of text.replace(/\*/g, "")) {
    units += m[ch] ?? m[ch.toLowerCase()] ?? avgOf(m);
    n++;
  }
  return (units / 1000) * size + Math.max(0, n - 1) * (font.tracking ?? 0) * size;
}

/**
 * Greedy word wrap at plain spaces (a non-breaking space keeps words together;
 * "\n" forces a break). Returns the lines; a single word wider than `width`
 * stays on its own line (fit reports it as not fitting).
 */
export function wrapText(text: string, font: FontSpec, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/ +/).filter(Boolean);
    let cur = "";
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (cur && textWidth(next, font, size) > width) {
        out.push(cur);
        cur = w;
      } else cur = next;
    }
    out.push(cur);
  }
  return out;
}

/** How a piece of text is set: its face, the size range the renderer may use, the box width and the most lines. */
export type FitRule = { font: FontSpec; max: number; min: number; width: number; lines: number; lineHeight?: number };
export type Fitted = { size: number; lines: string[]; ok: boolean; width: number; height: number };

/** The largest size in [min, max] at which the text wraps into at most `lines` lines of `width`. */
export function fit(text: string, rule: FitRule): Fitted {
  const lh = rule.lineHeight ?? 1.15;
  for (let size = rule.max; size >= rule.min; size -= 2) {
    const lines = wrapText(text, rule.font, size, rule.width);
    const widest = Math.max(0, ...lines.map((l) => textWidth(l, rule.font, size)));
    if (lines.length <= rule.lines && widest <= rule.width + 0.5) return { size, lines, ok: true, width: widest, height: lines.length * size * lh };
  }
  const lines = wrapText(text, rule.font, rule.min, rule.width);
  const widest = Math.max(0, ...lines.map((l) => textWidth(l, rule.font, rule.min)));
  return { size: rule.min, lines, ok: false, width: widest, height: lines.length * rule.min * lh };
}

// ---------------------------------------------------------------------------
// Frames

export type PaperLayout = {
  size: Size;
  width: number;
  height: number;
  /** Nothing that must be read goes outside it. */
  safe: Box;
  /** Where a block draws. */
  stage: Box;
  /** A chart's or map's title and source (top of the stage). */
  head: Box;
  /** Under the head: the chart, map or object. */
  body: Box;
  /** Text side and visual side: side by side in 16:9 (`split`), stacked otherwise. */
  text: Box;
  visual: Box;
  split: boolean;
  /** Word-synced captions: centre line, the widest row, type size and characters per row. */
  captions: { y: number; maxWidth: number; size: number; maxChars: number };
  /** The channel handle, top right. */
  handle: { right: number; y: number; size: number };
  /** Base type sizes (px): the fit rules start from these. */
  type: {
    display: number;
    headline: number;
    chartTitle: number;
    body: number;
    label: number;
    sub: number;
    source: number;
    stat: number;
    axis: number;
    value: number;
  };
};

export const LAYOUTS: Record<Size, PaperLayout> = {
  "9:16": {
    size: "9:16",
    width: 1080,
    height: 1920,
    safe: { x: 72, y: 220, w: 936, h: 1180 },
    stage: { x: 72, y: 250, w: 936, h: 1110 },
    head: { x: 72, y: 250, w: 936, h: 230 },
    body: { x: 72, y: 500, w: 936, h: 860 },
    text: { x: 72, y: 250, w: 936, h: 430 },
    visual: { x: 72, y: 700, w: 936, h: 660 },
    split: false,
    captions: { y: 1478, maxWidth: 936, size: 58, maxChars: 26 },
    handle: { right: 72, y: 168, size: 30 },
    type: { display: 124, headline: 84, chartTitle: 64, body: 46, label: 54, sub: 28, source: 24, stat: 230, axis: 32, value: 38 },
  },
  "16:9": {
    size: "16:9",
    width: 1920,
    height: 1080,
    safe: { x: 120, y: 70, w: 1680, h: 940 },
    stage: { x: 120, y: 110, w: 1680, h: 770 },
    head: { x: 120, y: 110, w: 1680, h: 150 },
    body: { x: 120, y: 280, w: 1680, h: 600 },
    text: { x: 120, y: 170, w: 760, h: 660 },
    visual: { x: 960, y: 110, w: 840, h: 770 },
    split: true,
    captions: { y: 968, maxWidth: 1400, size: 46, maxChars: 44 },
    handle: { right: 120, y: 62, size: 28 },
    type: { display: 128, headline: 74, chartTitle: 52, body: 40, label: 46, sub: 24, source: 22, stat: 230, axis: 28, value: 32 },
  },
  "1:1": {
    size: "1:1",
    width: 1080,
    height: 1080,
    safe: { x: 64, y: 56, w: 952, h: 968 },
    stage: { x: 64, y: 96, w: 952, h: 790 },
    head: { x: 64, y: 96, w: 952, h: 170 },
    body: { x: 64, y: 280, w: 952, h: 606 },
    text: { x: 64, y: 110, w: 952, h: 320 },
    visual: { x: 64, y: 440, w: 952, h: 446 },
    split: false,
    captions: { y: 962, maxWidth: 952, size: 44, maxChars: 32 },
    handle: { right: 64, y: 50, size: 24 },
    type: { display: 104, headline: 64, chartTitle: 50, body: 36, label: 44, sub: 24, source: 20, stat: 190, axis: 28, value: 30 },
  },
};

export const layoutFor = (size: Size | null | undefined): PaperLayout => LAYOUTS[size ?? "9:16"];

// ---------------------------------------------------------------------------
// Fit rules per block field: the renderer sets text with them, the checks measure with them.

const G = (weight: number, tracking?: number): FontSpec => ({ face: "grotesk", weight, tracking });
const SERIF = (weight = 500): FontSpec => ({ face: "serif", weight });
const MONO: FontSpec = { face: "mono", weight: 500, tracking: 0.08 };

/** Width of the headline card's text column. */
export const cardWidth = (L: PaperLayout) => (L.size === "16:9" ? 1320 : L.stage.w);
/** Width of a quote's paragraph (the yellow bar and its gap come off). */
export const quoteWidth = (L: PaperLayout) => (L.size === "16:9" ? 1220 : L.stage.w) - 38;

/** The stat's ring radius and stroke per size, and the width left for the figure (the ring sits beside it in 16:9 and 1:1, under it in 9:16). */
export const statRing = (L: PaperLayout) => ({ r: L.size === "16:9" ? 190 : L.size === "1:1" ? 130 : 200, thick: L.size === "16:9" ? 42 : 36, beside: L.size !== "9:16" });
export const statColumn = (L: PaperLayout, hasRing: boolean) => {
  const g = statRing(L);
  return L.size === "16:9" ? 900 : hasRing && g.beside ? L.stage.w - 2 * (g.r + g.thick) - 50 : L.stage.w;
};

/** Width of one event's text on the timeline: beside the vertical rail, or a column of the horizontal one (16:9). */
export const timelineColumn = (L: PaperLayout) => (L.size === "16:9" ? 360 : L.stage.w - 150);

export function fitRules(L: PaperLayout) {
  const t = L.type;
  const wide = L.size === "16:9";
  return {
    title: {
      // 9:16 sets the hook title larger, on up to four lines: it is the frame's one element.
      title: { font: G(800), max: Math.round(t.display * (L.size === "9:16" ? 1.3 : 1)), min: Math.round(t.display * 0.5), width: wide ? 1400 : L.stage.w, lines: L.size === "9:16" ? 4 : 3, lineHeight: 1.04 },
      kicker: { font: MONO, max: t.sub + 4, min: t.sub, width: L.stage.w, lines: 1 },
      sub: { font: { face: "serifItalic", weight: 400 } as FontSpec, max: t.label, min: Math.round(t.label * 0.7), width: wide ? 1300 : L.stage.w, lines: 2 },
      term: { font: G(300), max: Math.round(t.display * 1.25), min: Math.round(t.display * 0.55), width: wide ? 1500 : L.stage.w, lines: 2, lineHeight: 1.0 },
      date: { font: SERIF(500), max: Math.round(t.display * 0.8), min: Math.round(t.display * 0.45), width: L.stage.w, lines: 2 },
    },
    headline: {
      headline: { font: G(700), max: t.headline, min: Math.round(t.headline * 0.62), width: cardWidth(L), lines: wide ? 3 : 5, lineHeight: 1.14 },
      body: { font: G(400), max: t.body, min: Math.round(t.body * 0.75), width: cardWidth(L), lines: wide ? 4 : 6, lineHeight: 1.36 },
      meta: { font: G(500), max: t.source + 6, min: t.source, width: cardWidth(L), lines: 2 },
      // 16:9 sets each earlier headline on one line, so the fan stays short above the main card.
      stack: { font: G(700), max: Math.round(t.headline * 0.5), min: Math.round(t.headline * (wide ? 0.3 : 0.36)), width: cardWidth(L) - 80, lines: wide ? 1 : 2 },
    },
    quote: {
      quote: { font: G(450), max: Math.round(t.body * (wide ? 1.6 : L.size === "9:16" ? 1.75 : 1.3)), min: Math.round(t.body * 0.85), width: quoteWidth(L), lines: wide ? 5 : 8, lineHeight: 1.32 },
      headline: { font: G(700), max: t.source + 12, min: t.source + 4, width: quoteWidth(L), lines: 2 },
      speaker: { font: SERIF(600), max: t.label, min: Math.round(t.label * 0.7), width: quoteWidth(L), lines: 1 },
    },
    stat: {
      // 9:16 sets the figure largest: it is the frame's one element and fills the stage's width.
      value: { font: G(800, -0.03), max: Math.round(t.stat * (L.size === "9:16" ? 1.75 : 1.4)), min: Math.round(t.stat * 0.45), width: wide ? 960 : L.stage.w, lines: 1, lineHeight: 1 },
      label: { font: SERIF(600), max: t.label + (L.size === "9:16" ? 16 : 6), min: Math.round(t.label * 0.7), width: wide ? 900 : L.stage.w, lines: 2 },
      sub: { font: MONO, max: t.sub, min: t.sub - 4, width: wide ? 900 : L.stage.w, lines: 2 },
      ring: { font: MONO, max: t.sub, min: t.sub - 4, width: wide ? 380 : 300, lines: 3 },
    },
    chart: {
      title: { font: G(700), max: t.chartTitle, min: Math.round(t.chartTitle * 0.7), width: L.head.w, lines: 2, lineHeight: 1.1 },
      source: { font: G(500), max: t.source, min: t.source - 2, width: L.head.w, lines: 2 },
      rowLabel: { font: G(700), max: t.axis + 4, min: t.axis - 4, width: wide ? 420 : 300, lines: 1 },
      value: { font: G(700), max: t.value, min: t.value - 6, width: wide ? 260 : 220, lines: 1 },
      mark: { font: G(800), max: t.value + 8, min: t.value - 4, width: wide ? 420 : 360, lines: 1 },
      markSub: { font: MONO, max: t.sub - 2, min: t.sub - 6, width: wide ? 420 : 360, lines: 2 },
      segment: { font: G(800), max: t.value + 10, min: t.value - 6, width: wide ? 420 : 300, lines: 1 },
    },
    timeline: {
      title: { font: G(700), max: t.chartTitle, min: Math.round(t.chartTitle * 0.7), width: L.head.w, lines: 2, lineHeight: 1.1 },
      date: { font: G(800, -0.01), max: Math.round(t.value * (L.size === "9:16" ? 1.9 : 1.45)), min: Math.round(t.value * 0.9), width: timelineColumn(L), lines: 1 },
      label: { font: SERIF(600), max: t.label + (L.size === "9:16" ? 8 : 0), min: Math.round(t.label * 0.66), width: timelineColumn(L), lines: 2, lineHeight: 1.12 },
      sub: { font: MONO, max: t.sub, min: t.sub - 4, width: timelineColumn(L), lines: 1 },
    },
    map: {
      title: { font: G(700), max: t.chartTitle, min: Math.round(t.chartTitle * 0.7), width: L.head.w, lines: 2, lineHeight: 1.1 },
      label: { font: SERIF(600), max: t.label - 6, min: Math.round(t.label * 0.6), width: wide ? 420 : 380, lines: 1 },
      sub: { font: MONO, max: t.sub - 2, min: t.sub - 6, width: wide ? 420 : 380, lines: 1 },
    },
    objects: {
      label: { font: SERIF(600), max: t.label, min: Math.round(t.label * 0.65), width: wide ? 520 : 440, lines: 2 },
      value: { font: G(800), max: Math.round(t.stat * 0.42), min: Math.round(t.stat * 0.25), width: wide ? 520 : 440, lines: 1 },
      sub: { font: MONO, max: t.sub, min: t.sub - 4, width: wide ? 520 : 440, lines: 2 },
      per: { font: MONO, max: t.sub, min: t.sub - 4, width: L.stage.w, lines: 1 },
    },
    illustration: {
      caption: { font: SERIF(600), max: t.label + 4, min: Math.round(t.label * 0.7), width: wide ? 760 : L.stage.w, lines: 2 },
      sub: { font: MONO, max: t.sub, min: t.sub - 4, width: wide ? 760 : L.stage.w, lines: 1 },
      label: { font: { face: "serifItalic", weight: 500 } as FontSpec, max: t.label - 8, min: Math.round(t.label * 0.6), width: wide ? 420 : 380, lines: 2 },
    },
    photo: {
      label: { font: SERIF(600), max: t.label, min: Math.round(t.label * 0.7), width: wide ? 760 : L.stage.w, lines: 2 },
      sub: { font: MONO, max: t.sub, min: t.sub - 4, width: wide ? 760 : L.stage.w, lines: 1 },
      credit: { font: MONO, max: t.source, min: t.source - 4, width: wide ? 900 : L.stage.w - 40, lines: 2 },
    },
    ending: {
      title: { font: G(800), max: Math.round(t.display * 0.7), min: Math.round(t.display * 0.4), width: wide ? 820 : L.stage.w, lines: wide ? 4 : 3, lineHeight: 1.06 },
      source: { font: G(500), max: t.source + 2, min: t.source - 2, width: wide ? 700 : L.stage.w, lines: 3 },
    },
  } satisfies Record<string, Record<string, FitRule>>;
}
export type FitRules = ReturnType<typeof fitRules>;
