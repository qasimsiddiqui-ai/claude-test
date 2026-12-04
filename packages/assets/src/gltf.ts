// glTF 2.0 / GLB checks (ADR-0002: a 3D model is description; the style
// replaces its materials at render). Reads the GLB container or the glTF JSON,
// checks every index and byte range, refuses anything that would load from
// outside the file (external buffer or image URIs) or that the renderer cannot
// decode (compression extensions), and enforces limits on size, triangles,
// textures and nodes. Returns stats for the checks: triangles, bounds,
// materials. Web APIs only.

import { error, warning, kb, type AssetIssue } from "./issues";
import { imageInfo } from "./image-size";

export const MODEL_LIMITS = {
  maxBytes: 15 * 1024 * 1024,
  maxTriangles: 200_000,
  /** More is a warning: heavy to draw on a CPU worker, and detail is lost in a pixel style. */
  warnTriangles: 50_000,
  maxTextures: 8,
  maxTextureSize: 2048,
  maxNodes: 2000,
  maxMeshes: 500,
  maxMaterials: 64,
  maxAccessors: 10_000,
};
export type ModelLimits = typeof MODEL_LIMITS;

/** Extensions a file may require: they change nothing the renderer cannot read. */
const SUPPORTED_REQUIRED = new Set(["KHR_materials_unlit", "KHR_texture_transform", "KHR_materials_emissive_strength", "KHR_mesh_quantization", "KHR_materials_ior", "KHR_materials_specular"]);

export type ModelSummary = {
  format: "glb" | "gltf";
  generator: string | null;
  triangles: number;
  vertices: number;
  meshes: number;
  primitives: number;
  nodes: number;
  materials: string[];
  textures: number;
  images: { mime: string; width: number; height: number }[];
  animations: number;
  skins: number;
  /** World-space box of the default scene, from the POSITION min/max and the node transforms. */
  bounds: { min: [number, number, number]; max: [number, number, number]; size: [number, number, number] } | null;
};

export type ModelResult = { ok: boolean; issues: AssetIssue[]; summary: ModelSummary | null; structure?: ModelStructure };

/** Column-major 4×4 matrix. */
export type Mat4 = number[];

/** One node of the default scene, as a style needs it to rebuild and restyle the model. */
export type ModelNode = {
  index: number;
  name: string | null;
  /** Parent node in the default scene (null: a root). */
  parent: number | null;
  children: number[];
  mesh: number | null;
  /** Node to model space. */
  world: Mat4;
  /** Model-space box of this node's own mesh (not its children). */
  box: { min: [number, number, number]; max: [number, number, number] } | null;
  extras: Record<string, unknown> | null;
};

/** What a material says about colour, before a style replaces it. Colours are linear, as glTF stores them. */
export type ModelMaterial = {
  index: number;
  name: string | null;
  baseColor: [number, number, number, number];
  metallic: number;
  roughness: number;
  emissive: [number, number, number];
  emissiveStrength: number;
  alphaMode: "OPAQUE" | "MASK" | "BLEND";
  /** It has a base colour texture: the factor alone may not say its colour. */
  textured: boolean;
  unlit: boolean;
  extras: Record<string, unknown> | null;
};

/** The default scene's nodes, materials and the materials each mesh's primitives use. */
export type ModelStructure = {
  roots: number[];
  /** Nodes reached from the default scene, by index (others are null). */
  nodes: (ModelNode | null)[];
  materials: ModelMaterial[];
  meshMaterials: (number | null)[][];
  bounds: ModelSummary["bounds"];
};

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

export function decodeBase64(s: string): Uint8Array {
  const bin = atob(s.replace(/\s+/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const DATA_URI = /^data:([\w/+.-]+)?(;[\w=.-]+)*;base64,(.*)$/s;

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const COMPONENT_BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

/** Is this GLB (by its magic)? */
export const isGlb = (b: Uint8Array) => b.length >= 4 && new DataView(b.buffer, b.byteOffset, 4).getUint32(0, true) === GLB_MAGIC;

class ModelError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

function parseGlb(b: Uint8Array): { json: Json; bin: Uint8Array | null } {
  if (b.length < 20) throw new ModelError("model.truncated", "The GLB is shorter than its header.");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const version = dv.getUint32(4, true);
  if (version !== 2) throw new ModelError("model.version", `GLB version ${version}; only glTF 2.0 is supported.`);
  const length = dv.getUint32(8, true);
  if (length !== b.length) throw new ModelError("model.truncated", `The GLB header says ${length} bytes, the file has ${b.length}.`);
  let o = 12;
  let json: Json | null = null;
  let bin: Uint8Array | null = null;
  let first = true;
  while (o + 8 <= b.length) {
    const len = dv.getUint32(o, true);
    const type = dv.getUint32(o + 4, true);
    const start = o + 8;
    if (start + len > b.length) throw new ModelError("model.truncated", "A GLB chunk runs past the end of the file.");
    const data = b.subarray(start, start + len);
    if (first && type !== CHUNK_JSON) throw new ModelError("model.glb", "The first GLB chunk is not JSON.");
    if (type === CHUNK_JSON) {
      if (!first) throw new ModelError("model.glb", "More than one JSON chunk.");
      json = parseJson(data);
    } else if (type === CHUNK_BIN) {
      if (bin) throw new ModelError("model.glb", "More than one BIN chunk.");
      bin = data;
    }
    first = false;
    o = start + len;
  }
  if (!json) throw new ModelError("model.glb", "No JSON chunk.");
  return { json, bin };
}

function parseJson(bytes: Uint8Array): Json {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    throw new ModelError("model.json", "The glTF JSON is not valid UTF-8.");
  }
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch (e) {
    throw new ModelError("model.json", `The glTF JSON does not parse: ${(e as Error).message}`);
  }
  if (!isObj(v)) throw new ModelError("model.json", "The glTF JSON is not an object.");
  return v;
}

// ---------------------------------------------------------------- matrices (column-major 4x4)
type Mat = number[];
const IDENTITY: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a: Mat, b: Mat): Mat {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return o;
}
function trs(t: number[], q: number[], s: number[]): Mat {
  const [x, y, z, w] = q as [number, number, number, number];
  const [sx, sy, sz] = s as [number, number, number];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    t[0]!, t[1]!, t[2]!, 1,
  ];
}
const nums = (v: unknown, n: number): number[] | null => (Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number" && Number.isFinite(x)) ? (v as number[]) : null);
function apply(m: Mat, p: number[]): [number, number, number] {
  return [m[0]! * p[0]! + m[4]! * p[1]! + m[8]! * p[2]! + m[12]!, m[1]! * p[0]! + m[5]! * p[1]! + m[9]! * p[2]! + m[13]!, m[2]! * p[0]! + m[6]! * p[1]! + m[10]! * p[2]! + m[14]!];
}

/** Check a GLB or glTF JSON (with embedded buffers only) and measure it. */
export function inspectModel(bytes: Uint8Array, limits: ModelLimits = MODEL_LIMITS): ModelResult {
  const issues: AssetIssue[] = [];
  if (bytes.byteLength > limits.maxBytes) return { ok: false, issues: [error("model.too_large", `The model is ${kb(bytes.byteLength)}; at most ${kb(limits.maxBytes)}.`)], summary: null };
  try {
    const glb = isGlb(bytes);
    const { json, bin } = glb ? parseGlb(bytes) : { json: parseJson(bytes), bin: null };
    const structure: { value?: ModelStructure } = {};
    const summary = check(json, bin, glb, limits, issues, structure);
    return { ok: !issues.some((i) => i.severity === "error"), issues, summary, structure: structure.value };
  } catch (e) {
    if (e instanceof ModelError) return { ok: false, issues: [...issues, error(e.code, e.message)], summary: null };
    throw e;
  }
}

function check(json: Json, bin: Uint8Array | null, glb: boolean, limits: ModelLimits, issues: AssetIssue[], structureOut: { value?: ModelStructure } = {}): ModelSummary {
  const asset = isObj(json.asset) ? json.asset : null;
  if (!asset || typeof asset.version !== "string" || !asset.version.startsWith("2.")) throw new ModelError("model.version", 'Not glTF 2.0 (asset.version must be "2.0").');
  for (const ext of arr(json.extensionsRequired)) {
    if (typeof ext !== "string" || !SUPPORTED_REQUIRED.has(ext)) {
      issues.push(
        error(
          "model.extension",
          /draco|meshopt|basisu|ktx/i.test(String(ext))
            ? `The model requires ${String(ext)} (compression): export it uncompressed.`
            : `The model requires the extension ${String(ext)}, which the renderer does not read.`,
          ["extensionsRequired"],
        ),
      );
    }
  }

  // Buffers: GLB buffer 0 is the BIN chunk; anything else must be a base64 data URI.
  const buffers: (Uint8Array | null)[] = arr(json.buffers).map((b, i) => {
    if (!isObj(b)) throw new ModelError("model.buffer", `buffers[${i}] is not an object.`);
    const byteLength = int(b.byteLength);
    if (byteLength === null) throw new ModelError("model.buffer", `buffers[${i}] has no byteLength.`);
    let data: Uint8Array | null = null;
    if (b.uri === undefined) {
      if (!(glb && i === 0)) throw new ModelError("model.buffer", `buffers[${i}] has no data (only a GLB's first buffer may use the BIN chunk).`);
      if (!bin) throw new ModelError("model.buffer", "buffers[0] refers to the BIN chunk, which is missing.");
      data = bin;
    } else {
      const m = typeof b.uri === "string" ? DATA_URI.exec(b.uri) : null;
      if (!m) {
        issues.push(error("model.external_uri", `buffers[${i}] loads "${String(b.uri).slice(0, 80)}" from outside the file. Embed it (GLB, or a base64 data: URI).`, ["buffers", i, "uri"]));
        return null;
      }
      if (m[1] && !["application/octet-stream", "application/gltf-buffer"].includes(m[1])) throw new ModelError("model.buffer", `buffers[${i}] is ${m[1]}, not binary data.`);
      try {
        data = decodeBase64(m[3]!);
      } catch {
        throw new ModelError("model.buffer", `buffers[${i}] is not valid base64.`);
      }
    }
    if (data.byteLength < byteLength) throw new ModelError("model.buffer", `buffers[${i}] says ${byteLength} bytes but has ${data.byteLength}.`);
    return data.subarray(0, byteLength);
  });

  const views = arr(json.bufferViews).map((v, i) => {
    if (!isObj(v)) throw new ModelError("model.buffer_view", `bufferViews[${i}] is not an object.`);
    const buffer = int(v.buffer);
    const byteOffset = int(v.byteOffset ?? 0);
    const byteLength = int(v.byteLength);
    if (buffer === null || buffer >= buffers.length || byteOffset === null || byteLength === null) throw new ModelError("model.buffer_view", `bufferViews[${i}] has a bad buffer, offset or length.`);
    const data = buffers[buffer];
    if (data && byteOffset + byteLength > data.byteLength) throw new ModelError("model.buffer_view", `bufferViews[${i}] runs past the end of buffers[${buffer}].`);
    return { data: data ? data.subarray(byteOffset, byteOffset + byteLength) : null, byteStride: int(v.byteStride) };
  });

  const accessorsRaw = arr(json.accessors);
  if (accessorsRaw.length > limits.maxAccessors) throw new ModelError("model.too_complex", `${accessorsRaw.length} accessors; at most ${limits.maxAccessors}.`);
  const accessors = accessorsRaw.map((a, i) => {
    if (!isObj(a)) throw new ModelError("model.accessor", `accessors[${i}] is not an object.`);
    const count = int(a.count);
    const componentType = int(a.componentType);
    const comps = typeof a.type === "string" ? COMPONENTS[a.type] : undefined;
    if (count === null || componentType === null || !COMPONENT_BYTES[componentType] || !comps) throw new ModelError("model.accessor", `accessors[${i}] has a bad count, componentType or type.`);
    const bv = a.bufferView === undefined ? null : int(a.bufferView);
    if (a.bufferView !== undefined && (bv === null || bv >= views.length)) throw new ModelError("model.accessor", `accessors[${i}] points at a missing bufferView.`);
    const byteOffset = int(a.byteOffset ?? 0) ?? 0;
    const elem = COMPONENT_BYTES[componentType]! * comps;
    if (bv !== null && count > 0) {
      const view = views[bv]!;
      const stride = view.byteStride ?? elem;
      if (view.data && byteOffset + stride * (count - 1) + elem > view.data.byteLength) throw new ModelError("model.accessor", `accessors[${i}] reads past the end of bufferViews[${bv}].`);
    }
    if (a.sparse !== undefined) issues.push(warning("model.sparse", `accessors[${i}] is sparse; its bounds are taken from min/max.`));
    return { count, componentType, comps, bv, byteOffset, min: nums(a.min, comps), max: nums(a.max, comps), elem };
  });

  /** min/max of a VEC3 POSITION accessor, read from the data when the file leaves them out. */
  const positionBox = (idx: number): { min: number[]; max: number[] } | null => {
    const a = accessors[idx];
    if (!a || a.comps !== 3) return null;
    if (a.min && a.max) return { min: a.min, max: a.max };
    if (a.bv === null || a.componentType !== 5126) return null;
    const view = views[a.bv]!;
    if (!view.data) return null;
    const dv = new DataView(view.data.buffer, view.data.byteOffset, view.data.byteLength);
    const stride = view.byteStride ?? a.elem;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < a.count; k++) {
      for (let c = 0; c < 3; c++) {
        const v = dv.getFloat32(a.byteOffset + k * stride + c * 4, true);
        if (v < min[c]!) min[c] = v;
        if (v > max[c]!) max[c] = v;
      }
    }
    return a.count ? { min, max } : null;
  };

  // Images and textures.
  const images = arr(json.images).map((img, i) => {
    if (!isObj(img)) throw new ModelError("model.image", `images[${i}] is not an object.`);
    let data: Uint8Array | null = null;
    if (typeof img.uri === "string") {
      const m = DATA_URI.exec(img.uri);
      if (!m) {
        issues.push(error("model.external_uri", `images[${i}] loads "${img.uri.slice(0, 80)}" from outside the file. Embed the texture.`, ["images", i, "uri"]));
        return null;
      }
      try {
        data = decodeBase64(m[3]!);
      } catch {
        throw new ModelError("model.image", `images[${i}] is not valid base64.`);
      }
    } else if (img.bufferView !== undefined) {
      const bv = int(img.bufferView);
      if (bv === null || bv >= views.length) throw new ModelError("model.image", `images[${i}] points at a missing bufferView.`);
      data = views[bv]!.data;
    } else throw new ModelError("model.image", `images[${i}] has neither a uri nor a bufferView.`);
    if (!data) return null;
    const info = imageInfo(data);
    if (!info || !["image/png", "image/jpeg", "image/webp"].includes(info.mime)) {
      issues.push(error("model.texture_format", `images[${i}] is not a PNG, JPEG or WebP image.`, ["images", i]));
      return null;
    }
    if (info.width > limits.maxTextureSize || info.height > limits.maxTextureSize)
      issues.push(error("model.texture_size", `images[${i}] is ${info.width}×${info.height}; textures may be at most ${limits.maxTextureSize}×${limits.maxTextureSize}.`, ["images", i]));
    return info;
  });
  const textures = arr(json.textures);
  for (const [i, t] of textures.entries()) {
    const src = isObj(t) ? t.source : undefined;
    if (src !== undefined && (int(src) === null || int(src)! >= images.length)) throw new ModelError("model.texture", `textures[${i}] points at a missing image.`);
  }
  if (textures.length > limits.maxTextures) issues.push(error("model.textures", `${textures.length} textures; at most ${limits.maxTextures}.`));

  const materials = arr(json.materials);
  const materialInfo: ModelMaterial[] = materials.map((m, index) => readMaterial(m, index));
  if (materials.length > limits.maxMaterials) issues.push(error("model.materials", `${materials.length} materials; at most ${limits.maxMaterials}.`));

  // Meshes: triangles and each primitive's local box.
  const meshesRaw = arr(json.meshes);
  if (meshesRaw.length > limits.maxMeshes) throw new ModelError("model.too_complex", `${meshesRaw.length} meshes; at most ${limits.maxMeshes}.`);
  let primitives = 0;
  let nonTriangles = 0;
  const meshes = meshesRaw.map((m, mi) => {
    if (!isObj(m)) throw new ModelError("model.mesh", `meshes[${mi}] is not an object.`);
    let triangles = 0;
    let vertices = 0;
    const boxes: { min: number[]; max: number[] }[] = [];
    const mats: (number | null)[] = [];
    for (const [pi, p] of arr(m.primitives).entries()) {
      primitives++;
      if (!isObj(p) || !isObj(p.attributes)) throw new ModelError("model.mesh", `meshes[${mi}].primitives[${pi}] has no attributes.`);
      const pos = int(p.attributes.POSITION);
      if (pos === null || pos >= accessors.length) throw new ModelError("model.mesh", `meshes[${mi}].primitives[${pi}] has no POSITION accessor.`);
      for (const [name, idx] of Object.entries(p.attributes)) if (int(idx) === null || int(idx)! >= accessors.length) throw new ModelError("model.mesh", `meshes[${mi}].primitives[${pi}].attributes.${name} points at a missing accessor.`);
      const mat = p.material === undefined ? null : int(p.material);
      if (p.material !== undefined && (mat === null || mat >= materials.length)) throw new ModelError("model.mesh", `meshes[${mi}].primitives[${pi}] points at a missing material.`);
      mats.push(mat);
      const idx = p.indices === undefined ? null : int(p.indices);
      if (p.indices !== undefined && (idx === null || idx >= accessors.length)) throw new ModelError("model.mesh", `meshes[${mi}].primitives[${pi}] points at missing indices.`);
      const n = idx !== null ? accessors[idx]!.count : accessors[pos]!.count;
      vertices += accessors[pos]!.count;
      const mode = p.mode === undefined ? 4 : int(p.mode);
      if (mode === 4) triangles += Math.floor(n / 3);
      else if (mode === 5 || mode === 6) triangles += Math.max(0, n - 2);
      else nonTriangles++;
      const box = positionBox(pos);
      if (box) boxes.push(box);
    }
    return { triangles, vertices, boxes, mats };
  });
  if (nonTriangles) issues.push(warning("model.lines_points", `${nonTriangles} primitive${nonTriangles > 1 ? "s draw" : " draws"} points or lines; the style draws only surfaces.`));

  // Nodes: walk the default scene with world transforms (no cycles, valid indices).
  const nodes = arr(json.nodes);
  if (nodes.length > limits.maxNodes) throw new ModelError("model.too_complex", `${nodes.length} nodes; at most ${limits.maxNodes}.`);
  const local = nodes.map((nd, i): { m: Mat; children: number[]; mesh: number | null; name: string | null; extras: Record<string, unknown> | null } => {
    if (!isObj(nd)) throw new ModelError("model.node", `nodes[${i}] is not an object.`);
    const children = arr(nd.children).map((c) => {
      const ci = int(c);
      if (ci === null || ci >= nodes.length) throw new ModelError("model.node", `nodes[${i}] has a missing child.`);
      return ci;
    });
    const mesh = nd.mesh === undefined ? null : int(nd.mesh);
    if (nd.mesh !== undefined && (mesh === null || mesh >= meshes.length)) throw new ModelError("model.node", `nodes[${i}] points at a missing mesh.`);
    const matrix = nums(nd.matrix, 16);
    const m = matrix ?? trs(nums(nd.translation, 3) ?? [0, 0, 0], nums(nd.rotation, 4) ?? [0, 0, 0, 1], nums(nd.scale, 3) ?? [1, 1, 1]);
    return { m, children, mesh, name: typeof nd.name === "string" ? nd.name.slice(0, 120) : null, extras: isObj(nd.extras) ? nd.extras : null };
  });
  const scenes = arr(json.scenes);
  const sceneIdx = json.scene === undefined ? 0 : int(json.scene);
  if (json.scene !== undefined && (sceneIdx === null || sceneIdx >= scenes.length)) throw new ModelError("model.scene", "The default scene does not exist.");
  let roots: number[];
  if (scenes.length) {
    const sc = scenes[sceneIdx ?? 0];
    roots = arr(isObj(sc) ? sc.nodes : []).map((r) => {
      const ri = int(r);
      if (ri === null || ri >= nodes.length) throw new ModelError("model.scene", "The scene points at a missing node.");
      return ri;
    });
  } else {
    // No scene: every node nobody parents is a root.
    const child = new Set(local.flatMap((l) => l.children));
    roots = local.map((_, i) => i).filter((i) => !child.has(i));
  }
  let triangles = 0;
  let vertices = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const visiting = new Set<number>();
  let visited = 0;
  const structNodes: (ModelNode | null)[] = local.map(() => null);
  const walk = (i: number, parent: Mat, parentIndex: number | null) => {
    if (visiting.has(i)) throw new ModelError("model.node", `nodes[${i}] is its own ancestor.`);
    if (++visited > limits.maxNodes * 4) throw new ModelError("model.too_complex", "The node tree repeats nodes too often.");
    visiting.add(i);
    const n = local[i]!;
    const world = mul(parent, n.m);
    let box: ModelNode["box"] = null;
    if (n.mesh !== null) {
      const mesh = meshes[n.mesh]!;
      triangles += mesh.triangles;
      vertices += mesh.vertices;
      const bmin: [number, number, number] = [Infinity, Infinity, Infinity];
      const bmax: [number, number, number] = [-Infinity, -Infinity, -Infinity];
      for (const b of mesh.boxes) {
        for (let c = 0; c < 8; c++) {
          const p = apply(world, [c & 1 ? b.max[0]! : b.min[0]!, c & 2 ? b.max[1]! : b.min[1]!, c & 4 ? b.max[2]! : b.min[2]!]);
          for (let k = 0; k < 3; k++) {
            if (p[k]! < min[k]!) min[k] = p[k]!;
            if (p[k]! > max[k]!) max[k] = p[k]!;
            if (p[k]! < bmin[k]!) bmin[k] = p[k]!;
            if (p[k]! > bmax[k]!) bmax[k] = p[k]!;
          }
        }
      }
      if (Number.isFinite(bmin[0])) box = { min: bmin, max: bmax };
    }
    // A node reached twice (instanced) keeps its first place in the tree.
    if (!structNodes[i]) structNodes[i] = { index: i, name: n.name, parent: parentIndex, children: n.children, mesh: n.mesh, world, box, extras: n.extras };
    for (const c of n.children) walk(c, world, i);
    visiting.delete(i);
  };
  for (const r of roots) walk(r, IDENTITY, null);
  if (triangles === 0) issues.push(error("model.empty", meshes.length ? "The default scene draws no triangles (no node uses a mesh)." : "The model has no meshes."));
  if (triangles > limits.maxTriangles) issues.push(error("model.triangles", `About ${triangles} triangles; at most ${limits.maxTriangles}. Decimate it.`));
  else if (triangles > limits.warnTriangles) issues.push(warning("model.triangles", `About ${triangles} triangles: heavy for a CPU render, and the detail is lost at low resolution.`));
  const bounds = Number.isFinite(min[0]) ? { min: min as [number, number, number], max: max as [number, number, number], size: [max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!] as [number, number, number] } : null;
  if (bounds) {
    const sorted = [...bounds.size].sort((a, b) => b - a);
    if (sorted[1]! > 0 && sorted[0]! / sorted[1]! > 20) issues.push(warning("model.proportions", `Odd proportions (${bounds.size.map((s) => s.toPrecision(3)).join(" × ")}): it will be tiny or cropped in frame.`));
  }
  if (images.some(Boolean)) issues.push(warning("model.textures_replaced", "The style replaces materials with its own shading: detail painted into textures (text, logos) is lost."));
  if (arr(json.skins).length) issues.push(warning("model.skins", "Skinned meshes are drawn in their rest pose."));
  structureOut.value = { roots, nodes: structNodes, materials: materialInfo, meshMaterials: meshes.map((m) => m.mats), bounds };
  return {
    format: glb ? "glb" : "gltf",
    generator: typeof asset?.generator === "string" ? asset.generator.slice(0, 120) : null,
    triangles,
    vertices,
    meshes: meshes.length,
    primitives,
    nodes: nodes.length,
    materials: materials.map((m, i) => (isObj(m) && typeof m.name === "string" ? m.name.slice(0, 60) : `material ${i}`)),
    textures: textures.length,
    images: images.filter((i): i is NonNullable<typeof i> => Boolean(i)),
    animations: arr(json.animations).length,
    skins: arr(json.skins).length,
    bounds,
  };
}

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

function readMaterial(m: unknown, index: number): ModelMaterial {
  const o = isObj(m) ? m : {};
  const pbr = isObj(o.pbrMetallicRoughness) ? o.pbrMetallicRoughness : {};
  const ext = isObj(o.extensions) ? o.extensions : {};
  const strength = isObj(ext.KHR_materials_emissive_strength) ? num(ext.KHR_materials_emissive_strength.emissiveStrength, 1) : 1;
  const base = nums(pbr.baseColorFactor, 4) ?? [1, 1, 1, 1];
  const emissive = nums(o.emissiveFactor, 3) ?? [0, 0, 0];
  const mode = o.alphaMode === "BLEND" || o.alphaMode === "MASK" ? o.alphaMode : "OPAQUE";
  return {
    index,
    name: typeof o.name === "string" ? o.name.slice(0, 120) : null,
    baseColor: base.map((v) => Math.max(0, Math.min(1, v))) as [number, number, number, number],
    metallic: Math.max(0, Math.min(1, num(pbr.metallicFactor, 1))),
    roughness: Math.max(0, Math.min(1, num(pbr.roughnessFactor, 1))),
    emissive: emissive.map((v) => Math.max(0, v)) as [number, number, number],
    emissiveStrength: Math.max(0, strength),
    alphaMode: mode,
    textured: isObj(pbr.baseColorTexture),
    unlit: isObj(ext.KHR_materials_unlit),
    extras: isObj(o.extras) ? o.extras : null,
  };
}

/** The default scene of a checked model: nodes with model-space transforms and boxes, materials, and what each mesh uses. Null when the model fails its checks. */
export function readModelStructure(bytes: Uint8Array, limits: ModelLimits = MODEL_LIMITS): ModelStructure | null {
  const r = inspectModel(bytes, limits);
  return r.ok ? (r.structure ?? null) : null;
}
