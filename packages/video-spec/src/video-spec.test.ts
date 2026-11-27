import { describe, expect, it } from "vitest";
import {
  assetRefs,
  breakSubtitle,
  buildTimeline,
  checkSubtitles,
  ensureIds,
  EnvelopeSchema,
  estimateDurationSeconds,
  hashJson,
  lineInputHash,
  newId,
  plainText,
  representativeFrames,
  resolveAsset,
  scriptLines,
  spokenWords,
  stableStringify,
  type VideoSpec,
} from "./index";

const spec = (scenes: { lines: string[]; holdSeconds?: number; type?: string }[], meta: Record<string, unknown> = {}): VideoSpec =>
  EnvelopeSchema.parse({
    specVersion: 1,
    format: { id: "test", version: 1 },
    meta: { title: "T", ...meta },
    scenes: scenes.map((s, i) => ({
      id: `s${i}`,
      type: s.type ?? "x",
      holdSeconds: s.holdSeconds,
      lines: s.lines.map((text, j) => ({ id: `s${i}l${j}`, text })),
    })),
  });

describe("text", () => {
  it("counts spoken words, years as two", () => {
    expect(spokenWords("Rockstar, 2018. CD Projekt Red, 2015.")).toBe(8);
    expect(spokenWords("the *first*\u00a0foreign")).toBe(3);
  });
  it("plainText strips markup and NBSP", () => {
    expect(plainText("At *$1.76\u00a0trillion*.\nYes")).toBe("At $1.76 trillion. Yes");
  });
  it("breaks at plain spaces only, balanced, keeping markup", () => {
    const { lines, ok } = breakSubtitle("Shares began trading on the *Nasdaq* on 19\u00a0November.");
    expect(ok).toBe(true);
    expect(lines).toHaveLength(2);
    expect(lines.join(" ")).toContain("19\u00a0November.");
    expect(breakSubtitle("short one").lines).toEqual(["short one"]);
    expect(breakSubtitle("a\u00a0b\u00a0c\u00a0d\u00a0e\u00a0f\u00a0g\u00a0h\u00a0i\u00a0j\u00a0k\u00a0l\u00a0m\u00a0n\u00a0o\u00a0p\u00a0q").ok).toBe(false);
  });
});

describe("buildTimeline", () => {
  const s = spec(
    [{ lines: ["Pakistan just sent its *first* astronaut into orbit."] }, { lines: ["one two three", "Rockstar, 2018. CD Projekt Red, 2015."] }],
    { fps: 30 },
  );
  it("reading pace, lead-in, pauses, holds (same as shorts-remotion)", () => {
    const t = buildTimeline(s);
    // 8 words / 2.8 = 2.857 s -> 86 frames; pause 5; hold 0.15 s -> 5 (rounded 4.5 -> 5)
    expect(t.scenes[0]).toMatchObject({ startFrame: 0, endFrame: 96 });
    expect(t.scenes[0]!.lines[0]).toMatchObject({ startFrame: 0, endFrame: 86, fromAudio: false });
    // scene 2: lead-in 6, "one two three" -> min 1.2 s = 36 frames
    expect(t.scenes[1]!.lines[0]).toMatchObject({ startFrame: 102, endFrame: 138 });
    // 8 spoken words -> 86 frames, after a 5 frame pause
    expect(t.scenes[1]!.lines[1]).toMatchObject({ startFrame: 143, endFrame: 229 });
    // last scene: pause 5 + end hold 1.5 s = 45
    expect(t.totalFrames).toBe(229 + 5 + 45);
    expect(estimateDurationSeconds(s)).toBeCloseTo(279 / 30);
  });
  it("uses audio clip lengths when given", () => {
    const t = buildTimeline(s, { lineDurationsMs: { s1l0: 2000 } });
    expect(t.scenes[1]!.lines[0]).toMatchObject({ startFrame: 102, endFrame: 162, fromAudio: true });
    expect(t.scenes[1]!.lines[1]!.startFrame).toBe(167);
  });
  it("honours holdSeconds and fills timing defaults", () => {
    const t = buildTimeline(spec([{ lines: ["a b c d e"], holdSeconds: 1 }, { lines: ["a b c d e"], holdSeconds: 0 }]));
    expect(t.scenes[0]!.endFrame).toBe(54 + 5 + 30);
    expect(t.totalFrames).toBe(t.scenes[1]!.lines[0]!.endFrame + 5);
    expect(representativeFrames(t)).toEqual([27, t.scenes[1]!.lines[0]!.startFrame + 27]);
  });
});

describe("checkSubtitles", () => {
  const codes = (text: string) => checkSubtitles(spec([{ lines: [text] }])).map((i) => `${i.severity}:${i.code}`);
  it("passes a good line", () => {
    expect(codes("He's the *first* foreign astronaut to board Tiangong.")).toEqual([]);
  });
  it("flags too long, emoji, two highlights, word count", () => {
    expect(codes("This line is far too long to ever fit on two subtitle lines of thirty two characters each, really.")).toContain("error:subtitle.too_long");
    expect(codes("Rockets are great fun to watch \u{1F680}")).toContain("error:subtitle.emoji");
    expect(codes("The *first* and the *second* highlight.")).toContain("error:subtitle.highlights");
    expect(codes("Two words.")).toEqual(["warning:subtitle.word_count"]);
    expect(codes("an *odd star count here, five")).toContain("error:subtitle.markup");
  });
  it("forced breaks are checked as drawn", () => {
    expect(codes("China's CGTN says his\nhalal menu tops *100* dishes,")).toEqual([]);
    expect(codes("one\ntwo\nthree four five")).toContain("error:subtitle.too_long");
  });
  it("warns when the break splits a number from its unit or a name", () => {
    const warn = (t: string) => checkSubtitles(spec([{ lines: [t] }])).filter((i) => i.code === "subtitle.split_name");
    expect(warn("The crew commander is Tang Hongbo, a veteran flyer.")).toHaveLength(1);
    expect(warn("The company was valued at 1.76 trillion dollars that day.")).toHaveLength(1);
    expect(warn("Chief executive Dario Amodei rang the bell today.")[0]?.path).toEqual(["scenes", 0, "lines", 0, "text"]);
    // Joined with a non-breaking space: no warning, the break moves.
    expect(warn("The crew commander is Tang\u00a0Hongbo, a veteran flyer.")).toHaveLength(0);
    expect(warn("We met the pilot called Muhammad Zeeshan Ali today.")).toHaveLength(0);
  });
});

describe("ids, hashing, assets, script", () => {
  it("newId is short, prefixed, random", () => {
    const a = newId("ln");
    expect(a).toMatch(/^ln_[0-9a-z]{10}$/);
    expect(new Set(Array.from({ length: 200 }, () => newId())).size).toBe(200);
  });
  it("ensureIds fills missing and duplicate ids and keeps existing ones", () => {
    const out = ensureIds({ scenes: [{ type: "a", lines: ["x", { text: "y", id: "keep" }] }, { id: "dup", type: "b", lines: [{ id: "keep", text: "z" }] }] }) as {
      scenes: { id: string; lines: { id: string; text: string }[] }[];
    };
    expect(out.scenes[0]!.id).toMatch(/^sc_/);
    expect(out.scenes[0]!.lines[0]).toMatchObject({ text: "x" });
    expect(out.scenes[0]!.lines[1]!.id).toBe("keep");
    expect(out.scenes[1]!.id).toBe("dup");
    expect(out.scenes[1]!.lines[0]!.id).not.toBe("keep");
  });
  it("hashJson is stable under key order", async () => {
    expect(stableStringify({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: undefined } })).toBe('{"a":{"d":[1,{"x":1,"y":2}]},"b":1}');
    expect(await hashJson({ a: 1, b: 2 })).toBe(await hashJson({ b: 2, a: 1 }));
    expect(await hashJson({ a: 1 })).toMatch(/^[0-9a-f]{64}$/);
  });
  it("lineInputHash ignores markup but not words or voice", async () => {
    const v = { provider: "kokoro", voiceId: "af" };
    const h = await lineInputHash("the *first* one", v);
    expect(await lineInputHash("the first one", v)).toBe(h);
    expect(await lineInputHash("the first two", v)).not.toBe(h);
    expect(await lineInputHash("the first one", { ...v, voiceId: "bm" })).not.toBe(h);
  });
  it("assetRefs scans deeply", () => {
    expect(assetRefs({ a: "asset:one", b: [{ src: "asset:two" }, "asset:one", "assets:no", "asset:"], c: { d: { e: "asset:three" } } })).toEqual(["one", "two", "three"]);
    expect(resolveAsset("asset:one", { one: "http://x/1.jpg" })).toBe("http://x/1.jpg");
    expect(resolveAsset("asset:missing", {})).toBeUndefined();
  });
  it("scriptLines", () => {
    expect(scriptLines(spec([{ lines: ["a *b*\u00a0c"] }]))).toEqual([{ sceneId: "s0", lineId: "s0l0", text: "a *b*\u00a0c", plain: "a b c" }]);
  });
});
