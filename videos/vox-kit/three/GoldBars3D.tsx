// A stack of line-art gold bars (trapezoid "Good Delivery" prisms) that grows
// as a number is spoken: `count` bars are placed layer by layer, and the
// fractional part of `count` is the next bar dropping into place. One
// instanced mesh for the fills and one fat-line draw call for all edges, so a
// few hundred bars stay cheap on SwiftShader. `ghost` draws translucent
// outlines only, for estimated / unreported amounts.

import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import type { Vec3 } from "./Stage";

export type BarDims = { w: number; d: number; h: number; topW: number; topD: number };
export const BAR: BarDims = { w: 1, d: 0.5, h: 0.22, topW: 0.84, topD: 0.36 };

const corners = (b: BarDims): Vec3[] => {
  const [w, d, tw, td] = [b.w / 2, b.d / 2, b.topW / 2, b.topD / 2];
  return [
    [-w, 0, -d], [w, 0, -d], [w, 0, d], [-w, 0, d],
    [-tw, b.h, -td], [tw, b.h, -td], [tw, b.h, td], [-tw, b.h, td],
  ];
};
const FACES = [
  [0, 3, 2, 1], // bottom
  [4, 5, 6, 7], // top
  [3, 7, 6, 2], // front (+z)
  [1, 5, 4, 0], // back
  [2, 6, 5, 1], // right
  [0, 4, 7, 3], // left
];
const EDGES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

/** Flat-shaded trapezoid prism (non-indexed, so every face has its own normal). */
export const barGeometry = (b: BarDims = BAR) => {
  const c = corners(b);
  const pos: number[] = [];
  for (const [a, bb, cc, d] of FACES) for (const i of [a, bb, cc, a, cc, d]) pos.push(...c[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
};

export type StackLayout = {
  /** Bars along X per layer. */
  cols: number;
  /** Bars along Z per layer. */
  rows: number;
  gap?: number;
  /** Each layer shrinks by this many bars on each side (pyramid); 0 = straight stack. */
  taper?: number;
};

/** Slot positions (bar base centres) for up to `n` bars, filling each layer back-to-front, then up. */
export const stackSlots = (n: number, L: StackLayout, b: BarDims = BAR): Vec3[] => {
  const gap = L.gap ?? 0.06;
  const out: Vec3[] = [];
  let layer = 0;
  while (out.length < n) {
    const t = (L.taper ?? 0) * layer;
    const cols = Math.max(1, L.cols - 2 * t);
    const rows = Math.max(1, L.rows - 2 * t);
    const sx = b.w + gap;
    const sz = b.d + gap;
    for (let r = 0; r < rows && out.length < n; r++) {
      for (let c = 0; c < cols && out.length < n; c++) {
        out.push([(c - (cols - 1) / 2) * sx, layer * (b.h + 0.012), (r - (rows - 1) / 2) * sz]);
      }
    }
    layer++;
    if (layer > 400) break;
  }
  return out;
};

export const GoldBars3D: React.FC<{
  /** Bars shown; the fractional part is the next bar dropping in. */
  count: number;
  /** Capacity (geometry is sized once). */
  max: number;
  layout: StackLayout;
  /** Skip the first `skip` slots (to stack ghosts on top of a solid stack). */
  skip?: number;
  position?: Vec3;
  rotationY?: number;
  scale?: number;
  fill?: string;
  edge?: string;
  edgeWidth?: number;
  opacity?: number;
  /** Outline-only, translucent: estimates. */
  ghost?: boolean;
  /** Height (world units) a new bar drops from. */
  drop?: number;
  dims?: BarDims;
}> = ({ count, max, layout, skip = 0, position = [0, 0, 0], rotationY = 0, scale = 1, fill = "#C9A227", edge = "#FFFFFF", edgeWidth = 1.8, opacity = 1, ghost = false, drop = 1.6, dims = BAR }) => {
  const geo = useMemo(() => barGeometry(dims), [dims]);
  const slots = useMemo(() => stackSlots(max + skip, layout, dims).slice(skip), [max, skip, layout.cols, layout.rows, layout.gap, layout.taper, dims]);
  const mat = useMemo(() => new THREE.MeshLambertMaterial({ color: fill, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), []);
  mat.color.set(fill);
  mat.transparent = ghost || opacity < 1;
  mat.opacity = (ghost ? 0.14 : 1) * opacity;
  mat.depthWrite = !ghost;
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, max));
    m.frustumCulled = false;
    return m;
  }, [geo, mat, max]);
  const lineMat = useMemo(() => new LineMaterial({ color: 0xffffff, linewidth: 2, transparent: true, depthWrite: false }), []);
  lineMat.color.set(edge);
  lineMat.linewidth = edgeWidth;
  lineMat.opacity = (ghost ? 0.75 : 0.95) * opacity;
  const lines = useMemo(() => {
    const g = new LineSegmentsGeometry();
    g.setPositions(new Float32Array(Math.max(1, max) * EDGES.length * 6));
    const s = new LineSegments2(g, lineMat);
    s.frustumCulled = false;
    return s;
  }, [max, lineMat]);
  useEffect(() => () => {
    lines.geometry.dispose();
    mesh.dispose();
  }, [lines, mesh]);
  useEffect(() => () => {
    geo.dispose();
    mat.dispose();
    lineMat.dispose();
  }, [geo, mat, lineMat]);

  // place bars for this frame
  const n = Math.min(max, Math.max(0, count));
  const whole = Math.floor(n);
  const frac = n - whole;
  const visible = Math.min(max, whole + (frac > 0 ? 1 : 0));
  const c = corners(dims);
  const m4 = new THREE.Matrix4();
  const buf = (lines.geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;
  const arr = buf.array as Float32Array;
  for (let i = 0; i < visible; i++) {
    const [x, y, z] = slots[i];
    // the dropping bar eases down from `drop` above its slot
    const k = i < whole ? 1 : frac;
    const fall = (1 - (1 - (1 - k) * (1 - k))) * drop; // ease-out landing
    const yy = y + fall;
    m4.makeTranslation(x, yy, z);
    mesh.setMatrixAt(i, m4);
    let o = i * EDGES.length * 6;
    for (const [a, b] of EDGES) {
      arr[o++] = c[a][0] + x; arr[o++] = c[a][1] + yy; arr[o++] = c[a][2] + z;
      arr[o++] = c[b][0] + x; arr[o++] = c[b][1] + yy; arr[o++] = c[b][2] + z;
    }
  }
  mesh.count = visible;
  mesh.instanceMatrix.needsUpdate = true;
  buf.needsUpdate = true;
  (lines.geometry as LineSegmentsGeometry).instanceCount = visible * EDGES.length;
  mesh.visible = lines.visible = visible > 0 && opacity > 0;
  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={scale}>
      <primitive object={mesh} />
      <primitive object={lines} />
    </group>
  );
};

/** World-space top of a stack holding `n` bars (for pinning labels). */
export const stackTop = (n: number, layout: StackLayout, dims: BarDims = BAR) => {
  if (n <= 0) return 0;
  const s = stackSlots(Math.ceil(n), layout, dims);
  return s[s.length - 1][1] + dims.h;
};
