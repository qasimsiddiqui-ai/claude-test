// What the script editor needs to know about a format, computed on the server
// from the format registry (guide, example, starter script, scene types).

import "server-only";
import { formatJsonSchema, getFormat } from "@studio/formats";
import { fieldsOf, type JsonSchema } from "@/components/video/script/schema-fields";
import type { FormatInfo, SceneTypeInfo } from "@/components/video/types";

const SHARED = new Set(["id", "type", "lines"]);
/** Meta fields left out of the settings form (still in its JSON): size and frame rate are fixed per format, the voice is chosen on the Audio tab. */
const META_HIDDEN = new Set(["width", "height", "fps", "voice"]);

function scenesOf(spec: unknown): Record<string, unknown>[] {
  const scenes = (spec as { scenes?: unknown })?.scenes;
  return Array.isArray(scenes) ? (scenes.filter((s) => s && typeof s === "object") as Record<string, unknown>[]) : [];
}

export function formatInfo(id: string, version: number, title: string): FormatInfo | null {
  const f = getFormat(id, version);
  if (!f) return null;
  const starter = f.newSpec(title || "Untitled");
  const samples = [...scenesOf(starter), ...scenesOf(f.example)];

  let variants: JsonSchema[] = [];
  let meta: JsonSchema | undefined;
  try {
    const schema = formatJsonSchema(f.id, f.version) as JsonSchema;
    const items = schema.properties?.scenes?.items || undefined;
    variants = items?.oneOf ?? items?.anyOf ?? (items ? [items] : []);
    meta = schema.properties?.meta;
  } catch {
    variants = [];
  }

  const sceneTypes: SceneTypeInfo[] = variants
    .map((v): SceneTypeInfo | null => {
      const type = v.properties?.type?.const;
      if (typeof type !== "string") return null;
      const cueSchema = (v.properties?.lines?.items || undefined)?.properties?.cue;
      const cues = Array.isArray(cueSchema?.enum) ? cueSchema.enum.map(String) : null;
      const fields = fieldsOf(v, SHARED);
      const sample = samples.find((s) => s.type === type);
      const template: Record<string, unknown> = sample
        ? structuredClone(sample)
        : { type, lines: [{ text: "" }] };
      return { type, description: v.description ?? null, cues, fields, template };
    })
    .filter((x): x is SceneTypeInfo => x !== null);

  return {
    id: f.id,
    version: f.version,
    name: f.name,
    description: f.description,
    lengthSeconds: f.lengthSeconds,
    targetSeconds: f.targetSeconds,
    guide: f.guide,
    example: f.example,
    starter,
    sceneTypes,
    metaFields: fieldsOf(meta, META_HIDDEN),
  };
}
