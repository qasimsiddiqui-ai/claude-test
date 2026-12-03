// A tilted, extruded line-art map of US states (Albers USA, US Census shapes
// from ../geo/us-states.ts). Each state is a slab whose height, fill and
// outline are set per frame by `styleOf(id)`, so states can rise and fill in
// sync with the narration. An optional hatch overlay marks "claimed" areas.

import React, { useMemo } from "react";
import * as THREE from "three";
import { US_STATES, US_VIEWBOX, type StateShape } from "../geo/us-states";
import { FatLine } from "./lines";
import type { Vec3 } from "./Stage";

export type StateStyle = {
  /** Slab height in world units. */
  h: number;
  fill: string;
  /** Wall colour (defaults to a darker fill). */
  wall?: string;
  edge?: string;
  edgeOpacity?: number;
  edgeWidth?: number;
  /** 0..1 opacity of a diagonal hatch over the top face. */
  hatch?: number;
  hatchColor?: string;
};

export type MapGeom = {
  scale: number;
  /** Albers (x, y-down) -> world (X, 0, Z). */
  toWorld: (x: number, y: number, h?: number) => Vec3;
  /** World point at the visual centre of a state's largest ring, at height h. */
  center: (id: string, h?: number) => Vec3;
  byName: (name: string) => StateShape;
};

const CX = US_VIEWBOX.width / 2;
const CY = US_VIEWBOX.height / 2;

const centroid = (ring: [number, number][]) => {
  let a = 0, x = 0, y = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    const c = x1 * y2 - x2 * y1;
    a += c;
    x += (x1 + x2) * c;
    y += (y1 + y2) * c;
  }
  return [x / (3 * a), y / (3 * a)] as [number, number];
};
const ringArea = (r: [number, number][]) => Math.abs(r.reduce((s, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + x1 * y2 - x2 * y1; }, 0) / 2);

export const makeMapGeom = (scale = 0.01): MapGeom => {
  const toWorld = (x: number, y: number, h = 0): Vec3 => [(x - CX) * scale, h, (y - CY) * scale];
  const byId = new Map(US_STATES.map((s) => [s.id, s]));
  return {
    scale,
    toWorld,
    center: (id, h = 0) => {
      const s = byId.get(id);
      if (!s) throw new Error(`no state ${id}`);
      const big = [...s.rings].sort((a, b) => ringArea(b) - ringArea(a))[0];
      const [x, y] = centroid(big);
      return toWorld(x, y, h);
    },
    byName: (name) => {
      const s = US_STATES.find((x) => x.name === name);
      if (!s) throw new Error(`no state ${name}`);
      return s;
    },
  };
};

let hatchTex: THREE.Texture | null = null;
const hatch = () => {
  if (hatchTex) return hatchTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 64, 64);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 9;
  for (let k = -64; k <= 128; k += 32) {
    ctx.beginPath();
    ctx.moveTo(k, 64);
    ctx.lineTo(k + 64, 0);
    ctx.stroke();
  }
  hatchTex = new THREE.CanvasTexture(c);
  hatchTex.wrapS = hatchTex.wrapT = THREE.RepeatWrapping;
  hatchTex.colorSpace = THREE.SRGBColorSpace;
  return hatchTex;
};

type Built = { id: string; name: string; extrude: THREE.ExtrudeGeometry; cap: THREE.ShapeGeometry; outlines: Vec3[][] };

export const USMap3D: React.FC<{
  geom: MapGeom;
  styleOf: (id: string, name: string) => StateStyle;
  exclude?: string[];
  /** Hatch stripes per world unit. */
  hatchDensity?: number;
}> = ({ geom, styleOf, exclude = ["02", "15"], hatchDensity = 5 }) => {
  const built = useMemo<Built[]>(() => {
    return US_STATES.filter((s) => !exclude.includes(s.id)).map((s) => {
      const shapes = s.rings.map((ring) => {
        const pts = ring.map(([x, y]) => {
          const [X, , Z] = geom.toWorld(x, y);
          return new THREE.Vector2(X, -Z);
        });
        return new THREE.Shape(pts);
      });
      const extrude = new THREE.ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false, curveSegments: 1 });
      extrude.rotateX(-Math.PI / 2);
      const cap = new THREE.ShapeGeometry(shapes);
      cap.rotateX(-Math.PI / 2);
      const outlines = s.rings.map((ring) => ring.map(([x, y]) => geom.toWorld(x, y, 0)));
      return { id: s.id, name: s.name, extrude, cap, outlines };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geom]);
  const tex = hatch();
  tex.repeat.set(hatchDensity, hatchDensity);
  return (
    <group>
      {built.map((b) => {
        const st = styleOf(b.id, b.name);
        const h = Math.max(0.001, st.h);
        const wall = st.wall ?? new THREE.Color(st.fill).multiplyScalar(0.62).getStyle();
        return (
          <group key={b.id}>
            <mesh geometry={b.extrude} scale={[1, h, 1]}>
              <meshLambertMaterial attach="material-0" color={st.fill} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
              <meshLambertMaterial attach="material-1" color={wall} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
            </mesh>
            {st.hatch && st.hatch > 0 ? (
              <mesh geometry={b.cap} position={[0, h + 0.002, 0]}>
                <meshBasicMaterial map={tex} color={st.hatchColor ?? "#bdbdbd"} transparent opacity={st.hatch} depthWrite={false} />
              </mesh>
            ) : null}
            <group position={[0, h + 0.001, 0]}>
              {b.outlines.map((pts, i) => (
                <FatLine key={i} points={pts} closed color={st.edge ?? "#ffffff"} width={st.edgeWidth ?? 1.6} opacity={st.edgeOpacity ?? 0.85} />
              ))}
            </group>
          </group>
        );
      })}
    </group>
  );
};
