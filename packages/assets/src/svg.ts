// SVG sanitiser (ADR-0002: an asset is description, never code). Runs in the
// Cloudflare Worker, so there is no DOM: a small XML tokenizer reads the file,
// and the output is rebuilt from scratch from what an allow-list keeps.
// Nothing from the input is copied through as raw markup: every kept element
// and attribute is re-serialised and every text and value re-escaped, so the
// output is well-formed whatever the input tried.
//
// Kept: static SVG drawing elements (shapes, paths, text, gradients, patterns,
// clips, masks, markers, filters without feImage), their presentation and
// geometry attributes, <style> with CSS reduced to safe declarations, links
// only to fragments inside the file (`#id`), and raster images only as
// data:image/png|jpeg|gif|webp.
//
// Removed: <script>, <foreignObject>, <iframe>/<object>/<embed>, animation
// (<animate>, <set>... can rewrite href to javascript:), event handlers
// (on*), every external href/xlink:href, url() to anything but `#id`,
// javascript:/data: values, comments, processing instructions, every
// namespace but SVG and XLink. A DOCTYPE (entities) is refused outright.
//
// The blob route serves files with a sandboxing CSP as a second wall: even an
// SVG that slipped through cannot run script when opened directly.

import { error, warning, kb, type AssetIssue } from "./issues";

export const SVG_LIMITS = {
  maxBytes: 1024 * 1024,
  maxElements: 10_000,
  maxDepth: 64,
  maxAttributeLength: 256 * 1024,
  /** More than this many kept elements is a warning: slow to restyle and draw. */
  warnElements: 3000,
};
export type SvgLimits = typeof SVG_LIMITS;

export type SvgSummary = {
  width: number | null;
  height: number | null;
  viewBox: [number, number, number, number] | null;
  /** Elements kept in the output. */
  elements: number;
  paths: number;
  texts: number;
  images: number;
  /** What was taken out, by kind, e.g. { "element <script>": 1, "attribute onload": 2 }. */
  removed: Record<string, number>;
};

export type SvgResult = { ok: boolean; svg: string | null; issues: AssetIssue[]; summary: SvgSummary | null };

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";

/** Elements kept (with their allowed attributes). */
const ELEMENTS = new Set(
  [
    "svg", "g", "defs", "symbol", "use", "title", "desc", "style",
    "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
    "text", "tspan", "textPath",
    "linearGradient", "radialGradient", "stop", "clipPath", "mask", "pattern", "marker", "image",
    "filter", "feBlend", "feColorMatrix", "feComponentTransfer", "feComposite", "feConvolveMatrix", "feDiffuseLighting",
    "feDisplacementMap", "feDistantLight", "feDropShadow", "feFlood", "feFuncA", "feFuncB", "feFuncG", "feFuncR",
    "feGaussianBlur", "feMerge", "feMergeNode", "feMorphology", "feOffset", "fePointLight", "feSpecularLighting",
    "feSpotLight", "feTile", "feTurbulence",
  ],
);

/** Elements whose tag is dropped but whose children are kept. */
const UNWRAP = new Set(["a", "switch"]);

/** Attributes allowed on any kept element (besides href, style and the namespace declarations handled apart). */
const ATTRIBUTES = new Set(
  [
    // core
    "id", "class", "lang", "tabindex", "xml:space", "xml:lang",
    // geometry
    "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy", "fr", "width", "height", "d", "points",
    "viewBox", "preserveAspectRatio", "transform", "pathLength", "dx", "dy", "rotate", "textLength", "lengthAdjust",
    "refX", "refY", "markerWidth", "markerHeight", "markerUnits", "orient", "version", "baseProfile",
    "gradientUnits", "gradientTransform", "spreadMethod", "offset", "patternUnits", "patternContentUnits", "patternTransform",
    "clipPathUnits", "maskUnits", "maskContentUnits", "filterUnits", "primitiveUnits", "startOffset", "method", "spacing", "side",
    // presentation
    "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin",
    "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "opacity", "color", "display", "visibility", "overflow",
    "clip-path", "clip-rule", "mask", "filter", "marker-start", "marker-mid", "marker-end", "stop-color", "stop-opacity",
    "font-family", "font-size", "font-weight", "font-style", "font-variant", "font-stretch", "letter-spacing", "word-spacing",
    "text-anchor", "text-decoration", "dominant-baseline", "alignment-baseline", "baseline-shift", "writing-mode", "direction",
    "unicode-bidi", "paint-order", "vector-effect", "shape-rendering", "text-rendering", "image-rendering", "color-interpolation",
    "color-interpolation-filters", "flood-color", "flood-opacity", "lighting-color", "mix-blend-mode", "isolation",
    "transform-origin", "transform-box",
    // filter primitives
    "in", "in2", "result", "stdDeviation", "edgeMode", "mode", "type", "values", "tableValues", "slope", "intercept",
    "amplitude", "exponent", "operator", "k1", "k2", "k3", "k4", "order", "kernelMatrix", "divisor", "bias", "targetX", "targetY",
    "preserveAlpha", "surfaceScale", "diffuseConstant", "specularConstant", "specularExponent", "kernelUnitLength", "scale",
    "xChannelSelector", "yChannelSelector", "radius", "azimuth", "elevation", "z", "pointsAtX", "pointsAtY", "pointsAtZ",
    "limitingConeAngle", "baseFrequency", "numOctaves", "seed", "stitchTiles",
  ],
);

/** CSS properties kept in style="" and <style> (the presentation attributes, plus a few CSS-only ones). */
const CSS_PROPERTIES = new Set([
  ...[...ATTRIBUTES].filter((a) => a.includes("-") || ["fill", "stroke", "opacity", "color", "display", "visibility", "overflow", "mask", "filter", "isolation", "transform"].includes(a)),
  "font", "text-transform", "white-space", "line-height", "font-feature-settings", "font-kerning", "stroke-linecap",
]);

const FRAGMENT = /^#[A-Za-z_][\w.:-]*$/;
const RASTER_DATA_URI = /^data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/;
/** After removing whitespace and control characters and lower-casing: anything that can fetch or run. */
const BAD_VALUE = /javascript:|vbscript:|data:|livescript:|expression\(|@import|-moz-binding|behavior:|\\|<|image-set\(|\bimage\(|\bsrc\(/;

type Attr = { name: string; value: string };
type Token =
  | { t: "open"; name: string; attrs: Attr[]; selfClosing: boolean; at: number }
  | { t: "close"; name: string; at: number }
  | { t: "text"; text: string };

class SvgSyntaxError extends Error {}

const NAME = /[A-Za-z_][\w.:-]*/y;
const WS = /[ \t\r\n]*/y;

function decodeEntities(s: string, at: number): string {
  return s.replace(/&([^;&\s]{0,32});?/g, (m, body: string) => {
    if (!m.endsWith(";")) throw new SvgSyntaxError(`A bare "&" at ${at} (write &amp;).`);
    if (body === "lt") return "<";
    if (body === "gt") return ">";
    if (body === "amp") return "&";
    if (body === "quot") return '"';
    if (body === "apos") return "'";
    const num = /^#(\d{1,7})$/.exec(body) ?? null;
    const hex = /^#x([0-9a-fA-F]{1,6})$/.exec(body) ?? null;
    const code = num ? Number(num[1]) : hex ? parseInt(hex[1]!, 16) : null;
    if (code === null) throw new SvgSyntaxError(`Unknown entity &${body}; at ${at}: only &lt; &gt; &amp; &quot; &apos; and numeric references are allowed.`);
    if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) throw new SvgSyntaxError(`Invalid character reference &${body}; at ${at}.`);
    return String.fromCodePoint(code);
  });
}

function tokenize(src: string, limits: SvgLimits): Token[] {
  const out: Token[] = [];
  let i = 0;
  const n = src.length;
  const readName = (): string => {
    NAME.lastIndex = i;
    const m = NAME.exec(src);
    if (!m) throw new SvgSyntaxError(`Expected a name at ${i}.`);
    i += m[0].length;
    return m[0];
  };
  const skipWs = () => {
    WS.lastIndex = i;
    i += WS.exec(src)![0].length;
  };
  while (i < n) {
    const lt = src.indexOf("<", i);
    if (lt === -1 || lt > i) {
      const end = lt === -1 ? n : lt;
      out.push({ t: "text", text: decodeEntities(src.slice(i, end), i) });
      i = end;
      continue;
    }
    if (src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i + 4);
      if (end === -1) throw new SvgSyntaxError("A comment is never closed.");
      i = end + 3;
      continue;
    }
    if (src.startsWith("<![CDATA[", i)) {
      const end = src.indexOf("]]>", i + 9);
      if (end === -1) throw new SvgSyntaxError("A CDATA section is never closed.");
      out.push({ t: "text", text: src.slice(i + 9, end) });
      i = end + 3;
      continue;
    }
    if (src.startsWith("<!", i)) throw new SvgSyntaxError("DOCTYPE and entity declarations are not allowed in an SVG asset.");
    if (src.startsWith("<?", i)) {
      const end = src.indexOf("?>", i + 2);
      if (end === -1) throw new SvgSyntaxError("A processing instruction is never closed.");
      i = end + 2;
      continue;
    }
    const at = i;
    if (src.startsWith("</", i)) {
      i += 2;
      const name = readName();
      skipWs();
      if (src[i] !== ">") throw new SvgSyntaxError(`Expected ">" to end </${name}> at ${i}.`);
      i++;
      out.push({ t: "close", name, at });
      continue;
    }
    i++;
    const name = readName();
    const attrs: Attr[] = [];
    const seen = new Set<string>();
    for (;;) {
      const before = i;
      skipWs();
      if (src.startsWith("/>", i)) {
        i += 2;
        out.push({ t: "open", name, attrs, selfClosing: true, at });
        break;
      }
      if (src[i] === ">") {
        i++;
        out.push({ t: "open", name, attrs, selfClosing: false, at });
        break;
      }
      if (i === before) throw new SvgSyntaxError(`Expected a space, ">" or "/>" in <${name}> at ${i}.`);
      const an = readName();
      skipWs();
      if (src[i] !== "=") throw new SvgSyntaxError(`Attribute ${an} in <${name}> has no value.`);
      i++;
      skipWs();
      const q = src[i];
      if (q !== '"' && q !== "'") throw new SvgSyntaxError(`Attribute ${an} in <${name}> must be quoted.`);
      const end = src.indexOf(q, i + 1);
      if (end === -1) throw new SvgSyntaxError(`Attribute ${an} in <${name}> is never closed.`);
      const raw = src.slice(i + 1, end);
      if (raw.includes("<")) throw new SvgSyntaxError(`Attribute ${an} in <${name}> contains "<".`);
      if (raw.length > limits.maxAttributeLength) throw new SvgSyntaxError(`Attribute ${an} in <${name}> is longer than ${kb(limits.maxAttributeLength)}.`);
      if (seen.has(an)) throw new SvgSyntaxError(`Attribute ${an} appears twice in <${name}>.`);
      seen.add(an);
      attrs.push({ name: an, value: decodeEntities(raw, i) });
      i = end + 1;
    }
  }
  return out;
}

const squash = (v: string) => v.replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, "").toLowerCase();

/** Every url(...) in the value points inside the file (#id), and nothing else can fetch or run. */
function safeValue(v: string): boolean {
  const s = squash(v);
  for (const m of s.matchAll(/url\(([^)]*)\)/g)) if (!/^['"]?#[\w.:-]+['"]?$/.test(m[1]!)) return false;
  if (/url\(/.test(s.replace(/url\(['"]?#[\w.:-]+['"]?\)/g, ""))) return false;
  return !BAD_VALUE.test(s);
}

/** CSS declarations reduced to allowed properties with safe values. Returns the kept text. */
function sanitizeDeclarations(css: string, removed: (what: string) => void): string {
  const kept: string[] = [];
  for (const decl of css.split(";")) {
    if (!decl.trim()) continue;
    const colon = decl.indexOf(":");
    const prop = (colon === -1 ? decl : decl.slice(0, colon)).trim().toLowerCase();
    const value = colon === -1 ? "" : decl.slice(colon + 1).trim();
    if (!CSS_PROPERTIES.has(prop) || !value || !safeValue(value) || /[{}]/.test(value)) {
      removed(`css ${prop || "declaration"}`);
      continue;
    }
    kept.push(`${prop}:${value.replace(/\s+/g, " ")}`);
  }
  return kept.join(";");
}

/** A stylesheet reduced to plain rules with safe declarations: at-rules, nesting and odd selectors go. */
export function sanitizeCss(css: string, removed: (what: string) => void = () => {}): string {
  const src = css.replace(/\/\*[\s\S]*?(\*\/|$)/g, " ");
  const rules: string[] = [];
  let i = 0;
  while (i < src.length) {
    while (i < src.length && /\s/.test(src[i]!)) i++;
    if (i >= src.length) break;
    if (src[i] === "@") {
      // Skip the whole at-rule: up to ";" or its balanced block.
      removed("css @-rule");
      let depth = 0;
      for (; i < src.length; i++) {
        const c = src[i];
        if (c === ";" && depth === 0) {
          i++;
          break;
        }
        if (c === "{") depth++;
        if (c === "}") {
          depth--;
          if (depth <= 0) {
            i++;
            break;
          }
        }
      }
      continue;
    }
    const open = src.indexOf("{", i);
    if (open === -1) {
      removed("css text");
      break;
    }
    const close = src.indexOf("}", open);
    const nested = src.indexOf("{", open + 1);
    if (close === -1 || (nested !== -1 && nested < close)) {
      removed("css nested rule");
      break;
    }
    const selector = src.slice(i, open).trim().replace(/\s+/g, " ");
    const body = sanitizeDeclarations(src.slice(open + 1, close), removed);
    i = close + 1;
    if (!/^[\w\s.#,:>+~*()\[\]="'-]+$/.test(selector) || /url|expression|javascript/i.test(selector)) {
      removed("css selector");
      continue;
    }
    if (body) rules.push(`${selector}{${body}}`);
  }
  return rules.join("\n");
}

// eslint-disable-next-line no-control-regex -- XML 1.0 forbids these characters; they are dropped.
const escText = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => escText(s).replace(/"/g, "&quot;").replace(/[\t\n\r]/g, (c) => `&#${c.charCodeAt(0)};`);

const parseLength = (v: string | undefined): number | null => {
  if (!v) return null;
  const m = /^\s*([0-9]*\.?[0-9]+(?:e[-+]?\d+)?)\s*(px)?\s*$/i.exec(v);
  return m ? Number(m[1]) : null;
};

/**
 * Sanitise an SVG. Returns the rebuilt SVG text with what was removed listed
 * in `summary.removed` (each kind once as a warning). Refused (ok: false) when
 * it is not well-formed XML, has a DOCTYPE, is not an <svg>, or breaks a limit.
 */
export function sanitizeSvg(input: string | Uint8Array, limits: SvgLimits = SVG_LIMITS): SvgResult {
  const issues: AssetIssue[] = [];
  const bytes = typeof input === "string" ? new TextEncoder().encode(input).byteLength : input.byteLength;
  if (bytes > limits.maxBytes) return { ok: false, svg: null, issues: [error("svg.too_large", `The SVG is ${kb(bytes)}; at most ${kb(limits.maxBytes)}.`)], summary: null };
  let src: string;
  try {
    src = typeof input === "string" ? input : new TextDecoder("utf-8", { fatal: true }).decode(input);
  } catch {
    return { ok: false, svg: null, issues: [error("svg.encoding", "The SVG is not valid UTF-8.")], summary: null };
  }
  src = src.replace(/^﻿/, "");

  let tokens: Token[];
  try {
    tokens = tokenize(src, limits);
  } catch (e) {
    if (e instanceof SvgSyntaxError) return { ok: false, svg: null, issues: [error("svg.syntax", `Not a well-formed SVG: ${e.message}`)], summary: null };
    throw e;
  }

  const removedCounts: Record<string, number> = {};
  const removed = (what: string) => {
    removedCounts[what] = (removedCounts[what] ?? 0) + 1;
  };
  type Frame = { name: string; mode: "keep" | "drop" | "unwrap"; isStyle: boolean; css: string };
  const stack: Frame[] = [];
  const out: string[] = [];
  let roots = 0;
  let seen = 0;
  let kept = 0;
  let paths = 0;
  let texts = 0;
  let images = 0;
  let usesXlink = false;
  let rootAttrs: Record<string, string> = {};
  let rootAt = -1;
  const dropping = () => stack.some((f) => f.mode === "drop");

  try {
    for (const tok of tokens) {
      if (tok.t === "text") {
        const top = stack[stack.length - 1];
        if (!top) {
          if (tok.text.trim()) throw new SvgSyntaxError("Text outside the <svg> element.");
          continue;
        }
        if (dropping()) continue;
        if (top.isStyle) top.css += tok.text;
        else if (top.mode !== "drop") out.push(escText(tok.text));
        continue;
      }
      if (tok.t === "close") {
        const top = stack.pop();
        if (!top || top.name !== tok.name) throw new SvgSyntaxError(`</${tok.name}> at ${tok.at} does not close ${top ? `<${top.name}>` : "anything"}.`);
        if (top.mode === "keep" && !dropping()) {
          if (top.isStyle) out.push(escText(sanitizeCss(top.css, removed)));
          out.push(`</${top.name}>`);
        }
        continue;
      }
      // Open tag.
      seen++;
      if (seen > limits.maxElements) throw new SvgSyntaxError(`More than ${limits.maxElements} elements.`);
      if (stack.length === 0) {
        roots++;
        if (roots > 1) throw new SvgSyntaxError("More than one root element.");
        if (tok.name !== "svg") throw new SvgSyntaxError(`The root element is <${tok.name}>, not <svg>.`);
      }
      if (stack.length + 1 > limits.maxDepth) throw new SvgSyntaxError(`Elements nested deeper than ${limits.maxDepth}.`);
      const parentDropping = dropping();
      const isRoot = stack.length === 0;
      let mode: Frame["mode"] = "keep";
      if (tok.name.includes(":")) mode = "drop";
      else if (UNWRAP.has(tok.name)) mode = "unwrap";
      else if (!ELEMENTS.has(tok.name)) mode = "drop";
      // An element in another namespace (xmlns="..." not SVG) is dropped with everything in it.
      const ns = tok.attrs.find((a) => a.name === "xmlns")?.value;
      if (ns !== undefined && ns !== SVG_NS && mode !== "drop") mode = "drop";
      if (isRoot && mode !== "keep") throw new SvgSyntaxError("The root <svg> is not in the SVG namespace.");
      if (!parentDropping && mode !== "keep") removed(`element <${tok.name}>`);

      const frame: Frame = { name: tok.name, mode, isStyle: tok.name === "style", css: "" };
      if (mode === "keep" && !parentDropping) {
        kept++;
        if (tok.name === "path") paths++;
        if (tok.name === "text") texts++;
        const attrs: string[] = [];
        for (const a of tok.attrs) {
          const name = a.name;
          if (name === "xmlns" || name === "xmlns:xlink") continue; // set on the root below
          if (/^on/i.test(name)) {
            removed(`attribute ${name.toLowerCase()}`);
            continue;
          }
          if (name === "href" || name === "xlink:href") {
            const v = a.value.trim();
            const okLink = tok.name === "image" ? RASTER_DATA_URI.test(v) : FRAGMENT.test(v);
            if (!okLink) {
              removed(tok.name === "image" ? "external or non-raster image link" : "external link");
              continue;
            }
            if (name === "xlink:href") usesXlink = true;
            if (tok.name === "image") images++;
            attrs.push(`${name}="${escAttr(v.replace(/\s+/g, ""))}"`);
            continue;
          }
          if (name === "style") {
            const css = sanitizeDeclarations(a.value, removed);
            if (css) attrs.push(`style="${escAttr(css)}"`);
            continue;
          }
          if (!ATTRIBUTES.has(name)) {
            removed(name.includes(":") ? `attribute ${name.split(":")[0]}:*` : `attribute ${name}`);
            continue;
          }
          if (!safeValue(a.value)) {
            removed(`unsafe value in ${name}`);
            continue;
          }
          attrs.push(`${name}="${escAttr(a.value)}"`);
        }
        if (isRoot) {
          rootAttrs = Object.fromEntries(tok.attrs.map((a) => [a.name, a.value]));
          attrs.unshift(`xmlns="${SVG_NS}"`);
          rootAt = out.length;
          out.push(`<svg${attrs.length ? " " + attrs.join(" ") : ""}`, tok.selfClosing ? "/>" : ">");
        } else out.push(`<${tok.name}${attrs.length ? " " + attrs.join(" ") : ""}${tok.selfClosing ? "/>" : ">"}`);
      }
      if (!tok.selfClosing) stack.push(frame);
    }
    if (stack.length) throw new SvgSyntaxError(`<${stack[stack.length - 1]!.name}> is never closed.`);
    if (roots === 0) throw new SvgSyntaxError("There is no <svg> element.");
  } catch (e) {
    if (e instanceof SvgSyntaxError) return { ok: false, svg: null, issues: [error("svg.syntax", `Not a well-formed SVG: ${e.message}`)], summary: null };
    throw e;
  }

  if (usesXlink) out[rootAt] += ` xmlns:xlink="${XLINK_NS}"`;
  const svg = out.join("");
  const vb = (rootAttrs.viewBox ?? "").trim().split(/[\s,]+/).map(Number);
  const viewBox = vb.length === 4 && vb.every(Number.isFinite) && vb[2]! > 0 && vb[3]! > 0 ? (vb as [number, number, number, number]) : null;
  const summary: SvgSummary = {
    width: parseLength(rootAttrs.width),
    height: parseLength(rootAttrs.height),
    viewBox,
    elements: kept,
    paths,
    texts,
    images,
    removed: removedCounts,
  };
  for (const [what, count] of Object.entries(removedCounts)) issues.push(warning("svg.removed", `Removed ${what}${count > 1 ? ` (${count}×)` : ""}.`));
  if (!viewBox) issues.push(warning("svg.no_viewbox", "No viewBox: the style cannot scale it reliably. Add viewBox=\"0 0 w h\"."));
  const w = viewBox?.[2] ?? summary.width;
  const h = viewBox?.[3] ?? summary.height;
  if (w && h && Math.max(w / h, h / w) > 8) issues.push(warning("svg.proportions", `Odd proportions (${Math.round(w)}×${Math.round(h)}): it will draw very thin at any size.`));
  if (kept > limits.warnElements) issues.push(warning("svg.complex", `${kept} elements: slow to restyle and draw. Simplify paths if you can.`));
  if (images) issues.push(warning("svg.raster", `${images} embedded raster image${images > 1 ? "s" : ""}: restyling cannot recolour pixels or fix text baked into them.`));
  if (kept <= 1) issues.push(warning("svg.empty", "The SVG draws nothing."));
  return { ok: true, svg, issues, summary };
}
