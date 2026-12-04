// Builds three.js nodes from a parts-kit object (pure data from the asset),
// restyling every part: its palette role picks the material, never the asset.
// Each part becomes a transform node; its shape hangs under it, oriented by
// its axis; child parts hang under their parent's node.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { pixelMachineStyle as pm } from "@studio/formats";
import { roleMaterial, type Shared, type Uniform } from "./materials";
import { dialTexture, lcdTexture, textDecal, wheelTexture } from "./textures";

const PAL = pm.PALETTE;
const D2R = Math.PI / 180;

export type PartNode = {
  part: pm.Part;
  node: THREE.Object3D;
  rest: { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 };
  /** Local axis the part spins about. */
  axis: "x" | "y" | "z";
  screen?: { set: (text: string, red?: boolean) => void; digits: number; text: string };
  /** A drum counter: show `shown` wheels (fractional: the last one grows in) and turn wheel i by turns(i). */
  counter?: { max: number; rest: number; set: (shown: number, turns: (i: number) => number) => void };
  materials: THREE.ShaderMaterial[];
};

export type BuiltObject = {
  root: THREE.Group;
  nodes: Map<string, PartNode>;
  /** Materials of a part and everything under it (for flashes). */
  subtreeMaterials: (id: string) => THREE.ShaderMaterial[];
  /** World position of a part's anchor, now. */
  anchorOf: (id: string, out: THREE.Vector3) => THREE.Vector3 | null;
  bounds: pm.Bounds;
};

/** Gear outline extruded along z (from videos/rsa-engineered). */
export const gearGeometry = (teeth: number, module: number, depth: number, holeR = 0) => {
  const r = (module * teeth) / 2;
  const ra = r + module * 0.95;
  const rr = r - module * 1.15;
  const p = (Math.PI * 2) / teeth;
  const shape = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a = i * p;
    const pts: [number, number][] = [
      [rr, a - 0.3 * p],
      [ra, a - 0.14 * p],
      [ra, a + 0.14 * p],
      [rr, a + 0.3 * p],
    ];
    pts.forEach(([rad, ang], k) => {
      const x = Math.cos(ang) * rad;
      const y = Math.sin(ang) * rad;
      if (i === 0 && k === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
  }
  shape.closePath();
  if (holeR > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, holeR, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
};

/** Turn a geometry built along `from` so it runs along `to`. */
const orient = (g: THREE.BufferGeometry, from: "x" | "y" | "z", to: "x" | "y" | "z") => {
  if (from === to) return g;
  const v = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
  const q = new THREE.Quaternion().setFromUnitVectors(v[from], v[to]);
  g.applyQuaternion(q);
  return g;
};

const defaultAxis = (p: pm.Part): "x" | "y" | "z" => {
  switch (p.kind) {
    case "cylinder":
    case "cone":
      return p.axis ?? "y";
    case "shaft":
    case "spring":
      return p.axis ?? "x";
    case "disc":
    case "ring":
    case "gear":
    case "screw":
      return p.axis ?? "z";
    default:
      return "z";
  }
};

/** Every material gets its own opacity uniform, so a fade motion can dither one part (and what hangs under it) out. */
export function buildObject(obj: pm.PartsObject, shared: Shared, fades: { xray: Uniform<number> }): BuiltObject {
  const root = new THREE.Group();
  const nodes = new Map<string, PartNode>();
  const mat = (role: pm.Role, shell: boolean, o: { map?: THREE.Texture; side?: THREE.Side } = {}) =>
    roleMaterial(shared, role, { opacity: { value: 1 }, xray: shell ? fades.xray : undefined, ...o });

  for (const p of obj.parts) {
    const node = new THREE.Group();
    node.name = p.id;
    const parent = p.parent ? nodes.get(p.parent)?.node : undefined;
    (parent ?? root).add(node);
    if (p.position) node.position.set(...p.position);
    if (p.rotation) node.rotation.set(p.rotation[0] * D2R, p.rotation[1] * D2R, p.rotation[2] * D2R);
    if (p.scale !== undefined) {
      if (typeof p.scale === "number") node.scale.setScalar(p.scale);
      else node.scale.set(...p.scale);
    }
    const materials: THREE.ShaderMaterial[] = [];
    const shell = Boolean(p.shell);
    const add = (g: THREE.BufferGeometry, m: THREE.ShaderMaterial) => {
      const mesh = new THREE.Mesh(g, m);
      node.add(mesh);
      materials.push(m);
      return mesh;
    };
    const axis = defaultAxis(p);
    let screen: PartNode["screen"];
    let counter: PartNode["counter"];

    switch (p.kind) {
      case "box": {
        const [w, h, d] = p.size;
        add(p.radius ? new RoundedBoxGeometry(w, h, d, 3, p.radius) : new THREE.BoxGeometry(w, h, d), mat(p.role, shell));
        break;
      }
      case "cylinder":
        add(orient(new THREE.CylinderGeometry(p.radiusTop ?? p.radius, p.radius, p.height, p.segments ?? 24), "y", axis), mat(p.role, shell));
        break;
      case "cone":
        add(orient(new THREE.ConeGeometry(p.radius, p.height, p.segments ?? 24), "y", axis), mat(p.role, shell));
        break;
      case "disc":
        add(orient(new THREE.CylinderGeometry(p.radius, p.radius, p.thickness, 32), "y", axis), mat(p.role, shell));
        break;
      case "shaft":
        add(orient(new THREE.CylinderGeometry(p.radius, p.radius, p.length, 12), "y", axis), mat(p.role, shell));
        break;
      case "ring": {
        const segs = Math.max(8, Math.round(((p.arc ?? 360) / 360) * 32));
        add(orient(new THREE.TorusGeometry(p.radius, p.tube, 10, segs, (p.arc ?? 360) * D2R), "z", axis), mat(p.role, shell));
        break;
      }
      case "shackle": {
        const m = mat(p.role, shell);
        const r = p.thickness / 2;
        const leg = new THREE.CylinderGeometry(r, r, p.legLength, 14);
        leg.translate(0, p.legLength / 2, 0);
        add(leg, m);
        const leg2 = leg.clone();
        leg2.translate(p.width, 0, 0);
        add(leg2, m);
        const arc = new THREE.TorusGeometry(p.width / 2, r, 12, 28, Math.PI);
        arc.translate(p.width / 2, p.legLength, 0);
        add(arc, m);
        break;
      }
      case "gear":
        add(orient(gearGeometry(p.teeth, p.module, p.thickness, p.hole ?? 0), "z", axis), mat(p.role, shell));
        break;
      case "spring": {
        const N = Math.max(24, Math.round(p.coils * 20));
        const pts = Array.from({ length: N + 1 }, (_, i) => {
          const u = i / N;
          const a = u * Math.PI * 2 * p.coils;
          return new THREE.Vector3(-p.length / 2 + p.length * u, Math.sin(a) * p.radius, Math.cos(a) * p.radius);
        });
        add(orient(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N, p.wire, 6, false), "x", axis), mat(p.role, shell));
        break;
      }
      case "screw": {
        const m = mat(p.role, shell);
        const head = p.head ?? p.radius * 1.8;
        const shaftG = new THREE.CylinderGeometry(p.radius, p.radius * 0.7, p.length, 12);
        add(orient(shaftG, "y", axis), m);
        const hg = new THREE.CylinderGeometry(head, head, p.radius * 1.4, 16);
        hg.translate(0, p.length / 2 + p.radius * 0.7, 0);
        add(orient(hg, "y", axis), m);
        const slot = new THREE.BoxGeometry(head * 1.6, p.radius * 0.5, p.radius * 0.5);
        slot.translate(0, p.length / 2 + p.radius * 1.4, 0);
        add(orient(slot, "y", axis), mat("dark", shell));
        break;
      }
      case "rivet":
        add(new THREE.SphereGeometry(p.radius, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), mat(p.role, shell));
        break;
      case "sphere":
        add(new THREE.SphereGeometry(p.radius, 16, 12), mat(p.role, shell));
        break;
      case "screen": {
        const digits = p.digits ?? 5;
        const lcd = lcdTexture(digits);
        add(new THREE.PlaneGeometry(p.size[0], p.size[1]), mat(p.role ?? "screen", shell, { map: lcd.tex }));
        const text = p.text ?? "";
        lcd.set(text);
        screen = { set: lcd.set, digits, text };
        break;
      }
      case "dial": {
        const role = p.role ?? "cream";
        const face = dialTexture(p.ticks ?? 32, p.label, (pm.ROLES[role] as pm.RoleLook).ramp[3]);
        if (p.knurl !== false) {
          const teeth = 40;
          add(gearGeometry(teeth, (p.radius * 1.2 * 2) / teeth, 0.12, 0), mat("trim", shell));
        }
        const m = roleMaterial(shared, "screen", { opacity: { value: 1 }, xray: shell ? fades.xray : undefined, map: face.tex });
        m.uniforms.uTint!.value = new THREE.Color("#FFFFFF");
        const f = add(new THREE.CircleGeometry(p.radius, 32), m);
        f.position.z = 0.065;
        break;
      }
      case "label": {
        const look = pm.ROLES[p.role] as pm.RoleLook;
        const color = p.role === "dark" ? PAL.cardInk : look.ramp[3];
        const d = textDecal(p.text, { color, outline: p.outline ? PAL.ink : undefined, font: p.font ?? "slab" });
        const h = p.height / d.letterShare;
        const m = roleMaterial(shared, "screen", { opacity: { value: 1 }, xray: shell ? fades.xray : undefined, map: d.tex, side: THREE.DoubleSide });
        m.uniforms.uTint!.value = new THREE.Color("#FFFFFF");
        add(new THREE.PlaneGeometry(h * d.aspect, h), m);
        break;
      }
      case "counter": {
        const W = p.width;
        const r = p.radius;
        const max = p.wheels;
        const rest = pm.counterRestWheels(p);
        const wheelMat = mat(p.role ?? "cream", shell, { map: wheelTexture().tex });
        const wheelGeo = new THREE.CylinderGeometry(r, r, W * 0.86, 24);
        wheelGeo.rotateY(-0.044 * Math.PI * 2); // digit 0 faces the camera at rest
        wheelGeo.rotateZ(Math.PI / 2); // axis along x
        const wheels = Array.from({ length: max }, (_, i) => {
          const w = add(wheelGeo, wheelMat);
          w.position.set(-(i + 0.5) * W, 0, 0);
          return w;
        });
        const housingGeo = new RoundedBoxGeometry(1, r * 3, r * 1.8, 2, Math.min(0.08, r * 0.16));
        housingGeo.translate(-0.5, 0, 0);
        const housing = add(housingGeo, mat("trim", shell));
        housing.position.set(W * 0.16, 0, -r * 0.8);
        const capGeo = new RoundedBoxGeometry(r * 0.32, r * 3.32, r * 2, 2, Math.min(0.06, r * 0.12));
        const capMat = mat("body", shell);
        const rightCap = add(capGeo, capMat);
        rightCap.position.set(W * 0.16, 0, -r * 0.72);
        const leftCap = add(capGeo, capMat);
        const set = (shown: number, turns: (i: number) => number) => {
          const n = Math.max(0, Math.min(max, shown));
          const full = Math.floor(n);
          wheels.forEach((w, i) => {
            w.visible = i < Math.ceil(n);
            const part = i === full ? n - full : 1;
            w.scale.set(1, Math.max(0.05, part), Math.max(0.05, part));
            w.rotation.x = -turns(i) * Math.PI * 2;
          });
          const len = n * W + W * 0.32;
          housing.scale.x = Math.max(0.05, len);
          leftCap.position.set(W * 0.16 - len, 0, -r * 0.72);
        };
        set(rest, () => 0);
        counter = { max, rest, set };
        break;
      }
      case "group":
        break;
    }
    nodes.set(p.id, {
      part: p,
      node,
      rest: { position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone() },
      axis,
      screen,
      counter,
      materials,
    });
  }

  const subtree = new Map<string, THREE.ShaderMaterial[]>();
  const subtreeMaterials = (id: string) => {
    let hit = subtree.get(id);
    if (!hit) {
      hit = [];
      nodes.get(id)?.node.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (m instanceof THREE.ShaderMaterial && "uFlash" in m.uniforms) hit!.push(m);
      });
      subtree.set(id, hit);
    }
    return hit;
  };
  const anchorOf = (id: string, out: THREE.Vector3) => {
    const n = nodes.get(id);
    if (!n) return null;
    const a = n.part.anchor;
    out.set(a?.[0] ?? 0, a?.[1] ?? 0, a?.[2] ?? 0);
    if (!a && n.part.kind === "shackle") out.set(n.part.width / 2, n.part.legLength + n.part.width / 2, 0);
    return n.node.localToWorld(out);
  };
  return { root, nodes, subtreeMaterials, anchorOf, bounds: pm.restPose(obj).bounds };
}
