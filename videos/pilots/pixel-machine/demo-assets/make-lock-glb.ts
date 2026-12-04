// The demo's machine: a pin-tumbler lock as a GLB, designed in code the way
// Claude would on claude.ai (three.js geometry, no style knowledge beyond the
// guide). Plain, arbitrary colours on purpose: the Pixel Machine style must
// restyle them (blue paint, brass, red and steel pins, a named "spring"
// material, a gold key, a black keyway). Units are millimetres, so the style
// also has to scale it.
//
//   npx tsx videos/pilots/pixel-machine/demo-assets/make-lock-glb.ts videos/pilots/pixel-machine/demo-assets/pin-tumbler-lock.glb

import { writeFileSync } from "node:fs";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// ------------------------------------------------------------------ a tiny glTF writer

type Mat = { name: string; color: string; metallic?: number; roughness?: number; emissive?: string };
type Node = { name: string; geometry?: THREE.BufferGeometry; material?: number; position?: [number, number, number]; rotation?: [number, number, number]; children?: Node[]; extras?: Record<string, unknown> };

function writeGlb(root: Node, materials: Mat[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const views: object[] = [];
  const accessors: object[] = [];
  const meshes: object[] = [];
  const nodes: object[] = [];
  const pushView = (data: ArrayBufferView, target: number) => {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const pad = (4 - (bytes.byteLength % 4)) % 4;
    chunks.push(bytes, new Uint8Array(pad));
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, target });
    offset += bytes.byteLength + pad;
    return views.length - 1;
  };
  const mesh = (g: THREE.BufferGeometry, material: number) => {
    const geo = g.index ? g : g.setIndex([...Array(g.attributes.position!.count).keys()]);
    const pos = new Float32Array(geo.attributes.position!.array);
    const nor = new Float32Array(geo.attributes.normal!.array);
    const idx = new Uint32Array(geo.index!.array);
    const box = new THREE.Box3().setFromBufferAttribute(geo.attributes.position as THREE.BufferAttribute);
    accessors.push({ bufferView: pushView(pos, 34962), componentType: 5126, count: pos.length / 3, type: "VEC3", min: box.min.toArray(), max: box.max.toArray() });
    const p = accessors.length - 1;
    accessors.push({ bufferView: pushView(nor, 34962), componentType: 5126, count: nor.length / 3, type: "VEC3" });
    const n = accessors.length - 1;
    accessors.push({ bufferView: pushView(idx, 34963), componentType: 5125, count: idx.length, type: "SCALAR" });
    meshes.push({ primitives: [{ attributes: { POSITION: p, NORMAL: n }, indices: accessors.length - 1, material }] });
    return meshes.length - 1;
  };
  const add = (n: Node): number => {
    const out: Record<string, unknown> = { name: n.name };
    if (n.position) out.translation = n.position;
    if (n.rotation) out.rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(...n.rotation)).toArray();
    if (n.extras) out.extras = n.extras;
    if (n.geometry) out.mesh = mesh(n.geometry, n.material ?? 0);
    nodes.push(out);
    const i = nodes.length - 1;
    if (n.children?.length) out.children = n.children.map(add);
    return i;
  };
  const rootIndex = add(root);
  const bin = new Uint8Array(offset);
  let o = 0;
  for (const c of chunks) {
    bin.set(c, o);
    o += c.byteLength;
  }
  const json = {
    asset: { version: "2.0", generator: "make-lock-glb.ts (three.js geometry)" },
    scene: 0,
    scenes: [{ nodes: [rootIndex] }],
    nodes,
    meshes,
    materials: materials.map((m) => {
      const c = new THREE.Color(m.color); // linear, as glTF stores base colours
      const e = m.emissive ? new THREE.Color(m.emissive) : null;
      return { name: m.name, pbrMetallicRoughness: { baseColorFactor: [c.r, c.g, c.b, 1], metallicFactor: m.metallic ?? 0, roughnessFactor: m.roughness ?? 0.6 }, ...(e ? { emissiveFactor: [e.r, e.g, e.b] } : {}) };
    }),
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: views,
    accessors,
  };
  let jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  jsonBytes = new Uint8Array([...jsonBytes, ...new Array((4 - (jsonBytes.length % 4)) % 4).fill(0x20)]);
  const total = 12 + 8 + jsonBytes.length + 8 + bin.length;
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true);
  v.setUint32(4, 2, true);
  v.setUint32(8, total, true);
  v.setUint32(12, jsonBytes.length, true);
  v.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  v.setUint32(20 + jsonBytes.length, bin.length, true);
  v.setUint32(24 + jsonBytes.length, 0x004e4942, true);
  out.set(bin, 28 + jsonBytes.length);
  return out;
}

// ------------------------------------------------------------------ the lock (mm)

THREE.ColorManagement.enabled = true;
const materials: Mat[] = [
  { name: "Housing paint", color: "#3A6FD8" }, // 0 a plain blue
  { name: "Brass plug", color: "#E8B84A" }, // 1
  { name: "Red pins", color: "#D83A3A" }, // 2 key pins
  { name: "Steel", color: "#A0A0A0", metallic: 1, roughness: 0.3 }, // 3 driver pins
  { name: "spring", color: "#5C7CFA", metallic: 1 }, // 4 named after the style's role
  { name: "Key brass", color: "#D4AF37", metallic: 1, roughness: 0.35 }, // 5
  { name: "Keyway black", color: "#181818" }, // 6
  { name: "Lamp", color: "#103010", emissive: "#40FF80" }, // 7 a glowing green lamp
];

const PLUG_R = 8;
const SHEAR = PLUG_R; // the shear line: the top of the plug
const PIN_R = 1.7;
const PIN_X = [-12, -6, 0, 6, 12];
/** Cut depths of the right key: how high each key pin is lifted (mm). */
const LIFT = [3.5, 1.5, 4.5, 2.5, 3.5];
const KEY_PIN_LEN = [5, 7, 4, 6, 5];

/** A cylinder along y, its base at y0. */
const pin = (len: number, y0: number) => new THREE.CylinderGeometry(PIN_R, PIN_R, len, 16).translate(0, y0 + len / 2, 0);
/** A coil spring along y from y0 to y1. */
const spring = (y0: number, y1: number) => {
  const turns = 6;
  const pts = Array.from({ length: turns * 16 + 1 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * 1.5, y0 + ((y1 - y0) * i) / (turns * 16), Math.sin(a) * 1.5);
  });
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 16, 0.45, 6, false);
};

// Housing: a block over and around the plug, with the pin chambers above it.
const housing = new RoundedBoxGeometry(34, 34, 22, 4, 3).translate(0, 7, 0);
// A status lamp on the housing's front, lit green.
const lamp = new THREE.SphereGeometry(2.2, 16, 12).translate(-11, 18, 11);
// Plug: a cylinder along x, with a face at the front (-x) and its keyway slot.
const plug = new THREE.CylinderGeometry(PLUG_R, PLUG_R, 32, 32).rotateZ(Math.PI / 2);
const face = new THREE.CylinderGeometry(PLUG_R + 1.2, PLUG_R + 1.2, 2, 32).rotateZ(Math.PI / 2).translate(-17, 0, 0);
const keyway = new THREE.BoxGeometry(0.6, 9, 2.6).translate(-18.2, -1, 0);

const stacks: Node[] = PIN_X.map((x, i) => {
  // With the right key in, each key pin is lifted so its top meets the shear line.
  const keyPinBase = SHEAR - KEY_PIN_LEN[i]!;
  const driverLen = 6;
  return {
    name: `Pin Stack ${i + 1}`,
    position: [x, 0, 0],
    children: [
      { name: `Key Pin ${i + 1}`, geometry: pin(KEY_PIN_LEN[i]!, keyPinBase), material: 2 },
      { name: `Driver Pin ${i + 1}`, geometry: pin(driverLen, SHEAR), material: 3 },
      { name: `Spring ${i + 1}`, geometry: spring(SHEAR + driverLen, SHEAR + driverLen + 8), material: 4 },
    ],
  };
});

// The key: a blade with five cuts under the pins, and a round bow.
const blade = new THREE.Shape();
const top = (x: number) => {
  // Blade top under each pin: lower where the cut is deep (bigger lift = shallower cut).
  for (let i = 0; i < PIN_X.length; i++) if (Math.abs(x - PIN_X[i]!) <= 2) return SHEAR - KEY_PIN_LEN[i]! - 0.01;
  return 3.4;
};
blade.moveTo(-36, -4);
blade.lineTo(15, -4);
blade.lineTo(17, -1);
for (let x = 16; x >= -16; x -= 1) blade.lineTo(x, Math.min(3.4, top(x)));
blade.lineTo(-36, 3.4);
blade.closePath();
const bladeGeo = new THREE.ExtrudeGeometry(blade, { depth: 2.2, bevelEnabled: false }).translate(0, 0, -1.1);
bladeGeo.computeVertexNormals();
const bow = new THREE.TorusGeometry(7, 2.6, 10, 28).translate(-44, -0.5, 0);
const bowHub = new THREE.CylinderGeometry(4.6, 4.6, 2.6, 24).rotateX(Math.PI / 2).translate(-44, -0.5, 0);

const lock: Node = {
  name: "Pin Tumbler Lock",
  children: [
    { name: "Housing", geometry: housing, material: 0, extras: { shell: true }, children: [{ name: "Lamp", geometry: lamp, material: 7 }] },
    {
      name: "Plug",
      extras: { shell: true }, // x-ray shows the key pins and the shear line inside it
      children: [
        { name: "Plug Body", geometry: plug, material: 1 },
        { name: "Plug Face", geometry: face, material: 1 },
        { name: "Keyway", geometry: keyway, material: 6 },
      ],
    },
    { name: "Pins", children: stacks, extras: { internal: true } },
    { name: "Key", children: [{ name: "Blade", geometry: bladeGeo, material: 5 }, { name: "Bow", geometry: bow, material: 5 }, { name: "Bow Hub", geometry: bowHub, material: 5 }] },
  ],
};

const out = process.argv[2] ?? "pin-tumbler-lock.glb";
const bytes = writeGlb(lock, materials);
writeFileSync(out, bytes);
console.log(`${out}: ${bytes.byteLength} bytes`);
