import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildTimeline, type VideoSpec } from "@studio/video-spec";
import { checkSize, getStyle, imageRefs, listAllStyleVersions, listStyles, migrateLegacyContent, styleJsonSchema, styleSize, validateSpec } from "./index";

const fixtures = new URL("./legacy/fixtures/", import.meta.url);
const legacyFiles = readdirSync(fixtures).filter((f) => f.endsWith(".json"));
const oldTimelines = JSON.parse(readFileSync(new URL("./legacy/old-timelines.json", import.meta.url), "utf8")) as Record<
  string,
  { total: number; scenes: [number, number, [number, number][]][] }
>;
const errors = <T extends { severity: string }>(issues: T[]) => issues.filter((i) => i.severity === "error");
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe("registry", () => {
  it("lists the four legacy styles, Pixel Machine and Paper", () => {
    expect(listStyles().map((f) => f.id).sort()).toEqual(["explainer3d", "listicle", "news", "paper", "pixel-machine", "versus"]);
    expect(validateSpec({ ...getStyle("news")!.example, format: { id: "nope", version: 1 } }).issues[0]?.code).toBe("style.unknown");
    expect(listAllStyleVersions()).toContainEqual({ id: "news", versions: [1] });
    expect(getStyle("news")?.version).toBe(1);
    expect(getStyle("news", 2)).toBeUndefined();
    expect(getStyle("nope")).toBeUndefined();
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
      it("example has no warnings either (news: its flag background is unlabelled on purpose)", () => {
        expect(validateSpec(f.example).issues.filter((i) => !(f.id === "news" && i.code === "image.label_missing"))).toEqual([]);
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
      it.skipIf(!f.legacy)("is a published legacy style that draws only 9:16, with default sound", () => {
        expect(f.legacy).toBe(true);
        expect(f.status).toBe("published");
        expect(f.sizes.map((x) => x.size)).toEqual(["9:16"]);
        expect(f.sound.narration?.voice.provider).toBe("kokoro");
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
  const news = getStyle("news")!;
  it("legacy styles refuse 16:9 and 1:1", () => {
    expect(styleSize(news, "9:16")).toBeDefined();
    expect(styleSize(news, "16:9")).toBeUndefined();
    const r = validateSpec(news.example, { size: "16:9" });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.code)).toContain("size.unsupported");
  });
  it("the spec's frame must match the video's size", () => {
    expect(validateSpec(news.example, { size: "9:16" }).issues.filter((i) => i.code.startsWith("size."))).toEqual([]);
    const wide = clone(news.example) as VideoSpec;
    wide.meta.width = 1920;
    wide.meta.height = 1080;
    expect(checkSize(news, wide, "9:16").map((i) => i.code)).toEqual(["size.mismatch"]);
  });
  it("explainer3d offers its card camera moves", () => {
    expect(getStyle("explainer3d")!.cameraMoves.map((m) => m.id)).toEqual(["orbit", "push", "tilt"]);
    const card = getStyle("explainer3d")!.blocks.find((b) => b.type === "card")!;
    expect(card.fields.find((x) => x.name === "move")?.type).toBe("one of: orbit, push, tilt");
    expect(card.cues).toEqual(["caption"]);
  });
});

describe("legacy migration", () => {
  it("covers every content file", () => expect(legacyFiles.length).toBeGreaterThanOrEqual(5));

  for (const file of legacyFiles) {
    it(`${file} migrates, validates and keeps its timing`, () => {
      const json = JSON.parse(readFileSync(new URL(file, fixtures), "utf8"));
      const spec = migrateLegacyContent(json, { imageMap: (p) => `asset:${p.replace(/[^A-Za-z0-9]+/g, "_")}` });
      expect(spec.format.id).toBe(json.format === "news" ? "news" : "versus");
      const r = validateSpec(spec);
      expect(errors(r.issues)).toEqual([]);
      expect(r.ok).toBe(true);
      // Same frames as the old shorts-remotion timeline.
      const t = buildTimeline(r.spec!);
      const old = oldTimelines[file]!;
      expect(t.totalFrames).toBe(old.total);
      t.scenes.forEach((s, i) => {
        const [from, duration, lines] = old.scenes[i]!;
        expect([s.startFrame, s.endFrame - s.startFrame]).toEqual([from, duration]);
        expect(s.lines.map((l) => [l.startFrame, l.endFrame])).toEqual(lines);
      });
      // Image paths became asset refs.
      expect(JSON.stringify(r.spec)).not.toMatch(/"[^"]*\.(jpg|png|svg)"/);
    });
  }

  it("maps images through imageMap and keeps credits", () => {
    const json = JSON.parse(readFileSync(new URL("pakistan-astronaut.json", fixtures), "utf8"));
    const spec = migrateLegacyContent(json, { ids: "sequential" });
    expect(imageRefs(spec)).toContain("pakistan-astronaut-flag-pakistan.svg");
    expect(spec.scenes[0]!.id).toBe("s1");
    expect(spec.scenes[0]!.lines[0]!.id).toBe("s1l1");
    expect((spec.meta as Record<string, unknown>).crf).toBeUndefined();
  });
});

describe("validateSpec reports useful issues", () => {
  const news = getStyle("news")!.example as VideoSpec;

  it("non-object and missing envelope", () => {
    const r = validateSpec({ hello: 1 });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.path?.[0])).toEqual(expect.arrayContaining(["specVersion", "format", "meta", "scenes"]));
  });

  it("unknown format", () => {
    const s = clone(news);
    s.format = { id: "podcast", version: 1 };
    expect(validateSpec(s).issues[0]).toMatchObject({ code: "style.unknown", path: ["format"] });
  });

  it("wrong and missing fields with paths and ids", () => {
    const s = clone(news) as unknown as { scenes: Record<string, unknown>[] };
    delete s.scenes[1]!.name; // profile without name
    s.scenes[3]!.valeu = "2nd"; // typo
    (s.scenes[2]!.lines as Record<string, unknown>[])[1]!.cue = "item9"; // not a timeline cue
    s.scenes[4]!.type = "gallery"; // unknown scene type
    const r = validateSpec(s);
    expect(r.ok).toBe(false);
    const byPath = Object.fromEntries(r.issues.map((i) => [i.path?.join("."), i]));
    expect(byPath["scenes.1.name"]).toMatchObject({ severity: "error", sceneId: "s2" });
    expect(byPath["scenes.3"]?.message).toContain('"valeu"');
    expect(byPath["scenes.2.lines.1.cue"]).toMatchObject({ sceneId: "s3", lineId: "s3l2" });
    expect(byPath["scenes.4.type"]?.message).toMatch(/scene type/);
  });

  it("format checks: subtitles, credits, closing last, length, cues", () => {
    const s = clone(news) as unknown as { scenes: Record<string, unknown>[] };
    const lines = s.scenes[0]!.lines as { id: string; text: string }[];
    lines[0]!.text = "This *first* line is *far* too long to fit two subtitle lines of thirty-two characters.";
    const closing = s.scenes.pop()!;
    s.scenes.splice(2, 0, closing);
    const r = validateSpec(s);
    const codes = r.issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["subtitle.too_long", "subtitle.highlights", "structure.closing_not_last", "structure.closing_missing"]));
    expect(r.ok).toBe(false);

    const short = clone(news) as unknown as { scenes: unknown[] };
    short.scenes = short.scenes.slice(-1);
    expect(validateSpec(short).issues.map((i) => i.code)).toContain("length.too_short");

    const cue = clone(news) as unknown as { scenes: { lines: { cue?: string }[] }[] };
    cue.scenes[4]!.lines[0]!.cue = "item4";
    expect(validateSpec(cue).issues.find((i) => i.code === "cue.no_such_item")?.path).toEqual(["scenes", 4, "lines", 0, "cue"]);
  });

  it("listicle ranks must count down", () => {
    const s = clone(getStyle("listicle")!.example) as unknown as { scenes: { rank?: number }[] };
    s.scenes[1]!.rank = 1;
    s.scenes[3]!.rank = 3;
    const r = validateSpec(s);
    expect(r.issues.filter((i) => i.code === "listicle.rank_order").map((i) => i.path)).toEqual([
      ["scenes", 1, "rank"],
      ["scenes", 3, "rank"],
    ]);
  });

  it("versus verdict must match the score", () => {
    const s = clone(getStyle("versus")!.example) as unknown as { scenes: { type: string; winner?: string }[] };
    s.scenes.filter((x) => x.type === "round").forEach((x) => (x.winner = "a"));
    expect(validateSpec(s).issues.map((i) => i.code)).toContain("versus.verdict_contradicts_score");
  });

  it("fillIds accepts lines without ids", () => {
    const s = clone(news) as unknown as { scenes: { id?: string; lines: unknown[] }[] };
    delete s.scenes[0]!.id;
    s.scenes[0]!.lines = ["Pakistan just sent its *first* astronaut into orbit."];
    expect(validateSpec(s).ok).toBe(false);
    const r = validateSpec(s, { fillIds: true });
    expect(r.ok).toBe(true);
    expect(r.spec!.scenes[0]!.lines[0]!.id).toMatch(/^ln_/);
  });

  it("audio durations feed the length check", () => {
    const lineDurationsMs = Object.fromEntries(news.scenes.flatMap((s) => s.lines.map((l) => [l.id, 9000])));
    expect(validateSpec(news, { lineDurationsMs }).issues.map((i) => i.code)).toContain("length.too_long");
  });
});
