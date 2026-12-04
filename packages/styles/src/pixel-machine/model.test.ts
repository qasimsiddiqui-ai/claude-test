import { describe, expect, it } from "vitest";
import { readModelStructure, srgbToLinear, type ModelMaterial } from "@studio/assets";
import { cubeGltf, glb } from "../../../assets/src/fixtures";
import { buildTimeline } from "@studio/video-spec";
import { validateSpec } from "../index";
import { checkObjectRefs } from "./checks";
import { pixelMachineExample } from "./example";
import { describeModel, MODEL_RADIUS, modelObject, objectFileKind, partIdFor, roleForMaterial } from "./model";
import { PALETTE } from "./palette";
import { pixelate, SVG_PIXEL_COLORS } from "./picture";
import { buildSchedule } from "./schedule";
import type { PixelMachineSpec } from "./schema";

/** A material as glTF stores it: base colour from sRGB hex (linear in the file). */
const mat = (hex: string, o: Partial<ModelMaterial> = {}): ModelMaterial => {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => srgbToLinear(v / 255));
  return { index: 0, name: null, baseColor: [c[0]!, c[1]!, c[2]!, 1], metallic: 0, roughness: 0.5, emissive: [0, 0, 0], emissiveStrength: 1, alphaMode: "OPAQUE", textured: false, unlit: false, extras: null, ...o };
};

describe("model materials to palette roles", () => {
  it("plain colours take the role whose ramp is nearest", () => {
    const cases: [string, string][] = [
      ["#E53935", "accent"], // red
      ["#1E88E5", "accent2"], // blue
      ["#FDD835", "body"], // yellow
      ["#43A047", "green"], // green
      ["#FFFFFF", "cream"], // white
      ["#F5E6C8", "cream"], // paper
      ["#111111", "dark"], // black
      ["#9E9E9E", "metal"], // grey
      ["#4A4A5A", "trim"], // gunmetal
      ["#FB8C00", "copper"], // orange
      ["#00ACC1", "green"], // teal
    ];
    for (const [hex, role] of cases) expect([hex, roleForMaterial(mat(hex)).role]).toEqual([hex, role]);
  });

  it("names, emission, see-through blending and metalness say more than the colour", () => {
    expect(roleForMaterial(mat("#E53935", { name: "metal" }))).toEqual({ role: "metal", why: "named" });
    expect(roleForMaterial(mat("#E53935", { name: "role:spring" }))).toEqual({ role: "spring", why: "named" });
    expect(roleForMaterial(mat("#E53935", { extras: { role: "gold" } })).role).toBe("gold");
    expect(roleForMaterial(mat("#000000", { emissive: [0.2, 1, 0.5] }))).toEqual({ role: "screen", why: "emissive" });
    expect(roleForMaterial(mat("#000000", { emissive: [1, 0.5, 0.1] }))).toEqual({ role: "glow", why: "emissive" });
    expect(roleForMaterial(mat("#AACCFF", { alphaMode: "BLEND", baseColor: [0.5, 0.6, 1, 0.3] }))).toEqual({ role: "glass", why: "glass" });
    expect(roleForMaterial(mat("#C0C0C0", { metallic: 1 }))).toEqual({ role: "metal", why: "metal" });
    expect(roleForMaterial(mat("#E8C04A", { metallic: 1 }))).toEqual({ role: "gold", why: "metal" });
    expect(roleForMaterial(mat("#C8743A", { metallic: 0.9 }))).toEqual({ role: "copper", why: "metal" });
  });
});

/** Three cubes under one root: a body at the centre and two caps either side along x. */
function threePartModel() {
  const { json, bin } = cubeGltf();
  json.nodes = [
    { name: "Lock", children: [1, 2, 3] },
    { name: "Body", mesh: 0, translation: [-0.5, -0.5, -0.5] },
    { name: "Left Cap", mesh: 1, translation: [-3.5, -0.5, -0.5] },
    { name: "Right Cap!", mesh: 1, translation: [2.5, -0.5, -0.5], extras: { internal: true } },
  ];
  json.meshes = [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }, { primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 1 }] }];
  json.materials = [
    { name: "Yellow plastic", pbrMetallicRoughness: { baseColorFactor: [0.9, 0.7, 0.02, 1], metallicFactor: 0 } },
    { name: "Steel", pbrMetallicRoughness: { baseColorFactor: [0.6, 0.6, 0.6, 1], metallicFactor: 1 } },
  ];
  return glb(json, bin);
}

describe("a model as the machine", () => {
  const bytes = threePartModel();
  const s = readModelStructure(bytes)!;
  const m = modelObject(s, "Test lock");

  it("every node is a part with a kit id, in tree order", () => {
    expect(m.object.parts.map((p) => p.id)).toEqual(["lock", "body", "left-cap", "right-cap"]);
    expect(m.object.parts[1]).toMatchObject({ kind: "group", parent: "lock", name: "Body" });
    expect(m.object.parts[3]).toMatchObject({ internal: true });
    expect(partIdFor("  9 Über Gear ", 4)).toBe("uber-gear");
    expect(partIdFor(null, 7)).toBe("node-7");
    expect(partIdFor("12", 2)).toBe("node-2");
  });

  it("is centred and scaled to the padlock's size, and labels point at what a node draws", () => {
    expect(m.bounds.radius).toBeCloseTo(MODEL_RADIUS, 6);
    expect(m.bounds.center).toEqual([0, 0, 0]);
    expect(m.normalize.center).toEqual([0, 0, 0]);
    // The body's anchor is the centre of its cube, in its own space (in the style's units).
    const k = m.normalize.scale;
    m.object.parts[1]!.anchor!.forEach((v) => expect(v).toBeCloseTo(0.5 * k, 3));
  });

  it("explodes the first level with two or more nodes outward; the core stays", () => {
    expect(m.explodes.sort()).toEqual(["left-cap", "right-cap"]);
    const left = m.object.explode!.parts.find((e) => e.part === "left-cap")!;
    const right = m.object.explode!.parts.find((e) => e.part === "right-cap")!;
    // Offsets are in the parent's (unscaled) space: outward along x, mirrored.
    expect(left.offset[0]).toBeLessThan(0);
    expect(right.offset[0]).toBeGreaterThan(0);
    expect(left.offset[0]).toBeCloseTo(-right.offset[0], 6);
    expect(left.offset[1]).toBeCloseTo(0, 6);
  });

  it("maps its materials and tells Claude so; scripts can name its parts", () => {
    expect(m.roles.map((r) => r.role)).toEqual(["body", "metal"]);
    const lines = describeModel(m, s.materials);
    expect(lines.join("\n")).toMatch(/left-cap/);
    expect(lines.join("\n")).toMatch(/Steel → metal \(metal\)/);
    const spec = validateSpec(pixelMachineExample).spec as PixelMachineSpec;
    const bad = checkObjectRefs(spec, m.object).filter((i) => i.severity === "error");
    expect(bad.length).toBeGreaterThan(0); // the example names the padlock's parts
    expect(objectFileKind(bytes)).toBe("model");
    expect(objectFileKind(new TextEncoder().encode(JSON.stringify({ kit: "pixel-machine", parts: [] })))).toBe("parts");
  });
});

describe("pictures", () => {
  it("turn pixels into palette pixel art with an ink outline", () => {
    // 4×3: one red pixel, one half-transparent pixel, the rest clear.
    const px = new Uint8ClampedArray(4 * 3 * 4);
    px.set([250, 20, 20, 255], (1 * 4 + 1) * 4);
    px.set([0, 0, 255, 100], (1 * 4 + 3) * 4);
    const r = pixelate(px, 4, 3);
    expect(r.colors).toBe(1);
    const at = (x: number, y: number) => [...px.slice((y * 4 + x) * 4, (y * 4 + x) * 4 + 4)];
    const hex = (c: number[]) => `#${c.slice(0, 3).map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
    expect(SVG_PIXEL_COLORS).toContain(hex(at(1, 1)));
    expect(hex(at(1, 1))).toBe(PALETTE.red[2]);
    for (const [x, y] of [[0, 1], [2, 1], [1, 0], [1, 2]]) expect(hex(at(x!, y!))).toBe(PALETTE.ink);
    expect(at(3, 1)).toEqual([0, 0, 0, 0]);
    expect(at(3, 2)).toEqual([0, 0, 0, 0]);
  });

  it("are scheduled in a scene: pop in with a sound, default placement", () => {
    const spec = JSON.parse(JSON.stringify(validateSpec(pixelMachineExample).spec)) as PixelMachineSpec;
    const scene = spec.scenes[1]!;
    (scene as { pictures?: unknown }).pictures = [{ svg: "asset:key-svg", head: "THE KEY", at: "start+1" }];
    const v = validateSpec(spec);
    expect(v.issues.filter((i) => i.severity === "error")).toEqual([]);
    const sched = buildSchedule(v.spec as PixelMachineSpec, buildTimeline(v.spec!));
    const cue = sched.scenes[1]!.pictures[0]!;
    expect(cue).toMatchObject({ svg: "asset:key-svg", head: "THE KEY", side: "center", y: 0.25, width: 0.62, until: sched.scenes[1]!.end });
    expect(cue.at).toBe(sched.scenes[1]!.start + 30);
    expect(sched.sfx).toContainEqual({ frame: cue.at, kind: "card" });
  });
});
