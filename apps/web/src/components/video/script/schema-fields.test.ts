import { describe, expect, it } from "vitest";
import { styleJsonSchema } from "@studio/formats";
import { fieldFromSchema, fieldLabel, fieldsOf, type JsonSchema } from "./schema-fields";

const SHARED = new Set(["id", "type", "lines"]);

function sceneSchema(style: string, type: string): JsonSchema {
  const schema = styleJsonSchema(style) as JsonSchema;
  const items = schema.properties!.scenes!.items as JsonSchema;
  return (items.oneOf ?? items.anyOf ?? [items]).find((v) => v.properties?.type?.const === type)!;
}

const byName = (fields: ReturnType<typeof fieldsOf>) => Object.fromEntries(fields.map((f) => [f.name, f]));

describe("fieldsOf (real styles)", () => {
  it("maps a Paper stat block to inputs, required first and holdSeconds last", () => {
    const fields = fieldsOf(sceneSchema("paper", "stat"), SHARED);
    expect(fields.slice(0, 2).map((f) => f.name)).toEqual(["value", "source"]);
    expect(fields.at(-1)!.name).toBe("holdSeconds");
    const f = byName(fields);
    expect(f.value!.type).toMatchObject({ kind: "number" });
    expect(f.estimate!.type).toEqual({ kind: "boolean" });
    expect(f.format!.type.kind === "object" && f.format!.type.fields.map((x) => [x.name, x.type.kind])).toEqual([
      ["prefix", "text"],
      ["suffix", "text"],
      ["decimals", "number"],
      ["signed", "boolean"],
    ]);
  });

  it("gives a word anchor inputs, and a chart's data an asset picker for its table", () => {
    const f = byName(fieldsOf(sceneSchema("paper", "line"), SHARED));
    const start = byName(f.start!.type.kind === "object" ? f.start!.type.fields : []);
    expect(start.line!.type).toMatchObject({ kind: "text" });
    expect(start.edge!.type).toMatchObject({ kind: "enum", options: ["start", "end"] });
    expect(f.data).toMatchObject({ required: true, type: { kind: "object" } });
    const data = byName(f.data!.type.kind === "object" ? f.data!.type.fields : []);
    expect(data.table!.type).toEqual({ kind: "asset" });
    expect(data.columns!.type).toMatchObject({ kind: "texts" });
    expect(data.rows!.type).toEqual({ kind: "json" });
  });

  it("makes fields whose description mentions line breaks multiline", () => {
    const f = byName(fieldsOf(sceneSchema("paper", "headline"), SHARED));
    expect(f.headline!.type).toMatchObject({ kind: "text", multiline: true });
    expect(f.outlet!.type).toMatchObject({ kind: "text", multiline: false });
    expect(f.variant!.type).toMatchObject({ kind: "enum" });
  });

  it("covers lists of objects, string arrays and assets", () => {
    const line = byName(fieldsOf(sceneSchema("paper", "line"), SHARED));
    expect(line.series!.type.kind === "list" && line.series!.type.fields.map((x) => [x.name, x.type.kind])).toEqual([
      ["name", "text"],
      ["tone", "enum"],
      ["dashed", "boolean"],
      ["area", "boolean"],
    ]);
    expect(byName(fieldsOf(sceneSchema("paper", "ending"), SHARED)).sources).toMatchObject({ required: true, type: { kind: "texts" } });
    expect(byName(fieldsOf(sceneSchema("paper", "illustration"), SHARED)).svg).toMatchObject({ required: true, type: { kind: "asset" } });
  });

  it("maps meta: enums, nested objects, assets, and deeply nested objects fall back to JSON", () => {
    const paper = byName(fieldsOf((styleJsonSchema("paper") as JsonSchema).properties!.meta!));
    expect(paper.title).toMatchObject({ required: true, type: { kind: "text" } });
    expect(paper.accent!.type).toMatchObject({ kind: "enum" });
    const timing = byName(paper.timing!.type.kind === "object" ? paper.timing!.type.fields : []);
    expect(timing.wordsPerSecond!.type).toMatchObject({ kind: "number" });
    const voice = byName(paper.voice!.type.kind === "object" ? paper.voice!.type.fields : []);
    expect(voice.settings!.type).toEqual({ kind: "json" });
    const pixel = byName(fieldsOf((styleJsonSchema("pixel-machine") as JsonSchema).properties!.meta!));
    expect(pixel.object).toMatchObject({ required: true, type: { kind: "asset" } });
    const hud = byName(pixel.hud!.type.kind === "object" ? pixel.hud!.type.fields : []);
    expect(hud.icon!.type).toMatchObject({ kind: "enum" });
  });
});

describe("fieldFromSchema", () => {
  it("keeps a primitive default as the placeholder", () => {
    expect(fieldFromSchema("fps", { type: "integer", default: 30 }, false).default).toBe(30);
    expect(fieldFromSchema("theme", { type: "object", properties: {}, default: { a: 1 } }, false).default).toBeUndefined();
  });

  it("unwraps a single-branch union and falls back to JSON for real unions", () => {
    expect(fieldFromSchema("x", { anyOf: [{ type: "boolean" }] }, false).type).toEqual({ kind: "boolean" });
    expect(fieldFromSchema("x", { anyOf: [{ type: "string" }, { type: "number" }] }, false).type).toEqual({ kind: "json" });
  });
});

describe("fieldLabel", () => {
  it("turns schema names into labels", () => {
    expect(fieldLabel("holdSeconds")).toBe("Hold seconds");
    expect(fieldLabel("whoRole")).toBe("Who role");
    expect(fieldLabel("title")).toBe("Title");
  });
});
