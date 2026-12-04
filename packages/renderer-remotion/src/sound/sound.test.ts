import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getStyle, paperStyle, pixelMachineStyle as pm, validateSpec } from "@studio/styles";
import { buildTimeline } from "@studio/video-spec";
import { ASSET_PREVIEWS, SUPPORTED_STYLES } from "../remotion/supported";
import { ambientBed, chiptune, duckUnder, encodeWav, fitMusic, integratedLufs, mixNarration, mixPaper, mixSoundtrack, narratedSoundtrack, placeAt, SAMPLE_RATE, soundtrackFor, type Stereo } from "./index";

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

  it("narrated styles get no generated soundtrack (Paper mixes its own under the voice)", () => {
    expect(soundtrackFor(getStyle("paper")!.example)).toBeNull();
  });
});

describe("pixel-machine in the renderer", () => {
  it("is drawn by id and version, and previews parts-kit objects, models and SVGs", () => {
    expect(SUPPORTED_STYLES).toContainEqual({ id: "pixel-machine", versions: [1] });
    expect(ASSET_PREVIEWS).toContainEqual({ id: "pixel-machine", versions: [1], kinds: ["parts", "model", "svg"] });
  });

  it("the fixture object is the registry's example object (scripts/write-fixture-objects.ts)", () => {
    const fixture = JSON.parse(readFileSync(new URL("../../fixtures/pixel-padlock.json", import.meta.url), "utf8"));
    expect(fixture).toEqual(getStyle("pixel-machine")!.assets![0]!.example!.value);
    expect(pm.validatePartsObject(fixture).ok).toBe(true);
  });
});

const SR = SAMPLE_RATE;
/** A stereo sine of `seconds` at `amp`, or a sine that only sounds between from and to. */
const sine = (seconds: number, amp: number, hz = 997, from = 0, to = Infinity): Stereo => {
  const n = Math.round(seconds * SR);
  const left = new Float32Array(n);
  for (let i = 0; i < n; i++) left[i] = i / SR >= from && i / SR < to ? amp * Math.sin((2 * Math.PI * hz * i) / SR) : 0;
  return { left, right: left.slice(), sampleRate: SR };
};
const rms = (s: Stereo, a: number, b: number) => {
  let m = 0;
  for (let i = Math.round(a * SR); i < Math.round(b * SR); i++) m += s.left[i]! * s.left[i]!;
  return Math.sqrt(m / (Math.round(b * SR) - Math.round(a * SR)));
};

describe("mixing", () => {
  it("measures loudness as EBU R128 does: a 1 kHz stereo sine at -23 dBFS is -23 LUFS (EBU Tech 3341, case 1)", () => {
    expect(integratedLufs(sine(3, Math.pow(10, -23 / 20), 1000))).toBeCloseTo(-23, 1);
    expect(integratedLufs(sine(3, Math.pow(10, -33 / 20), 1000))).toBeCloseTo(-33, 1);
    expect(integratedLufs(sine(3, 0))).toBe(-Infinity);
  });

  it("trims a long track with fades, and loops a short one on whole bars with crossfaded seams", () => {
    const long = fitMusic(sine(10, 0.5, 220), 4 * SR);
    expect(long.left.length).toBe(4 * SR);
    expect(Math.abs(long.left[0]!)).toBe(0);
    expect(Math.abs(long.left[long.left.length - 1]!)).toBeLessThan(1e-4);
    expect(rms(long, 1, 2)).toBeCloseTo(0.5 / Math.SQRT2, 2);
    // 2.3 s at 120 BPM: one whole bar (2 s) loops, so the beat stays on the grid.
    const short = sine(2.3, 0.5, 220);
    const looped = fitMusic(short, 7 * SR, { tempo: 120 });
    expect(rms(looped, 2.2, 3.8)).toBeGreaterThan(0.3); // no gap at the seam
    expect(looped.left[Math.round(2.5 * SR)]).toBeCloseTo(short.left[Math.round(0.5 * SR)]!, 3); // second copy starts at 2.0 s
  });

  it("places an effect on every cue and wraps its tail to the start (the loop)", () => {
    const fx = sine(0.5, 0.5, 440);
    const out = placeAt(fx, [30, 141], 30, 5 * SR);
    expect(rms(out, 1.05, 1.4)).toBeGreaterThan(0.3);
    expect(rms(out, 4.75, 4.95)).toBeGreaterThan(0.3);
    expect(rms(out, 0, 0.18)).toBeGreaterThan(0.3); // the tail of the cue at 4.7 s
    expect(rms(out, 2, 4)).toBe(0);
  });

  it("ducks music under a voice and mixes narration at -16 LUFS (the hook for narrated styles)", () => {
    const music = sine(6, 0.3, 220);
    const voice = sine(6, 0.5, 600, 2, 4);
    const ducked = duckUnder(music, voice, { depthDb: -12 });
    expect(rms(ducked, 2.6, 3.6) / rms(ducked, 0.2, 1.8)).toBeCloseTo(Math.pow(10, -12 / 20), 1);
    expect(rms(ducked, 5.6, 5.95)).toBeCloseTo(rms(music, 5.6, 5.95), 2);
    const mixed = mixNarration(voice, music);
    expect(mixed.ducked).toBe(true);
    expect(integratedLufs(mixed.track)).toBeCloseTo(-16, 0);
  });
});

describe("the mixing order of a narration-free style", { timeout: 60_000 }, () => {
  const s = pm.buildSchedule(spec as pm.PixelMachineSpec, buildTimeline(spec));
  const seconds = s.total / s.fps;

  it("nothing chosen: the style's recipe makes the music and every effect, at -14 LUFS", () => {
    const m = mixSoundtrack(spec)!;
    expect(m.used.music).toEqual({ source: "style" });
    expect(m.used.effects.every((e) => e.source === "generated")).toBe(true);
    expect(m.used.effects.find((e) => e.cue === "card")!.count).toBe(s.sfx.filter((x) => x.kind === "card").length);
    expect(m.used.loudnessLufs).toBe(-14);
    expect(integratedLufs(m.track)).toBeCloseTo(-14, 0);
  });

  it("a chosen file replaces the generated music; a chosen recipe is generated instead of the style's", () => {
    const track = sine(5, 0.4, 330);
    const withFile = mixSoundtrack(spec, {}, { music: { source: "file", audio: track, tempo: 120, assetId: "ast_track", name: "Arcade loop", library: "library:snd_1" }, effects: [] })!;
    expect(withFile.used.music).toEqual({ source: "file", assetId: "ast_track", name: "Arcade loop", library: "library:snd_1" });
    expect(withFile.track.left.length).toBe(Math.round(seconds * SR));
    expect(integratedLufs(withFile.track)).toBeCloseTo(-14, 0);
    // The 330 Hz track is in the mix where the generated bed would be: compare with the style's mix.
    const styleMix = mixSoundtrack(spec)!;
    const corr = (a: Stereo, b: Stereo) => {
      let ab = 0, aa = 0, bb = 0;
      for (let i = SR; i < 3 * SR; i++) { ab += a.left[i]! * b.left[i]!; aa += a.left[i]! ** 2; bb += b.left[i]! ** 2; }
      return ab / Math.sqrt(aa * bb);
    };
    expect(corr(withFile.track, fitMusic(track, withFile.track.left.length, { tempo: 120 }))).toBeGreaterThan(0.5);
    expect(corr(styleMix.track, fitMusic(track, styleMix.track.left.length, { tempo: 120 }))).toBeLessThan(0.1);

    const recipe = JSON.parse(JSON.stringify(getStyle("pixel-machine")!.soundRecipe));
    recipe.tempo.bpm = 90;
    const withRecipe = mixSoundtrack(spec, {}, { music: { source: "recipe", recipe, assetId: "ast_recipe" }, effects: [] })!;
    expect(withRecipe.used.music).toMatchObject({ source: "recipe", assetId: "ast_recipe" });
    expect(Buffer.from(encodeWav(withRecipe.track)).equals(Buffer.from(encodeWav(styleMix.track)))).toBe(false);
  });

  it("a chosen effect file plays at every cue of its name; the other cues stay generated", () => {
    const boom = sine(0.2, 0.8, 90);
    const m = mixSoundtrack(spec, {}, { music: null, effects: [{ cue: "card", audio: boom, assetId: "ast_boom", name: "Boom" }, { cue: "no-such-cue", audio: boom, assetId: "ast_x" }] })!;
    expect(m.used.music).toEqual({ source: "style" });
    expect(m.used.effects.find((e) => e.cue === "card")).toEqual({ cue: "card", source: "file", assetId: "ast_boom", name: "Boom", count: s.sfx.filter((x) => x.kind === "card").length });
    expect(m.used.effects.filter((e) => e.source === "file")).toHaveLength(1);
  });
});

describe("Paper: narration with a generated bed", () => {
  const paper = validateSpec(paperStyle.paperExample("9:16")).spec!;
  const t = buildTimeline(paper);
  const n = Math.ceil((t.totalFrames / t.fps) * SAMPLE_RATE);
  // A "voice": a tone while each line is spoken, silence between lines.
  const voice: Stereo = { left: new Float32Array(n), right: new Float32Array(n), sampleRate: SAMPLE_RATE };
  for (const s of t.scenes)
    for (const l of s.lines)
      for (let i = Math.round((l.startFrame / t.fps) * SAMPLE_RATE); i < Math.min(n, Math.round((l.endFrame / t.fps) * SAMPLE_RATE)); i++) voice.left[i] = voice.right[i] = 0.2 * Math.sin((2 * Math.PI * 180 * i) / SAMPLE_RATE);

  it("is drawn and voiced by the renderer, with previews of data, SVGs and images", () => {
    expect(SUPPORTED_STYLES).toContainEqual({ id: "paper", versions: [1] });
    expect(ASSET_PREVIEWS).toContainEqual({ id: "paper", versions: [1], kinds: ["data", "svg", "image"] });
    expect(narratedSoundtrack(paper)).toBe(true);
    expect(narratedSoundtrack(spec)).toBe(false);
  });

  it("mixes the voice at -16 LUFS over the ducked bed, with every effect cue", () => {
    const m = mixPaper(paper, {}, voice, null);
    expect(m.track.left.length).toBe(n);
    expect(integratedLufs(m.track)).toBeCloseTo(-16, 0);
    expect(m.used).toMatchObject({ music: { source: "style" }, loudnessLufs: -16, ducked: true });
    expect(m.used.effects.map((e) => e.cue).sort()).toEqual(["shimmer", "thump", "tick", "whoosh"]);
    // Under the voice the bed sits far below it.
    const bed = mixPaper(paper, {}, null, null).track;
    expect(integratedLufs(bed)).toBeLessThan(-30);
    const again = mixPaper(paper, {}, voice, null);
    expect(Buffer.from(encodeWav(again.track)).equals(Buffer.from(encodeWav(m.track)))).toBe(true);
  }, 60_000);

  it("a chosen music file replaces the bed; a chosen effect file its cue", () => {
    const track = sine(8, 0.3, 220);
    const boom = sine(0.2, 0.8, 90);
    const m = mixPaper(paper, {}, voice, { music: { source: "file", audio: track, tempo: 92, assetId: "ast_music" }, effects: [{ cue: "thump", audio: boom, assetId: "ast_boom" }] });
    expect(m.used.music).toMatchObject({ source: "file", assetId: "ast_music" });
    expect(m.used.effects.find((e) => e.cue === "thump")).toMatchObject({ source: "file", assetId: "ast_boom" });
    expect(m.used.effects.find((e) => e.cue === "tick")?.source).toBe("generated");
    expect(integratedLufs(m.track)).toBeCloseTo(-16, 0);
  }, 60_000);

  it("the bed swells at act changes", () => {
    const r = paperStyle.ambientFromRecipe(paperStyle.PAPER_SOUND_RECIPE);
    const s = 6 * SAMPLE_RATE;
    const flat = ambientBed(r, { samples: s * 2, sampleRate: SAMPLE_RATE });
    const swell = ambientBed(r, { samples: s * 2, sampleRate: SAMPLE_RATE, swells: [6] });
    const rms = (x: Stereo) => Math.sqrt(x.left.slice(s - 4410, s + 4410).reduce((a, v) => a + v * v, 0) / 8820);
    expect(rms(swell)).toBeGreaterThan(rms(flat) * 1.5);
  });
});

describe("render size cap", () => {
  it("leaves short videos alone and keeps a 12-minute render under the upload limit", async () => {
    const { encodingCap, RENDER_MAX_BYTES } = await import("../limits");
    // A 42 s video may use far more than CRF 18 gives (the pilots ran 2-6 Mbit/s).
    expect(parseInt(encodingCap(42).encodingMaxRate, 10)).toBeGreaterThan(15_000);
    // 720 s (Paper's longest 16:9): video and audio together stay under the cap.
    const cap = encodingCap(720);
    const kbps = parseInt(cap.encodingMaxRate, 10);
    expect(((kbps + 320) * 1000 * 720) / 8).toBeLessThan(RENDER_MAX_BYTES);
    expect(cap.encodingBufferSize).toBe(`${kbps * 2}k`);
  });
});
