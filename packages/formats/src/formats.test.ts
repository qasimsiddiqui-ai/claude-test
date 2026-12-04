import { describe, expect, it } from "vitest";
import { buildTimeline, type VideoSpec } from "@studio/video-spec";
import { checkSize, getStyle, listAllStyleVersions, listStyles, styleJsonSchema, styleSize, validateSpec } from "./index";

const errors = <T extends { severity: string }>(issues: T[]) => issues.filter((i) => i.severity === "error");
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe("registry", () => {
  it("lists Pixel Machine and Paper, both drafts until the owner publishes them", () => {
    expect(listStyles().map((f) => f.id).sort()).toEqual(["paper", "pixel-machine"]);
    expect(listStyles().map((f) => f.status)).toEqual(["draft", "draft"]);
    expect(validateSpec({ ...getStyle("paper")!.example, format: { id: "nope", version: 1 } }).issues[0]?.code).toBe("style.unknown");
    expect(listAllStyleVersions()).toContainEqual({ id: "paper", versions: [1] });
    expect(getStyle("paper")?.version).toBe(1);
    expect(getStyle("paper", 2)).toBeUndefined();
    expect(getStyle("nope")).toBeUndefined();
    // The four old formats are gone: a stored spec naming one is an unknown style, not a crash.
    for (const id of ["news", "versus", "listicle", "explainer3d"]) {
      expect(getStyle(id)).toBeUndefined();
      expect(validateSpec({ specVersion: 1, format: { id, version: 1 }, meta: { title: "Old" }, scenes: [{ id: "s1", type: "headline", lines: [{ id: "l1", text: "x" }] }] }).issues[0]?.code).toBe("style.unknown");
    }
  });
  for (const f of listStyles()) {
    describe(f.id, () => {
      it("example validates with no errors", () => {
        const r = validateSpec(f.example);
        expect(errors(r.issues)).toEqual([]);
        expect(r.ok).toBe(true);
        const t = buildTimeline(r.spec!);
        const s = t.totalFrames / t.fps;
        expect(s).toBeGreaterThanOrEqual(f.sizes[0]!.targetSeconds.min);
        expect(s).toBeLessThanOrEqual(f.sizes[0]!.targetSeconds.max);
      });
      it("example has no warnings either", () => {
        expect(validateSpec(f.example).issues).toEqual([]);
      });
      it("newSpec is schema-valid", () => {
        const r = validateSpec(f.newSpec("A new video about something"));
        expect(r.spec).toBeDefined();
        expect(errors(r.issues).filter((i) => !i.code.startsWith("length."))).toEqual([]);
      });
      it("has a guide that documents every scene type", () => {
        const types = new Set(f.example.scenes.map((s) => s.type));
        for (const t of types) expect(f.guide).toContain(`### ${t}`);
        expect(f.guide.length).toBeGreaterThan(3000);
      });
      it("draws every size, with default sound", () => {
        expect(f.sizes.map((x) => x.size)).toEqual(["9:16", "16:9", "1:1"]);
        expect(f.sound.musicTags.length).toBeGreaterThan(0);
      });
      it("lists a block for every scene type, with its fields", () => {
        const types = new Set(f.example.scenes.map((s) => s.type));
        for (const t of types) expect(f.blocks.map((b) => b.type)).toContain(t);
        for (const b of f.blocks) {
          expect(b.description, b.type).toBeTruthy();
          expect(b.fields.map((x) => x.name)).not.toContain("lines");
        }
      });
      it("exports a JSON schema", () => {
        const js = styleJsonSchema(f.id) as { type?: string; properties?: Record<string, unknown> };
        expect(js.type).toBe("object");
        expect(Object.keys(js.properties ?? {})).toEqual(["specVersion", "format", "meta", "scenes"]);
        expect(JSON.stringify(js)).toContain(`"const":"${f.id}"`);
      });
    });
  }
});

describe("sizes", () => {
  const paper = getStyle("paper")!;
  it("the spec's frame must match the video's size", () => {
    expect(styleSize(paper, "16:9")).toBeDefined();
    expect(styleSize(paper, "4:3" as never)).toBeUndefined();
    expect(validateSpec(paper.example, { size: "9:16" }).issues.filter((i) => i.code.startsWith("size."))).toEqual([]);
    const wide = clone(paper.example) as VideoSpec;
    wide.meta.width = 1920;
    wide.meta.height = 1080;
    expect(checkSize(paper, wide, "9:16").map((i) => i.code)).toEqual(["size.mismatch"]);
    expect(validateSpec(paper.example, { size: "16:9" }).issues.map((i) => i.code)).toContain("size.mismatch");
  });
  it("Paper offers its camera moves", () => {
    expect(paper.cameraMoves.map((m) => m.id)).toEqual(["drift", "push", "pull", "pan", "rack", "orbit", "hold"]);
  });
});

describe("validateSpec reports useful issues", () => {
  const paper = getStyle("paper")!.example as VideoSpec;

  it("non-object and missing envelope", () => {
    const r = validateSpec({ hello: 1 });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.path?.[0])).toEqual(expect.arrayContaining(["specVersion", "format", "meta", "scenes"]));
  });

  it("unknown style", () => {
    const s = clone(paper);
    s.format = { id: "podcast", version: 1 };
    expect(validateSpec(s).issues[0]).toMatchObject({ code: "style.unknown", path: ["format"] });
  });

  it("wrong and missing fields with paths and ids", () => {
    const s = clone(paper) as unknown as { scenes: Record<string, unknown>[] };
    delete s.scenes[0]!.value; // stat without its figure
    s.scenes[2]!.titel = "Typo"; // typo
    (s.scenes[1]!.lines as Record<string, unknown>[])[0]!.cue = "item1"; // Paper lines take no cue
    s.scenes[3]!.type = "gallery"; // unknown block
    const r = validateSpec(s);
    expect(r.ok).toBe(false);
    const byPath = Object.fromEntries(r.issues.map((i) => [i.path?.join("."), i]));
    expect(byPath["scenes.0.value"]).toMatchObject({ severity: "error", sceneId: "s1" });
    expect(byPath["scenes.2"]?.message).toContain('"titel"');
    expect(byPath["scenes.1.lines.0"]).toMatchObject({ sceneId: "s2", lineId: "s2l1" });
    expect(byPath["scenes.3.type"]?.message).toMatch(/scene type/);
  });

  it("style checks: subtitles, ending last, length", () => {
    const s = clone(paper) as unknown as { scenes: Record<string, unknown>[] };
    const lines = s.scenes[0]!.lines as { id: string; text: string; display?: string }[];
    lines[0]!.text = "In October, gold *fell* *seven* percent.";
    delete lines[0]!.display;
    const ending = s.scenes.pop()!;
    s.scenes.splice(2, 0, ending);
    const r = validateSpec(s);
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["subtitle.highlights", "paper.ending_last"]));
    expect(r.ok).toBe(false);

    const short = clone(paper) as unknown as { scenes: unknown[] };
    short.scenes = short.scenes.slice(-1);
    expect(validateSpec(short).issues.map((i) => i.code)).toContain("length.too_short");
  });

  it("fillIds accepts lines without ids", () => {
    const s = clone(paper) as unknown as { scenes: { id?: string; lines: unknown[] }[] };
    s.scenes[2]!.lines = ["So why did central banks keep buying?"];
    expect(validateSpec(s).ok).toBe(false);
    const r = validateSpec(s, { fillIds: true });
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(r.spec!.scenes[2]!.lines[0]!.id).toMatch(/^ln_/);
  });

  it("audio durations feed the length check", () => {
    const lineDurationsMs = Object.fromEntries(paper.scenes.flatMap((s) => s.lines.map((l) => [l.id, 9000])));
    expect(validateSpec(paper, { lineDurationsMs }).issues.map((i) => i.code)).toContain("length.too_long");
  });
});
