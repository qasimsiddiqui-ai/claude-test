import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getStyle, pixelMachineStyle as pm, validateSpec } from "@studio/formats";
import { buildTimeline } from "@studio/video-spec";
import { ASSET_PREVIEWS, SUPPORTED_FORMATS } from "../remotion/supported";
import { chiptune, encodeWav, SAMPLE_RATE, soundtrackFor } from "./index";

const spec = validateSpec(pm.pixelMachineExample).spec!;

describe("sound at render", () => {
  it("generates the soundtrack of a narration-free style from its recipe, as long as the video", () => {
    const wav = soundtrackFor(spec)!;
    const t = buildTimeline(spec);
    expect(new TextDecoder().decode(wav.slice(0, 4))).toBe("RIFF");
    expect((wav.byteLength - 44) / 4).toBe(Math.round((t.totalFrames / t.fps) * SAMPLE_RATE));
  });

  it("is deterministic and lands effects on their cue frames", () => {
    const s = pm.buildSchedule(spec as pm.PixelMachineSpec, buildTimeline(spec));
    const a = chiptune(pm.PIXEL_MACHINE_RECIPE, s);
    const b = chiptune(pm.PIXEL_MACHINE_RECIPE, s);
    expect(Buffer.from(encodeWav(a)).equals(Buffer.from(encodeWav(b)))).toBe(true);
    // Louder just after a slam than just before it (the bed is quieter than the stamp).
    const slam = s.sfx.find((x) => x.kind === "slam")!;
    const at = Math.round((slam.frame / s.fps) * SAMPLE_RATE);
    const rms = (from: number) => Math.sqrt(a.left.slice(from, from + 2205).reduce((m, v) => m + v * v, 0) / 2205);
    expect(rms(at)).toBeGreaterThan(rms(at - 2205));
  });

  it("narrated styles get no generated soundtrack", () => {
    expect(soundtrackFor(getStyle("news")!.example)).toBeNull();
  });
});

describe("pixel-machine in the renderer", () => {
  it("is drawn by id and version, and previews parts-kit objects", () => {
    expect(SUPPORTED_FORMATS).toContainEqual({ id: "pixel-machine", versions: [1] });
    expect(ASSET_PREVIEWS).toContainEqual({ id: "pixel-machine", versions: [1], kinds: ["parts"] });
  });

  it("the fixture object is the registry's example object (scripts/write-fixture-objects.ts)", () => {
    const fixture = JSON.parse(readFileSync(new URL("../../fixtures/pixel-padlock.json", import.meta.url), "utf8"));
    expect(fixture).toEqual(getStyle("pixel-machine")!.assets![0]!.example.value);
    expect(pm.validatePartsObject(fixture).ok).toBe(true);
  });
});
