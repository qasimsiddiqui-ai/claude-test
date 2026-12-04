// How an SVG asset becomes Paper line art (ADR-0002, restyling at render):
// normalizeSvg gives every stroke one weight and maps every colour by how
// light it is. A drawing with light fills becomes white shapes with grey
// lines (the reference's aircraft); a drawing of lines only becomes white
// lines on dark paper (grey on light). Pure red-ish colours become the
// video's accent, the one part that matters. Worker- and browser-safe: the
// renderer, restyleNotes and the tests all call it.

import { normalizeSvg, oklch, parseColor, type Rgba } from "@studio/assets";
import { ACCENTS, type AccentName, type PaperMode } from "./palette";

export type LineArtAnalysis = {
  /** Light filled shapes: drawn as white plates with grey lines. */
  filled: boolean;
  /** Distinct colours that become the accent. */
  accentColors: string[];
  /** <text> elements (they render in the serif, not the drawing's own font). */
  texts: number;
  /** Drawn elements (paths, shapes): draw-on cost and clutter. */
  elements: number;
};

const ATTR_COLOR = /\b(fill|stroke)\s*[=:]\s*"?\s*(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\)|[a-zA-Z]+)/g;

/** Is this colour the accent marker (a clear red, as the guide asks)? */
export const isAccentMarker = (c: Rgba) => {
  const { l, c: chroma, h } = oklch(c);
  return chroma > 0.12 && l > 0.35 && l < 0.85 && (h < 45 || h > 340);
};

export function analyzeLineArt(svg: string): LineArtAnalysis {
  let lightFills = 0;
  const accent = new Set<string>();
  for (const m of svg.matchAll(ATTR_COLOR)) {
    const c = parseColor(m[2]!);
    if (!c || c[3] === 0) continue;
    if (isAccentMarker(c)) accent.add(m[2]!.toLowerCase());
    else if (m[1] === "fill" && oklch(c).l > 0.75) lightFills++;
  }
  return {
    filled: lightFills > 0,
    accentColors: [...accent],
    texts: (svg.match(/<text\b/g) ?? []).length,
    elements: (svg.match(/<(path|rect|circle|ellipse|line|polyline|polygon)\b/g) ?? []).length,
  };
}

/** The colours Paper draws a drawing in, by paper mode. */
export function lineArtInks(mode: PaperMode, accent: AccentName, filled: boolean) {
  const dark = mode === "dark";
  return filled
    ? { line: dark ? "#5C5C5C" : "#4A4A4A", fill: dark ? "#F4F4F4" : "#FFFFFF", mid: dark ? "#C4C4C4" : "#D8D8D8", accent: ACCENTS[accent].hot }
    : { line: dark ? "#FFFFFF" : "#4A4A4A", fill: dark ? "#3A3A3A" : "#FFFFFF", mid: dark ? "#9A9A9A" : "#A8A8A8", accent: ACCENTS[accent].hot };
}

export type LineArtOptions = {
  mode: PaperMode;
  accent: AccentName;
  /** Width the drawing is drawn at (px): the stroke weight is in these pixels. */
  renderWidth: number;
  /** Stroke weight in px (default 3: the reference's 1.5 px at 720p, scaled). */
  strokeWidth?: number;
  /**
   * Strokes ignore the drawing's scale (default true). The renderer turns it off and gives the
   * drawn width instead: Chrome measures dashes of non-scaling strokes in screen pixels, so a
   * draw-on by pathLength stops short on a drawing scaled up.
   */
  nonScalingStroke?: boolean;
};

/** The SVG restyled as Paper line art, and what was found. */
export function restyleSvg(svg: string, o: LineArtOptions) {
  const a = analyzeLineArt(svg);
  const ink = lineArtInks(o.mode, o.accent, a.filled);
  const r = normalizeSvg(svg, {
    renderWidth: o.renderWidth,
    strokeWidth: o.strokeWidth ?? 3,
    nonScalingStroke: o.nonScalingStroke ?? true,
    lineCap: "round",
    lineJoin: "round",
    colors: (c) => {
      if (isAccentMarker(c)) return ink.accent;
      const l = oklch(c).l;
      if (a.filled) return l > 0.72 ? ink.fill : l > 0.45 ? ink.mid : ink.line;
      return l < 0.45 ? ink.line : l > 0.82 ? ink.fill : ink.mid;
    },
  });
  return { svg: r.svg, analysis: a, colors: r.colors, ink };
}

/** What restyling will do to an SVG, for upload_asset's answer. */
export function describeLineArt(svg: string): { notes: string[]; warnings: string[] } {
  const a = analyzeLineArt(svg);
  const notes = [
    "Shown by an illustration scene as Paper line art: every stroke becomes one 3 px weight and draws itself on.",
    a.filled
      ? "It has light fills, so it is drawn as white shapes with grey lines (on dark or light paper), darker colours as lines, mid tones as light grey."
      : "It is lines only, so it is drawn as white lines on dark paper (grey on light paper); light colours become paper fills.",
    a.accentColors.length
      ? `${a.accentColors.join(", ")} become${a.accentColors.length === 1 ? "s" : ""} the video's accent: keep red for the one part that matters.`
      : "No part is red, so nothing is drawn in the accent. Colour the part that matters pure red (#FF0000) to mark it.",
  ];
  const warnings: string[] = [];
  if (a.texts) warnings.push(`It has ${a.texts} text element(s): they render in a fallback font. Put words in the scene's labels instead.`);
  if (a.elements > 600) warnings.push(`It has ${a.elements} drawn elements: line art reads best under about 300; simplify it.`);
  if (a.elements === 0) warnings.push("It has no drawn elements (paths or shapes).");
  return { notes, warnings };
}
