import { describe, expect, it } from "vitest";
import { formatJsonSchema } from "@studio/formats";
import { fieldFromSchema, fieldLabel, fieldsOf, type JsonSchema } from "./schema-fields";

const SHARED = new Set(["id", "type", "lines"]);

function sceneSchema(format: string, type: string): JsonSchema {
  const schema = formatJsonSchema(format) as JsonSchema;
  const items = schema.properties!.scenes!.items as JsonSchema;
  return (items.oneOf ?? items.anyOf ?? [items]).find((v) => v.properties?.type?.const === type)!;
}

const byName = (fields: ReturnType<typeof fieldsOf>) => Object.fromEntries(fields.map((f) => [f.name, f]));

describe("fieldsOf (real formats)", () => {
  it("maps a listicle item scene to inputs, required first and holdSeconds last", () => {
    const fields = fieldsOf(sceneSchema("listicle", "item"), SHARED);
    expect(fields.slice(0, 2).map((f) => f.name)).toEqual(["rank", "title"]);
    expect(fields.at(-1)!.name).toBe("holdSeconds");
    const f = byName(fields);
    expect(f.rank!.type).toMatchObject({ kind: "number", integer: true });
    expect(f.icon!.type).toMatchObject({ kind: "enum", options: expect.arrayContaining(["rocket", "chart"]) });
    expect(f.facts!.type).toMatchObject({ kind: "list" });
    expect(f.facts!.type.kind === "list" && f.facts!.type.fields.map((x) => [x.name, x.type.kind])).toEqual([
      ["label", "text"],
      ["value", "text"],
    ]);
  });

  it("gives an image object an asset picker for src and a numbers input for zoom", () => {
    const image = byName(fieldsOf(sceneSchema("listicle", "item"), SHARED)).image!;
    expect(image.required).toBe(false);
    expect(image.type.kind).toBe("object");
    const sub = byName(image.type.kind === "object" ? image.type.fields : []);
    expect(sub.src).toMatchObject({ required: true, type: { kind: "asset" } });
    expect(sub.treatment!.type).toMatchObject({ kind: "enum", options: ["natural", "duotone", "cutout"] });
    expect(sub.zoom!.type).toMatchObject({ kind: "numbers", min: 2, max: 2 });
  });

  it("makes fields whose description mentions line breaks multiline", () => {
    const f = byName(fieldsOf(sceneSchema("news", "headline"), SHARED));
    expect(f.title!.type).toMatchObject({ kind: "text", multiline: true });
    expect(f.kicker!.type).toMatchObject({ kind: "text", multiline: false, maxLength: 28 });
    expect(f.flag!.type).toEqual({ kind: "asset" });
  });

  it("covers booleans, string arrays and lists with asset columns (news stat)", () => {
    const f = byName(fieldsOf(sceneSchema("news", "stat"), SHARED));
    expect(f.countUp!.type).toEqual({ kind: "boolean" });
    expect(f.tags!.type).toMatchObject({ kind: "texts" });
    expect(f.people!.type.kind).toBe("list");
    // chart has a tuple of strings (labels): an object the form can draw, with that one field as JSON.
    const chart = f.chart!.type;
    expect(chart.kind).toBe("object");
    const sub = byName(chart.kind === "object" ? chart.fields : []);
    expect(sub.points!.type).toMatchObject({ kind: "numbers", min: 2, max: 40 });
    expect(sub.labels!.type).toEqual({ kind: "json" });
  });

  it("maps meta: colours, nested theme, and deeply nested objects fall back to JSON", () => {
    const meta = (formatJsonSchema("versus") as JsonSchema).properties!.meta!;
    const f = byName(fieldsOf(meta));
    expect(f.title).toMatchObject({ required: true, type: { kind: "text" } });
    expect(f.sides!.type.kind).toBe("object");
    const sides = f.sides!.type.kind === "object" ? byName(f.sides!.type.fields) : {};
    // sides.a still gets inputs; its colours are three levels down, so they are edited as JSON
    expect(sides.a!.type.kind).toBe("object");
    const a = sides.a!.type.kind === "object" ? byName(sides.a!.type.fields) : {};
    expect(a.font!.type).toMatchObject({ kind: "enum" });
    expect(a.colors!.type).toEqual({ kind: "json" });
    const news = byName(fieldsOf((formatJsonSchema("news") as JsonSchema).properties!.meta!));
    const theme = news.theme!.type.kind === "object" ? byName(news.theme!.type.fields) : {};
    expect(theme.accent!.type).toEqual({ kind: "color" });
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
