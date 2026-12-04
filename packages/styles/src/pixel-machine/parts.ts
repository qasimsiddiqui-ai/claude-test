// The Pixel Machine parts kit: the parts Claude assembles objects from, as
// JSON data (ADR-0002: an asset is description, never code). Each part names
// a palette role, never a colour; the style restyles every part with its toon
// ramp, outlines, dither and glow at render time. Worker-safe: schema, checks
// and a summary, no geometry.
//
// Units: world units (the RSA padlock body is 2.4 wide). Angles in degrees.
// +y is up, +z faces the camera's default front, +x is to the right.

import { z } from "zod";
import { FONT5_CHARS } from "./font";
import { ROLE_IDS, ROLES } from "./palette";
import { SLAB_GLYPHS } from "./slab-font";

export const PARTS_KIT_ID = "pixel-machine";
/** Upload limits for one parts-kit object. */
export const PARTS_LIMITS = {
  /** Largest JSON file, in bytes. */
  maxBytes: 64 * 1024,
  maxParts: 150,
  /** Estimated triangles: above `warnTriangles` a warning, above `maxTriangles` an error (the worker renders on a CPU). */
  warnTriangles: 40_000,
  maxTriangles: 90_000,
  maxDepth: 8,
  /** Largest coordinate or size, in world units. */
  maxExtent: 20,
} as const;

const n = (min: number, max: number) => z.number().min(min).max(max);
const Vec3 = z.tuple([n(-20, 20), n(-20, 20), n(-20, 20)]);
const Size = (max = 20) => n(0.005, max);
export const AxisSchema = z.enum(["x", "y", "z"]).describe("The axis the part runs along or turns about");

/** Most wheels a counter part draws. */
export const COUNTER_MAX_WHEELS = 40;
/** Wheels a counter shows at rest unless it says otherwise. */
export const COUNTER_REST_WHEELS = 8;
/** Wheels a counter shows at rest. */
export const counterRestWheels = (p: { wheels: number; rest?: number }) => Math.min(p.wheels, p.rest ?? COUNTER_REST_WHEELS);

export const PART_ID = /^[a-z][a-z0-9-]{0,31}$/;
const PartIdSchema = z.string().regex(PART_ID, "Part ids are lower-case words with dashes, e.g. \"left-gear\"").describe('Unique id, lower-case with dashes, e.g. "left-gear". Scenes refer to parts by it (labels, motions, show/hide)');

const common = {
  id: PartIdSchema,
  name: z.string().min(1).max(32).optional().describe("What the part is, for people reading the JSON"),
  parent: PartIdSchema.optional().describe("Id of the part (usually a group) this one is attached to: its position, rotation and scale are relative to the parent"),
  position: Vec3.optional().describe("[x, y, z] relative to the parent (default [0, 0, 0])"),
  rotation: z.tuple([n(-360, 360), n(-360, 360), n(-360, 360)]).optional().describe("[x, y, z] rotation in degrees, applied x then y then z"),
  scale: z.union([n(0.01, 20), Vec3]).optional().describe("Uniform scale, or [x, y, z]"),
  shell: z.boolean().optional().describe("Part of the outer shell: it turns x-ray (a pale outline with sparse dither) when a scene sets xray"),
  internal: z.boolean().optional().describe("Inside the shell: drawn only while the shell is x-ray, or when a scene shows it"),
  hidden: z.boolean().optional().describe("Not drawn until a scene shows it (keys, envelopes, things that arrive later)"),
  anchor: Vec3.optional().describe("Local point that labels point at and the camera aims at (default the part's origin)"),
};

const role = z.enum(ROLE_IDS).describe(`Palette role: ${ROLE_IDS.join(", ")}. The style picks the colours; parts never carry colours`);

const kinds = {
  box: z
    .strictObject({
      ...common,
      kind: z.literal("box"),
      role,
      size: z.tuple([Size(), Size(), Size()]).describe("[width, height, depth]"),
      radius: n(0, 2).optional().describe("Corner rounding (0: sharp). At most half the smallest side"),
    })
    .describe("Housing or block: a box, rounded with radius"),
  cylinder: z
    .strictObject({
      ...common,
      kind: z.literal("cylinder"),
      role,
      radius: Size(10),
      radiusTop: n(0, 10).optional().describe("Top radius when it tapers (default = radius)"),
      height: Size(),
      axis: AxisSchema.optional().describe("Axis of the cylinder (default y: standing up)"),
      segments: z.number().int().min(6).max(48).optional().describe("Sides (default 24); 6 makes a hex nut"),
    })
    .describe("Cylindrical housing, drum, collar, battery cell, axle hub"),
  cone: z
    .strictObject({ ...common, kind: z.literal("cone"), role, radius: Size(10), height: Size(), axis: AxisSchema.optional().describe("Axis; the tip points to + (default y: up)"), segments: z.number().int().min(3).max(48).optional() })
    .describe("Cone: a chuck nose, a pointer (3 segments makes a triangular pointer), a funnel"),
  disc: z
    .strictObject({ ...common, kind: z.literal("disc"), role, radius: Size(10), thickness: Size(5), axis: AxisSchema.optional().describe("Axis the disc faces along (default z: facing the camera)") })
    .describe("Flat disc: a plate, a lid, a coin, a lens, an escutcheon"),
  shaft: z
    .strictObject({ ...common, kind: z.literal("shaft"), role, radius: Size(2), length: Size(), axis: AxisSchema.optional().describe("Axis (default x)") })
    .describe("A thin rod: axle, pin, piston rod, bit"),
  ring: z
    .strictObject({
      ...common,
      kind: z.literal("ring"),
      role,
      radius: Size(10).describe("Radius of the ring's centre line"),
      tube: Size(2).describe("Thickness of the tube"),
      arc: n(10, 360).optional().describe("Degrees of the ring drawn (default 360). Below 360 it is an arc starting on +x and turning counter-clockwise"),
      axis: AxisSchema.optional().describe("Axis the ring turns about (default z: facing the camera)"),
    })
    .describe("Torus ring or arc: an O-ring, a staple, a collar, a handle"),
  shackle: z
    .strictObject({
      ...common,
      kind: z.literal("shackle"),
      role,
      width: Size(10).describe("Distance between the two legs' centres"),
      legLength: Size(10).describe("Length of each straight leg below the arc"),
      thickness: Size(2).describe("Diameter of the bar"),
    })
    .describe("U-shaped shackle: two legs joined by a half ring on top; its origin is the bottom of the left leg"),
  gear: z
    .strictObject({
      ...common,
      kind: z.literal("gear"),
      role,
      teeth: z.number().int().min(6).max(120).describe("Tooth count: two gears mesh when they share the module and their centres are module × (teeth1 + teeth2) / 2 apart"),
      module: n(0.005, 0.3).describe("Tooth size: pitch radius = module × teeth / 2"),
      thickness: Size(3),
      hole: n(0, 5).optional().describe("Radius of the centre hole (0 for none)"),
      axis: AxisSchema.optional().describe("Axis it turns about (default z: facing the camera)"),
    })
    .describe("Spur gear with a tooth count; spin it with a motion to show meshing"),
  spring: z
    .strictObject({
      ...common,
      kind: z.literal("spring"),
      role,
      radius: Size(5).describe("Radius of the coil"),
      wire: Size(1).describe("Radius of the wire"),
      coils: z.number().min(1).max(30),
      length: Size(),
      axis: AxisSchema.optional().describe("Axis the coil runs along (default x)"),
    })
    .describe("Coil spring"),
  screw: z
    .strictObject({
      ...common,
      kind: z.literal("screw"),
      role,
      radius: Size(1),
      length: Size(5),
      head: n(0, 2).optional().describe("Head radius (default 1.8 × radius)"),
      axis: AxisSchema.optional().describe("Axis; the head is at the + end (default z: head facing the camera)"),
    })
    .describe("Screw or bolt with a slotted head"),
  rivet: z.strictObject({ ...common, kind: z.literal("rivet"), role, radius: Size(1) }).describe("Dome rivet facing +z"),
  sphere: z.strictObject({ ...common, kind: z.literal("sphere"), role, radius: Size(10) }).describe("Ball: bearings, knobs, the end of a lever"),
  screen: z
    .strictObject({
      ...common,
      kind: z.literal("screen"),
      role: role.optional().describe("Default screen (mint LCD)"),
      size: z.tuple([Size(10), Size(10)]).describe("[width, height] of the glass, facing +z"),
      text: z.string().max(10).optional().describe("What it shows at rest, in the 5×7 pixel face (capitals, digits, symbols). Motions change it per scene"),
      digits: z.number().int().min(1).max(10).optional().describe("Character cells (default 5); unlit cells show ghost 8s"),
    })
    .describe("LCD screen with pixel text; it glows"),
  dial: z
    .strictObject({
      ...common,
      kind: z.literal("dial"),
      role: role.optional().describe("Face colour role (default cream)"),
      radius: Size(5),
      ticks: z.number().int().min(4).max(64).optional().describe("Tick marks around the face (default 32)"),
      label: z.string().max(4).optional().describe("Tiny text on the face in the 3×5 face, e.g. \"MOD\""),
      knurl: z.boolean().optional().describe("A knurled gunmetal ring around the face (default true)"),
    })
    .describe("Combination dial / gauge face facing +z; turn it with a spin or move motion"),
  label: z
    .strictObject({
      ...common,
      kind: z.literal("label"),
      role: role.describe("Colour role of the letters (gold, cream, body, dark…)"),
      text: z.string().min(1).max(16),
      height: Size(5).describe("Letter height in world units"),
      font: z.enum(["slab", "pixel"]).optional().describe("slab (chunky serif, default) or pixel (5×7)"),
      outline: z.boolean().optional().describe("Dark ink outline around the letters (default false)"),
    })
    .describe("Printed or stamped text on a surface, facing +z: a brand plate, a number, a warning"),
  counter: z
    .strictObject({
      ...common,
      kind: z.literal("counter"),
      role: role.optional().describe("Colour role of the digit wheels (default cream); the housing is trim and the end caps body"),
      wheels: z.number().int().min(1).max(COUNTER_MAX_WHEELS).describe(`Most wheels it can show (at most ${COUNTER_MAX_WHEELS}); a number with more digits runs off the left end`),
      rest: z.number().int().min(1).max(COUNTER_MAX_WHEELS).optional().describe("Wheels shown at rest, all reading 0 (default 8, at most `wheels`)"),
      radius: Size(2).describe("Radius of a wheel"),
      width: Size(2).describe("Width of one wheel along x (the bank grows by this per digit)"),
    })
    .describe(
      'Drum counter (odometer): a bank of digit wheels in a gunmetal housing, its origin at the right end cap, the wheels running to the left along -x. A `digits` motion grows it a wheel per digit and spins the live wheels like an odometer running through tries; the bank can run off the frame',
    ),
  group: z
    .strictObject({ ...common, kind: z.literal("group") })
    .describe("An empty part that holds others (parts name it as `parent`): moving, turning or exploding the group moves them all, and its origin is their pivot"),
};

export const PartSchema = z.discriminatedUnion("kind", [
  kinds.box,
  kinds.cylinder,
  kinds.cone,
  kinds.disc,
  kinds.shaft,
  kinds.ring,
  kinds.shackle,
  kinds.gear,
  kinds.spring,
  kinds.screw,
  kinds.rivet,
  kinds.sphere,
  kinds.screen,
  kinds.dial,
  kinds.label,
  kinds.counter,
  kinds.group,
]);
export type Part = z.infer<typeof PartSchema>;
export type PartKind = Part["kind"];
export const PART_KINDS = Object.keys(kinds) as PartKind[];

export const ExplodeSchema = z
  .strictObject({
    parts: z
      .array(
        z.strictObject({
          part: PartIdSchema.describe("The part (or group) that slides out"),
          offset: Vec3.describe("How far it slides, in its parent's space, when fully exploded"),
          rotate: z.tuple([n(-360, 360), n(-360, 360), n(-360, 360)]).optional().describe("Extra rotation in degrees when fully exploded"),
          order: z.number().int().min(0).max(20).optional().describe("Parts with a lower order move first (default 0)"),
        }),
      )
      .min(1)
      .max(40),
    seconds: n(0.2, 4).optional().describe("How long each part takes to slide (default 0.8)"),
    stagger: n(0, 2).optional().describe("Delay between one order and the next (default 0.15)"),
  })
  .describe("The exploded view: how each part slides out of the housing along its axis, in which order, and how fast. A scene's `explode` (0 assembled, 1 exploded) plays it");
export type Explode = z.infer<typeof ExplodeSchema>;

export const PartsObjectSchema = z
  .strictObject({
    kit: z.literal(PARTS_KIT_ID).describe(`Always "${PARTS_KIT_ID}"`),
    name: z.string().min(1).max(48).describe('What the object is, e.g. "RSA padlock"'),
    parts: z.array(PartSchema).min(1).max(PARTS_LIMITS.maxParts).describe("Every part. Parents must be listed before their children"),
    explode: ExplodeSchema.optional(),
  })
  .describe("A parts-kit object for the Pixel Machine style: parts assembled with transforms, each with a palette role, plus how it explodes");
export type PartsObject = z.infer<typeof PartsObjectSchema>;

export type PartsIssue = { severity: "error" | "warning"; code: string; message: string; path?: (string | number)[] };

// ---------------------------------------------------------------------------
// Geometry estimates (no three.js here)

/** Rough triangle count of a part as the renderer builds it. */
export function estimateTriangles(p: Part): number {
  switch (p.kind) {
    case "box":
      return p.radius ? 3 * 3 * 6 * 2 * 4 + 200 : 12;
    case "cylinder":
      return (p.segments ?? 24) * 4;
    case "cone":
      return (p.segments ?? 24) * 2;
    case "disc":
      return 32 * 4;
    case "shaft":
      return 12 * 4;
    case "ring":
      return 12 * Math.max(8, Math.round(((p.arc ?? 360) / 360) * 32)) * 2;
    case "shackle":
      return 14 * 4 * 2 + 12 * 28 * 2;
    case "gear":
      return p.teeth * 4 * 4 + p.teeth * 8;
    case "spring":
      return Math.round(p.coils * 20) * 6 * 2;
    case "screw":
      return 16 * 4 * 2 + 40;
    case "rivet":
      return 10 * 8;
    case "sphere":
      return 16 * 12 * 2;
    case "screen":
    case "label":
      return 2;
    case "dial":
      return 32 * 2 + (p.knurl === false ? 0 : 40 * 16);
    case "counter":
      return p.wheels * 24 * 4 + 400;
    case "group":
      return 0;
  }
}

/** Half extents of a part's own shape, before transforms (for bounds). */
function halfExtents(p: Part): [number, number, number] {
  const along = (axis: "x" | "y" | "z" | undefined, def: "x" | "y" | "z", r: number, half: number): [number, number, number] => {
    const a = axis ?? def;
    return a === "x" ? [half, r, r] : a === "y" ? [r, half, r] : [r, r, half];
  };
  switch (p.kind) {
    case "box":
      return [p.size[0] / 2, p.size[1] / 2, p.size[2] / 2];
    case "cylinder":
      return along(p.axis, "y", Math.max(p.radius, p.radiusTop ?? 0), p.height / 2);
    case "cone":
      return along(p.axis, "y", p.radius, p.height / 2);
    case "disc":
      return along(p.axis, "z", p.radius, p.thickness / 2);
    case "shaft":
      return along(p.axis, "x", p.radius, p.length / 2);
    case "ring":
      return along(p.axis, "z", p.radius + p.tube, p.tube);
    case "shackle":
      return [p.width / 2 + p.thickness / 2, (p.legLength + p.width / 2 + p.thickness / 2) / 2, p.thickness / 2];
    case "gear": {
      const r = (p.module * p.teeth) / 2 + p.module;
      return along(p.axis, "z", r, p.thickness / 2);
    }
    case "spring":
      return along(p.axis, "x", p.radius + p.wire, p.length / 2);
    case "screw":
      return along(p.axis, "z", p.head ?? p.radius * 1.8, p.length / 2);
    case "rivet":
    case "sphere":
      return [p.radius, p.radius, p.radius];
    case "screen":
      return [p.size[0] / 2, p.size[1] / 2, 0.01];
    case "dial":
      return [p.radius * 1.15, p.radius * 1.15, 0.06];
    case "label":
      return [(p.height * p.text.length) / 2, p.height / 2, 0.01];
    case "counter":
      return [(counterRestWheels(p) * p.width) / 2 + p.width * 0.25, p.radius * 1.15, p.radius * 1.1];
    case "group":
      return [0, 0, 0];
  }
}

/** Centre of a part's own shape relative to its origin (only the shackle's and the counter's origins are not their centres). */
const shapeCenter = (p: Part): [number, number, number] =>
  p.kind === "shackle" ? [p.width / 2, (p.legLength + p.width / 2 + p.thickness / 2) / 2, 0] : p.kind === "counter" ? [(-counterRestWheels(p) * p.width) / 2, 0, 0] : [0, 0, 0];

type M3 = [number, number, number, number, number, number, number, number, number];
const mul = (a: M3, b: M3): M3 => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];
const apply = (m: M3, v: [number, number, number]): [number, number, number] => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
const D2R = Math.PI / 180;
/** Rotation matrix of Euler angles in degrees, order XYZ (three.js's default). */
const euler = (r: readonly number[] | undefined): M3 => {
  const [x, y, z] = (r ?? [0, 0, 0]).map((d) => d * D2R) as [number, number, number];
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  const rx: M3 = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const ry: M3 = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const rz: M3 = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  return mul(mul(rx, ry), rz);
};
const scaleM = (s: Part["scale"]): M3 => {
  const [x, y, z] = typeof s === "number" ? [s, s, s] : (s ?? [1, 1, 1]);
  return [x, 0, 0, 0, y, 0, 0, 0, z];
};

export type Bounds = { min: [number, number, number]; max: [number, number, number]; center: [number, number, number]; radius: number };

/**
 * World positions and the bounding box of the object at rest (assembled, no
 * motions). The bounds count what is drawn at rest: not hidden parts (or
 * parts inside hidden groups); internal parts count. Unknown parents are
 * treated as the root (checkPartsObject reports them).
 */
export function restPose(obj: PartsObject): { world: Map<string, { position: [number, number, number]; m: M3 }>; bounds: Bounds } {
  const byId = new Map(obj.parts.map((p) => [p.id, p]));
  const world = new Map<string, { position: [number, number, number]; m: M3 }>();
  const resolve = (p: Part, depth = 0): { position: [number, number, number]; m: M3 } => {
    const hit = world.get(p.id);
    if (hit) return hit;
    const parent = p.parent && p.parent !== p.id && depth < 32 ? byId.get(p.parent) : undefined;
    const base = parent ? resolve(parent, depth + 1) : { position: [0, 0, 0] as [number, number, number], m: [1, 0, 0, 0, 1, 0, 0, 0, 1] as M3 };
    const local = apply(base.m, (p.position ?? [0, 0, 0]) as [number, number, number]);
    const out = { position: [base.position[0] + local[0], base.position[1] + local[1], base.position[2] + local[2]] as [number, number, number], m: mul(mul(base.m, euler(p.rotation)), scaleM(p.scale)) };
    world.set(p.id, out);
    return out;
  };
  const hiddenAt = (p: Part, depth = 0): boolean => Boolean(p.hidden) || (depth < 32 && !!p.parent && p.parent !== p.id && !!byId.get(p.parent) && hiddenAt(byId.get(p.parent)!, depth + 1));
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of obj.parts) {
    const w = resolve(p);
    if (p.kind === "group" || hiddenAt(p)) continue;
    const h = halfExtents(p);
    const o = shapeCenter(p);
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const c = apply(w.m, [o[0] + h[0] * sx, o[1] + h[1] * sy, o[2] + h[2] * sz]);
          for (let i = 0; i < 3; i++) {
            min[i] = Math.min(min[i]!, w.position[i]! + c[i]!);
            max[i] = Math.max(max[i]!, w.position[i]! + c[i]!);
          }
        }
  }
  if (!Number.isFinite(min[0])) return { world, bounds: { min: [0, 0, 0], max: [0, 0, 0], center: [0, 0, 0], radius: 1 } };
  const center = [0, 1, 2].map((i) => (min[i]! + max[i]!) / 2) as [number, number, number];
  const radius = Math.max(0.1, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2);
  return { world, bounds: { min, max, center, radius } };
}

// ---------------------------------------------------------------------------
// Checks

const SLAB_CHARS = new Set(Object.keys(SLAB_GLYPHS[14]));
const PIXEL_CHARS = new Set([...FONT5_CHARS]);

/** Upload checks for a parsed parts-kit object (the schema already passed). */
export function checkPartsObject(obj: PartsObject): PartsIssue[] {
  const issues: PartsIssue[] = [];
  const err = (code: string, message: string, path?: (string | number)[]) => issues.push({ severity: "error", code, message, path });
  const warn = (code: string, message: string, path?: (string | number)[]) => issues.push({ severity: "warning", code, message, path });

  const index = new Map<string, number>();
  obj.parts.forEach((p, i) => {
    if (index.has(p.id)) err("parts.duplicate_id", `Two parts are called "${p.id}". Part ids must be unique.`, ["parts", i, "id"]);
    else index.set(p.id, i);
  });
  obj.parts.forEach((p, i) => {
    if (!p.parent) return;
    const pi = index.get(p.parent);
    if (pi === undefined) err("parts.unknown_parent", `"${p.id}" names parent "${p.parent}", which is not a part.`, ["parts", i, "parent"]);
    else if (pi >= i) err("parts.parent_order", `"${p.id}" is listed before its parent "${p.parent}". List parents first.`, ["parts", i, "parent"]);
  });
  // Depth (cycles cannot happen once parents come first, but guard anyway).
  const depthOf = (id: string, seen = new Set<string>()): number => {
    if (seen.has(id)) return Infinity;
    seen.add(id);
    const p = obj.parts[index.get(id) ?? -1];
    return p?.parent ? 1 + depthOf(p.parent, seen) : 0;
  };
  obj.parts.forEach((p, i) => {
    const d = depthOf(p.id);
    if (d === Infinity) err("parts.cycle", `"${p.id}" is its own ancestor.`, ["parts", i, "parent"]);
    else if (d > PARTS_LIMITS.maxDepth) err("parts.too_deep", `"${p.id}" is nested ${d} groups deep; at most ${PARTS_LIMITS.maxDepth}.`, ["parts", i, "parent"]);
  });

  obj.parts.forEach((p, i) => {
    if (p.kind === "box" && p.radius && p.radius > Math.min(...p.size) / 2)
      err("parts.radius", `"${p.id}": radius ${p.radius} is more than half its smallest side (${Math.min(...p.size)}).`, ["parts", i, "radius"]);
    if (p.kind === "screen" && p.text) {
      const bad = [...p.text.toUpperCase()].filter((c) => !PIXEL_CHARS.has(c));
      if (bad.length) warn("parts.screen_chars", `"${p.id}": the pixel face has no ${[...new Set(bad)].map((c) => `"${c}"`).join(", ")}; they show as blanks.`, ["parts", i, "text"]);
      if (p.text.length > (p.digits ?? 5)) warn("parts.screen_overflow", `"${p.id}": "${p.text}" has ${p.text.length} characters but the screen has ${p.digits ?? 5} cells; only the last ${p.digits ?? 5} show.`, ["parts", i, "text"]);
    }
    if (p.kind === "label") {
      const set = p.font === "pixel" ? PIXEL_CHARS : SLAB_CHARS;
      const bad = [...p.text.toUpperCase()].filter((c) => !set.has(c));
      if (bad.length) warn("parts.label_chars", `"${p.id}": the ${p.font ?? "slab"} face has no ${[...new Set(bad)].map((c) => `"${c}"`).join(", ")}; they show as blanks.`, ["parts", i, "text"]);
    }
    if (p.kind === "counter" && p.rest !== undefined && p.rest > p.wheels)
      warn("parts.counter_rest", `"${p.id}": rest (${p.rest}) is more than its ${p.wheels} wheels; it shows ${p.wheels}.`, ["parts", i, "rest"]);
    if (p.kind === "gear" && p.hole && p.hole >= (p.module * p.teeth) / 2 - p.module * 1.2)
      err("parts.gear_hole", `"${p.id}": the hole (${p.hole}) is wider than the gear's body.`, ["parts", i, "hole"]);
  });

  const exploded = new Set<string>();
  obj.explode?.parts.forEach((e, i) => {
    if (!index.has(e.part)) err("parts.explode_unknown", `explode names "${e.part}", which is not a part.`, ["explode", "parts", i, "part"]);
    if (exploded.has(e.part)) err("parts.explode_duplicate", `explode lists "${e.part}" twice.`, ["explode", "parts", i, "part"]);
    exploded.add(e.part);
  });

  const tris = obj.parts.reduce((s, p) => s + estimateTriangles(p), 0);
  if (tris > PARTS_LIMITS.maxTriangles)
    err("parts.too_complex", `About ${tris} triangles; at most ${PARTS_LIMITS.maxTriangles}. Use fewer gear teeth, spring coils or rounded boxes.`, ["parts"]);
  else if (tris > PARTS_LIMITS.warnTriangles) warn("parts.complex", `About ${tris} triangles: it renders slowly on a CPU worker. Fewer gear teeth or spring coils help.`, ["parts"]);

  if (obj.parts.every((p) => p.kind === "group" || p.hidden || p.internal)) warn("parts.nothing_visible", "Every part is hidden or internal: the object looks empty until a scene shows something.", ["parts"]);

  // Proportions: the camera frames the object's bounds, so a part much smaller
  // than the whole falls below one pixel at normal framing.
  const { bounds } = restPose(obj);
  const span = Math.max(...bounds.max.map((v, i) => v - bounds.min[i]!));
  if (span > 14) warn("parts.large", `The object spans ${span.toFixed(1)} units; the kit is tuned for objects about 2-6 units across (the camera still frames it, but outlines and pixels are sized for that scale).`, ["parts"]);
  if (span > 0 && span < 0.5) warn("parts.small", `The object spans only ${span.toFixed(2)} units; build it about 2-6 units across so parts are more than a pixel thick.`, ["parts"]);
  obj.parts.forEach((p, i) => {
    if (p.kind === "group" || p.kind === "screen" || p.kind === "label") return;
    const h = halfExtents(p);
    const s = typeof p.scale === "number" ? p.scale : Math.min(...(p.scale ?? [1, 1, 1]));
    const thin = Math.min(...h) * 2 * s;
    if (span > 0 && thin < span / 200)
      warn("parts.too_thin", `"${p.id}" is ${thin.toFixed(3)} thick, under one pixel when the whole object is in frame. Make it thicker or leave it out.`, ["parts", i]);
  });
  return issues;
}

export type PartsSummary = {
  name: string;
  parts: number;
  byKind: Record<string, number>;
  ids: string[];
  shells: string[];
  internals: string[];
  hidden: string[];
  explodes: string[];
  triangles: number;
  bounds: Bounds;
};

export function summarizeParts(obj: PartsObject): PartsSummary {
  const byKind: Record<string, number> = {};
  for (const p of obj.parts) byKind[p.kind] = (byKind[p.kind] ?? 0) + 1;
  return {
    name: obj.name,
    parts: obj.parts.length,
    byKind,
    ids: obj.parts.map((p) => p.id),
    shells: obj.parts.filter((p) => p.shell).map((p) => p.id),
    internals: obj.parts.filter((p) => p.internal).map((p) => p.id),
    hidden: obj.parts.filter((p) => p.hidden).map((p) => p.id),
    explodes: obj.explode?.parts.map((e) => e.part) ?? [],
    triangles: obj.parts.reduce((s, p) => s + estimateTriangles(p), 0),
    bounds: restPose(obj).bounds,
  };
}

/** Parse and check a parts-kit object from JSON text or a value: the upload path. */
export function validatePartsObject(input: unknown): { ok: boolean; object?: PartsObject; issues: PartsIssue[] } {
  let value = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch (e) {
      return { ok: false, issues: [{ severity: "error", code: "parts.json", message: `Not valid JSON: ${(e as Error).message}` }] };
    }
  }
  const parsed = PartsObjectSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.slice(0, 20).map((i) => {
        const path = i.path.filter((p): p is string | number => typeof p !== "symbol");
        return { severity: "error" as const, code: `parts.schema.${i.code}`, message: `${path.join(".") || "(object)"}: ${i.message}`, path };
      }),
    };
  }
  const issues = checkPartsObject(parsed.data);
  return { ok: !issues.some((i) => i.severity === "error"), object: parsed.data, issues };
}

/** Kit facts for get_style: every kind and role with what it is for. */
export function partsKitInfo() {
  return {
    id: PARTS_KIT_ID,
    kinds: PART_KINDS.map((k) => ({ kind: k, description: kinds[k].description ?? "" })),
    roles: ROLE_IDS.map((r) => ({ role: r, description: ROLES[r].description })),
    limits: PARTS_LIMITS,
  };
}

export const partsJsonSchema = () => z.toJSONSchema(PartsObjectSchema, { io: "input", unrepresentable: "any" });
