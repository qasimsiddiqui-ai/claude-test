// Turns a format's JSON schema (from `formatJsonSchema`) into the fields the
// script editor draws as inputs. Pure, so the page can compute it on the server
// and the tests can run it on any format.

import { ASSET_PREFIX } from "@studio/video-spec";
import type { FieldType, SceneField } from "../types";

export type JsonSchema = {
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  default?: unknown;
  description?: string;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema | false;
  prefixItems?: JsonSchema[];
  oneOf?: JsonSchema[];
  anyOf?: JsonSchema[];
  $ref?: string;
};

const ASSET_PATTERN = new RegExp(ASSET_PREFIX);
const COLOR_PATTERN = /^\^#/;
/** Fields that belong at the end of a form: timing tweaks, not content. */
const LAST = new Set(["holdSeconds"]);

/** Nesting depth up to which objects get their own inputs; deeper ones are edited as JSON. */
const MAX_DEPTH = 2;

/** The fields of an object schema, required ones first, skipping `skip` (id, type, lines). */
export function fieldsOf(schema: JsonSchema | undefined, skip: ReadonlySet<string> = new Set(), depth = 0): SceneField[] {
  const required = new Set(schema?.required ?? []);
  return Object.entries(schema?.properties ?? {})
    .filter(([name]) => !skip.has(name))
    .map(([name, p]) => fieldFromSchema(name, p, required.has(name), depth))
    .sort((a, b) => rank(a) - rank(b));
}

const rank = (f: SceneField) => (LAST.has(f.name) ? 2 : f.required ? 0 : 1);

export function fieldFromSchema(name: string, schema: JsonSchema, required: boolean, depth = 0): SceneField {
  return { name, description: schema.description ?? null, required, type: typeOf(schema, depth), default: primitive(schema.default) };
}

const primitive = (v: unknown) => (typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? v : undefined);

function typeOf(s: JsonSchema, depth: number): FieldType {
  const alt = s.anyOf ?? s.oneOf;
  if (alt) return alt.length === 1 ? typeOf(alt[0]!, depth) : { kind: "json" };
  if (s.$ref) return { kind: "json" };
  if (Array.isArray(s.enum) && s.enum.every((v) => typeof v === "string")) return { kind: "enum", options: s.enum as string[] };
  switch (s.type) {
    case "string":
      if (s.pattern && ASSET_PATTERN.test(s.pattern)) return { kind: "asset" };
      if (s.pattern && COLOR_PATTERN.test(s.pattern)) return { kind: "color" };
      return { kind: "text", multiline: mentionsBreaks(s.description) || (s.maxLength ?? 0) > 80, maxLength: s.maxLength ?? null };
    case "number":
    case "integer":
      return { kind: "number", integer: s.type === "integer", min: s.minimum ?? null, max: s.maximum ?? null };
    case "boolean":
      return { kind: "boolean" };
    case "object":
      return s.properties && depth < MAX_DEPTH ? { kind: "object", fields: fieldsOf(s, undefined, depth + 1) } : { kind: "json" };
    case "array":
      return arrayType(s, depth);
    default:
      return { kind: "json" };
  }
}

function arrayType(s: JsonSchema, depth: number): FieldType {
  const count = { min: s.minItems ?? null, max: s.maxItems ?? null };
  const items = s.prefixItems ?? (s.items ? [s.items] : []);
  if (!items.length) return { kind: "json" };
  if (items.every((i) => i.type === "number" || i.type === "integer")) return { kind: "numbers", ...count };
  if (s.prefixItems) return { kind: "json" };
  const item = items[0]!;
  if (item.type === "string" && !item.enum && !(item.pattern && ASSET_PATTERN.test(item.pattern))) return { kind: "texts", ...count };
  if (item.type === "object" && item.properties && depth < MAX_DEPTH) {
    // Rows of simple inputs only; a list of nested objects is edited as JSON.
    const fields = fieldsOf(item, undefined, MAX_DEPTH);
    if (fields.every((f) => f.type.kind !== "json")) return { kind: "list", fields, ...count };
  }
  return { kind: "json" };
}

const mentionsBreaks = (d: string | undefined) => Boolean(d && /\\n|line break/i.test(d));

/** "holdSeconds" -> "Hold seconds", "whoRole" -> "Who role". */
export function fieldLabel(name: string) {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
