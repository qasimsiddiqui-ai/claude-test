// Renderer: scene -> 360x640 colour + normal/depth targets -> outline and
// vignette pass (low res) -> nearest-neighbour upscale to the 1080x1920 canvas.

import * as THREE from "three";
import { buildWorld } from "./world";
import { cameraAt } from "./camera";
import { SHARED, blitMaterial, postMaterial } from "./materials";

export const LOW_W = 360;
export const LOW_H = 640;
export const OUT_W = 1080;
export const OUT_H = 1920;

export type Projected = Record<string, { x: number; y: number; visible: boolean }>;

export const createEngine = (canvas: HTMLCanvasElement) => {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, alpha: false });
  renderer.setPixelRatio(1);
  renderer.setSize(OUT_W, OUT_H, false);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const rtOpts = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false };
  const rtColor = new THREE.WebGLRenderTarget(LOW_W, LOW_H, rtOpts);
  const rtND = new THREE.WebGLRenderTarget(LOW_W, LOW_H, { ...rtOpts, type: THREE.HalfFloatType });
  const rtPost = new THREE.WebGLRenderTarget(LOW_W, LOW_H, { ...rtOpts, depthBuffer: false });

  const world = buildWorld();
  const camera = new THREE.PerspectiveCamera(38, LOW_W / LOW_H, 0.1, 100);

  const quadScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMaterial(rtColor.texture, rtND.texture, LOW_W, LOW_H));
  quad.frustumCulled = false;
  quadScene.add(quad);
  const blitScene = new THREE.Scene();
  const blit = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMaterial(rtPost.texture));
  blit.frustumCulled = false;
  blitScene.add(blit);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const bgColor = (world.scene.background as THREE.Color).clone();

  const render = (t: number): Projected => {
    world.update(t);
    const c = cameraAt(t);
    camera.fov = c.fov;
    camera.position.set(...c.pos);
    camera.lookAt(...c.tgt);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // colour pass (all layers)
    SHARED.uPass.value = 0;
    camera.layers.set(0);
    camera.layers.enable(1);
    world.scene.background = bgColor;
    renderer.setRenderTarget(rtColor);
    renderer.render(world.scene, camera);

    // normal + depth pass (layer 0 only), cleared to "far"
    SHARED.uPass.value = 1;
    camera.layers.set(0);
    world.scene.background = null;
    renderer.setRenderTarget(rtND);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(world.scene, camera);
    SHARED.uPass.value = 0;
    world.scene.background = bgColor;

    renderer.setRenderTarget(rtPost);
    renderer.render(quadScene, quadCam);
    renderer.setRenderTarget(null);
    renderer.render(blitScene, quadCam);

    const out: Projected = {};
    const v = new THREE.Vector3();
    for (const [k, p] of Object.entries(world.anchors)) {
      v.copy(p).project(camera);
      out[k] = { x: ((v.x + 1) / 2) * OUT_W, y: ((1 - v.y) / 2) * OUT_H, visible: v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 };
    }
    return out;
  };

  return { render };
};
