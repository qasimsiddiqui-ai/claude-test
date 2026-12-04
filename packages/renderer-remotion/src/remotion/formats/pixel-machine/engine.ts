// The render pass of the style: the scene renders at a third of the output
// size into colour and normal+depth targets, the post pass adds outlines, glow
// and vignette at that low resolution, and a nearest-neighbour blit upscales
// it, so every 3D pixel is a crisp 3×3 block. Ported from
// videos/rsa-engineered/src/three/engine.ts, sized per layout.

import * as THREE from "three";
import type { pixelMachineStyle as pm } from "@studio/formats";
import { blitMaterial, makeShared, postMaterial, type Shared } from "./materials";
import type { World, WorldState } from "./world";

export type Projected = Record<string, { x: number; y: number; visible: boolean }>;
/** Screen box of what is drawn of an object, in output pixels (may reach past the frame). */
export type ScreenBounds = { x0: number; y0: number; x1: number; y1: number };

export type Engine = {
  shared: Shared;
  /** Renders the world in the state `state` and projects `points` to output pixels. */
  draw: (world: World, state: WorldState, points: Record<string, THREE.Vector3>) => Projected;
  /** Screen box of the visible meshes under `root`, with the camera of the last draw; null when nothing is in front of the camera. */
  bounds: (root: THREE.Object3D) => ScreenBounds | null;
  dispose: () => void;
};

export function createEngine(canvas: HTMLCanvasElement, layout: Pick<pm.Layout, "width" | "height" | "scale">, shared: Shared = makeShared()): Engine {
  const OUT_W = layout.width;
  const OUT_H = layout.height;
  const LOW_W = Math.round(OUT_W / layout.scale);
  const LOW_H = Math.round(OUT_H / layout.scale);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, alpha: false });
  renderer.setPixelRatio(1);
  renderer.setSize(OUT_W, OUT_H, false);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const rtOpts = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false };
  const rtColor = new THREE.WebGLRenderTarget(LOW_W, LOW_H, rtOpts);
  const rtND = new THREE.WebGLRenderTarget(LOW_W, LOW_H, { ...rtOpts, type: THREE.HalfFloatType });
  const rtPost = new THREE.WebGLRenderTarget(LOW_W, LOW_H, { ...rtOpts, depthBuffer: false });

  const camera = new THREE.PerspectiveCamera(38, LOW_W / LOW_H, 0.1, 200);
  const quadScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMaterial(rtColor.texture, rtND.texture, LOW_W, LOW_H));
  quad.frustumCulled = false;
  quadScene.add(quad);
  const blitScene = new THREE.Scene();
  const blit = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMaterial(rtPost.texture));
  blit.frustumCulled = false;
  blitScene.add(blit);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const draw: Engine["draw"] = (world, state, points) => {
    camera.fov = state.camera.fov;
    camera.position.copy(state.camera.position);
    camera.lookAt(state.camera.lookAt);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const bg = world.scene.background as THREE.Color;

    // colour pass (all layers)
    shared.uPass.value = 0;
    camera.layers.set(0);
    camera.layers.enable(1);
    world.scene.background = bg;
    renderer.setRenderTarget(rtColor);
    renderer.render(world.scene, camera);

    // normal + depth pass (layer 0 only), cleared to "far"
    shared.uPass.value = 1;
    camera.layers.set(0);
    world.scene.background = null;
    renderer.setRenderTarget(rtND);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(world.scene, camera);
    shared.uPass.value = 0;
    world.scene.background = bg;

    renderer.setRenderTarget(rtPost);
    renderer.render(quadScene, quadCam);
    renderer.setRenderTarget(null);
    renderer.render(blitScene, quadCam);

    const out: Projected = {};
    const v = new THREE.Vector3();
    for (const [k, p] of Object.entries(points)) {
      v.copy(p).project(camera);
      out[k] = { x: ((v.x + 1) / 2) * OUT_W, y: ((1 - v.y) / 2) * OUT_H, visible: v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 };
    }
    return out;
  };

  const corner = new THREE.Vector3();
  const bounds: Engine["bounds"] = (root) => {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const visit = (o: THREE.Object3D) => {
      if (!o.visible) return;
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        const bb = mesh.geometry.boundingBox!;
        for (const x of [bb.min.x, bb.max.x])
          for (const y of [bb.min.y, bb.max.y])
            for (const z of [bb.min.z, bb.max.z]) {
              corner.set(x, y, z).applyMatrix4(mesh.matrixWorld).project(camera);
              if (corner.z >= 1 || corner.z <= -1) continue;
              const sx = ((corner.x + 1) / 2) * OUT_W;
              const sy = ((1 - corner.y) / 2) * OUT_H;
              b.x0 = Math.min(b.x0, sx);
              b.x1 = Math.max(b.x1, sx);
              b.y0 = Math.min(b.y0, sy);
              b.y1 = Math.max(b.y1, sy);
            }
      }
      for (const c of o.children) visit(c);
    };
    visit(root);
    return Number.isFinite(b.x0) ? b : null;
  };

  const dispose = () => {
    rtColor.dispose();
    rtND.dispose();
    rtPost.dispose();
    renderer.dispose();
  };
  return { shared, draw, bounds, dispose };
}
