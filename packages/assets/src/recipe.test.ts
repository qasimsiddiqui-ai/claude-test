import { describe, expect, it } from "vitest";
import { checkAssetFile } from "./kinds";
import { CHIPTUNE_EXAMPLE, checkSoundRecipe, chordNotes, soundRecipeJsonSchema } from "./recipe";

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe("sound recipe", () => {
  it("the chiptune example passes and fills defaults", () => {
    const r = checkSoundRecipe(CHIPTUNE_EXAMPLE);
    expect(r.ok, JSON.stringify(r.issues)).toBe(true);
    expect(r.issues).toEqual([]);
    expect(r.recipe!.beatsPerBar).toBe(4);
    expect(r.recipe!.effects.find((e) => e.cue === "slam")!.sound).toMatch(/fanfare/);
  });

  it("is small enough for any style: tempo, key, one section and one instrument", () => {
    const r = checkSoundRecipe({ recipe: 1, generator: "pads", kind: "music", tempo: { bpm: 72 }, key: { root: "D", mode: "dorian" }, progression: ["Dm7", "G7"], sections: [{ id: "calm", bars: 8, energy: 0.3 }], instruments: [{ id: "pad", role: "pad", hint: "warm strings" }] });
    expect(r.ok).toBe(true);
    expect(r.recipe!.mix.loudnessLufs).toBe(-14);
  });

  it("refuses what is not data it understands", () => {
    const code = clone(CHIPTUNE_EXAMPLE) as Record<string, unknown>;
    code.script = "fetch('https://evil.example')";
    expect(checkSoundRecipe(code).ok).toBe(false);
    const chord = clone(CHIPTUNE_EXAMPLE);
    chord.progression = ["Am", "H7"];
    expect(checkSoundRecipe(chord).issues[0]!.path).toEqual(["progression", 1]);
    const section = clone(CHIPTUNE_EXAMPLE);
    section.sections = [{ id: "a", bars: 4, instruments: ["violin"] }];
    expect(checkSoundRecipe(section).issues.map((i) => i.code)).toEqual(["recipe.unknown_instrument"]);
    const dup = clone(CHIPTUNE_EXAMPLE);
    dup.instruments.push({ ...dup.instruments[0]! });
    expect(checkSoundRecipe(dup).issues.map((i) => i.code)).toContain("recipe.duplicate_id");
    const long = clone(CHIPTUNE_EXAMPLE);
    long.sections = Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, bars: 64 }));
    expect(checkSoundRecipe(long).issues.map((i) => i.code)).toEqual(["recipe.too_long"]);
    expect(checkSoundRecipe({ ...clone(CHIPTUNE_EXAMPLE), tempo: { bpm: 900 } }).ok).toBe(false);
  });

  it("times cues by seconds, bar, scene or the end, and warns about a cue with no sound", () => {
    const r = checkSoundRecipe({ ...clone(CHIPTUNE_EXAMPLE), cues: [{ at: 1.5, effect: "slam" }, { at: "bar:8", effect: "ding" }, { at: "scene:sc_ab12+0.5", effect: "boom" }, { at: "end", effect: "zap" }] });
    expect(r.ok).toBe(true);
    expect(r.issues.map((i) => i.code)).toEqual(["recipe.cue_without_sound"]);
    expect(checkSoundRecipe({ ...clone(CHIPTUNE_EXAMPLE), cues: [{ at: "frame:9", effect: "slam" }] }).ok).toBe(false);
  });

  it("chord symbols to MIDI notes", () => {
    expect(chordNotes("Am")).toEqual([57, 60, 64]);
    expect(chordNotes("F")).toEqual([53, 57, 60]);
    expect(chordNotes("C")).toEqual([48, 52, 55]);
    expect(chordNotes("G")).toEqual([55, 59, 62]);
    expect(chordNotes("E")).toEqual([52, 56, 59]);
    expect(chordNotes("Bbmaj7")).toEqual([58, 62, 65, 69]);
    expect(chordNotes("X")).toBeNull();
  });

  it("has a JSON Schema for get_style, and is stored normalised as an asset", () => {
    expect(JSON.stringify(soundRecipeJsonSchema())).toContain("generator");
    const f = checkAssetFile("sound_recipe", new TextEncoder().encode(JSON.stringify(CHIPTUNE_EXAMPLE)), "application/json");
    expect(f.ok).toBe(true);
    expect(f.summary).toMatchObject({ generator: "chiptune", bpm: 120, key: "A minor", bars: 4 });
    expect(f.durationMs).toBe(8000);
    expect(JSON.parse(new TextDecoder().decode(f.bytes!)).beatsPerBar).toBe(4);
  });
});

describe("checkAssetFile", () => {
  it("refuses a content type the kind does not take, and empty files", () => {
    expect(checkAssetFile("svg", new TextEncoder().encode("<svg/>"), "text/html").issues[0]!.code).toBe("asset.type");
    expect(checkAssetFile("model", new Uint8Array(), "model/gltf-binary").issues[0]!.code).toBe("asset.empty");
  });

  it("stores the sanitised SVG and the normalised table", () => {
    const svg = checkAssetFile("svg", new TextEncoder().encode('<svg viewBox="0 0 40 20" onload="x()"><rect width="4" height="4"/></svg>'), "image/svg+xml");
    expect(new TextDecoder().decode(svg.bytes!)).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><rect width="4" height="4"/></svg>');
    expect([svg.width, svg.height]).toEqual([40, 20]);
    const csv = checkAssetFile("data", new TextEncoder().encode("a,b\n1,x\n"), "text/csv");
    expect(csv.contentType).toBe("application/json");
    expect(JSON.parse(new TextDecoder().decode(csv.bytes!))).toEqual({ columns: [{ name: "a", type: "number" }, { name: "b", type: "string" }], rows: [[1, "x"]] });
  });
});
