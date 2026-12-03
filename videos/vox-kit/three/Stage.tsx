// The 3D layer: a transparent <ThreeCanvas> (from @remotion/three) over the
// paper, with a frame-driven camera rig and two cheap lights. HTML/SVG type
// sits on top; use project() to pin labels to 3D points.
//
// Rules (from packages/renderer-remotion/README.md, "WebGL"): every transform
// comes from useCurrentFrame(); no useFrame, clocks or Math.random. Render with
// --gl=swangle on machines without a GPU.

import React, { useLayoutEffect } from "react";
import { useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

export type Vec3 = [number, number, number];
export type Rig = { pos: Vec3; target: Vec3; fov: number };

/** Camera looking at `target` from `dist` away, tilted `tilt` degrees down from horizontal, turned `yaw` degrees about Y. */
export const orbitRig = (target: Vec3, dist: number, tilt: number, yaw = 0, fov = 24): Rig => {
  const t = THREE.MathUtils.degToRad(tilt);
  const y = THREE.MathUtils.degToRad(yaw);
  return {
    pos: [target[0] + dist * Math.cos(t) * Math.sin(y), target[1] + dist * Math.sin(t), target[2] + dist * Math.cos(t) * Math.cos(y)],
    target,
    fov,
  };
};

export const lerpRig = (a: Rig, b: Rig, k: number): Rig => ({
  pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as Vec3,
  target: a.target.map((v, i) => v + (b.target[i] - v) * k) as Vec3,
  fov: a.fov + (b.fov - a.fov) * k,
});

const cameraFor = (rig: Rig, width: number, height: number) => {
  const cam = new THREE.PerspectiveCamera(rig.fov, width / height, 0.05, 2000);
  cam.position.set(...rig.pos);
  cam.lookAt(...rig.target);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
};

/** Where a world point lands on the 1080x1920 frame (px, y down). */
export const project = (rig: Rig, p: Vec3, width = 1080, height = 1920) => {
  const v = new THREE.Vector3(...p).project(cameraFor(rig, width, height));
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, behind: v.z > 1 };
};

const CameraRig: React.FC<{ rig: Rig }> = ({ rig }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useLayoutEffect(() => {
    camera.fov = rig.fov;
    camera.near = 0.05;
    camera.far = 2000;
    camera.position.set(...rig.pos);
    camera.lookAt(...rig.target);
    camera.updateProjectionMatrix();
  });
  return null;
};

/** Pixel ratio of the current render (1 at full size, 0.5 for a --scale=0.5 draft). */
export const useDpr = () => (typeof window === "undefined" ? 1 : Math.min(1, window.devicePixelRatio || 1));

/**
 * Lights: ambient 1.0 + a mostly-overhead key 2.3. Lambert divides by pi, so an
 * upward-facing face gets ~pi in total and shows its hex colour; walls facing
 * the camera fall off to ~75 %.
 */
export const Stage: React.FC<{ rig: Rig; children: React.ReactNode; antialias?: boolean; keyLight?: Vec3; ambient?: number; key?: number }> = ({
  rig,
  children,
  antialias = true,
  keyLight = [-2.5, 10, 3.5],
  ambient = 1.0,
  key = 2.3,
}) => {
  const { width, height } = useVideoConfig();
  const dpr = useDpr();
  return (
    <ThreeCanvas
      width={width}
      height={height}
      dpr={dpr}
      style={{ position: "absolute", inset: 0 }}
      gl={{ antialias, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: rig.fov, position: rig.pos, near: 0.05, far: 2000 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NoToneMapping;
        gl.setClearColor(0x000000, 0);
      }}
    >
      <CameraRig rig={rig} />
      <ambientLight intensity={ambient} />
      <directionalLight position={keyLight} intensity={key} />
      {children}
    </ThreeCanvas>
  );
};
