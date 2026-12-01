import { describe, expect, it } from "vitest";
import { validateSpec } from "../index";
import { explainer3dExample } from "./example";

type Loose = { scenes: Record<string, any>[] }; // eslint-disable-line @typescript-eslint/no-explicit-any
const edit = (f: (s: Loose) => void) => {
  const s = JSON.parse(JSON.stringify(explainer3dExample)) as Loose;
  f(s);
  return validateSpec(s);
};
const sceneIndex = (id: string) => explainer3dExample.scenes.findIndex((s) => s.id === id);
const codes = (r: ReturnType<typeof validateSpec>) => r.issues.map((i) => i.code);

describe("explainer3d checks", () => {
  it("warns when the video does not open with a hook", () => {
    const r = edit((s) => {
      s.scenes.splice(1, 0, s.scenes.shift()!);
    });
    expect(r.issues.find((i) => i.code === "explainer3d.hook_first")).toMatchObject({ severity: "warning", path: ["scenes", 0, "type"] });
  });

  it("rejects a layer cue past the last layer", () => {
    const i = sceneIndex("modules");
    const r = edit((s) => {
      s.scenes[i]!.lines[1].cue = "item4"; // the example has 3 layers
    });
    expect(r.ok).toBe(false);
    expect(r.issues.find((x) => x.code === "cue.no_such_item")).toMatchObject({ path: ["scenes", i, "lines", 1, "cue"], sceneId: "modules" });
  });

  describe("bars", () => {
    const i = sceneIndex("mass");

    it("allows one highlighted column, not two", () => {
      const r = edit((s) => {
        s.scenes[i]!.bars[2].highlight = true;
      });
      expect(r.ok).toBe(false);
      expect(r.issues.find((x) => x.code === "explainer3d.bars_highlight")).toMatchObject({ severity: "error", path: ["scenes", i, "bars"], sceneId: "mass" });
    });

    it("rejects a chart where every value is zero", () => {
      const r = edit((s) => {
        for (const b of s.scenes[i]!.bars) b.value = 0;
      });
      expect(r.ok).toBe(false);
      expect(codes(r)).toContain("explainer3d.bars_zero");
    });

    it("warns when a column would be a sliver next to the largest", () => {
      const r = edit((s) => {
        s.scenes[i]!.bars[0].value = 5; // 5 vs 450: about 1% of the height
      });
      expect(r.ok).toBe(true);
      expect(r.issues.find((x) => x.code === "explainer3d.bar_tiny")).toMatchObject({ severity: "warning", path: ["scenes", i, "bars", 0, "value"] });
    });
  });

  it("rejects a globe with neither a place nor an orbit", () => {
    const i = sceneIndex("orbit");
    const r = edit((s) => {
      delete s.scenes[i]!.place;
      delete s.scenes[i]!.orbit;
    });
    expect(r.ok).toBe(false);
    expect(r.issues.find((x) => x.code === "explainer3d.globe_empty")).toMatchObject({ severity: "error", sceneId: "orbit" });
  });

  it("warns about a cue whose beat has nothing to show", () => {
    const globe = sceneIndex("orbit");
    const bars = sceneIndex("mass");
    const r = edit((s) => {
      delete s.scenes[globe]!.orbit; // line 2 is cued "orbit"
      delete s.scenes[bars]!.bars[3].highlight; // line 3 is cued "highlight"
    });
    expect(r.ok).toBe(true);
    expect(r.issues.filter((x) => x.code === "explainer3d.cue_unused").map((x) => x.path)).toEqual([
      ["scenes", globe, "lines", 1, "cue"],
      ["scenes", bars, "lines", 2, "cue"],
    ]);
  });
});
