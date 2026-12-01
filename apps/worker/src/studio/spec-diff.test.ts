import { describe, expect, it } from "vitest";
import { checkConflict, describeChange, diffSpecs, sameJson } from "./spec-diff";

const spec = () => ({
  meta: { title: "Top 3", theme: { accent: "#ffcc33" } },
  scenes: [
    { id: "s1", type: "hook", title: "Three", lines: [{ id: "l1", text: "Hello" }] },
    { id: "s2", type: "item", rank: 1, title: "One", lines: [{ id: "l2", text: "First" }, { id: "l3", text: "Second" }] },
  ],
});

describe("sameJson", () => {
  it("compares like JSON: key order and undefined fields do not matter", () => {
    expect(sameJson({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(sameJson({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(sameJson({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(sameJson({ a: null }, { a: undefined })).toBe(false);
    expect(sameJson(1, "1")).toBe(false);
  });
});

describe("diffSpecs", () => {
  it("lists changed leaves with their paths", () => {
    const after = spec();
    after.scenes[1]!.lines[0]!.text = "Changed";
    after.meta.theme.accent = "#ff0000";
    expect(diffSpecs(spec(), after)).toEqual([
      { path: "meta.theme.accent", kind: "changed", before: "#ffcc33", after: "#ff0000" },
      { path: "scenes[1].lines[0].text", kind: "changed", before: "First", after: "Changed" },
    ]);
  });

  it("reports added and removed fields", () => {
    const after = spec() as ReturnType<typeof spec> & { meta: { topicTag?: string } };
    after.meta.topicTag = "Space";
    delete (after.scenes[0] as { title?: string }).title;
    expect(diffSpecs(spec(), after)).toEqual([
      { path: "meta.topicTag", kind: "added", after: "Space" },
      { path: "scenes[0].title", kind: "removed", before: "Three" },
    ]);
  });

  it("matches scenes and lines by id, so an inserted line is one change", () => {
    const after = spec();
    after.scenes[1]!.lines.splice(1, 0, { id: "new", text: "Inserted" });
    after.scenes[1]!.lines[2]!.text = "Second, edited";
    expect(diffSpecs(spec(), after)).toEqual([
      { path: "scenes[1].lines[1]", kind: "added", after: { id: "new", text: "Inserted" } },
      { path: "scenes[1].lines[2].text", kind: "changed", before: "Second", after: "Second, edited" },
    ]);
  });

  it("reports a removed scene and a reorder", () => {
    const removed = spec();
    removed.scenes.splice(0, 1);
    expect(diffSpecs(spec(), removed)).toEqual([{ path: "scenes[0]", kind: "removed", before: spec().scenes[0] }]);

    const swapped = spec();
    swapped.scenes.reverse();
    expect(diffSpecs(spec(), swapped)).toEqual([{ path: "scenes", kind: "reordered" }]);
  });

  it("falls back to index-wise comparison for arrays without ids", () => {
    expect(diffSpecs({ zoom: [1, 1.08] }, { zoom: [1, 1.2, 3] })).toEqual([
      { path: "zoom[1]", kind: "changed", before: 1.08, after: 1.2 },
      { path: "zoom[2]", kind: "added", after: 3 },
    ]);
  });

  it("returns nothing for equal specs", () => {
    expect(diffSpecs(spec(), spec())).toEqual([]);
  });
});

describe("describeChange", () => {
  it("reads well in a terminal", () => {
    expect(describeChange({ path: "scenes[1].title", kind: "changed", before: "One", after: "Uno" })).toBe('scenes[1].title: "One" → "Uno"');
    expect(describeChange({ path: "scenes[2]", kind: "added", after: { id: "s9" } })).toBe("scenes[2]: added");
    expect(describeChange({ path: "meta.topicTag", kind: "removed", before: "x" })).toBe("meta.topicTag: removed");
    expect(describeChange({ path: "scenes", kind: "reordered" })).toBe("scenes: reordered");
    expect(describeChange({ path: "a", kind: "changed", before: "x".repeat(100), after: 2 })).toMatch(/^a: "x{30,}…" → 2$/);
  });
});

describe("checkConflict", () => {
  it("is clean when the app still has what was pulled", () => {
    const local = spec();
    local.scenes[0]!.title = "Mine";
    expect(checkConflict({ base: spec(), app: spec(), local })).toEqual({ status: "clean" });
  });

  it("notices that the app already has the local version", () => {
    const local = spec();
    local.scenes[0]!.title = "Same";
    expect(checkConflict({ base: spec(), app: structuredClone(local), local })).toEqual({ status: "same" });
  });

  it("reports what changed in the app and which fields both sides changed", () => {
    const local = spec();
    local.scenes[0]!.title = "Mine";
    local.scenes[1]!.title = "Also mine";
    const app = spec();
    app.scenes[0]!.title = "Theirs";
    app.meta.title = "Renamed";
    const r = checkConflict({ base: spec(), app, local });
    expect(r.status).toBe("conflict");
    if (r.status !== "conflict") return;
    expect(r.appChanges.map((c) => c.path)).toEqual(["meta.title", "scenes[0].title"]);
    expect(r.overlap).toEqual(["scenes[0].title"]);
  });
});
