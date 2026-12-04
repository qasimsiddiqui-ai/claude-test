// SVG normalisation for restyling (ADR-0002): a style makes an uploaded SVG
// on-style by mapping its colours to the style's palette and giving its
// strokes the style's line weight. Works on the sanitiser's output (every
// attribute double-quoted, CSS already reduced), with no DOM, so it runs in
// the Cloudflare Worker, the browser and the renderer alike.
//
// Paper (line art) needs uniform strokes; Pixel Machine rasterises crisp and
// quantises after, so it mainly wants thin strokes thickened to a pixel.

import { makePalette, nearestColor, parseColor, toHex, type Palette, type Rgba } from "./color";

export type SvgNormalizeOptions = {
  /**
   * Colours: a palette (every colour snaps to the nearest, by how people see
   * it) or a function from a parsed colour to the colour to draw. Alpha is kept.
   */
  colors?: readonly string[] | ((c: Rgba, original: string) => string);
  /**
   * The size the SVG will be drawn at, in pixels: stroke widths below are in
   * these pixels. Default: the viewBox's own units (1 unit = 1 pixel).
   */
  renderWidth?: number;
  /** Every stroke this wide (pixels at renderWidth): uniform line art. */
  strokeWidth?: number;
  /** Strokes at least this wide (pixels at renderWidth), so none vanish when rasterised small. */
  minStrokeWidth?: number;
  /** Strokes at most this wide (pixels at renderWidth). */
  maxStrokeWidth?: number;
  /** Stroke widths ignore transforms inside the SVG (vector-effect: non-scaling-stroke), so a scaled group keeps the same line weight. */
  nonScalingStroke?: boolean;
  lineCap?: "butt" | "round" | "square";
  lineJoin?: "miter" | "round" | "bevel";
  /** No anti-aliasing (shape-rendering: crispEdges): edges land on whole pixels, for pixel styles that quantise after. */
  crisp?: boolean;
};

export type SvgNormalizeResult = {
  svg: string;
  /** Each distinct colour found and what it became (upper-case hex keys for parsed colours). */
  colors: Record<string, string>;
  /** Colour values that could not be parsed (left as they were). */
  unknownColors: string[];
  /** Strokes whose width changed. */
  strokesChanged: number;
  /** User units per pixel at renderWidth (from the viewBox). */
  unitsPerPixel: number;
};

const COLOR_PROPS = new Set(["fill", "stroke", "stop-color", "flood-color", "lighting-color", "color"]);
const KEEP_VALUES = /^(none|transparent|currentcolor|inherit|initial|unset|context-fill|context-stroke)$/i;
/** Colour tokens inside a CSS value (url(#id) and keywords are not colours). */
const COLOR_TOKEN = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)|\b[a-zA-Z]+\b/g;

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const round = (n: number) => String(Math.round(n * 1000) / 1000);

/** Normalise colours and strokes of a (sanitised) SVG. Returns the new SVG text and what changed. */
export function normalizeSvg(svg: string, opts: SvgNormalizeOptions = {}): SvgNormalizeResult {
  const palette: Palette | null = Array.isArray(opts.colors) ? makePalette(opts.colors as readonly string[]) : null;
  const fn = typeof opts.colors === "function" ? opts.colors : null;
  const colors: Record<string, string> = {};
  const unknown = new Set<string>();
  let strokesChanged = 0;

  // User units per output pixel, from the root's viewBox (or width) and renderWidth.
  const root = /<svg\b([^>]*)>/.exec(svg);
  const rootAttrs = root ? attrsOf(root[1]!) : {};
  const vb = (rootAttrs.viewBox ?? "").trim().split(/[\s,]+/).map(Number);
  const vbW = vb.length === 4 && vb[2]! > 0 ? vb[2]! : parseFloat(rootAttrs.width ?? "") || null;
  const unitsPerPixel = opts.renderWidth && vbW ? vbW / opts.renderWidth : 1;
  const nonScaling = Boolean(opts.nonScalingStroke);
  // With non-scaling strokes the width is in the SVG's outer user units already.
  const toUnits = (px: number) => px * unitsPerPixel;

  const mapColor = (value: string): string => {
    if (!opts.colors) return value;
    const v = value.trim();
    if (!v || KEEP_VALUES.test(v) || /^url\(/i.test(v)) return value;
    const c = parseColor(v);
    if (!c) {
      unknown.add(v);
      return value;
    }
    const to = fn ? fn(c, v) : nearestColor(c, palette!);
    colors[c[3] < 1 ? v : toHex(c)] = to;
    if (c[3] < 1) {
      const t = parseColor(to);
      if (t) return `rgba(${Math.round(t[0] * 255)},${Math.round(t[1] * 255)},${Math.round(t[2] * 255)},${round(c[3])})`;
    }
    return to;
  };
  const mapCssValue = (value: string) => value.replace(COLOR_TOKEN, (tok) => (/^(url|none|transparent|currentcolor|inherit|initial|unset)$/i.test(tok) || !parseColor(tok) ? tok : mapColor(tok)));

  const strokeWidth = (value: string): string => {
    const n = parseFloat(value);
    let w = Number.isFinite(n) ? n : 1;
    if (opts.strokeWidth !== undefined) w = toUnits(opts.strokeWidth);
    if (opts.minStrokeWidth !== undefined) w = Math.max(w, toUnits(opts.minStrokeWidth));
    if (opts.maxStrokeWidth !== undefined) w = Math.min(w, toUnits(opts.maxStrokeWidth));
    const out = round(w);
    if (out !== value.trim()) strokesChanged++;
    return out;
  };
  const touchesStrokes = opts.strokeWidth !== undefined || opts.minStrokeWidth !== undefined || opts.maxStrokeWidth !== undefined;

  const declarations = (css: string) =>
    css
      .split(";")
      .map((d) => {
        const i = d.indexOf(":");
        if (i < 0) return d;
        const prop = d.slice(0, i).trim().toLowerCase();
        const value = d.slice(i + 1);
        if (COLOR_PROPS.has(prop)) return `${prop}:${mapCssValue(value).trim()}`;
        if (prop === "stroke-width" && touchesStrokes) return `${prop}:${strokeWidth(value)}`;
        return d.trim();
      })
      .filter(Boolean)
      .join(";");

  let out = svg.replace(/<([A-Za-z][\w:-]*)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g, (_m, name: string, rawAttrs: string, selfClose: string) => {
    const attrs = attrsOf(rawAttrs);
    for (const [k, v] of Object.entries(attrs)) {
      if (COLOR_PROPS.has(k)) attrs[k] = mapColor(v);
      else if (k === "stroke-width" && touchesStrokes) attrs[k] = strokeWidth(v);
      else if (k === "style") attrs[k] = declarations(v);
    }
    if (name === "svg" && _m === root?.[0]) {
      // Defaults every element inherits.
      if (touchesStrokes && attrs["stroke-width"] === undefined) attrs["stroke-width"] = strokeWidth("1");
      if (opts.lineCap) attrs["stroke-linecap"] = opts.lineCap;
      if (opts.lineJoin) attrs["stroke-linejoin"] = opts.lineJoin;
      if (opts.crisp) attrs["shape-rendering"] = "crispEdges";
    }
    const body = Object.entries(attrs)
      .map(([k, v]) => ` ${k}="${escape(v)}"`)
      .join("");
    return `<${name}${body}${selfClose ? "/" : ""}>`;
  });

  // <style> blocks: colours and stroke widths in every declaration.
  out = out.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/g, (_m, open: string, css: string, close: string) => {
    const text = unescape(css).replace(/\{([^}]*)\}/g, (_x, body: string) => `{${declarations(body)}}`);
    return open + escapeText(text) + close;
  });

  // Rules no attribute can say: strokes that ignore transforms, crisp edges on every shape, line caps that win over the file's own.
  const rules: string[] = [];
  if (nonScaling) rules.push("*{vector-effect:non-scaling-stroke}");
  if (opts.crisp) rules.push("*{shape-rendering:crispEdges}");
  if (opts.strokeWidth !== undefined) rules.push(`*{stroke-width:${round(toUnits(opts.strokeWidth))}px}`);
  if (rules.length && root) {
    const at = out.indexOf(">", out.indexOf("<svg")) + 1;
    out = `${out.slice(0, at)}<style>${rules.join("")}</style>${out.slice(at)}`;
  }

  return { svg: out, colors, unknownColors: [...unknown], strokesChanged, unitsPerPixel };
}

const escapeText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function attrsOf(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of raw.matchAll(/([\w:.-]+)="([^"]*)"/g)) out[m[1]!] = unescape(m[2]!);
  return out;
}
