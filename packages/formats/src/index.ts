// Registry of styles (docs/GLOSSARY.md: the reusable visual and audio language
// of a video). Runtime-light: safe for Cloudflare Workers. The package is still
// named "formats" until milestone 5 renames it.

import { z } from "zod";
import {
  assetRefs,
  checkAnchors,
  checkSubtitles,
  EnvelopeSchema,
  ensureIds,
  SIZE_DIMENSIONS,
  sizeOf,
  type Issue,
  type Size,
  type TimelineOptions,
  type VideoSpec,
} from "@studio/video-spec";
import { blocksFromJsonSchema } from "./blocks";
import { explainer3d } from "./explainer3d";
import { listicle } from "./listicle";
import { news } from "./news";
import { paper } from "./paper";
import { pixelMachine } from "./pixel-machine";
import type { AnyStyleSource, StyleDefinition, StyleSize } from "./types";
import { versus } from "./versus";

export type { AssetIssue, Block, BlockField, CameraMove, LengthRange, StyleAssetKind, StyleDefinition, StyleSize, StyleSound, StyleSource, StyleStatus } from "./types";
export { blocksFromJsonSchema } from "./blocks";
export * as newsStyle from "./news";
export * as versusStyle from "./versus";
export * as listicleStyle from "./listicle";
export * as explainer3dStyle from "./explainer3d";
export * as pixelMachineStyle from "./pixel-machine";
export * as paperStyle from "./paper";
export { migrateLegacyContent, defaultImageMap, isLegacyContent, type MigrateOptions } from "./legacy/migrate";
export { AnchorSchema, AssetRefSchema, ImageSchema, sceneStartField, type Image } from "./shared/schema";
export { anchorsSection, displaySection } from "./shared/guide";

/** Every style version. Add a new style or version here (and only here). */
const SOURCES: AnyStyleSource[] = [news, versus, listicle, explainer3d, pixelMachine, paper];

const defined = new Map<AnyStyleSource, StyleDefinition>();
/** The full definition, with blocks read from the schema (built once, on first use). */
function define(s: AnyStyleSource): StyleDefinition {
  let d = defined.get(s);
  if (!d) {
    const blocks = blocksFromJsonSchema(z.toJSONSchema(s.schema, { io: "input", unrepresentable: "any" }));
    d = { ...s, blocks } as StyleDefinition;
    defined.set(s, d);
  }
  return d;
}

/** Latest version of each style. */
export function listStyles(): StyleDefinition[] {
  const latest = new Map<string, AnyStyleSource>();
  for (const s of SOURCES) if ((latest.get(s.id)?.version ?? 0) < s.version) latest.set(s.id, s);
  return [...latest.values()].map(define);
}

/** Every version of every style. */
export function listAllStyleVersions(): { id: string; versions: number[] }[] {
  const m = new Map<string, number[]>();
  for (const s of SOURCES) m.set(s.id, [...(m.get(s.id) ?? []), s.version].sort((a, b) => a - b));
  return [...m].map(([id, versions]) => ({ id, versions }));
}

/** A style by id; the latest version unless one is given. */
export function getStyle(id: string, version?: number): StyleDefinition | undefined {
  if (version === undefined) return listStyles().find((s) => s.id === id);
  const s = SOURCES.find((x) => x.id === id && x.version === version);
  return s ? define(s) : undefined;
}

/** The style's entry for one size, or undefined when the style does not draw that size. */
export function styleSize(style: Pick<StyleDefinition, "sizes">, size: string): StyleSize | undefined {
  return style.sizes.find((s) => s.size === size);
}

/** Sizes the style draws, for messages: "9:16". */
export function sizeList(style: Pick<StyleDefinition, "sizes">): string {
  return style.sizes.map((s) => s.size).join(", ");
}

export type ValidateOptions = TimelineOptions & {
  /** Fill missing scene and line ids (and turn plain-string lines into objects) before validating. Default false. */
  fillIds?: boolean;
  /** The video's size: the style must draw it and the spec's frame must have its shape. */
  size?: Size;
};

export type ValidateResult = { ok: boolean; spec?: VideoSpec; issues: Issue[] };

const fromZod = (error: z.ZodError, input: unknown, prefix = "schema"): Issue[] =>
  error.issues.map((i) => {
    const path = i.path.filter((p): p is string | number => typeof p !== "symbol");
    const issue: Issue = { severity: "error", code: `${prefix}.${i.code}`, message: zodMessage(i, path), path };
    // Attach scene and line ids when the path goes through them.
    if (path[0] === "scenes" && typeof path[1] === "number") {
      const scene = (input as { scenes?: { id?: unknown; lines?: { id?: unknown }[] }[] })?.scenes?.[path[1]];
      if (typeof scene?.id === "string") issue.sceneId = scene.id;
      if (path[2] === "lines" && typeof path[3] === "number") {
        const line = scene?.lines?.[path[3]];
        if (line && typeof line === "object" && typeof line.id === "string") issue.lineId = line.id;
      }
    }
    return issue;
  });

const zodMessage = (i: z.core.$ZodIssue, path: (string | number)[]) => {
  const where = path.length ? path.join(".") : "(spec)";
  if (i.code === "unrecognized_keys") return `${where}: unknown field(s) ${i.keys.map((k) => `"${k}"`).join(", ")}. Check the spelling against the style's schema.`;
  if (i.code === "invalid_union" && "note" in i && i.note === "No matching discriminator") return `${where}: unknown scene type. ${i.message}`;
  return `${where}: ${i.message}`;
};

/**
 * Validates any input as a spec: envelope -> style by id and version
 * (spec.format) -> the style's schema -> the size check (when a size is given)
 * -> the style's checks. `ok` is true when there is no error
 * (warnings are allowed). `spec` is the parsed spec (defaults filled in) when
 * the style's schema accepts it.
 */
export function validateSpec(input: unknown, opts: ValidateOptions = {}): ValidateResult {
  const raw = opts.fillIds ? ensureIds(input) : input;
  const env = EnvelopeSchema.safeParse(raw);
  if (!env.success) return { ok: false, issues: fromZod(env.error, raw) };

  const { id, version } = env.data.format;
  const style = getStyle(id, version);
  if (!style) {
    const known = listAllStyleVersions().map((f) => `${f.id} (versions ${f.versions.join(", ")})`).join("; ");
    return {
      ok: false,
      issues: [{ severity: "error", code: "style.unknown", message: `Unknown style "${id}" version ${version}. Known: ${known}.`, path: ["format"] }],
    };
  }

  const parsed = style.schema.safeParse(raw);
  if (!parsed.success) {
    // Still report subtitle problems, so one round of fixes covers both.
    return { ok: false, issues: [...fromZod(parsed.error, raw), ...checkSubtitles(env.data)] };
  }
  const spec = parsed.data;
  const issues = [...(opts.size ? checkSize(style, spec, opts.size) : []), ...style.check(spec, opts), ...checkAnchors(spec)];
  return { ok: !issues.some((i) => i.severity === "error"), spec, issues };
}

/** The style draws `size`, and the spec's frame has that shape. */
export function checkSize(style: StyleDefinition, spec: VideoSpec, size: Size): Issue[] {
  if (!styleSize(style, size)) {
    return [
      {
        severity: "error",
        code: "size.unsupported",
        message: `The ${style.name} style draws only ${sizeList(style)}, not ${size}. Pick one of those sizes for the video.`,
        path: ["meta"],
      },
    ];
  }
  const { width, height } = spec.meta;
  if (sizeOf(width, height) !== size) {
    const want = SIZE_DIMENSIONS[size];
    return [
      {
        severity: "error",
        code: "size.mismatch",
        message: `The video is ${size}, but the script's frame is ${width}×${height}. Set meta.width ${want.width} and meta.height ${want.height} (or leave both out).`,
        path: ["meta", "width"],
      },
    ];
  }
  return [];
}

/** JSON Schema of a style's spec (input shape: fields with defaults are optional). For MCP and generated forms. */
export function styleJsonSchema(id: string, version?: number): object {
  const f = getStyle(id, version);
  if (!f) throw new Error(`Unknown style "${id}"${version ? ` version ${version}` : ""}`);
  return z.toJSONSchema(f.schema, { io: "input", unrepresentable: "any" });
}

/** Asset ids of every image the spec uses (photos, cut-outs, flags, logos). */
export function imageRefs(spec: VideoSpec): string[] {
  return assetRefs({ meta: spec.meta, scenes: spec.scenes });
}
