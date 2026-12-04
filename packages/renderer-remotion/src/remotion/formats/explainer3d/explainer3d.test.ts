import { describe, expect, it } from "vitest";
import { listAllStyleVersions } from "@studio/formats";
import { SUPPORTED_FORMATS } from "../../supported";
import type { TimedLine } from "../../shared/timeline";
import { barText, globeBeats, layerBeat } from "./beats";
import { isLand } from "./landmask";

const line = (start: number, end: number, cue?: string): TimedLine => ({ id: `l${start}`, text: "x", start, end, cue, words: [] });

describe("supported formats", () => {
  it("the compositions draw every version of every registered format, explainer3d included", () => {
    const drawn = new Set(SUPPORTED_FORMATS.flatMap((f) => f.versions.map((v) => `${f.id}@${v}`)));
    for (const f of listAllStyleVersions()) for (const v of f.versions) expect(drawn).toContain(`${f.id}@${v}`);
    expect(drawn).toContain("explainer3d@1");
  });
});

describe("explainer3d land mask", () => {
  it.each([
    ["Wenchang", 19.61, 110.95],
    ["Paris", 48.86, 2.35],
    ["Chicago", 41.88, -87.63],
    ["Nairobi", -1.29, 36.82],
    ["Brasilia", -15.79, -47.88],
    ["Alice Springs", -23.7, 133.88],
  ])("%s is land", (_, lat, lon) => expect(isLand(lat, lon)).toBe(true));

  it.each([
    ["mid Pacific", 0, -150],
    ["mid Atlantic", 30, -40],
    ["Indian Ocean", -20, 80],
    ["Tasman Sea", -40, 160],
  ])("%s is sea", (_, lat, lon) => expect(isLand(lat, lon)).toBe(false));
});

describe("explainer3d beats", () => {
  const four = [line(0, 80), line(90, 170), line(180, 260), line(270, 350)];

  it("layers: an intro line, then one layer per line from the top", () => {
    expect([0, 1, 2].map((k) => layerBeat(four, 3, k))).toEqual([93, 183, 273]);
  });

  it("layers: cues pick the line, in any order", () => {
    const cued = [line(0, 80), line(90, 170, "item3"), line(180, 260, "item1"), line(270, 350, "item2")];
    expect([0, 1, 2].map((k) => layerBeat(cued, 3, k))).toEqual([183, 273, 93]);
  });

  it("layers: with fewer lines than layers the rest share the last line, in order", () => {
    const two = [line(0, 80), line(90, 170)];
    const beats = [0, 1, 2, 3].map((k) => layerBeat(two, 4, k));
    expect(beats.slice(0, 2)).toEqual([3, 93]);
    expect(beats[2]).toBeGreaterThan(90);
    expect(beats[3]).toBeGreaterThan(beats[2]!);
    expect(beats[3]).toBeLessThan(170);
  });

  it("globe: pin on line 1, orbit on line 2, caption on the last line; cues override", () => {
    const three = [line(0, 80), line(90, 170), line(180, 260)];
    expect(globeBeats(three, true, true)).toEqual({ place: 8, orbit: 90, caption: 180 });
    expect(globeBeats([line(0, 80), line(90, 170, "caption"), line(180, 260, "orbit")], true, true)).toEqual({ place: 8, orbit: 180, caption: 90 });
    expect(globeBeats(three, false, true).place).toBe(Infinity);
    expect(globeBeats(three, false, true).orbit).toBe(4);
  });

  it("bars: the display text wins, else the number with at most one decimal", () => {
    expect(barText({ value: 100, display: "~100" })).toBe("~100");
    expect(barText({ value: 450 })).toBe("450");
    expect(barText({ value: 129.74 })).toBe("129.7");
    expect(barText({ value: 1250000 })).toBe("1,250,000");
  });
});
