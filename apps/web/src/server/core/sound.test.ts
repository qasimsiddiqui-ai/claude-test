// The mixing order as the app resolves it: what a video picked at Script into
// what the render mixes in (PLAN.md section 9).

import { describe, expect, it } from "vitest";
import { resolveSoundPlan, soundPlanKey, type VideoSound } from "./sound";

const assets = [
  { id: "track", kind: "sound", status: "ready", label: "Arcade loop" },
  { id: "recipe", kind: "sound_recipe", status: "ready", label: "Stings" },
  { id: "hit", kind: "sound", status: "ready", label: "Hit" },
  { id: "pending", kind: "sound", status: "pending", label: "Later" },
  { id: "obj", kind: "parts", status: "ready", label: "Lock" },
];
const cues = ["card", "whoosh", "clunk"];
const sound = (s: Partial<VideoSound>): VideoSound => ({ voiceReason: null, music: null, effects: [], recommendedBy: null, confirmedBy: null, ...s });
const reason = "fits";

describe("resolveSoundPlan", () => {
  it("music: a Library sound or the video's own audio file is used as it is", () => {
    const lib = resolveSoundPlan(sound({ music: { ref: "asset:track", library: "library:snd_1", name: "Arcade", reason } }), assets, cues);
    expect(lib.music).toEqual({ source: "file", assetId: "track", name: "Arcade", library: "library:snd_1" });
    const own = resolveSoundPlan(sound({ music: { ref: "asset:track", reason } }), assets, cues);
    expect(own.music).toEqual({ source: "file", assetId: "track", name: "Arcade loop" });
  });

  it("music: a recipe is generated; nothing usable falls back to the style's recipe, with a note", () => {
    expect(resolveSoundPlan(sound({ music: { ref: "asset:recipe", reason } }), assets, cues).music).toEqual({ source: "recipe", assetId: "recipe", name: "Stings" });
    expect(resolveSoundPlan(sound({ music: { tags: ["chiptune"], reason } }), assets, cues)).toEqual({ music: null, effects: [], notes: [] });
    expect(resolveSoundPlan(null, assets, cues).music).toBeNull();
    for (const ref of ["asset:pending", "asset:gone", "asset:obj", "library:snd_9"]) {
      const p = resolveSoundPlan(sound({ music: { ref, reason } }), assets, cues);
      expect(p.music).toBeNull();
      expect(p.notes).toHaveLength(1);
    }
  });

  it("effects: a file plays at its cue (or a tag naming a cue); one file per cue; recipes and unknown cues are noted", () => {
    const p = resolveSoundPlan(
      sound({
        effects: [
          { ref: "asset:hit", cue: "card", reason },
          { ref: "asset:hit", tags: ["Whoosh", "loud"], reason },
          { ref: "asset:track", cue: "card", reason },
          { ref: "asset:hit", cue: "nope", reason },
          { ref: "asset:recipe", reason },
          { tags: ["clunk"], reason },
        ],
      }),
      assets,
      cues,
    );
    expect(p.effects).toEqual([
      { source: "file", assetId: "hit", name: "Hit", cue: "card" },
      { source: "file", assetId: "hit", name: "Hit", cue: "whoosh" },
    ]);
    expect(p.notes).toHaveLength(3);
    expect(p.notes.join("\n")).toMatch(/second sound for the cue "card"/);
    expect(p.notes.join("\n")).toMatch(/names no cue/);
    expect(p.notes.join("\n")).toMatch(/is a recipe/);
  });

  it("only a chosen sound enters the render's identity", () => {
    expect(soundPlanKey({ music: null, effects: [], notes: ["x"] })).toBeNull();
    expect(soundPlanKey({ music: { source: "file", assetId: "track" }, effects: [{ source: "file", assetId: "hit", cue: "card" }], notes: [] })).toEqual({ music: ["file", "track"], effects: [["card", "hit"]] });
  });
});
