import { describe, expect, it } from "vitest";
import { cubeGltf, glb } from "./fixtures";
import { inspectModel, MODEL_LIMITS } from "./gltf";

const cube = cubeGltf;
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const gltfText = (json: unknown) => new TextEncoder().encode(JSON.stringify(json));

/** The header of a PNG of the given size (enough for imageInfo). */
function pngHeader(w: number, h: number) {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}

describe("GLB and glTF checks", () => {
  it("measures a GLB: triangles, vertices, materials and world bounds through the node transform", () => {
    const { json, bin } = cube();
    const r = inspectModel(glb(json, bin));
    expect(r.ok, JSON.stringify(r.issues)).toBe(true);
    expect(r.summary).toMatchObject({ format: "glb", generator: "test", triangles: 12, vertices: 8, meshes: 1, nodes: 1, materials: ["Brass"], textures: 0 });
    expect(r.summary!.bounds).toEqual({ min: [10, 0, 0], max: [12, 2, 2], size: [2, 2, 2] });
    expect(r.issues).toEqual([]);
  });

  it("reads the bounds from the data when POSITION has no min/max", () => {
    const { json, bin } = cube({ positionMinMax: false });
    expect(inspectModel(glb(json, bin)).summary!.bounds!.max).toEqual([12, 2, 2]);
  });

  it("takes glTF JSON with an embedded data: URI buffer", () => {
    const { json, bin } = cube();
    json.buffers = [{ byteLength: bin.byteLength, uri: `data:application/octet-stream;base64,${b64(bin)}` }];
    const r = inspectModel(gltfText(json));
    expect(r.ok).toBe(true);
    expect(r.summary).toMatchObject({ format: "gltf", triangles: 12 });
  });

  it("refuses external buffers and images", () => {
    const { json, bin } = cube();
    json.buffers = [{ byteLength: bin.byteLength, uri: "cube.bin" }];
    const r = inspectModel(gltfText(json));
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.code)).toContain("model.external_uri");

    const withImage = cube();
    withImage.json.images = [{ uri: "https://evil.example/t.png" }];
    withImage.json.textures = [{ source: 0 }];
    const r2 = inspectModel(glb(withImage.json, withImage.bin));
    expect(r2.ok).toBe(false);
    expect(r2.issues.find((i) => i.code === "model.external_uri")?.path).toEqual(["images", 0, "uri"]);
  });

  it("refuses compression it cannot decode and other glTF versions", () => {
    const { json, bin } = cube();
    json.extensionsRequired = ["KHR_draco_mesh_compression"];
    const r = inspectModel(glb(json, bin));
    expect(r.ok).toBe(false);
    expect(r.issues[0]!.message).toMatch(/export it uncompressed/);
    const v1 = cube();
    v1.json.asset = { version: "1.0" };
    expect(inspectModel(glb(v1.json, v1.bin)).issues[0]!.code).toBe("model.version");
  });

  it("checks textures: format, size and count", () => {
    const { json, bin } = cube();
    json.images = [{ uri: `data:image/png;base64,${b64(pngHeader(4096, 4096))}` }, { uri: `data:image/png;base64,${b64(pngHeader(256, 256))}` }];
    json.textures = [{ source: 0 }, { source: 1 }];
    const r = inspectModel(glb(json, bin));
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["model.texture_size", "model.textures_replaced"]));
    expect(r.summary!.images).toEqual([
      { mime: "image/png", width: 4096, height: 4096 },
      { mime: "image/png", width: 256, height: 256 },
    ]);
    const many = inspectModel(glb(json, bin), { ...MODEL_LIMITS, maxTextureSize: 8192, maxTextures: 1 });
    expect(many.issues.map((i) => i.code)).toContain("model.textures");
    json.images = [{ uri: "data:image/png;base64,AAAA" }];
    json.textures = [{ source: 0 }];
    expect(inspectModel(glb(json, bin)).issues.map((i) => i.code)).toContain("model.texture_format");
  });

  it("enforces the triangle limits", () => {
    const { json, bin } = cube();
    expect(inspectModel(glb(json, bin), { ...MODEL_LIMITS, warnTriangles: 10 }).issues.map((i) => [i.severity, i.code])).toEqual([["warning", "model.triangles"]]);
    const over = inspectModel(glb(json, bin), { ...MODEL_LIMITS, maxTriangles: 10 });
    expect(over.ok).toBe(false);
    expect(over.issues[0]!.code).toBe("model.triangles");
    expect(inspectModel(glb(json, bin), { ...MODEL_LIMITS, maxBytes: 100 }).issues[0]!.code).toBe("model.too_large");
  });

  it("refuses broken files: truncated, bad indices, cycles, reads past the buffer, no geometry", () => {
    const { json, bin } = cube();
    const good = glb(json, bin);
    expect(inspectModel(good.subarray(0, good.length - 10)).issues[0]!.code).toBe("model.truncated");
    expect(inspectModel(new TextEncoder().encode("not json")).issues[0]!.code).toBe("model.json");

    const badMesh = cube();
    (badMesh.json.nodes as { mesh: number }[])[0]!.mesh = 5;
    expect(inspectModel(glb(badMesh.json, badMesh.bin)).issues[0]!.code).toBe("model.node");

    const cycle = cube();
    cycle.json.nodes = [{ mesh: 0, children: [1] }, { children: [0] }];
    expect(inspectModel(glb(cycle.json, cycle.bin)).issues[0]!.message).toMatch(/its own ancestor/);

    const past = cube();
    (past.json.accessors as { count: number }[])[0]!.count = 100;
    expect(inspectModel(glb(past.json, past.bin)).issues[0]!.code).toBe("model.accessor");

    const view = cube();
    (view.json.bufferViews as { byteLength: number }[])[1]!.byteLength = 4000;
    expect(inspectModel(glb(view.json, view.bin)).issues[0]!.code).toBe("model.buffer_view");

    const empty = cube();
    empty.json.nodes = [{}];
    expect(inspectModel(glb(empty.json, empty.bin)).issues.map((i) => i.code)).toContain("model.empty");
  });

  it("warns about odd proportions", () => {
    const { json, bin } = cube();
    json.nodes = [{ mesh: 0, scale: [100, 1, 1] }];
    expect(inspectModel(glb(json, bin)).issues.map((i) => i.code)).toContain("model.proportions");
  });
});
