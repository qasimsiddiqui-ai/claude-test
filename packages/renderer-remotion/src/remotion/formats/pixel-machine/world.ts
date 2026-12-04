// The scene: the video's object (restyled parts), the workshop (stepped rings,
// the gold riveted rail, the FOLLOW sign) placed around the object's bounds,
// and per frame everything the schedule says: explode, x-ray, workshop fade,
// part motions, screens, visibility and the camera. A pure function of the
// frame: no clocks, no Math.random.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { pixelMachineStyle as pm } from "@studio/formats";
import { ringsMaterial, toon, unlit, type Shared, type Uniform } from "./materials";
import { buildObject, type BuiltObject } from "./parts3d";
import { signTexture } from "./textures";

const PAL = pm.PALETTE;
const D2R = Math.PI / 180;
const TAU = Math.PI * 2;

export type WorldState = {
  camera: { position: THREE.Vector3; lookAt: THREE.Vector3; fov: number };
  workshop: number;
};

export type World = {
  scene: THREE.Scene;
  object: BuiltObject;
  /** Sets every part for the frame and returns the camera. */
  update: (frame: number, layout: pm.Layout) => WorldState;
  /** World positions to project for the UI: part anchors, the sign, the object centre, the spark source. */
  anchors: (ids: string[]) => Record<string, THREE.Vector3>;
  preview: (explode: number, layout: pm.Layout) => WorldState;
};

/** Value of a carried change (x-ray, workshop) at a frame. */
const carried = (s: pm.VideoSchedule, frame: number, key: "xray" | "workshop", initial: number) => {
  let v = initial;
  for (const sc of s.scenes) {
    if (sc.start > frame) break;
    const c = sc[key];
    v = frame >= c.at ? pm.transitionAt(c, frame) : c.from;
  }
  return v;
};

/** What the camera looks at, for a target name or point. */
type Resolve = (t: pm.Pose["target"]) => THREE.Vector3;

export type WorldOptions = {
  /** The FOLLOW sign's handle. */
  handle: string;
  /** No workshop at all (asset previews). */
  bare?: boolean;
  /** Builds the object (default: from the parts-kit object; a model passes its own, see model3d.ts). */
  build?: (shared: Shared, fades: { xray: Uniform<number> }) => BuiltObject;
};

export function buildWorld(obj: pm.PartsObject, schedule: pm.VideoSchedule | null, shared: Shared, opts: WorldOptions): World {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.void);
  const fWork: Uniform<number> = { value: 1 };
  const fXray: Uniform<number> = { value: 0 };

  const object = opts.build ? opts.build(shared, { xray: fXray }) : buildObject(obj, shared, { xray: fXray });
  scene.add(object.root);
  const B = object.bounds;
  const c = new THREE.Vector3(...B.center);
  const R = B.radius;
  const s = R / 2.4; // the workshop was built around the padlock (radius ~2.4)
  const extent = objectExtent(B);

  // ---------------- workshop
  const work = new THREE.Group();
  scene.add(work);
  const gold = toon(shared, PAL.gold, { spec: 0.5, specColor: PAL.gold[3], opacity: fWork, rim: 0.6, rimColor: PAL.gold[3] });
  const chrome = toon(shared, PAL.chrome, { spec: 1.0, opacity: fWork });
  const railX = B.max[0] + 1.45 * s;
  const railZ = B.min[2] + 0.1;
  const rail = new THREE.Mesh(new RoundedBoxGeometry(0.8 * s, 16 * s, 0.5 * s, 3, 0.08 * s), gold);
  rail.position.set(railX, c.y - 2.9 * s, railZ);
  work.add(rail);
  const rivetGeo = new THREE.SphereGeometry(0.075 * s, 10, 8);
  for (let y = -10.9 * s; y <= 5.1 * s; y += 0.48 * s)
    for (const dx of [-0.28 * s, 0.28 * s]) {
      const r = new THREE.Mesh(rivetGeo, chrome);
      r.position.set(railX + dx, c.y + y, railZ + 0.27 * s);
      work.add(r);
    }
  const sign = new THREE.Group();
  sign.position.set(railX + 0.75 * s, c.y - 4.5 * s, railZ + 0.4 * s);
  sign.scale.setScalar(s);
  work.add(sign);
  sign.add(new THREE.Mesh(new RoundedBoxGeometry(2.9, 4.2, 0.24, 3, 0.08), gold));
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.56, 3.79), unlit(shared, { map: signTexture(opts.handle).tex, opacity: fWork }));
  plate.position.z = 0.125;
  sign.add(plate);
  for (let i = 0; i <= 10; i++)
    for (const x of [-1.36, 1.36]) {
      const r = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), chrome);
      r.position.set(x, -1.98 + i * 0.396, 0.13);
      sign.add(r);
    }
  for (let i = 1; i < 7; i++)
    for (const y of [-1.98, 1.98]) {
      const r = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), chrome);
      r.position.set(-1.36 + i * 0.389, y, 0.13);
      sign.add(r);
    }
  const ringCenter = new THREE.Vector2(c.x + 0.67 * R, c.y + 0.33 * R);
  const rings = new THREE.Mesh(new THREE.PlaneGeometry(60 * s, 60 * s), ringsMaterial(fWork, ringCenter, 0.48 * R));
  rings.position.set(ringCenter.x, ringCenter.y, B.min[2] - 2.6 * s);
  rings.layers.set(1); // colour pass only: no outlines
  work.add(rings);
  work.visible = !opts.bare;

  const signCenter = new THREE.Vector3();
  const sparkAt = new THREE.Vector3(railX - 0.4 * s, Math.min(B.max[1], c.y + 0.6 * R), railZ + 0.3);

  // ---------------- per-part state
  const explodeOf = new Map((obj.explode?.parts ?? []).map((e) => [e.part, e]));
  const maxOrder = Math.max(0, ...(obj.explode?.parts ?? []).map((e) => e.order ?? 0));
  const exSeconds = obj.explode?.seconds ?? 0.8;
  const exStagger = obj.explode?.stagger ?? 0.15;
  const fps = schedule?.fps ?? 30;
  const restText = new Map([...object.nodes].filter(([, n]) => n.screen).map(([id, n]) => [id, n.screen!.text]));

  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const tmpV = new THREE.Vector3();
  const axisVec = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

  /** Explode progress of one part at a frame (0..1), with its order's stagger. */
  const explodeAmount = (id: string, frame: number, override?: number) => {
    if (override !== undefined) return override;
    if (!schedule || !explodeOf.has(id)) return 0;
    const st = pm.explodeStateAt(schedule, frame, id);
    if (st.from === st.to) return st.to;
    const order = explodeOf.get(id)!.order ?? 0;
    const opening = st.to > st.from;
    const k = opening ? order : maxOrder - order; // reassembling runs the order backwards
    const len = st.frames ?? Math.round(exSeconds * fps);
    const u = (frame - st.at - k * Math.round(exStagger * fps)) / Math.max(1, len);
    return pm.lerp(st.from, st.to, pm.ease(opening ? "back" : "inOut", u));
  };

  const resolveTarget: Resolve = (t) => {
    if (Array.isArray(t)) return new THREE.Vector3(...t);
    if (t === "sign") return signCenter.clone();
    if (t === "object" || !object.nodes.has(t)) return c.clone();
    return object.anchorOf(t, new THREE.Vector3()) ?? c.clone();
  };

  /** Applies explode, motions, visibility and screens for a frame; `preview` forces an explode amount and shows internals. */
  const applyParts = (frame: number, preview?: { explode: number }) => {
    const sc = schedule ? pm.sceneAt(schedule, frame) : null;
    const xray = preview ? 0 : schedule ? carried(schedule, frame, "xray", 0) : 0;
    fXray.value = xray;
    const shown = new Set(sc?.show ?? []);
    const hidden = new Set(sc?.hide ?? []);
    const motions = sc?.motions ?? [];
    const flashes: [string, number][] = [];
    const fades: [string, number][] = [];

    for (const [id, n] of object.nodes) {
      const p = n.part;
      const visible = !hidden.has(id) && (!p.hidden || shown.has(id)) && (!p.internal || preview !== undefined || xray > 0.01 || shown.has(id));
      n.node.visible = visible;
      // Rest pose, then explode, then motions (they add up), then spin.
      n.node.position.copy(n.rest.position);
      n.node.quaternion.copy(n.rest.quaternion);
      n.node.scale.copy(n.rest.scale);
      const ex = explodeOf.get(id);
      if (ex) {
        const a = explodeAmount(id, frame, preview?.explode);
        n.node.position.x += ex.offset[0] * a;
        n.node.position.y += ex.offset[1] * a;
        n.node.position.z += ex.offset[2] * a;
        if (ex.rotate) n.node.quaternion.multiply(tmpQ.setFromEuler(tmpE.set(ex.rotate[0] * D2R * a, ex.rotate[1] * D2R * a, ex.rotate[2] * D2R * a)));
      }
      let flash = 0;
      for (const m of motions) {
        if (m.part !== id || frame < m.start) continue;
        switch (m.type) {
          case "move": {
            let u = pm.ease(m.easing ?? "inOut", (frame - m.start) / Math.max(1, m.end - m.start));
            if (m.backAt !== null && frame >= m.backAt) u *= 1 - pm.ease("in", (frame - m.backAt) / Math.max(1, Math.round(0.15 * fps)));
            if (m.offset) n.node.position.add(tmpV.set(m.offset[0] * u, m.offset[1] * u, m.offset[2] * u));
            if (m.rotate) n.node.quaternion.multiply(tmpQ.setFromEuler(tmpE.set(m.rotate[0] * D2R * u, m.rotate[1] * D2R * u, m.rotate[2] * D2R * u)));
            if (m.scale !== undefined) n.node.scale.multiplyScalar(pm.lerp(1, m.scale, u));
            break;
          }
          case "spin": {
            const turns = pm.spinTurns(m, frame, fps, p.kind === "gear" ? p.teeth : 1);
            n.node.quaternion.multiply(tmpQ.setFromAxisAngle(axisVec[m.axis ?? n.axis], turns * TAU));
            break;
          }
          case "shake": {
            if (frame >= m.end) break;
            const u = (frame - m.start) / Math.max(1, m.end - m.start);
            const amt = (m.amount ?? 0.06) * (1 - u) * Math.abs(Math.sin((frame - m.start) * 1.35));
            n.node.position.y += amt;
            n.node.quaternion.multiply(tmpQ.setFromAxisAngle(axisVec.z, Math.sin((frame - m.start) * 1.5) * 0.12 * (1 - u)));
            break;
          }
          case "flash":
            if (frame < m.end) flash = Math.max(flash, 0.6 * (1 - (frame - m.start) / Math.max(1, m.end - m.start)));
            break;
          case "fade": {
            let u = pm.ease("inOut", (frame - m.start) / Math.max(1, m.end - m.start));
            if (m.backAt !== null && frame >= m.backAt) u *= 1 - pm.ease("inOut", (frame - m.backAt) / Math.max(1, m.end - m.start));
            fades.push([id, pm.lerp(m.from ?? 1, m.to, u)]);
            break;
          }
          default:
            break;
        }
      }
      for (const mm of n.materials) {
        mm.uniforms.uFlash!.value = 0;
        mm.uniforms.uOpacity!.value = 1;
      }
      if (flash > 0) flashes.push([id, flash]);

      // A drum counter: its live wheels run like an odometer while a digits motion plays.
      if (n.counter) {
        const c = n.counter;
        const dm = motions.find((m): m is Extract<pm.MotionCue, { type: "digits" }> => m.part === id && m.type === "digits" && frame >= m.start);
        if (!dm) c.set(c.rest, () => 0);
        else {
          const d = pm.digitsAt(dm, frame, fps);
          const live = pm.lerp(d.prev, d.now, d.grow);
          const liveWheels = Math.round(live);
          const t = (frame - dm.start) / fps;
          const spin = dm.spin ?? 3;
          c.set(Math.max(c.rest, live), (i) => {
            if (i >= liveWheels || spin === 0) return 0;
            const turns = (t * spin) / Math.pow(6, i) + ((i * 7 + 3) % 10) / 10;
            if (i === 0) return turns;
            const tenths = turns * 10;
            return Math.floor(tenths) / 10 + pm.ease("out", pm.clamp01((tenths - Math.floor(tenths)) * 4 - 3)) / 10;
          });
        }
      }
    }
    for (const [id, f] of flashes) for (const mm of object.subtreeMaterials(id)) mm.uniforms.uFlash!.value = Math.max(mm.uniforms.uFlash!.value as number, f);
    for (const [id, f] of fades) for (const mm of object.subtreeMaterials(id)) mm.uniforms.uOpacity!.value = Math.min(mm.uniforms.uOpacity!.value as number, f);

    // Screens: the latest screen motion that has started (in this scene or before), else the next one's first value, else the rest text.
    for (const [id, text] of restText) {
      const n = object.nodes.get(id)!;
      let shownText = text;
      let red = false;
      if (schedule && schedule.loop && frame >= schedule.loop.at) {
        // The loop: screens go back to what the hook shows on frame 0.
        const first = schedule.scenes[0]?.motions.find((m) => m.part === id && (m.type === "screen" || m.type === "count"));
        if (first?.type === "screen") shownText = first.values[0]!;
        else if (first?.type === "count") shownText = String(first.from);
        if (/^\d+$/.test(shownText)) shownText = shownText.padStart(n.screen!.digits, "0");
      } else if (schedule) {
        let latest: pm.MotionCue | null = null;
        for (const s2 of schedule.scenes) {
          if (s2.start > frame) break;
          for (const m of s2.motions) if (m.part === id && (m.type === "screen" || m.type === "count") && m.start <= frame && (!latest || m.start >= latest.start)) latest = m;
        }
        const upcoming = sc?.motions.find((m) => m.part === id && (m.type === "screen" || m.type === "count") && m.start > frame);
        const inScene = latest && sc && latest.start >= sc.start;
        const m = inScene || !upcoming ? latest : upcoming;
        if (m && m.type === "screen") {
          const every = Math.max(1, Math.round((m.every ?? 0.1) * fps));
          const k = Math.max(0, Math.min(m.values.length - 1, Math.floor((frame - m.start) / every)));
          shownText = m.values[k]!;
          if (m.blink && frame >= m.end && frame < m.end + Math.round(0.8 * fps)) red = Math.floor((frame - m.end) / (fps / 6)) % 2 === 0;
        } else if (m && m.type === "count") {
          const u = pm.ease("inOut", (frame - m.start) / Math.max(1, m.end - m.start));
          shownText = String(Math.round(m.from + (m.to - m.from) * u)).padStart(n.screen!.digits, "0");
        }
        if (/^\d+$/.test(shownText)) shownText = shownText.padStart(n.screen!.digits, "0");
      }
      n.screen!.set(shownText, red);
    }
  };

  const camPos = new THREE.Vector3();
  const lookAt = new THREE.Vector3();

  const update = (frame: number, layout: pm.Layout): WorldState => {
    const workshop = opts.bare ? 0 : schedule ? carried(schedule, frame, "workshop", 1) : 0;
    fWork.value = workshop;
    work.visible = !opts.bare && workshop > 0.001;
    applyParts(frame);
    scene.updateMatrixWorld(true);
    sign.getWorldPosition(signCenter);

    // Camera: blend the segment's poses; targets that are parts track them.
    const seg = schedule ? pm.poseAt(schedule.camera, frame) : { from: pm.DEFAULT_POSE, to: pm.DEFAULT_POSE, u: 0 };
    const b = pm.blendPose(seg.from, seg.to, seg.u);
    const target = resolveTarget(seg.from.target).lerp(resolveTarget(seg.to.target), seg.u);
    frameCamera(target, b, extent, layout, camPos, lookAt);
    return { camera: { position: camPos.clone(), lookAt: lookAt.clone(), fov: b.fov }, workshop };
  };

  const anchors = (ids: string[]) => {
    const out: Record<string, THREE.Vector3> = { sign: signCenter.clone(), object: c.clone(), spark: sparkAt.clone() };
    for (const id of ids) {
      const v = object.anchorOf(id, new THREE.Vector3());
      if (v) out[id] = v;
    }
    return out;
  };

  /** Asset previews: the object alone, assembled (0) or exploded (1), internals shown, camera at a three-quarter view. */
  const preview = (explode: number, layout: pm.Layout): WorldState => {
    fWork.value = 0;
    work.visible = false;
    applyParts(0, { explode });
    scene.updateMatrixWorld(true);
    // An asset still has no HUD or card: frame the object in the whole frame below the title tag.
    const whole = { ...layout, safe: { top: layout.hud.y + 90, bottom: layout.height - 40, left: 40, right: layout.width - 40 } };
    // Exploded: frame what is drawn now (offsets may be in any parent's units, e.g. a model's millimetres).
    const box = explode > 0 ? visibleBox(object.root) : null;
    const target = box ? box.getCenter(new THREE.Vector3()) : c;
    const ext = box
      ? objectExtent({ min: box.min.toArray(), max: box.max.toArray(), center: target.toArray(), radius: box.getSize(new THREE.Vector3()).length() / 2 })
      : extent;
    frameCamera(target, { yaw: -24, pitch: 16, zoom: 1, fov: 38, shift: [0, 0] }, ext, whole, camPos, lookAt);
    return { camera: { position: camPos.clone(), lookAt: lookAt.clone(), fov: 38 }, workshop: 0 };
  };

  return { scene, object, update, anchors, preview };
}

/** Half-width, half-height and half-depth of the object at rest, seen from the default three-quarter view. */
export type Extent = { hw: number; hh: number; hd: number };

export function objectExtent(B: pm.Bounds, yawDeg = pm.DEFAULT_POSE.yaw, pitchDeg = pm.DEFAULT_POSE.pitch): Extent {
  const yaw = yawDeg * D2R;
  const pitch = pitchDeg * D2R;
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const right = new THREE.Vector3().crossVectors(dir.clone().negate(), new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, dir.clone().negate()).normalize();
  const e: Extent = { hw: 0, hh: 0, hd: 0 };
  const v = new THREE.Vector3();
  for (const x of [B.min[0], B.max[0]])
    for (const y of [B.min[1], B.max[1]])
      for (const z of [B.min[2], B.max[2]]) {
        v.set(x - B.center[0], y - B.center[1], z - B.center[2]);
        e.hw = Math.max(e.hw, Math.abs(v.dot(right)));
        e.hh = Math.max(e.hh, Math.abs(v.dot(up)));
        e.hd = Math.max(e.hd, Math.abs(v.dot(dir)));
      }
  const min = B.radius * 0.25;
  return { hw: Math.max(e.hw, min), hh: Math.max(e.hh, min), hd: e.hd };
}

/**
 * Places the camera for a pose: yaw and pitch around the target, at the
 * distance where zoom 1 fits the object, as seen from the default
 * three-quarter view, inside the size's safe area (below the HUD and card,
 * above the platform's caption). The distance does not depend on the pose's
 * angle, so orbits keep their distance. The target sits at the safe area's
 * centre, moved by `shift` (fractions of the half-frame).
 */
export function frameCamera(target: THREE.Vector3, p: Omit<pm.Pose, "target">, ext: Extent, L: pm.Layout, outPos: THREE.Vector3, outLook: THREE.Vector3) {
  const aspect = L.width / L.height;
  const tanV = Math.tan((p.fov * D2R) / 2);
  const tanH = tanV * aspect;
  const sx = (L.safe.right - L.safe.left) / L.width;
  const sy = (L.safe.bottom - L.safe.top) / L.height;
  // Fit the box's silhouette at the target's distance; a quarter of its depth keeps the near corners inside.
  const fit = Math.max(ext.hw / (tanH * sx), ext.hh / (tanV * sy)) * 1.03;
  const dist = (fit + ext.hd * 0.25) / p.zoom;
  const yaw = p.yaw * D2R;
  const pitch = p.pitch * D2R;
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  outPos.copy(target).addScaledVector(dir, dist);
  const fwd = dir.clone().negate();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  const halfH = tanV * dist;
  const halfW = halfH * aspect;
  // Where the target lands on screen (NDC): the safe area's centre plus the shift.
  const nx = (L.safe.left + L.safe.right) / L.width - 1 + p.shift[0];
  const ny = 1 - (L.safe.top + L.safe.bottom) / L.height + p.shift[1];
  outLook.copy(target).addScaledVector(right, -nx * halfW).addScaledVector(up, -ny * halfH);
}

/** World box of the visible meshes under `root` (its matrices up to date). */
function visibleBox(root: THREE.Object3D): THREE.Box3 | null {
  const box = new THREE.Box3();
  const part = new THREE.Box3();
  const visit = (o: THREE.Object3D) => {
    if (!o.visible) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      box.union(part.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld));
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  return box.isEmpty() ? null : box;
}
