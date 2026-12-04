// A tilted, extruded line-art world map (Natural Earth 1:110m countries from
// ../geo/world-countries.ts) on an equirectangular projection centred where
// you need it. Countries listed in `active` are separate slabs whose height,
// fill and outline are set per frame by `styleOf(id)` (to extrude or light up
// in sync with the narration); every other country is merged into one cheap
// base slab with one outline draw call.

import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { WORLD_COUNTRIES, type CountryShape } from "../geo/world-countries";
import { FatLine } from "./lines";
import type { Vec3 } from "./Stage";

export type CountryStyle = {
  /** Slab height in world units. */
  h: number;
  fill: string;
  /** Wall colour (defaults to a darker fill). */
  wall?: string;
  edge?: string;
  edgeOpacity?: number;
  edgeWidth?: number;
  /** 0..1 opacity of a diagonal hatch over the top face (e.g. sellers, estimates). */
  hatch?: number;
  hatchColor?: string;
};

export type WorldGeom = {
  /** World units per degree of latitude. */
  scale: number;
  lon0: number;
  lat0: number;
  /** (lon, lat) -> world (X, h, Z); north is -Z. */
  toWorld: (lon: number, lat: number, h?: number) => Vec3;
  /** World point at the centroid of a country's largest ring (override with toWorld for odd shapes). */
  center: (id: string, h?: number) => Vec3;
  byName: (name: string) => CountryShape;
};

const ringArea = (r: [number, number][]) => Math.abs(r.reduce((s, [x1, y1], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + x1 * y2 - x2 * y1; }, 0) / 2);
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

/** Equirectangular projection centred on (lon0, lat0), x compressed by cos(lat0). */
export const makeWorldGeom = (lon0 = 60, lat0 = 45, scale = 0.1): WorldGeom => {
  const k = Math.cos((lat0 * Math.PI) / 180);
  const wrap = (lon: number) => {
    let d = lon - lon0;
    while (d < -180) d += 360;
    while (d >= 180) d -= 360;
    return d;
  };
  const toWorld = (lon: number, lat: number, h = 0): Vec3 => [wrap(lon) * k * scale, h, -(lat - lat0) * scale];
  const byId = new Map(WORLD_COUNTRIES.map((c) => [c.id, c]));
  return {
    scale,
    lon0,
    lat0,
    toWorld,
    center: (id, h = 0) => {
      const c = byId.get(id);
      if (!c) throw new Error(`no country ${id}`);
      const big = [...c.rings].sort((a, b) => ringArea(b) - ringArea(a))[0];
      const [lon, lat] = centroid(big);
      return toWorld(lon, lat, h);
    },
    byName: (name) => {
      const c = WORLD_COUNTRIES.find((x) => x.name === name);
      if (!c) throw new Error(`no country ${name}`);
      return c;
    },
  };
};

let hatchTex: THREE.Texture | null = null;
const hatch = () => {
  if (hatchTex) return hatchTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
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

type Built = { id: string; extrude: THREE.ExtrudeGeometry; cap: THREE.ShapeGeometry; outlines: Vec3[][] };

const shapesOf = (geom: WorldGeom, c: CountryShape) =>
  c.rings.map((ring) => {
    const pts = ring.map(([lon, lat]) => {
      const [X, , Z] = geom.toWorld(lon, lat);
      return new THREE.Vector2(X, -Z);
    });
    return new THREE.Shape(pts);
  });

/** A ring is drawn only if it does not straddle the projection seam (lon0 +/- 180). */
const seamSafe = (geom: WorldGeom, ring: [number, number][]) => {
  const xs = ring.map(([lon, lat]) => geom.toWorld(lon, lat)[0]);
  return Math.max(...xs) - Math.min(...xs) < 180 * geom.scale;
};

export const WorldMap3D: React.FC<{
  geom: WorldGeom;
  /** Country ids (ISO numeric) styled per frame by styleOf. */
  active: string[];
  styleOf: (id: string) => CountryStyle;
  /** Everything else. */
  base?: { h: number; fill: string; edge?: string; edgeOpacity?: number; edgeWidth?: number };
  /** Skip countries whose bounding box misses this lon/lat window [lonMin, latMin, lonMax, latMax] (keeps geometry small). */
  bbox?: [number, number, number, number];
  hatchDensity?: number;
}> = ({ geom, active, styleOf, base = { h: 0.04, fill: "#3A3A3A" }, bbox, hatchDensity = 4 }) => {
  const inBox = (c: CountryShape) => {
    if (!bbox) return true;
    const [a, b, cc, d] = bbox;
    return c.rings.some((r) => r.some(([lon, lat]) => lon >= a && lon <= cc && lat >= b && lat <= d));
  };
  const key = active.join(",");
  const { baseFill, baseLines, built } = useMemo(() => {
    const countries = WORLD_COUNTRIES.filter(inBox).map((c) => ({ ...c, rings: c.rings.filter((r) => seamSafe(geom, r)) })).filter((c) => c.rings.length);
    const baseGeoms: THREE.BufferGeometry[] = [];
    const seg: number[] = [];
    const built: Built[] = [];
    for (const c of countries) {
      const shapes = shapesOf(geom, c);
      const extrude = new THREE.ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false, curveSegments: 1 });
      extrude.rotateX(-Math.PI / 2);
      if (active.includes(c.id)) {
        const cap = new THREE.ShapeGeometry(shapes);
        cap.rotateX(-Math.PI / 2);
        built.push({ id: c.id, extrude, cap, outlines: c.rings.map((r) => r.map(([lon, lat]) => geom.toWorld(lon, lat, 0))) });
      } else {
        const g = extrude.index ? extrude.toNonIndexed() : extrude;
        g.deleteAttribute("uv");
        g.clearGroups();
        baseGeoms.push(g);
        for (const r of c.rings) {
          for (let i = 0; i < r.length; i++) {
            const a = geom.toWorld(r[i][0], r[i][1], 0);
            const b = geom.toWorld(r[(i + 1) % r.length][0], r[(i + 1) % r.length][1], 0);
            seg.push(...a, ...b);
          }
        }
      }
    }
    const baseFill = baseGeoms.length ? mergeGeometries(baseGeoms, false) : null;
    baseGeoms.forEach((g) => g.dispose());
    const lg = new LineSegmentsGeometry();
    lg.setPositions(seg);
    return { baseFill, baseLines: lg, built };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geom, key, bbox?.join(",")]);

  const lineMat = useMemo(() => new LineMaterial({ color: 0xffffff, linewidth: 1.4, transparent: true, depthWrite: false }), []);
  lineMat.color.set(base.edge ?? "#ffffff");
  lineMat.opacity = base.edgeOpacity ?? 0.55;
  lineMat.linewidth = base.edgeWidth ?? 1.4;
  const baseSeg = useMemo(() => {
    const s = new LineSegments2(baseLines, lineMat);
    s.frustumCulled = false;
    return s;
  }, [baseLines, lineMat]);
  useEffect(
    () => () => {
      baseFill?.dispose();
      baseLines.dispose();
      built.forEach((b) => {
        b.extrude.dispose();
        b.cap.dispose();
      });
    },
    [baseFill, baseLines, built],
  );
  useEffect(() => () => lineMat.dispose(), [lineMat]);

  const tex = hatch();
  tex.repeat.set(hatchDensity, hatchDensity);
  const bh = Math.max(0.001, base.h);
  return (
    <group>
      {baseFill ? (
        <mesh geometry={baseFill} scale={[1, bh, 1]}>
          <meshLambertMaterial color={base.fill} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
        </mesh>
      ) : null}
      <group position={[0, bh + 0.001, 0]}>
        <primitive object={baseSeg} />
      </group>
      {built.map((b) => {
        const st = styleOf(b.id);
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
            <group position={[0, h + 0.002, 0]}>
              {b.outlines.map((pts, i) => (
                <FatLine key={i} points={pts} closed color={st.edge ?? "#ffffff"} width={st.edgeWidth ?? 2} opacity={st.edgeOpacity ?? 0.9} />
              ))}
            </group>
          </group>
        );
      })}
    </group>
  );
};
