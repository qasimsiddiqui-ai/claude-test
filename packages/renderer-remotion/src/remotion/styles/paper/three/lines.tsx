// Constant-width ("fat") lines for 3D line art, using three's Line2 /
// LineSegments2 (WebGL line width is always 1 px otherwise). Widths are in
// frame pixels (1080x1920 space), so drafts at --scale=0.5 match.

import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import type { Vec3 } from "./Stage";

const useLineMaterial = (color: string, width: number, opacity: number, dashed = false, dashSize = 0.1, gapSize = 0.08) => {
  const mat = useMemo(() => new LineMaterial({ color: 0xffffff, linewidth: 2, transparent: true, depthWrite: false }), []);
  mat.color.set(color);
  mat.linewidth = width; // logical px: LineSegments2 sets resolution from the (unscaled) viewport
  mat.opacity = opacity;
  mat.dashed = dashed;
  mat.dashSize = dashSize;
  mat.gapSize = gapSize;
  useEffect(() => () => mat.dispose(), [mat]);
  return mat;
};

/** A polyline through `points`; `progress` (0..1) draws it on segment by segment. */
export const FatLine: React.FC<{
  points: Vec3[];
  color?: string;
  width?: number;
  opacity?: number;
  progress?: number;
  closed?: boolean;
  dashed?: boolean;
  dashSize?: number;
  gapSize?: number;
  depthTest?: boolean;
  renderOrder?: number;
}> = ({ points, color = "#fff", width = 2.5, opacity = 1, progress = 1, closed = false, dashed = false, dashSize, gapSize, depthTest = true, renderOrder = 0 }) => {
  const mat = useLineMaterial(color, width, opacity, dashed, dashSize, gapSize);
  mat.depthTest = depthTest;
  const line = useMemo(() => {
    const pts = closed ? [...points, points[0]] : points;
    const g = new LineGeometry();
    g.setPositions(pts.flat());
    const l = new Line2(g, mat);
    if (dashed) l.computeLineDistances();
    return l;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, closed, mat, dashed]);
  useEffect(() => () => line.geometry.dispose(), [line]);
  const segs = (closed ? points.length : points.length - 1) * Math.max(0, Math.min(1, progress));
  (line.geometry as LineGeometry).instanceCount = Math.ceil(segs);
  line.visible = progress > 0 && opacity > 0;
  line.renderOrder = renderOrder;
  return <primitive object={line} />;
};

/** Fat outline of a mesh's hard edges (EdgesGeometry above `threshold` degrees). */
export const FatEdges: React.FC<{ geometry: THREE.BufferGeometry; color?: string; width?: number; opacity?: number; threshold?: number }> = ({
  geometry,
  color = "#fff",
  width = 2,
  opacity = 1,
  threshold = 30,
}) => {
  const mat = useLineMaterial(color, width, opacity);
  const seg = useMemo(() => {
    const g = new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(geometry, threshold));
    return new LineSegments2(g, mat);
  }, [geometry, threshold, mat]);
  useEffect(() => () => seg.geometry.dispose(), [seg]);
  seg.visible = opacity > 0;
  return <primitive object={seg} />;
};

/**
 * Line-art solid: a flat-shaded fill with fat white edges, the blueprint look
 * in 3D. `fill` null draws edges only.
 */
export const Outlined: React.FC<{
  geometry: THREE.BufferGeometry;
  fill?: string | null;
  edge?: string;
  edgeWidth?: number;
  opacity?: number;
  /** Edge opacity (times `opacity`). */
  edgeOpacity?: number;
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3 | number;
  threshold?: number;
  basic?: boolean; // unlit fill
}> = ({ geometry, fill = "#3a3a3a", edge = "#fff", edgeWidth = 2, opacity = 1, edgeOpacity = 1, position, rotation, scale, threshold = 30, basic = false }) => (
  <group position={position} rotation={rotation} scale={scale}>
    {fill ? (
      <mesh geometry={geometry}>
        {basic ? (
          <meshBasicMaterial color={fill} transparent={opacity < 1} opacity={opacity} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
        ) : (
          <meshLambertMaterial color={fill} transparent={opacity < 1} opacity={opacity} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
        )}
      </mesh>
    ) : null}
    <FatEdges geometry={geometry} color={edge} width={edgeWidth} opacity={opacity * edgeOpacity} threshold={threshold} />
  </group>
);
