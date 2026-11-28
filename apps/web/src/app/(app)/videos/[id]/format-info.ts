// What the script editor needs to know about a format, computed on the server
// from the format registry (guide, example, starter script, scene types).

import "server-only";
import { formatJsonSchema, getFormat } from "@studio/formats";
import type { FormatInfo, SceneTypeInfo } from "@/components/video/types";

type JsonSchema = {
  type?: string;
  const?: unknown;
  enum?: unknown[];
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  oneOf?: JsonSchema[];
  anyOf?: JsonSchema[];
};

const SHARED = new Set(["id", "type", "lines"]);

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
  try {
    const schema = formatJsonSchema(f.id, f.version) as JsonSchema;
    const items = schema.properties?.scenes?.items;
    variants = items?.oneOf ?? items?.anyOf ?? (items ? [items] : []);
  } catch {
    variants = [];
  }

  const sceneTypes: SceneTypeInfo[] = variants
    .map((v): SceneTypeInfo | null => {
      const type = v.properties?.type?.const;
      if (typeof type !== "string") return null;
      const cueSchema = v.properties?.lines?.items?.properties?.cue;
      const cues = Array.isArray(cueSchema?.enum) ? cueSchema.enum.map(String) : null;
      const required = new Set(v.required ?? []);
      const fields = Object.entries(v.properties ?? {})
        .filter(([name]) => !SHARED.has(name))
        .map(([name, p]) => ({ name, description: p.description ?? null, required: required.has(name) }))
        .sort((a, b) => Number(b.required) - Number(a.required));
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
  };
}
