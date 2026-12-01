// 3D objects that carry an image: a thick card with the picture on its face,
// and a cut-out standing on a lit pedestal.

import React from "react";
import * as THREE from "three";
import { faceGeometry, Glow, slabGeometry, useDisposable, type Vec3 } from "./three";
import type { LoadedImage } from "./texture";
import type { E3Theme } from "./types";

/** Card size (world units) for an image aspect, inside a `maxW` x `maxH` box. */
export const cardSize = (aspect: number, maxW: number, maxH: number): [number, number] => {
  const a = Math.min(1.5, Math.max(0.72, aspect));
  return a >= maxW / maxH ? [maxW, maxW / a] : [maxH * a, maxH];
};

/**
 * A thick card with rounded, bevelled metal edges and the image on its glossy
 * face. The face is partly self-lit (emissive map) so the photo keeps its
 * colours under any light, and the clearcoat catches the moving key light.
 */
export const ImageCard: React.FC<{
  img: LoadedImage | undefined;
  w: number;
  h: number;
  t: E3Theme;
  depth?: number;
  position?: Vec3;
  rotation?: Vec3;
  glow?: number;
}> = ({ img, w, h, t, depth = 0.12, position, rotation, glow = 0 }) => {
  const r = Math.min(w, h) * 0.06;
  const bevel = 0.028;
  const body = useDisposable(() => slabGeometry(w, h, depth, r, bevel), [w, h, depth, r]);
  const face = useDisposable(() => faceGeometry(w - 0.06, h - 0.06, Math.max(0.01, r - 0.03)), [w, h, r]);
  const tex = img?.texture;
  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={body}>
        <meshStandardMaterial color={t.deep} metalness={0.8} roughness={0.25} emissive={t.accent} emissiveIntensity={glow} />
      </mesh>
      <mesh geometry={face} position={[0, 0, depth / 2 + bevel + 0.003]}>
        {tex ? (
          <meshPhysicalMaterial map={tex} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.55} roughness={0.5} metalness={0} clearcoat={0.8} clearcoatRoughness={0.18} />
        ) : (
          <meshStandardMaterial color={t.deep} roughness={0.4} metalness={0.3} />
        )}
      </mesh>
    </group>
  );
};

/** A ghost card: a thin glass slab with glowing edges, for depth behind a hero card. */
export const GhostCard: React.FC<{ w: number; h: number; t: E3Theme; color: string; position: Vec3; rotation: Vec3; opacity?: number }> = ({
  w,
  h,
  t,
  color,
  position,
  rotation,
  opacity = 1,
}) => {
  const r = Math.min(w, h) * 0.06;
  const body = useDisposable(() => slabGeometry(w, h, 0.04, r, 0.015), [w, h, r]);
  const edges = useDisposable(() => new THREE.EdgesGeometry(body, 30), [body]);
  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={body}>
        <meshStandardMaterial color={t.deep} metalness={0.6} roughness={0.2} transparent opacity={0.35 * opacity} depthWrite={false} />
      </mesh>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={color} transparent opacity={0.8 * opacity} />
      </lineSegments>
    </group>
  );
};

/**
 * A cut-out (transparent PNG) standing on a round pedestal with a glowing
 * rim and a pool of light. The picture is a flat plane, so keep the camera
 * within about 20 degrees of the front.
 */
export const CutoutOnPedestal: React.FC<{ img: LoadedImage | undefined; height: number; maxWidth: number; t: E3Theme; position?: Vec3; rimGlow?: number }> = ({
  img,
  height,
  maxWidth,
  t,
  position,
  rimGlow = 1,
}) => {
  const tex = img?.texture;
  const aspect = img?.aspect ?? 1;
  const h = Math.min(height, maxWidth / aspect);
  const w = h * aspect;
  const padR = Math.max(0.55, Math.min(1.1, w * 0.9));
  return (
    <group position={position}>
      {/* Pedestal */}
      <mesh position={[0, -0.09, 0]}>
        <cylinderGeometry args={[padR, padR * 1.06, 0.18, 64]} />
        <meshStandardMaterial color={t.deep} metalness={0.85} roughness={0.25} />
      </mesh>
      <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[padR * 0.9, padR * 0.97, 96]} />
        <meshBasicMaterial color={t.accent} transparent opacity={0.9 * rimGlow} />
      </mesh>
      <Glow position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} size={padR * 3.4} color={t.accent} opacity={0.45 * rimGlow} />
      {/* The picture, standing on the pedestal */}
      {tex ? (
        <mesh position={[0, h / 2 + 0.01, 0]}>
          <planeGeometry args={[w, h]} />
          <meshStandardMaterial map={tex} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.5} transparent alphaTest={0.04} roughness={0.55} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
    </group>
  );
};
