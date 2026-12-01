// Shared 3D toolkit of the explainer3d format: the canvas, a frame-driven
// camera, studio lights, reflections, and a few procedural meshes.
//
// Determinism: nothing here reads a clock, Math.random or r3f's useFrame.
// Every transform is a function of useCurrentFrame() computed by the scene,
// scatter uses Remotion's seeded random(), and <ThreeCanvas> (from
// @remotion/three) renders exactly once per frame.

import React, { useLayoutEffect, useMemo } from "react";
import { random, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { E3Theme } from "./types";

export type Vec3 = [number, number, number];

/** Camera for one frame: position, the point it looks at, vertical field of view in degrees. */
export type Rig = { pos: Vec3; target: Vec3; fov: number };

const W = 1080;
const H = 1920;

/** A plain three.js camera matching `rig` (for projecting 3D points onto the 1080x1920 frame). */
const cameraFor = (rig: Rig, width = W, height = H) => {
  const cam = new THREE.PerspectiveCamera(rig.fov, width / height, 0.1, 200);
  cam.position.set(...rig.pos);
  cam.lookAt(...rig.target);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
};

/** Where a world point lands on the frame, in px (x right, y down). `behind` when it is behind the camera. */
export const project = (rig: Rig, p: Vec3 | THREE.Vector3, width = W, height = H) => {
  const cam = cameraFor(rig, width, height);
  const v = (p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(...p)).project(cam);
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height, behind: v.z > 1 };
};

/** Pixels per world unit on the plane through the camera target (for sizing 3D objects to the layout). */
export const pxPerUnit = (rig: Rig, height = H) => {
  const d = new THREE.Vector3(...rig.pos).distanceTo(new THREE.Vector3(...rig.target));
  return height / (2 * d * Math.tan(THREE.MathUtils.degToRad(rig.fov / 2)));
};

/** The world Y (on the plane through the camera target) drawn at frame row `px`. Ignores camera pitch: good for layout. */
export const worldYAt = (rig: Rig, px: number, height = H) => rig.target[1] + (height / 2 - px) / pxPerUnit(rig, height);

const CameraRig: React.FC<{ rig: Rig }> = ({ rig }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  // Layout effect: applied before <ThreeCanvas> renders the frame (it renders in an effect).
  useLayoutEffect(() => {
    camera.fov = rig.fov;
    camera.near = 0.1;
    camera.far = 200;
    camera.position.set(...rig.pos);
    camera.lookAt(...rig.target);
    camera.updateProjectionMatrix();
  });
  return null;
};

/** Soft studio reflections from three's RoomEnvironment (built once per canvas). */
const StudioEnvironment: React.FC<{ intensity: number }> = ({ intensity }) => {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useLayoutEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = intensity;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
      room.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
    };
  }, [gl, scene, intensity]);
  return null;
};

/**
 * The 3D layer of a scene: a transparent full-frame canvas (the scene's CSS
 * backdrop shows through, HTML type sits on top). Key light from the upper
 * left, an accent rim light from behind, a cool fill, studio reflections.
 * `keyX` moves the key light sideways (a light sweep across glossy faces).
 */
export const Stage: React.FC<{ rig: Rig; t: E3Theme; keyX?: number; envIntensity?: number; children: React.ReactNode }> = ({
  rig,
  t,
  keyX = -4,
  envIntensity = 0.55,
  children,
}) => {
  const { width, height } = useVideoConfig();
  // Draw at the page's pixel ratio, capped at 1: full size in final renders,
  // half size in drafts (Remotion's scale), never 2x in the browser preview.
  const dpr = typeof window === "undefined" ? 1 : Math.min(1, window.devicePixelRatio || 1);
  return (
    <ThreeCanvas
      width={width}
      height={height}
      dpr={dpr}
      style={{ position: "absolute", inset: 0 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: rig.fov, position: rig.pos, near: 0.1, far: 200 }}
      onCreated={({ gl }) => {
        // Neutral tone mapping keeps the theme colours close to their hex values.
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.setClearColor(0x000000, 0);
      }}
    >
      <CameraRig rig={rig} />
      <StudioEnvironment intensity={envIntensity} />
      <ambientLight intensity={0.35} />
      <hemisphereLight args={[t.light, t.bg, 0.55]} />
      <directionalLight position={[keyX, 6, 7]} intensity={2.4} color="#ffffff" />
      <directionalLight position={[3, 2, -6]} intensity={2.2} color={t.accent} />
      <directionalLight position={[5, -2, 4]} intensity={0.6} color={t.light} />
      {children}
    </ThreeCanvas>
  );
};

// ---- Canvas-made textures (no loading, so no delayRender) ----------------------

const canvasTexture = (size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void) => {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};

// Radial falloffs (white centre to transparent edge) for glows, dust and
// contact shadows. A handful of small textures, shared by every canvas and
// kept for the page's lifetime.
const radialTextures = new Map<string, THREE.Texture>();
const radialTexture = (inner = 0, soft = 1) => {
  const key = `${inner}|${soft}`;
  let tex = radialTextures.get(key);
  if (!tex) {
    tex = canvasTexture(128, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, (s / 2) * inner, s / 2, s / 2, s / 2);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(Math.min(1, inner + (1 - inner) * (1 - soft) + 0.001), "rgba(255,255,255,0.6)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });
    radialTextures.set(key, tex);
  }
  return tex;
};

// ---- Geometry ---------------------------------------------------------------------

/** A rounded rectangle centred on the origin. */
const roundedRect = (w: number, h: number, r: number) => {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
};

/** A thick rounded slab in the XY plane, centred, `depth` along Z, with bevelled edges. */
export const slabGeometry = (w: number, h: number, depth: number, r: number, bevel = 0.03) => {
  const g = new THREE.ExtrudeGeometry(roundedRect(w - 2 * bevel, h - 2 * bevel, Math.max(0.001, r - bevel)), {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 10,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
};

/** A flat rounded rectangle with UVs spanning 0..1 (for an image face). */
export const faceGeometry = (w: number, h: number, r: number) => {
  const g = new THREE.ShapeGeometry(roundedRect(w, h, r), 10);
  const pos = g.attributes.position!;
  const uv = g.attributes.uv!;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  uv.needsUpdate = true;
  return g;
};

/** A column with a rounded square footprint, base at y=0, height 1 (scale Y to grow it). */
export const columnGeometry = (size: number, r: number) => {
  const g = new THREE.ExtrudeGeometry(roundedRect(size, size, r), { depth: 1, bevelEnabled: false, curveSegments: 8 });
  g.rotateX(-Math.PI / 2); // extrusion now runs up +Y; footprint in XZ
  g.computeVertexNormals();
  return g;
};

/** Frees GPU memory of geometries made with useMemo when the scene unmounts. */
export const useDisposable = <T extends { dispose(): void }>(make: () => T, deps: React.DependencyList): T => {
  const v = useMemo(make, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => () => v.dispose(), [v]);
  return v;
};

// ---- Atmosphere ---------------------------------------------------------------------

/**
 * Floating dust: soft points scattered in a box around the scene, drifting
 * slowly with `t` (frames). Gives depth and parallax to every camera move.
 */
export const Dust: React.FC<{ t: number; seed: string; color: string; count?: number; spread?: Vec3; size?: number; opacity?: number }> = ({
  t,
  seed,
  color,
  count = 220,
  spread = [9, 14, 10],
  size = 0.06,
  opacity = 0.7,
}) => {
  const sprite = radialTexture(0, 1);
  const geom = useDisposable(() => {
    const p = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      p[i * 3] = (random(`${seed}-x${i}`) - 0.5) * spread[0];
      p[i * 3 + 1] = (random(`${seed}-y${i}`) - 0.5) * spread[1];
      p[i * 3 + 2] = (random(`${seed}-z${i}`) - 0.5) * spread[2] - 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    return g;
  }, [seed, count, spread[0], spread[1], spread[2]]);
  return (
    <points geometry={geom} rotation={[0, t * 0.0016, 0]} position={[0, t * 0.004, 0]}>
      <pointsMaterial map={sprite} color={color} size={size} sizeAttenuation transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
};

/** A soft dark ellipse under an object (a cheap contact shadow). */
export const ContactShadow: React.FC<{ position: Vec3; scale: [number, number]; opacity?: number }> = ({ position, scale, opacity = 0.55 }) => {
  const tex = radialTexture(0.1, 1);
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} scale={[scale[0], scale[1], 1]} renderOrder={-1}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={tex} color="#000000" transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
};

/** A glowing disc of light (additive), e.g. a floor spot under a pedestal or a halo. */
export const Glow: React.FC<{ position: Vec3; size: number; color: string; opacity?: number; rotation?: Vec3 }> = ({ position, size, color, opacity = 0.6, rotation }) => {
  const tex = radialTexture(0, 1);
  return (
    <mesh position={position} rotation={rotation} scale={[size, size, 1]}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={tex} color={color} transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} />
    </mesh>
  );
};

/**
 * Studio floor: a dark disc with a fine grid that fades out with distance,
 * drawn once into a canvas texture.
 */
export const Floor: React.FC<{ t: E3Theme; y: number; size?: number; opacity?: number }> = ({ t, y, size = 16, opacity = 1 }) => {
  const tex = useMemo(
    () =>
      canvasTexture(1024, (ctx, s) => {
        ctx.clearRect(0, 0, s, s);
        const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        g.addColorStop(0, `${t.deep}ff`);
        g.addColorStop(0.55, `${t.deep}99`);
        g.addColorStop(1, `${t.deep}00`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
        ctx.save();
        ctx.beginPath();
        ctx.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
        ctx.clip();
        const cells = 32;
        for (let i = 0; i <= cells; i++) {
          const p = (i / cells) * s;
          ctx.strokeStyle = i % 4 === 0 ? `${t.accent}38` : `${t.light}12`;
          ctx.lineWidth = i % 4 === 0 ? 2 : 1;
          ctx.beginPath();
          ctx.moveTo(p, 0);
          ctx.lineTo(p, s);
          ctx.moveTo(0, p);
          ctx.lineTo(s, p);
          ctx.stroke();
        }
        ctx.restore();
        // Fade the grid towards the rim.
        ctx.globalCompositeOperation = "destination-in";
        const f = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        f.addColorStop(0, "rgba(0,0,0,1)");
        f.addColorStop(0.6, "rgba(0,0,0,0.7)");
        f.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = f;
        ctx.fillRect(0, 0, s, s);
      }),
    [t.deep, t.accent, t.light],
  );
  useLayoutEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={-2}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial map={tex} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
};

/**
 * A faceted glass-and-metal emblem: an icosahedron inside two crossed rings.
 * Used by the hook (when there is no image) and the outro. `t` in frames.
 */
export const Emblem: React.FC<{ t: number; theme: E3Theme; position?: Vec3; scale?: number; enter?: number }> = ({ t, theme, position = [0, 0, 0], scale = 1, enter = 1 }) => {
  const s = scale * (0.4 + 0.6 * enter);
  return (
    <group position={position} scale={[s, s, s]} rotation={[0.25, t * 0.012 + (1 - enter) * 2, 0]}>
      <mesh>
        <icosahedronGeometry args={[0.85, 0]} />
        <meshStandardMaterial color={theme.deep} metalness={0.85} roughness={0.22} flatShading emissive={theme.accent} emissiveIntensity={0.08} />
      </mesh>
      <mesh scale={[1.002, 1.002, 1.002]}>
        <icosahedronGeometry args={[0.85, 0]} />
        <meshBasicMaterial color={theme.accent} wireframe transparent opacity={0.55} />
      </mesh>
      <mesh rotation={[Math.PI / 2 + 0.35, t * 0.02, 0]}>
        <torusGeometry args={[1.35, 0.025, 12, 120]} />
        <meshStandardMaterial color={theme.accent} emissive={theme.accent} emissiveIntensity={1.2} metalness={0.3} roughness={0.3} />
      </mesh>
      <mesh rotation={[Math.PI / 2 - 0.9, -t * 0.015, 0.6]}>
        <torusGeometry args={[1.6, 0.016, 12, 120]} />
        <meshStandardMaterial color={theme.accent2} emissive={theme.accent2} emissiveIntensity={1} metalness={0.3} roughness={0.3} />
      </mesh>
      <Glow position={[0, 0, -0.6]} size={4.2} color={theme.accent} opacity={0.35} />
    </group>
  );
};
