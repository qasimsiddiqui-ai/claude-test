// A style's blocks (the scene types it draws, with their fields), read from
// the JSON Schema of its spec so they never drift from what validation checks.

import type { Block, BlockField } from "./types";

type Js = {
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  description?: string;
  properties?: Record<string, Js>;
  required?: string[];
  items?: Js | false;
  prefixItems?: Js[];
  oneOf?: Js[];
  anyOf?: Js[];
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
};

/** Scene fields every block has; they are not listed per block. */
const COMMON = new Set(["id", "type", "lines", "holdSeconds"]);

function summarise(js: Js): string {
  const variants = js.oneOf ?? js.anyOf;
  if (variants) return variants.map(summarise).join(" | ");
  if (js.enum) return `one of: ${js.enum.join(", ")}`;
  if (js.const !== undefined) return JSON.stringify(js.const);
  const t = Array.isArray(js.type) ? js.type.join("|") : js.type;
  if (t === "string") {
    if (js.pattern?.startsWith("^asset:")) return "asset reference";
    if (js.pattern?.startsWith("^#(")) return "colour #rrggbb";
    return js.maxLength ? `text (max ${js.maxLength})` : "text";
  }
  if (t === "number" || t === "integer") {
    const range = js.minimum !== undefined || js.maximum !== undefined ? ` ${js.minimum ?? ""}..${js.maximum ?? ""}` : "";
    return `${t}${range}`;
  }
  if (t === "array") {
    if (js.prefixItems) return `[${js.prefixItems.map(summarise).join(", ")}]`;
    const n = js.maxItems !== undefined ? ` (${js.minItems ?? 0}-${js.maxItems})` : "";
    const of = js.items ? summarise(js.items) : "any";
    return `list of ${of}${n}`;
  }
  if (t === "object") {
    if (js.properties?.src?.pattern?.startsWith("^asset:")) return "image";
    const keys = Object.keys(js.properties ?? {});
    return keys.length ? `object {${keys.join(", ")}}` : "object";
  }
  return t ?? "any";
}

/** Blocks of a spec JSON Schema (`properties.scenes.items` is a union on `type`). */
export function blocksFromJsonSchema(schema: object): Block[] {
  const scenes = (schema as Js).properties?.scenes?.items;
  if (!scenes) return [];
  const variants = scenes.oneOf ?? scenes.anyOf ?? [scenes];
  const blocks: Block[] = [];
  for (const v of variants) {
    const type = v.properties?.type?.const;
    if (typeof type !== "string") continue;
    const required = new Set(v.required ?? []);
    const fields: BlockField[] = Object.entries(v.properties ?? {})
      .filter(([name]) => !COMMON.has(name))
      .map(([name, f]) => ({ name, description: f.description ?? null, required: required.has(name), type: summarise(f) }));
    const lineItems = v.properties?.lines?.items;
    const cue = lineItems ? lineItems.properties?.cue : undefined;
    blocks.push({ type, description: v.description ?? null, cues: (cue?.enum as string[] | undefined) ?? null, fields });
  }
  return blocks;
}
