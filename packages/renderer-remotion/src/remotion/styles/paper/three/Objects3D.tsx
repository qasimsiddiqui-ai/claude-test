// Stacks of line-art objects built from a number: gold bars, coins, banknote
// bundles, crates, barrels or plain blocks. `count` objects are placed layer
// by layer (towers for coins and barrels); the fractional part of `count` is
// the next object dropping into place. One instanced mesh for the fills and
// one fat-line draw call for every edge, so a few hundred objects stay cheap
// on SwiftShader. `ghost` draws translucent outlines: estimates. Ported from
// the hand-made gold video's GoldBars3D and generalised.

import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import type { Vec3 } from "./Stage";

export type ObjectKind = "gold-bar" | "coin" | "banknote" | "crate" | "barrel" | "block";

type Shape = { geo: THREE.BufferGeometry; edges: Float32Array; size: Vec3; tower: boolean };

/** Flat-shaded trapezoid prism: a Good Delivery bar. */
const barGeometry = () => {
  const [w, d, h, tw, td] = [0.5, 0.25, 0.22, 0.42, 0.18];
  const c: Vec3[] = [
    [-w, 0, -d], [w, 0, -d], [w, 0, d], [-w, 0, d],
    [-tw, h, -td], [tw, h, -td], [tw, h, td], [-tw, h, td],
  ];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [3, 7, 6, 2], [1, 5, 4, 0], [2, 6, 5, 1], [0, 4, 7, 3]];
  const pos: number[] = [];
  for (const [a, b, cc, dd] of faces) for (const i of [a!, b!, cc!, a!, cc!, dd!]) pos.push(...c[i]!);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
};

const edgesOf = (g: THREE.BufferGeometry, threshold = 30, extra: number[] = []) => {
  const e = new THREE.EdgesGeometry(g, threshold);
  const arr = Array.from(e.getAttribute("position").array as Float32Array);
  e.dispose();
  return new Float32Array([...arr, ...extra]);
};

const ring = (r: number, y: number, n: number) => {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const b = ((i + 1) / n) * Math.PI * 2;
    out.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(b) * r, y, Math.sin(b) * r);
  }
  return out;
};

const SHAPES: Record<ObjectKind, () => Shape> = {
  "gold-bar": () => {
    const geo = barGeometry();
    return { geo, edges: edgesOf(geo), size: [1, 0.234, 0.5], tower: false };
  },
  coin: () => {
    const geo = new THREE.CylinderGeometry(0.3, 0.3, 0.07, 22).translate(0, 0.035, 0);
    return { geo, edges: edgesOf(geo, 20, ring(0.24, 0.071, 22)), size: [0.66, 0.075, 0.66], tower: true };
  },
  banknote: () => {
    const geo = new THREE.BoxGeometry(0.9, 0.14, 0.42).translate(0, 0.07, 0);
    // The paper band round the middle of the bundle.
    const band = [-0.09, 0.141, -0.211, -0.09, 0.141, 0.211, 0.09, 0.141, -0.211, 0.09, 0.141, 0.211, -0.09, 0.0, 0.211, -0.09, 0.141, 0.211, 0.09, 0.0, 0.211, 0.09, 0.141, 0.211];
    return { geo, edges: edgesOf(geo, 30, band), size: [0.94, 0.15, 0.46], tower: false };
  },
  crate: () => {
    const geo = new THREE.BoxGeometry(0.7, 0.7, 0.7).translate(0, 0.35, 0);
    const s = 0.351;
    const planks = [-s, 0.233, s, s, 0.233, s, -s, 0.467, s, s, 0.467, s, -s, 0.0, s, s, 0.7, s, s, 0.233, -s, s, 0.233, s, s, 0.467, -s, s, 0.467, s];
    return { geo, edges: edgesOf(geo, 30, planks), size: [0.74, 0.72, 0.74], tower: false };
  },
  barrel: () => {
    const geo = new THREE.CylinderGeometry(0.3, 0.3, 0.8, 18).translate(0, 0.4, 0);
    return { geo, edges: edgesOf(geo, 20, [...ring(0.305, 0.22, 18), ...ring(0.305, 0.58, 18)]), size: [0.66, 0.82, 0.66], tower: true };
  },
  block: () => {
    const geo = new THREE.BoxGeometry(0.6, 0.6, 0.6).translate(0, 0.3, 0);
    return { geo, edges: edgesOf(geo), size: [0.66, 0.62, 0.66], tower: false };
  },
};

/** Footprint of a stack of `n` objects: columns along X, rows along Z, per layer. */
/**
 * Columns and rows of a stack's layers. `narrow` (several stacks side by side in a tall frame):
 * two columns, the same objects per layer in more rows, so a stack runs back into the picture
 * (up the tall frame) rather than across it.
 */
export const footprint = (n: number, kind: ObjectKind, narrow = false) => {
  const f = footprintOf(n, kind);
  return narrow && f.cols > 2 && kind !== "coin" && kind !== "barrel" ? { cols: 2, rows: Math.ceil((f.cols * f.rows) / 2) } : f;
};

const footprintOf = (n: number, kind: ObjectKind) => {
  if (kind === "coin" || kind === "barrel") {
    const towers = n <= 8 ? 1 : n <= 40 ? 4 : n <= 120 ? 9 : 16;
    const side = Math.round(Math.sqrt(towers));
    return { cols: side, rows: side };
  }
  if (n <= 12) return { cols: 3, rows: 2 };
  if (n <= 40) return { cols: 3, rows: 4 };
  if (n <= 120) return { cols: 4, rows: 5 };
  return { cols: 6, rows: 6 };
};

/** Slot positions (base centres), filling each layer back to front, then up. */
export const stackSlots = (n: number, kind: ObjectKind, narrow = false): Vec3[] => {
  const shape = SHAPES[kind]();
  shape.geo.dispose();
  const { cols, rows } = footprint(n, kind, narrow);
  const [sx, sy, sz] = shape.size;
  const gap = 0.05;
  const out: Vec3[] = [];
  for (let layer = 0; out.length < n && layer < 500; layer++) {
    for (let r = 0; r < rows && out.length < n; r++) for (let c = 0; c < cols && out.length < n; c++) out.push([(c - (cols - 1) / 2) * (sx + gap), layer * (sy + 0.004), (r - (rows - 1) / 2) * (sz + gap)]);
  }
  return out;
};

/** World size of a full stack: width (X), height, depth (Z). */
export const stackSize = (n: number, kind: ObjectKind, narrow = false): Vec3 => {
  const shape = SHAPES[kind]();
  shape.geo.dispose();
  const { cols, rows } = footprint(n, kind, narrow);
  const layers = Math.ceil(n / (cols * rows));
  return [cols * (shape.size[0] + 0.05), layers * shape.size[1], rows * (shape.size[2] + 0.05)];
};

export const Objects3D: React.FC<{
  kind: ObjectKind;
  count: number;
  max: number;
  position?: Vec3;
  fill: string;
  edge: string;
  ghost?: boolean;
  drop?: number;
  edgeWidth?: number;
  /** Multiplies the fill and edge opacity (the faint outline of the full stack before it fills). */
  opacity?: number;
  /** A narrower footprint (see footprint). */
  narrow?: boolean;
}> = ({ kind, count, max, position = [0, 0, 0], fill, edge, ghost = false, drop = 1.4, edgeWidth = 1.8, opacity = 1, narrow = false }) => {
  const shape = useMemo(() => SHAPES[kind](), [kind]);
  const slots = useMemo(() => stackSlots(Math.max(1, max), kind, narrow), [max, kind, narrow]);
  const mat = useMemo(() => new THREE.MeshLambertMaterial({ color: fill, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), []); // eslint-disable-line react-hooks/exhaustive-deps
  mat.color.set(fill);
  mat.transparent = ghost || opacity < 1;
  mat.opacity = (ghost ? 0.12 : 1) * opacity;
  mat.depthWrite = !ghost;
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(shape.geo, mat, Math.max(1, max));
    m.frustumCulled = false;
    return m;
  }, [shape, mat, max]);
  const lineMat = useMemo(() => new LineMaterial({ color: 0xffffff, linewidth: 2, transparent: true, depthWrite: false }), []);
  lineMat.color.set(edge);
  lineMat.linewidth = edgeWidth;
  lineMat.opacity = (ghost ? 0.7 : 0.95) * opacity;
  const per = shape.edges.length;
  const lines = useMemo(() => {
    const g = new LineSegmentsGeometry();
    g.setPositions(new Float32Array(Math.max(1, max) * per));
    const s = new LineSegments2(g, lineMat);
    s.frustumCulled = false;
    return s;
  }, [max, lineMat, per]);
  useEffect(
    () => () => {
      lines.geometry.dispose();
      mesh.dispose();
    },
    [lines, mesh],
  );
  useEffect(
    () => () => {
      shape.geo.dispose();
      mat.dispose();
      lineMat.dispose();
    },
    [shape, mat, lineMat],
  );

  const n = Math.min(max, Math.max(0, count));
  const whole = Math.floor(n);
  const frac = n - whole;
  const visible = Math.min(max, whole + (frac > 0 ? 1 : 0));
  const m4 = new THREE.Matrix4();
  const buf = (lines.geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;
  const arr = buf.array as Float32Array;
  for (let i = 0; i < visible; i++) {
    const [x, y, z] = slots[i]!;
    const k = i < whole ? 1 : frac;
    const yy = y + (1 - (1 - (1 - k) * (1 - k))) * drop;
    m4.makeTranslation(x, yy, z);
    mesh.setMatrixAt(i, m4);
    const o = i * per;
    for (let j = 0; j < per; j += 3) {
      arr[o + j] = shape.edges[j]! + x;
      arr[o + j + 1] = shape.edges[j + 1]! + yy;
      arr[o + j + 2] = shape.edges[j + 2]! + z;
    }
  }
  mesh.count = visible;
  mesh.instanceMatrix.needsUpdate = true;
  buf.needsUpdate = true;
  (lines.geometry as LineSegmentsGeometry).instanceCount = (visible * per) / 6;
  mesh.visible = lines.visible = visible > 0 && opacity > 0;
  return (
    <group position={position}>
      <primitive object={mesh} />
      <primitive object={lines} />
    </group>
  );
};
