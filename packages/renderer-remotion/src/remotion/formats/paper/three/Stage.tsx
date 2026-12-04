// The 3D layer of map and object scenes: a transparent <ThreeCanvas> over the
// paper with a frame-driven camera rig and two cheap lights. Type sits in
// HTML on top, pinned to 3D points with project(). Every transform comes from
// the frame: no useFrame, clocks or Math.random (render with --gl=swangle on
// machines without a GPU).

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

const cameraFor = (rig: Rig, width: number, height: number) => {
  const cam = new THREE.PerspectiveCamera(rig.fov, width / height, 0.05, 2000);
  cam.position.set(...rig.pos);
  cam.lookAt(...rig.target);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
};

/** Where a world point lands on the frame (px, y down). */
export const project = (rig: Rig, p: Vec3, width: number, height: number) => {
  const v = new THREE.Vector3(...p).project(cameraFor(rig, width, height));
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, behind: v.z > 1 };
};

/** Distance at which a span of `worldWidth` fills `fill` of the frame's width (or height, whichever binds). */
export const fitDistance = (worldWidth: number, worldDepth: number, fov: number, aspect: number, tilt: number, fill = 0.9) => {
  const v = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const byW = worldWidth / fill / 2 / (v * aspect);
  const byH = (worldDepth * Math.sin(THREE.MathUtils.degToRad(tilt))) / fill / 2 / v;
  return Math.max(byW, byH);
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

/** Pixel ratio of the current render (1 at full size, 0.5 for a scaled draft). */
export const useDpr = () => (typeof window === "undefined" ? 1 : Math.min(1, window.devicePixelRatio || 1));

/** Ambient 1.0 + a mostly-overhead key 2.3: an upward face shows its colour; walls fall off to ~75%. */
export const Stage: React.FC<{ rig: Rig; children: React.ReactNode; keyLight?: Vec3 }> = ({ rig, children, keyLight = [-2.5, 10, 3.5] }) => {
  const { width, height } = useVideoConfig();
  const dpr = useDpr();
  return (
    <ThreeCanvas
      width={width}
      height={height}
      dpr={dpr}
      style={{ position: "absolute", inset: 0 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: rig.fov, position: rig.pos, near: 0.05, far: 2000 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NoToneMapping;
        gl.setClearColor(0x000000, 0);
      }}
    >
      <CameraRig rig={rig} />
      <ambientLight intensity={1.0} />
      <directionalLight position={keyLight} intensity={2.3} />
      {children}
    </ThreeCanvas>
  );
};
