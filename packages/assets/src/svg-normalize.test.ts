import { describe, expect, it } from "vitest";
import { colorDistance, makePalette, nearestColor, parseColor, toHex } from "./color";
import { cubeGltf, glb } from "./fixtures";
import { readModelStructure } from "./gltf";
import { sanitizeSvg } from "./svg";
import { normalizeSvg } from "./svg-normalize";

describe("colours", () => {
  it("parses hex, rgb(), hsl() and names; not none, currentColor or url()", () => {
    expect(parseColor("#f00")).toEqual([1, 0, 0, 1]);
    expect(toHex(parseColor("#3366cc")!)).toBe("#3366CC");
    expect(parseColor("rgb(255, 128, 0)")!.map((v) => Math.round(v * 255))).toEqual([255, 128, 0, 255]);
    expect(parseColor("rgba(0,0,0,0.5)")![3]).toBe(0.5);
    expect(toHex(parseColor("hsl(120, 100%, 50%)")!)).toBe("#00FF00");
    expect(toHex(parseColor("Orange")!)).toBe("#FFA500");
    for (const v of ["none", "currentColor", "url(#g)", "bogus"]) expect(parseColor(v)).toBeNull();
  });

  it("snaps to the perceptually nearest palette colour", () => {
    const p = makePalette(["#000000", "#FFFFFF", "#DD2F05", "#4A62C4"]);
    expect(nearestColor(parseColor("#ff3311")!, p)).toBe("#DD2F05");
    expect(nearestColor(parseColor("#1020ff")!, p)).toBe("#4A62C4");
    expect(nearestColor(parseColor("#eeeeee")!, p)).toBe("#FFFFFF");
    expect(colorDistance(parseColor("#808080")!, parseColor("#808080")!)).toBe(0);
  });
});

describe("normalizeSvg", () => {
  const src = sanitizeSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><style>.a{fill:#ff0000;stroke:blue;stroke-width:0.5}</style>` +
      `<rect class="a" width="10" height="10"/><path d="M0 0L10 10" stroke="#22aa55" stroke-width="0.2" fill="none" style="stroke-opacity:0.5;fill:rgba(255,255,255,0.4)"/>` +
      `<linearGradient id="g"><stop offset="0" stop-color="#ffff00"/></linearGradient><circle r="3" fill="url(#g)"/></svg>`,
  ).svg!;

  it("maps every colour (attributes, style attributes, <style>, gradient stops) to the palette, keeping alpha and paint servers", () => {
    const r = normalizeSvg(src, { colors: ["#DD2F05", "#4A62C4", "#2FA36B", "#F2B92E", "#FDF8EE"] });
    expect(r.svg).toContain("fill:#DD2F05");
    expect(r.svg).toContain("stroke:#4A62C4");
    expect(r.svg).toContain('stroke="#2FA36B"');
    expect(r.svg).toContain('stop-color="#F2B92E"');
    expect(r.svg).toMatch(/fill:rgba\(253,248,238,0\.4\)/);
    expect(r.svg).toContain('fill="url(#g)"');
    expect(r.svg).toContain('fill="none"');
    expect(r.colors["#FF0000"]).toBe("#DD2F05");
    expect(r.unknownColors).toEqual([]);
  });

  it("gives every stroke one width, or a minimum, in pixels at the size it will be drawn", () => {
    // 200 user units drawn 100 px wide: 2 units per pixel.
    const uniform = normalizeSvg(src, { renderWidth: 100, strokeWidth: 3, nonScalingStroke: true, lineCap: "round" });
    expect(uniform.unitsPerPixel).toBe(2);
    expect(uniform.svg).toContain('stroke-width="6"');
    expect(uniform.svg).toContain("stroke-width:6");
    expect(uniform.svg).toContain("*{vector-effect:non-scaling-stroke}");
    expect(uniform.svg).toMatch(/<svg[^>]* stroke-linecap="round"/);
    const min = normalizeSvg(src, { renderWidth: 100, minStrokeWidth: 1 });
    expect(min.svg).toContain('stroke-width="2"'); // 0.2 thickened to one pixel (2 units)
    expect(min.strokesChanged).toBeGreaterThanOrEqual(2);
  });

  it("crisp edges for pixel styles, and the output is still a clean SVG", () => {
    const r = normalizeSvg(src, { crisp: true, colors: ["#000000"] });
    expect(r.svg).toMatch(/<svg[^>]* shape-rendering="crispEdges"/);
    const again = sanitizeSvg(r.svg);
    expect(again.ok).toBe(true);
    expect(again.summary!.removed).toEqual({});
  });
});

describe("readModelStructure", () => {
  it("gives the default scene's nodes with model-space boxes, and each material's colour", () => {
    const { json, bin } = cubeGltf();
    json.nodes = [{ name: "Root", children: [1, 2] }, { name: "Left", mesh: 0, translation: [-2, 0, 0] }, { name: "Right", mesh: 0, translation: [2, 0, 0], extras: { internal: true } }];
    json.materials = [{ name: "Red", pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1], metallicFactor: 0 }, emissiveFactor: [0, 0, 0] }];
    const s = readModelStructure(glb(json, bin))!;
    expect(s.roots).toEqual([0]);
    expect(s.nodes.map((n) => n?.name)).toEqual(["Root", "Left", "Right"]);
    expect(s.nodes[1]!.parent).toBe(0);
    expect(s.nodes[1]!.box).toEqual({ min: [-2, 0, 0], max: [-1, 1, 1] });
    expect(s.nodes[2]!.extras).toEqual({ internal: true });
    expect(s.materials[0]).toMatchObject({ name: "Red", baseColor: [1, 0, 0, 1], metallic: 0, alphaMode: "OPAQUE" });
    expect(s.meshMaterials).toEqual([[0]]);
    expect(s.bounds!.min).toEqual([-2, 0, 0]);
    expect(readModelStructure(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
