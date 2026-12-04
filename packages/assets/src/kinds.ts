// One entry point for every uploaded file kind the studio checks itself:
// upload_asset, the signed-upload route and the Library's sound upload all call
// checkAssetFile, so a kind has the same checks whichever way it arrives.
// (Parts-kit objects are checked by their style's parts kit; images keep their
// licence-and-author rule in the app.)

import { inspectAudio, AUDIO_CONTENT_TYPES, AUDIO_LIMITS, type AudioSummary } from "./audio";
import { inspectModel, MODEL_LIMITS, type ModelSummary } from "./gltf";
import { error, type AssetIssue } from "./issues";
import { checkSoundRecipe, RECIPE_MAX_BYTES } from "./recipe";
import { sanitizeSvg, SVG_LIMITS, type SvgSummary } from "./svg";
import { parseDataTable, TABLE_LIMITS, type TableSummary } from "./table";

export const CHECKED_KINDS = ["svg", "model", "data", "sound", "sound_recipe"] as const;
export type CheckedKind = (typeof CHECKED_KINDS)[number];
export const isCheckedKind = (k: string): k is CheckedKind => (CHECKED_KINDS as readonly string[]).includes(k);

/** What each kind may arrive as and how big it may be. */
export const KIND_RULES: Record<CheckedKind, { contentTypes: string[]; maxBytes: number; binary: boolean; description: string }> = {
  svg: { contentTypes: ["image/svg+xml"], maxBytes: SVG_LIMITS.maxBytes, binary: false, description: "An SVG illustration; scripts, event handlers, external links and embedded pages are removed on upload." },
  model: {
    contentTypes: ["model/gltf-binary", "model/gltf+json"],
    maxBytes: MODEL_LIMITS.maxBytes,
    binary: true,
    description: `A 3D model: GLB, or glTF JSON with embedded (data: URI) buffers. At most ${MODEL_LIMITS.maxTriangles} triangles, ${MODEL_LIMITS.maxTextures} textures of ${MODEL_LIMITS.maxTextureSize} px; no external files. The style replaces its materials.`,
  },
  data: { contentTypes: ["text/csv", "application/json"], maxBytes: TABLE_LIMITS.maxBytes, binary: false, description: `A data table for a chart: CSV with a header row, or JSON (row objects, or { columns, rows }); at most ${TABLE_LIMITS.maxRows} rows and ${TABLE_LIMITS.maxColumns} columns.` },
  sound: { contentTypes: [...new Set(Object.values(AUDIO_CONTENT_TYPES).flat())], maxBytes: AUDIO_LIMITS.maxBytes, binary: true, description: "An audio file (WAV, MP3, Ogg Vorbis/Opus): music or an effect for this video." },
  sound_recipe: { contentTypes: ["application/json"], maxBytes: RECIPE_MAX_BYTES, binary: false, description: "A sound recipe: JSON the worker generates music and effects from (tempo, key, chords, sections, instruments, effect cues, mix)." },
};

export type CheckedFile = {
  ok: boolean;
  issues: AssetIssue[];
  /** What to store: the sanitised SVG, the normalised table or recipe, or the file as uploaded. */
  bytes: Uint8Array | null;
  /** The content type to store and serve it as. */
  contentType: string;
  extension: string;
  summary: SvgSummary | ModelSummary | TableSummary | AudioSummary | Record<string, unknown> | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
};

const enc = (s: string) => new TextEncoder().encode(s);
const refuse = (issues: AssetIssue[], contentType: string, extension: string, summary: CheckedFile["summary"] = null): CheckedFile => ({ ok: false, issues, bytes: null, contentType, extension, summary, durationMs: null, width: null, height: null });

/** Check one uploaded file of a kind. `contentType` is what the uploader declared. */
export function checkAssetFile(kind: CheckedKind, bytes: Uint8Array, contentType: string): CheckedFile {
  const type = contentType.split(";")[0]!.trim().toLowerCase();
  const rule = KIND_RULES[kind];
  if (!rule.contentTypes.includes(type)) return refuse([error("asset.type", `A ${kind} asset cannot be ${type || "untyped"}. Allowed: ${rule.contentTypes.join(", ")}.`)], type, "");
  if (bytes.byteLength === 0) return refuse([error("asset.empty", "The file is empty.")], type, "");
  if (bytes.byteLength > rule.maxBytes) return refuse([error("asset.too_large", `The file is ${Math.ceil(bytes.byteLength / 1024)} KB; a ${kind} asset may be at most ${Math.round(rule.maxBytes / 1024)} KB.`)], type, "");

  if (kind === "svg") {
    const r = sanitizeSvg(bytes);
    if (!r.ok || !r.svg) return refuse(r.issues, "image/svg+xml", ".svg");
    const vb = r.summary!.viewBox;
    return { ok: true, issues: r.issues, bytes: enc(r.svg), contentType: "image/svg+xml", extension: ".svg", summary: r.summary, durationMs: null, width: Math.round(vb?.[2] ?? r.summary!.width ?? 0) || null, height: Math.round(vb?.[3] ?? r.summary!.height ?? 0) || null };
  }
  if (kind === "model") {
    const r = inspectModel(bytes);
    const glb = r.summary?.format === "glb" || (!r.summary && bytes[0] === 0x67);
    const ct = glb ? "model/gltf-binary" : "model/gltf+json";
    const ext = glb ? ".glb" : ".gltf";
    if (!r.ok) return refuse(r.issues, ct, ext, r.summary);
    return { ok: true, issues: r.issues, bytes, contentType: ct, extension: ext, summary: r.summary, durationMs: null, width: null, height: null };
  }
  if (kind === "data") {
    const r = parseDataTable(bytes, type === "text/csv" ? "csv" : "json");
    if (!r.ok || !r.table) return refuse(r.issues, "application/json", ".json", r.summary);
    return { ok: true, issues: r.issues, bytes: enc(JSON.stringify(r.table)), contentType: "application/json", extension: ".json", summary: r.summary, durationMs: null, width: null, height: null };
  }
  if (kind === "sound") {
    const r = inspectAudio(bytes, type);
    const fmt = r.summary?.format;
    const ct = fmt === "wav" ? "audio/wav" : fmt === "mp3" ? "audio/mpeg" : fmt === "ogg" ? "audio/ogg" : type;
    const ext = fmt ? `.${fmt}` : "";
    if (!r.ok || !r.summary) return refuse(r.issues, ct, ext, r.summary);
    return { ok: true, issues: r.issues, bytes, contentType: ct, extension: ext, summary: r.summary, durationMs: r.summary.durationMs, width: null, height: null };
  }
  // sound_recipe
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (e) {
    return refuse([error("asset.json", `Not valid JSON: ${(e as Error).message}`)], "application/json", ".json");
  }
  const r = checkSoundRecipe(value);
  if (!r.ok || !r.recipe) return refuse(r.issues, "application/json", ".json");
  const bars = r.recipe.sections.reduce((n, s) => n + s.bars, 0);
  const summary = { generator: r.recipe.generator, kind: r.recipe.kind, bpm: r.recipe.tempo.bpm, key: `${r.recipe.key.root} ${r.recipe.key.mode}`, bars, sections: r.recipe.sections.length, instruments: r.recipe.instruments.map((i) => i.role), effects: r.recipe.effects.length, cues: r.recipe.cues.length };
  const barMs = (60_000 / r.recipe.tempo.bpm) * r.recipe.beatsPerBar;
  return { ok: true, issues: r.issues, bytes: enc(JSON.stringify(r.recipe)), contentType: "application/json", extension: ".json", summary, durationMs: Math.round(bars * barMs), width: null, height: null };
}
