// A 3D model (glTF/GLB) as a Pixel Machine object (ADR-0002: restyled at
// render). The model keeps its shapes and node tree; the style takes over
// everything else:
// - every material becomes a palette role: an explicit role (the material's
//   name or extras.role), glow and screens from emission, glass from blending,
//   metals from metalness and hue, else the role whose toon ramp is nearest to
//   its base colour as people see it (OKLab);
// - every node becomes a part (a group) the script can name: its id is the
//   node's name in lower-case words with dashes;
// - it is scaled and centred to the padlock's size, so camera moves and the
//   workshop frame it like a parts-kit object, and every node's space is in
//   the style's units (motion and explode offsets read like a parts object's);
// - it explodes by node: the first level of the tree with two or more nodes
//   slides away from its biggest node (which stays), further the further out
//   it sits.
// Pure and Worker-safe: the app, the checks and the renderer share it.

import { isGlb, linearToSrgb, makePalette, nearestIndex, oklch, readModelStructure, type Mat4, type ModelMaterial, type ModelStructure } from "@studio/assets";
import { ROLES, type Role } from "./palette";
import type { Bounds, Part, PartsIssue, PartsObject } from "./parts";
import { PARTS_KIT_ID, PART_ID } from "./parts";

/** Radius a model is scaled to: the RSA padlock's, which the workshop and camera were tuned around. */
export const MODEL_RADIUS = 2.4;

/** Roles a plain colour can map to (glass, screen and glow need a material that says so; springs are a part kind's colour). */
export const COLOR_ROLES: Role[] = ["body", "trim", "metal", "accent", "accent2", "gold", "copper", "cream", "green", "dark"];

const rolePalette = (() => {
  const hex: string[] = [];
  const role: { role: Role; band: number }[] = [];
  for (const r of COLOR_ROLES)
    for (const band of [1, 2, 3]) {
      hex.push(ROLES[r].ramp[band]!);
      role.push({ role: r, band });
    }
  return { palette: makePalette(hex), role };
})();

const isRole = (v: unknown): v is Role => typeof v === "string" && v in ROLES;

/** The material's colour in sRGB (0..1). */
export const materialColor = (m: Pick<ModelMaterial, "baseColor">): [number, number, number] => [linearToSrgb(m.baseColor[0]), linearToSrgb(m.baseColor[1]), linearToSrgb(m.baseColor[2])];

export type RoleChoice = { role: Role; why: "named" | "emissive" | "glass" | "metal" | "nearest" };

/**
 * The palette role a material is drawn with. In order: a role it names (its
 * name, "role:<role>", or extras.role), emission (green-blue glows as a
 * screen, anything else as glow), see-through blending (glass), metalness
 * (grey chrome, yellow gold, orange copper), else the nearest colour role.
 */
export function roleForMaterial(m: Pick<ModelMaterial, "name" | "baseColor" | "metallic" | "emissive" | "emissiveStrength" | "alphaMode" | "extras">): RoleChoice {
  const named = m.name?.trim().toLowerCase().replace(/^(role|pm)[:_ -]/, "");
  if (isRole(m.extras?.role)) return { role: m.extras.role as Role, why: "named" };
  if (isRole(named)) return { role: named, why: "named" };
  const e = m.emissive.map((v) => Math.min(1, v * m.emissiveStrength)) as [number, number, number];
  const eLum = 0.2126 * e[0] + 0.7152 * e[1] + 0.0722 * e[2];
  if (eLum > 0.2) {
    const h = oklch([linearToSrgb(e[0]), linearToSrgb(e[1]), linearToSrgb(e[2])]).h;
    return { role: h > 120 && h < 240 ? "screen" : "glow", why: "emissive" };
  }
  if (m.alphaMode === "BLEND" && m.baseColor[3] < 0.7) return { role: "glass", why: "glass" };
  const c = materialColor(m);
  const lch = oklch(c);
  if (m.metallic >= 0.6) {
    if (lch.c < 0.06) return { role: "metal", why: "metal" };
    if (lch.h >= 70 && lch.h < 115) return { role: "gold", why: "metal" };
    if (lch.h >= 25 && lch.h < 70) return { role: "copper", why: "metal" };
  }
  return { role: rolePalette.role[nearestIndex(c, rolePalette.palette)]!.role, why: "nearest" };
}

// ---------------------------------------------------------------- matrices (column-major)

const mul = (a: Mat4, b: Mat4): Mat4 => {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return o;
};
const apply = (m: Mat4, p: readonly number[]): [number, number, number] => [
  m[0]! * p[0]! + m[4]! * p[1]! + m[8]! * p[2]! + m[12]!,
  m[1]! * p[0]! + m[5]! * p[1]! + m[9]! * p[2]! + m[13]!,
  m[2]! * p[0]! + m[6]! * p[1]! + m[10]! * p[2]! + m[14]!,
];
/** Inverse of an affine matrix (null when singular). */
function invertAffine(m: Mat4): Mat4 | null {
  const [a, b, c, d, e, f, g, h, i] = [m[0]!, m[4]!, m[8]!, m[1]!, m[5]!, m[9]!, m[2]!, m[6]!, m[10]!];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-12) return null;
  const k = 1 / det;
  const r = [(e * i - f * h) * k, (c * h - b * i) * k, (b * f - c * e) * k, (f * g - d * i) * k, (a * i - c * g) * k, (c * d - a * f) * k, (d * h - e * g) * k, (b * g - a * h) * k, (a * e - b * d) * k];
  const t = [m[12]!, m[13]!, m[14]!];
  const out: Mat4 = [r[0]!, r[3]!, r[6]!, 0, r[1]!, r[4]!, r[7]!, 0, r[2]!, r[5]!, r[8]!, 0, 0, 0, 0, 1];
  const ti = apply(out, t);
  out[12] = -ti[0];
  out[13] = -ti[1];
  out[14] = -ti[2];
  return out;
}
const linear = (m: Mat4, v: readonly number[]): [number, number, number] => [m[0]! * v[0]! + m[4]! * v[1]! + m[8]! * v[2]!, m[1]! * v[0]! + m[5]! * v[1]! + m[9]! * v[2]!, m[2]! * v[0]! + m[6]! * v[1]! + m[10]! * v[2]!];

// ---------------------------------------------------------------- the object

/** Lower-case words with dashes, as parts-kit ids are. */
export function partIdFor(name: string | null, index: number): string {
  const base = (name ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^[^a-z]+/, "")
    .slice(0, 28)
    .replace(/-+$/, "");
  return base && PART_ID.test(base) ? base : `node-${index}`;
}

export type ModelObject = {
  /** The model as a parts-kit object of groups: ids for labels, motions, show/hide; the explode description. Its parts carry no shapes. */
  object: PartsObject;
  /** Part id of each node by node index (null: not in the default scene). */
  partOf: (string | null)[];
  /** Palette role of each material by index; primitives without a material are body. */
  roles: RoleChoice[];
  /** Model space to the style's space: p' = (p - center) * scale. The renderer applies it to every translation and to the geometry, so node spaces are in the style's units. */
  normalize: { center: [number, number, number]; scale: number };
  /** Bounds in the style's space (centred on the origin, radius MODEL_RADIUS). */
  bounds: Bounds;
  /** The nodes that explode (by part id) and the level they sit at. */
  explodes: string[];
  issues: PartsIssue[];
};

const boxCenter = (b: { min: number[]; max: number[] }): [number, number, number] => [(b.min[0]! + b.max[0]!) / 2, (b.min[1]! + b.max[1]!) / 2, (b.min[2]! + b.max[2]!) / 2];
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** The Pixel Machine object of a model's structure (readModelStructure). */
export function modelObject(s: ModelStructure, name = "Model"): ModelObject {
  const issues: PartsIssue[] = [];
  const nodes = s.nodes;
  const ids = new Set<string>();
  const partOf: (string | null)[] = nodes.map(() => null);
  // Ids in tree order (parents first), unique.
  const order: number[] = [];
  const visit = (i: number) => {
    order.push(i);
    for (const c of nodes[i]?.children ?? []) if (nodes[c]?.parent === i) visit(c);
  };
  s.roots.forEach(visit);
  for (const i of order) {
    let id = partIdFor(nodes[i]!.name, i);
    if (ids.has(id)) {
      let k = 2;
      while (ids.has(`${id.slice(0, 28)}-${k}`)) k++;
      id = `${id.slice(0, 28)}-${k}`;
    }
    ids.add(id);
    partOf[i] = id;
  }

  // Subtree boxes in model space.
  const subtree = new Map<number, { min: number[]; max: number[] }>();
  const boxOf = (i: number): { min: number[]; max: number[] } | null => {
    if (subtree.has(i)) return subtree.get(i)!;
    const n = nodes[i]!;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const add = (b: { min: number[]; max: number[] } | null) => {
      if (!b) return;
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k]!, b.min[k]!);
        max[k] = Math.max(max[k]!, b.max[k]!);
      }
    };
    add(n.box);
    for (const c of n.children) if (nodes[c]?.parent === i) add(boxOf(c));
    const out = Number.isFinite(min[0]) ? { min, max } : null;
    if (out) subtree.set(i, out);
    return out;
  };

  const b = s.bounds ?? { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] };
  const center = boxCenter(b);
  const radius = Math.hypot(...b.size) / 2;
  const scale = radius > 1e-9 ? MODEL_RADIUS / radius : 1;
  if (radius <= 1e-9) issues.push({ severity: "error", code: "model.empty", message: "The model has no size: nothing to draw." });
  const norm = (p: readonly number[]): [number, number, number] => [(p[0]! - center[0]) * scale, (p[1]! - center[1]) * scale, (p[2]! - center[2]) * scale];
  const bmin = norm(b.min);
  const bmax = norm(b.max);
  const bounds: Bounds = { min: bmin, max: bmax, center: [0, 0, 0], radius: Math.max(0.1, radius * scale) };

  // The explode level: the first level of the tree with two or more nodes.
  let level = s.roots;
  while (level.length === 1) {
    const only = nodes[level[0]!]!;
    const kids = only.children.filter((c) => nodes[c]?.parent === only.index);
    if (kids.length === 0) break;
    level = kids;
  }
  // Parts fly away from the core: the biggest node of the level (by box volume) stays put.
  const levelBoxes = level.map((i) => ({ i, bb: boxOf(i) })).filter((x): x is { i: number; bb: { min: number[]; max: number[] } } => Boolean(x.bb));
  const volume = (bb: { min: number[]; max: number[] }) => Math.max(1e-12, (bb.max[0]! - bb.min[0]!) * (bb.max[1]! - bb.min[1]!) * (bb.max[2]! - bb.min[2]!));
  const core = [...levelBoxes].sort((x, y) => volume(y.bb) - volume(x.bb) || x.i - y.i)[0];
  const from = core ? norm(boxCenter(core.bb)) : ([0, 0, 0] as [number, number, number]);
  const moving: { i: number; dir: [number, number, number]; dist: number }[] = [];
  if (level.length >= 2) {
    for (const { i, bb } of levelBoxes) {
      const c = norm(boxCenter(bb));
      const p = [c[0] - from[0], c[1] - from[1], c[2] - from[2]] as [number, number, number];
      const dist = Math.hypot(...p);
      if (i === core?.i || dist < 0.08 * MODEL_RADIUS) continue; // the core stays put
      moving.push({ i, dir: [p[0] / dist, p[1] / dist, p[2] / dist], dist });
    }
  }
  // Outer parts first; four waves at most.
  const ranked = [...moving].sort((x, y) => y.dist - x.dist || x.i - y.i);
  const explodeParts: NonNullable<PartsObject["explode"]>["parts"] = [];
  ranked.forEach((m, k) => {
    // In the style's space: further the further out it sits, at most two radii.
    const reach = Math.min(2 * MODEL_RADIUS, 0.45 * MODEL_RADIUS + 0.6 * m.dist);
    const world: [number, number, number] = [m.dir[0] * reach, m.dir[1] * reach, m.dir[2] * reach];
    // Offsets are in the parent's space. The renderer bakes the normalising scale into every translation and
    // the geometry, so a parent's space is the style's units turned (and scaled) by the model's own transforms.
    const parent = nodes[m.i]!.parent;
    let local = world;
    if (parent !== null) {
      const inv = invertAffine(nodes[parent]!.world);
      if (inv) local = linear(inv, world);
    }
    // (Not the parts kit's ±20 limit: these offsets are in the model's own units.)
    explodeParts.push({ part: partOf[m.i]!, offset: [r3(local[0]), r3(local[1]), r3(local[2])], order: Math.min(3, Math.floor((k * 4) / Math.max(1, ranked.length))) });
  });
  if (level.length < 2) issues.push({ severity: "warning", code: "model.no_explode", message: "The model is one node: it cannot explode. Split it into nodes (one per part) to explode it." });

  const parts: Part[] = order.map((i) => {
    const n = nodes[i]!;
    const ex = n.extras ?? {};
    // The anchor (labels, camera targets): the centre of what the node draws, in its own space.
    const bb = boxOf(i);
    let anchor: [number, number, number] | undefined;
    if (bb) {
      const inv = invertAffine(n.world);
      if (inv) {
        const a = apply(inv, boxCenter(bb)).map((v) => v * scale);
        if (a.every((v) => Math.abs(v) <= 1e6)) anchor = a.map(r3) as [number, number, number];
      }
    }
    return {
      id: partOf[i]!,
      kind: "group",
      ...(n.name ? { name: n.name.slice(0, 32) } : {}),
      ...(n.parent !== null ? { parent: partOf[n.parent]! } : {}),
      ...(anchor ? { anchor } : {}),
      ...(ex.shell === true ? { shell: true } : {}),
      ...(ex.internal === true ? { internal: true } : {}),
      ...(ex.hidden === true ? { hidden: true } : {}),
    } as Part;
  });

  const roles = s.materials.map((m) => roleForMaterial(m));
  const textured = s.materials.filter((m) => m.textured);
  if (textured.length) issues.push({ severity: "warning", code: "model.textured", message: `${textured.length} material${textured.length > 1 ? "s use" : " uses"} a texture; the role comes from the colour factor only, and the texture is not drawn.` });
  const object: PartsObject = {
    kit: PARTS_KIT_ID,
    name: name.slice(0, 48) || "Model",
    parts: parts.length ? parts : [{ id: "model", kind: "group" } as Part],
    ...(explodeParts.length ? { explode: { parts: explodeParts.slice(0, 40), seconds: 0.8, stagger: 0.15 } } : {}),
  };
  return { object, partOf, roles, normalize: { center, scale }, bounds, explodes: explodeParts.map((e) => e.part), issues };
}

/** The model object of GLB or glTF bytes, or null when they fail the model checks. */
export function modelObjectFromBytes(bytes: Uint8Array, name?: string): ModelObject | null {
  const s = readModelStructure(bytes);
  return s ? modelObject(s, name) : null;
}

/** What upload_asset tells Claude about a model in this style: its part ids and each material's role. */
export function describeModel(m: ModelObject, materials: { name: string | null }[]): string[] {
  const ids = m.object.parts.map((p) => p.id);
  return [
    `Part ids (labels, motions, show/hide, camera targets): ${ids.slice(0, 60).join(", ")}${ids.length > 60 ? "…" : ""}`,
    `Materials → palette roles: ${m.roles.map((r, i) => `${materials[i]?.name ?? `material ${i}`} → ${r.role}${r.why === "nearest" ? "" : ` (${r.why})`}`).join("; ") || "none (drawn as body)"}`,
    m.explodes.length ? `Explodes by node: ${m.explodes.join(", ")}` : "Does not explode (one node).",
    `Scaled ×${+m.normalize.scale.toPrecision(3)} to about ${2 * MODEL_RADIUS} units across: motion offsets are in these units (1 unit = ${+(1 / m.normalize.scale).toPrecision(3)} of the model's own).`,
  ];
}

/** The kind of object file a video's meta.object points at: a model (GLB, or glTF JSON) or a parts-kit object (JSON with "kit"). */
export function objectFileKind(bytes: Uint8Array): "model" | "parts" {
  if (isGlb(bytes)) return "model";
  try {
    const v = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown> | null;
    return v && typeof v === "object" && !("kit" in v) && typeof v.asset === "object" ? "model" : "parts";
  } catch {
    return "parts";
  }
}
