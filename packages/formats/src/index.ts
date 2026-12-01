// Registry of video formats. Runtime-light: safe for Cloudflare Workers.

import { z } from "zod";
import { assetRefs, EnvelopeSchema, ensureIds, type Issue, type TimelineOptions, type VideoSpec } from "@studio/video-spec";
import { checkSubtitles } from "@studio/video-spec";
import { explainer3d } from "./explainer3d";
import { listicle } from "./listicle";
import { news } from "./news";
import type { AnyFormatDefinition, FormatDefinition } from "./types";
import { versus } from "./versus";

export type { FormatDefinition } from "./types";
export * as newsFormat from "./news";
export * as versusFormat from "./versus";
export * as listicleFormat from "./listicle";
export * as explainer3dFormat from "./explainer3d";
export { migrateLegacyContent, defaultImageMap, isLegacyContent, type MigrateOptions } from "./legacy/migrate";
export { AssetRefSchema, ImageSchema, type Image } from "./shared/schema";

/** Every format version. Add a new format or version here (and only here). */
const ALL: AnyFormatDefinition[] = [news, versus, listicle, explainer3d];

/** Latest version of each format. */
export function listFormats(): FormatDefinition[] {
  const latest = new Map<string, AnyFormatDefinition>();
  for (const f of ALL) if ((latest.get(f.id)?.version ?? 0) < f.version) latest.set(f.id, f);
  return [...latest.values()];
}

/** Every version of every format. */
export function listAllFormatVersions(): { id: string; versions: number[] }[] {
  const m = new Map<string, number[]>();
  for (const f of ALL) m.set(f.id, [...(m.get(f.id) ?? []), f.version].sort((a, b) => a - b));
  return [...m].map(([id, versions]) => ({ id, versions }));
}

/** A format by id; the latest version unless one is given. */
export function getFormat(id: string, version?: number): FormatDefinition | undefined {
  if (version === undefined) return listFormats().find((f) => f.id === id);
  return ALL.find((f) => f.id === id && f.version === version);
}

export type ValidateOptions = TimelineOptions & {
  /** Fill missing scene and line ids (and turn plain-string lines into objects) before validating. Default false. */
  fillIds?: boolean;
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
  if (i.code === "unrecognized_keys") return `${where}: unknown field(s) ${i.keys.map((k) => `"${k}"`).join(", ")}. Check the spelling against the format's schema.`;
  if (i.code === "invalid_union" && "note" in i && i.note === "No matching discriminator") return `${where}: unknown scene type. ${i.message}`;
  return `${where}: ${i.message}`;
};

/**
 * Validates any input as a spec: envelope -> format by id and version -> the
 * format's schema -> the format's checks. `ok` is true when there is no error
 * (warnings are allowed). `spec` is the parsed spec (defaults filled in) when
 * the format schema accepts it.
 */
export function validateSpec(input: unknown, opts: ValidateOptions = {}): ValidateResult {
  const raw = opts.fillIds ? ensureIds(input) : input;
  const env = EnvelopeSchema.safeParse(raw);
  if (!env.success) return { ok: false, issues: fromZod(env.error, raw) };

  const { id, version } = env.data.format;
  const format = getFormat(id, version);
  if (!format) {
    const known = listAllFormatVersions().map((f) => `${f.id} (versions ${f.versions.join(", ")})`).join("; ");
    return {
      ok: false,
      issues: [{ severity: "error", code: "format.unknown", message: `Unknown format "${id}" version ${version}. Known: ${known}.`, path: ["format"] }],
    };
  }

  const parsed = format.schema.safeParse(raw);
  if (!parsed.success) {
    // Still report subtitle problems, so one round of fixes covers both.
    return { ok: false, issues: [...fromZod(parsed.error, raw), ...checkSubtitles(env.data)] };
  }
  const spec = parsed.data;
  const issues = format.check(spec, opts);
  return { ok: !issues.some((i) => i.severity === "error"), spec, issues };
}

/** JSON Schema of a format's spec (input shape: fields with defaults are optional). For MCP and generated forms. */
export function formatJsonSchema(id: string, version?: number): object {
  const f = getFormat(id, version);
  if (!f) throw new Error(`Unknown format "${id}"${version ? ` version ${version}` : ""}`);
  return z.toJSONSchema(f.schema, { io: "input", unrepresentable: "any" });
}

/** Asset ids of every image the spec uses (photos, cut-outs, flags, logos). */
export function imageRefs(spec: VideoSpec): string[] {
  return assetRefs({ meta: spec.meta, scenes: spec.scenes });
}
