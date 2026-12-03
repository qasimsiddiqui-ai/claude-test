// The RSA lock machine, the workshop, and everything that moves, as a pure
// function of time t (seconds). Nothing here reads a clock or Math.random.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { random } from "remotion";
import { PAL, toon, unlit, ringsMaterial, fade, type Fade } from "./materials";
import { lcdTexture, dialTexture, textDecal, wheelTexture, signTexture } from "./textures";
import { C, DECRYPT_STEPS, ENCRYPT_STEPS, N, P, Q, WRONG_STEPS, triesDigits } from "../rsa";
import {
  COUNT_T0,
  COUNT_T1,
  DEC_DT,
  DEC_T0,
  ENC_DT,
  ENC_T0,
  KEY_STEPS,
  RATTLE_T,
  SHACKLE_OPEN_1,
  SHACKLE_OPEN_2,
  SHACKLE_SHUT_1,
  SHACKLE_SHUT_2,
  WRONG_DT,
  WRONG_T0,
  keyIndexAt,
} from "../timeline";

// ------------------------------------------------------------------ easing

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const easeIO = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeIn = (x: number) => x * x * x;
export const easeBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const lerp = (a: number, b: number, x: number) => a + (b - a) * x;

// ------------------------------------------------------------------ geometry helpers

const LAYER_FX = 1; // colour pass only (no outlines)

const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent?: THREE.Object3D) => {
  const o = new THREE.Mesh(g, m);
  parent?.add(o);
  return o;
};

const rbox = (w: number, h: number, d: number, r: number, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, r);

export const gearGeometry = (teeth: number, module: number, depth: number, holeR = 0) => {
  const r = (module * teeth) / 2;
  const ra = r + module * 0.95;
  const rr = r - module * 1.15;
  const p = (Math.PI * 2) / teeth;
  const shape = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a = i * p;
    const pts: [number, number][] = [
      [rr, a - 0.3 * p],
      [ra, a - 0.14 * p],
      [ra, a + 0.14 * p],
      [rr, a + 0.3 * p],
    ];
    pts.forEach(([rad, ang], k) => {
      const x = Math.cos(ang) * rad;
      const y = Math.sin(ang) * rad;
      if (i === 0 && k === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
  }
  shape.closePath();
  if (holeR > 0) {
    const h = new THREE.Path();
    h.absarc(0, 0, holeR, 0, Math.PI * 2, true);
    shape.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
};

// ------------------------------------------------------------------ layout constants

export const GEAR_MODULE = 0.022;
export const RP = (GEAR_MODULE * P) / 2;
export const RQ = (GEAR_MODULE * Q) / 2;
const GEAR_DEPTH = 0.14;
const LOCK_W = 2.4;
const LOCK_H = 2.1;
const LOCK_D = 1.0;
const FRONT = LOCK_D / 2;
const KEYHOLE = new THREE.Vector3(0.68, -0.28, FRONT);
const DIAL = new THREE.Vector3(-0.42, -0.28, FRONT);
const SHACKLE_X = 0.7;
export const HASP_Y = 1.5;
const COUNTER_MAX = 40;
const WHEEL_STEP = 0.4;
const COUNTER_RIGHT = 1.45;
const COUNTER_Y = -1.37;
const MUL_SCALE = 0.7;

/** X-ray amount of the lock shell: on during the dive and chapter 1. */
export const xrayAt = (t: number) => (t < 3.3 ? 0 : t < 3.9 ? ramp(t, 3.3, 3.9) : t < 10.6 ? 1 : t < 11.2 ? 1 - ramp(t, 10.6, 11.2) : 0);

// ------------------------------------------------------------------ LCD/dial state

const DIGITS = (() => {
  let s = "";
  for (let i = 0; i < 336; i++) s += Math.floor(random(`d${i}`) * 10);
  return s;
})();

const pad5 = (n: number) => String(Math.round(n)).padStart(5, "0");

const stepPhase = (t: number, t0: number, dt: number, steps: number[]) => {
  const k = Math.floor((t - t0) / dt);
  const idx = Math.max(0, Math.min(steps.length - 1, k));
  const prev = idx === 0 ? null : steps[idx - 1];
  return { value: steps[idx], prev, frac: clamp01((t - t0 - idx * dt) / dt) };
};

const scrollText = (t: number) => {
  const i = (((Math.floor(t * 8) % 336) + 336) % 336) as number;
  return (DIGITS + DIGITS).slice(i, i + 5);
};

const ENC_END = ENC_T0 + ENCRYPT_STEPS.length * ENC_DT;
const DEC_END = DEC_T0 + DECRYPT_STEPS.length * DEC_DT;
const WRONG_END = WRONG_T0 + WRONG_STEPS.length * WRONG_DT;

/** What the lock's LCD shows at time t, and the numeric value the dial points at. */
export const lcdAt = (t: number): { text: string; value: number | null; red: boolean } => {
  if (t < 4.1 || t >= 34.4) return { text: scrollText(t), value: null, red: false };
  if (t < COUNT_T0) return { text: pad5(0), value: 0, red: false };
  if (t < COUNT_T1) {
    const v = Math.round(N * easeIO(ramp(t, COUNT_T0, COUNT_T1)));
    return { text: pad5(v), value: v, red: false };
  }
  if (t < 11.0) return { text: pad5(N), value: N, red: false };
  if (t < ENC_T0) return { text: pad5(0), value: 0, red: false };
  if (t < DEC_T0) {
    if (t >= ENC_END) return { text: pad5(C), value: C, red: false };
    const s = stepPhase(t, ENC_T0, ENC_DT, ENCRYPT_STEPS);
    return { text: pad5(s.value), value: s.value, red: false };
  }
  if (t < 23.4) {
    if (t >= DEC_END) return { text: pad5(DECRYPT_STEPS[DECRYPT_STEPS.length - 1]), value: 65, red: false };
    const s = stepPhase(t, DEC_T0, DEC_DT, DECRYPT_STEPS);
    return { text: pad5(s.value), value: s.value, red: false };
  }
  if (t < WRONG_T0) return { text: pad5(C), value: C, red: false };
  if (t >= WRONG_END) {
    const v = WRONG_STEPS[WRONG_STEPS.length - 1];
    const blink = t < WRONG_END + 0.8 && Math.floor((t - WRONG_END) * 6) % 2 === 0;
    return { text: pad5(v), value: v, red: blink };
  }
  const s = stepPhase(t, WRONG_T0, WRONG_DT, WRONG_STEPS);
  return { text: pad5(s.value), value: s.value, red: false };
};

const TAU = Math.PI * 2;
const spinAt = (t: number) => (t * TAU) / 6; // free spin: period 6 s (divides 42 s)

/** Dial angle (radians, clockwise positive) at time t: a clock with N positions. */
const dialAngle = (t: number): number => {
  const frac = (v: number) => (v / N) * TAU;
  if (t < 4.1 || t >= 34.4) return spinAt(t);
  if (t < 4.7) return lerp(spinAt(4.1), TAU * Math.ceil(spinAt(4.1) / TAU), easeOut(ramp(t, 4.1, 4.7)));
  if (t < COUNT_T1) return frac(N * easeIO(ramp(t, COUNT_T0, COUNT_T1)));
  const phases: [number, number, number[]][] = [
    [ENC_T0, ENC_DT, ENCRYPT_STEPS],
    [DEC_T0, DEC_DT, DECRYPT_STEPS],
    [WRONG_T0, WRONG_DT, WRONG_STEPS],
  ];
  for (const [t0, dt, steps] of phases) {
    const end = t0 + steps.length * dt;
    if (t >= t0 && t < end) {
      const s = stepPhase(t, t0, dt, steps);
      const k = Math.floor((t - t0) / dt);
      const a0 = s.prev === null ? 0 : frac(s.prev) + TAU * k;
      const a1 = frac(s.value) + TAU * (k + 1);
      return lerp(a0, a1, easeOut(s.frac));
    }
    if (t >= end && t < end + 3.5) {
      const v = steps[steps.length - 1];
      return frac(v) + TAU * steps.length;
    }
  }
  const v = lcdAt(t).value ?? 0;
  return frac(v);
};

// ------------------------------------------------------------------ world

export type World = {
  scene: THREE.Scene;
  update: (t: number) => void;
  anchors: Record<string, THREE.Vector3>;
};

export const buildWorld = (): World => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.void);
  const anchors: Record<string, THREE.Vector3> = {};

  const fWork: Fade = fade(1);
  const fLock: Fade = fade(1);
  const fXray: Fade = fade(0);

  // ---------------- workshop: rail, hasp, sign, rings
  const work = new THREE.Group();
  scene.add(work);
  const gold = toon(PAL.gold, { spec: 0.5, specColor: PAL.gold[3], opacity: fWork, rim: 0.6, rimColor: PAL.gold[3] });
  const chromeW = toon(PAL.chrome, { spec: 1.0, opacity: fWork });
  const rail = mesh(rbox(0.8, 16, 0.5, 0.08), gold, work);
  rail.position.set(2.7, -2.5, -0.45);
  const rivetGeo = new THREE.SphereGeometry(0.075, 10, 8);
  for (let y = -10; y <= 5.4; y += 0.48) {
    for (const x of [2.42, 2.98]) {
      const r = mesh(rivetGeo, chromeW, work);
      r.position.set(x, y, -0.18);
    }
  }
  // hasp plate from the rail to the staple around the shackle's right leg
  const hasp = mesh(rbox(1.5, 0.28, 0.14, 0.05), gold, work);
  hasp.position.set(1.62, HASP_Y, 0);
  const staple = mesh(new THREE.TorusGeometry(0.22, 0.065, 8, 20), chromeW, work);
  staple.rotation.x = Math.PI / 2;
  staple.position.set(SHACKLE_X, HASP_Y, 0);
  anchors.hasp = new THREE.Vector3(SHACKLE_X + 0.2, HASP_Y, 0.1);

  // FOLLOW sign: gold riveted frame + plate texture
  const sign = new THREE.Group();
  sign.position.set(3.45, -4.1, -0.05);
  work.add(sign);
  mesh(rbox(2.9, 4.2, 0.24, 0.08), gold, sign);
  const plate = mesh(new THREE.PlaneGeometry(2.56, 3.79), unlit({ map: signTexture().tex, opacity: fWork }), sign);
  plate.position.z = 0.125;
  for (let i = 0; i <= 10; i++) {
    for (const [x, y] of [
      [-1.36, -1.98 + i * 0.396],
      [1.36, -1.98 + i * 0.396],
    ]) {
      const r = mesh(rivetGeo, chromeW, sign);
      r.position.set(x, y, 0.13);
    }
  }
  for (let i = 1; i < 7; i++) {
    for (const y of [-1.98, 1.98]) {
      const r = mesh(rivetGeo, chromeW, sign);
      r.position.set(-1.36 + i * 0.389, y, 0.13);
    }
  }
  anchors.sign = new THREE.Vector3(3.45, -4.1, 0);

  // rings backdrop
  const ringCenter = new THREE.Vector2(1.6, 1.2);
  const rings = mesh(new THREE.PlaneGeometry(40, 40), ringsMaterial(fWork, ringCenter), work);
  rings.position.set(ringCenter.x, ringCenter.y, -3.2);
  rings.layers.set(LAYER_FX);

  // ---------------- the lock
  const lock = new THREE.Group();
  scene.add(lock);
  const yellow = toon(PAL.yellow, { spec: 0.35, specColor: PAL.gold[3], opacity: fLock, rim: 0.5 });
  const gun = toon(PAL.gun, { spec: 0.3, specColor: PAL.gun[3], opacity: fLock, rim: 0.6 });
  const chrome = toon(PAL.chrome, { spec: 1.0, opacity: fLock, rim: 0.4 });
  const redM = toon(PAL.red, { spec: 0.4, specColor: "#FFB59E", opacity: fLock });
  const navy = toon([PAL.ink, PAL.ink2, "#232046", "#2E2C50"], { opacity: fLock });

  const shellYellow = toon(PAL.yellow, { spec: 0.35, specColor: PAL.gold[3], opacity: fLock, rim: 0.5, xray: fXray });
  const shellGun = toon(PAL.gun, { spec: 0.3, specColor: PAL.gun[3], opacity: fLock, rim: 0.6, xray: fXray });
  const shellRed = toon(PAL.red, { spec: 0.4, specColor: "#FFB59E", opacity: fLock, xray: fXray });
  void yellow;
  mesh(rbox(LOCK_W, LOCK_H, LOCK_D, 0.24, 4), shellYellow, lock);
  const bumper = mesh(rbox(LOCK_W + 0.12, 0.42, LOCK_D + 0.12, 0.12), shellGun, lock);
  bumper.position.y = -LOCK_H / 2 + 0.12;
  const cap = mesh(rbox(LOCK_W - 0.2, 0.2, LOCK_D - 0.1, 0.08), shellGun, lock);
  cap.position.y = LOCK_H / 2 + 0.02;
  const slot = mesh(new THREE.BoxGeometry(0.86, 0.04, 0.12), navy, lock);
  slot.position.set(0, LOCK_H / 2 + 0.115, 0);
  for (const x of [-SHACKLE_X, SHACKLE_X]) {
    const collar = mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.12, 16), chrome, lock);
    collar.position.set(x, LOCK_H / 2 + 0.16, 0);
  }
  const rsa = mesh(
    new THREE.PlaneGeometry(1.0, 0.3),
    unlit({ map: textDecal("RSA", { w: 40, h: 12, color: PAL.yellow[3], slab: 13 }).tex, opacity: fLock }),
    lock,
  );
  rsa.position.set(0, -LOCK_H / 2 + 0.12, FRONT + 0.065);
  // red side accents
  for (const x of [-1, 1]) {
    const acc = mesh(rbox(0.1, 0.9, 0.5, 0.04), shellRed, lock);
    acc.position.set(x * (LOCK_W / 2 + 0.02), 0.05, 0);
  }

  // internals (only drawn while the shell is x-ray): latch bolts on the shackle legs and a spring
  const internals = new THREE.Group();
  lock.add(internals);
  const boltMat = toon(PAL.chrome, { spec: 1.0, rim: 0.4 });
  for (const sx of [-1, 1]) {
    const bolt = mesh(rbox(0.42, 0.16, 0.2, 0.04), boltMat, internals);
    bolt.position.set(sx * 0.42, 0.82, 0);
  }
  const helixPts = Array.from({ length: 121 }, (_, i) => {
    const u = i / 120;
    const a = u * Math.PI * 2 * 6;
    return new THREE.Vector3(-0.22 + 0.44 * u, 0.82 + Math.sin(a) * 0.09, Math.cos(a) * 0.09);
  });
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), 120, 0.025, 6, false), toon(PAL.blue, { spec: 0.6 }), internals);
  const plateBack = mesh(rbox(2.0, 0.08, 0.6, 0.03), toon(PAL.copper, { spec: 0.3 }), internals);
  plateBack.position.set(0, 0.55, -0.1);
  const axle = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8), boltMat, internals);
  axle.rotation.x = Math.PI / 2;
  axle.position.set(-0.6, -0.32, 0);
  const axle2 = axle.clone();
  axle2.position.x = -0.6 + RP + RQ;
  internals.add(axle2);

  // LCD
  const bezel = mesh(rbox(1.62, 0.52, 0.14, 0.06), gun, lock);
  bezel.position.set(0, 0.56, FRONT);
  const lcd = lcdTexture();
  const screen = mesh(new THREE.PlaneGeometry(1.42, 0.36), unlit({ map: lcd.tex, opacity: fLock }), lock);
  screen.position.set(0, 0.56, FRONT + 0.075);
  anchors.lcd = new THREE.Vector3();

  // dial: knurled gunmetal ring + cream face, red pointer above
  const dial = new THREE.Group();
  dial.position.copy(DIAL).add(new THREE.Vector3(0, 0, 0.06));
  lock.add(dial);
  mesh(gearGeometry(40, 0.024, 0.12, 0), gun, dial);
  const face = mesh(new THREE.CircleGeometry(0.4, 32), unlit({ map: dialTexture().tex, opacity: fLock }), dial);
  face.position.z = 0.065;
  const pointer = mesh(new THREE.ConeGeometry(0.07, 0.14, 3), redM, lock);
  pointer.rotation.z = Math.PI;
  pointer.position.set(DIAL.x, DIAL.y + 0.6, FRONT + 0.05);
  anchors.dial = new THREE.Vector3();

  // keyhole
  const esc = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 20), chrome, lock);
  esc.rotation.x = Math.PI / 2;
  esc.position.copy(KEYHOLE).add(new THREE.Vector3(0, 0, 0.02));
  const holeTex = textDecal("", { w: 8, h: 8, color: PAL.ink });
  holeTex.ctx.fillStyle = PAL.ink;
  holeTex.ctx.fillRect(3, 1, 2, 2);
  holeTex.ctx.fillRect(2, 2, 4, 2);
  holeTex.ctx.fillRect(3, 4, 2, 3);
  holeTex.tex.needsUpdate = true;
  const hole = mesh(new THREE.PlaneGeometry(0.26, 0.26), unlit({ map: holeTex.tex, opacity: fLock }), lock);
  hole.position.copy(KEYHOLE).add(new THREE.Vector3(0, 0, 0.065));

  // shackle (pivot on the left leg)
  const shackle = new THREE.Group();
  lock.add(shackle);
  const sh = new THREE.Group();
  sh.position.x = SHACKLE_X; // children are relative to the left leg
  shackle.add(sh);
  const legGeo = new THREE.CylinderGeometry(0.13, 0.13, 1.25, 14);
  const legL = mesh(legGeo, chrome, sh);
  legL.position.set(-SHACKLE_X, 1.28, 0);
  const legR = mesh(legGeo, chrome, sh);
  legR.position.set(SHACKLE_X, 1.28, 0);
  const arc = mesh(new THREE.TorusGeometry(SHACKLE_X, 0.13, 12, 28, Math.PI), chrome, sh);
  arc.position.set(0, 1.9, 0);
  shackle.position.x = -SHACKLE_X;
  anchors.shackle = new THREE.Vector3();

  // ---------------- gears (P and Q)
  const mkGear = (teeth: number, ramp: string[], label: number) => {
    const g = new THREE.Group();
    const spin = new THREE.Group();
    g.add(spin);
    const m = toon(ramp, { spec: 0.5, rim: 0.5 });
    mesh(gearGeometry(teeth, GEAR_MODULE, GEAR_DEPTH, 0.07), m, spin);
    const hub = mesh(new THREE.CylinderGeometry(0.16, 0.16, GEAR_DEPTH + 0.08, 16), toon(PAL.chrome, { spec: 1 }), spin);
    hub.rotation.x = Math.PI / 2;
    const dec = mesh(
      new THREE.PlaneGeometry(0.62, 0.31),
      unlit({ map: textDecal(String(label), { w: 22, h: 11, color: PAL.cream[3], outline: PAL.ink, px: 1 }).tex }),
      spin,
    );
    dec.position.set(0, -((teeth * GEAR_MODULE) / 2) * 0.55, GEAR_DEPTH / 2 + 0.01);
    return { g, spin, mat: m };
  };
  const gP = mkGear(P, PAL.red, P);
  const gQ = mkGear(Q, PAL.blue, Q);
  scene.add(gP.g, gQ.g);
  // marked teeth: P's tooth 0 points +x; Q's tooth 26 sits next to its gap at angle pi
  const markGeo = new THREE.BoxGeometry(GEAR_MODULE * 2.4, GEAR_MODULE * 2.2, GEAR_DEPTH + 0.03);
  const markMat = toon(PAL.gold, { spec: 0.8, specColor: PAL.white });
  const mP = mesh(markGeo, markMat, gP.spin);
  mP.position.set(RP + GEAR_MODULE * 0.1, 0, 0);
  const qa = Math.PI - (Math.PI * 2) / Q / 2;
  const mQ = mesh(markGeo, markMat, gQ.spin);
  mQ.position.set(Math.cos(qa) * (RQ + GEAR_MODULE * 0.1), Math.sin(qa) * (RQ + GEAR_MODULE * 0.1), 0);
  mQ.rotation.z = qa;
  anchors.gearP = new THREE.Vector3();
  anchors.gearQ = new THREE.Vector3();
  anchors.mesh = new THREE.Vector3();
  anchors.mul = new THREE.Vector3();

  // ---------------- envelope
  const env = new THREE.Group();
  scene.add(env);
  mesh(rbox(0.82, 0.52, 0.06, 0.02), toon(PAL.cream, { rim: 0.3 }), env);
  const flapTex = textDecal(String(65), { w: 26, h: 16, color: PAL.cardInk, px: 1 });
  const flap = mesh(new THREE.PlaneGeometry(0.82 * 0.92, 0.52 * 0.92), unlit({ map: flapTex.tex }), env);
  flap.position.z = 0.035;
  const seal = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 12), toon(PAL.red), env);
  seal.rotation.x = Math.PI / 2;
  seal.position.set(0.29, 0.14, 0.04);
  anchors.envelope = new THREE.Vector3();

  // ---------------- keys
  const mkKey = (ramp: string[], letter: string) => {
    const k = new THREE.Group();
    const bow = mesh(new THREE.TorusGeometry(0.2, 0.085, 10, 20), toon(ramp, { spec: 0.4, rim: 0.5 }), k);
    bow.rotation.y = Math.PI / 2; // ring in the yz plane
    bow.position.z = 0.3;
    const bowCap = mesh(
      new THREE.PlaneGeometry(0.2, 0.2),
      unlit({ map: textDecal(letter, { w: 7, h: 9, color: PAL.cream[3], outline: PAL.ink }).tex, side: THREE.DoubleSide }),
      k,
    );
    bowCap.rotation.y = Math.PI / 2;
    bowCap.position.set(0, 0, 0.3);
    const shaft = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 10), toon(PAL.chrome, { spec: 1 }), k);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = -0.25;
    for (let i = 0; i < 3; i++) {
      const bit = mesh(new THREE.BoxGeometry(0.05, 0.12 + (i % 2) * 0.06, 0.08), toon(PAL.chrome, { spec: 1 }), k);
      bit.position.set(0, -0.08 - (i % 2) * 0.03, -0.5 + i * 0.12);
    }
    k.visible = false;
    scene.add(k);
    return k;
  };
  const keyD = mkKey(PAL.red, "D");
  const keyE = mkKey(PAL.blue, "E");
  anchors.keyD = new THREE.Vector3();
  anchors.keyE = new THREE.Vector3();

  // ---------------- factor counter
  const counter = new THREE.Group();
  scene.add(counter);
  const housing = mesh(rbox(1, 1.5, 0.9, 0.08, 2), toon(PAL.gun, { spec: 0.3, rim: 0.5 }), counter);
  housing.geometry.translate(-0.5, 0, 0);
  housing.position.set(COUNTER_RIGHT + 0.08, 0, -0.22);
  const wheelTex = wheelTexture();
  const wheelMat = toon(PAL.cream, { map: wheelTex.tex, spec: 0.3 });
  const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.34, 24);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheels: THREE.Mesh[] = [];
  for (let i = 0; i < COUNTER_MAX; i++) {
    const w = mesh(wheelGeo, wheelMat, counter);
    w.position.set(COUNTER_RIGHT - WHEEL_STEP / 2 - i * WHEEL_STEP, 0, 0.18);
    wheels.push(w);
  }
  const endCap = mesh(rbox(0.16, 1.66, 1.0, 0.06), toon(PAL.yellow, { spec: 0.3 }), counter);
  endCap.position.set(COUNTER_RIGHT + 0.08, 0, -0.18);
  const leftCap = mesh(rbox(0.16, 1.66, 1.0, 0.06), toon(PAL.yellow, { spec: 0.3 }), counter);
  anchors.counter = new THREE.Vector3();
  anchors.lock = new THREE.Vector3();

  // ---------------- update
  const v = new THREE.Vector3();
  const wheelSeeds = wheels.map((_, i) => Math.floor(random(`w${i}`) * 10));

  const update = (t: number) => {
    // workshop fade (dither)
    fWork.value = t < 3.2 ? 1 : t < 3.8 ? 1 - ramp(t, 3.2, 3.8) : t < 34.6 ? 0 : ramp(t, 34.6, 35.6);
    work.visible = fWork.value > 0.001;

    // lock away during chapter 4
    const away = t < 26.6 ? 0 : t < 27.4 ? easeIO(ramp(t, 26.6, 27.4)) : t < 34.4 ? 1 : 1 - easeIO(ramp(t, 34.4, 35.2));
    lock.position.set(0.4 * away, -0.3 * away, -3.2 * away);
    fLock.value = 1 - away;
    lock.visible = fLock.value > 0.001;

    // LCD + dial
    const l = lcdAt(t);
    lcd.set(l.text, l.red);
    dial.rotation.z = -dialAngle(t);

    // shackle: 0 closed, 1 open
    let open = 0;
    if (t >= SHACKLE_OPEN_1 && t < SHACKLE_SHUT_1) open = easeBack(ramp(t, SHACKLE_OPEN_1, SHACKLE_OPEN_1 + 0.35));
    else if (t >= SHACKLE_SHUT_1 && t < SHACKLE_SHUT_1 + 0.15) open = 1 - easeIn(ramp(t, SHACKLE_SHUT_1, SHACKLE_SHUT_1 + 0.15));
    else if (t >= SHACKLE_OPEN_2 && t < SHACKLE_SHUT_2) open = easeBack(ramp(t, SHACKLE_OPEN_2, SHACKLE_OPEN_2 + 0.3));
    else if (t >= SHACKLE_SHUT_2 && t < SHACKLE_SHUT_2 + 0.15) open = 1 - easeIn(ramp(t, SHACKLE_SHUT_2, SHACKLE_SHUT_2 + 0.15));
    const lift = Math.min(1, open);
    const swing = clamp01((open - 0.35) / 0.65);
    let rattle = 0;
    if (t >= RATTLE_T && t < RATTLE_T + 0.6) rattle = Math.abs(Math.sin((t - RATTLE_T) * 40)) * 0.06 * (1 - ramp(t, RATTLE_T, RATTLE_T + 0.6));
    shackle.position.y = 0.55 * lift + rattle;
    shackle.rotation.y = 1.25 * swing;

    // x-ray shell
    const xr = xrayAt(t);
    fXray.value = xr;
    internals.visible = xr > 0.01;

    // gears
    const gearsOut = t < 4.6 ? 0 : t < 5.4 ? easeBack(ramp(t, 4.6, 5.4)) : t < 10.4 ? 1 : t < 11.0 ? 1 - easeIn(ramp(t, 10.4, 11.0)) : 0;
    const mulIn = t < 26.8 ? 0 : t < 27.7 ? easeOut(ramp(t, 26.8, 27.7)) : t < 34.4 ? 1 : 1 - easeIn(ramp(t, 34.4, 35.0));
    let teeth = 0;
    if (t >= COUNT_T0 && t < COUNT_T1) teeth = N * easeIO(ramp(t, COUNT_T0, COUNT_T1));
    else if (t >= COUNT_T1 && t < 11) teeth = N + (t - COUNT_T1) * 2.5;
    // chapter 4: one click per key step, gears flash
    let flash = 0;
    if (t >= 26.8) {
      const ki = keyIndexAt(t);
      const clicks = Math.max(0, ki - 8);
      const since = t - KEY_STEPS[ki].t;
      teeth = clicks * 3 + (ki > 8 ? 3 * easeOut(clamp01(since / 0.15)) - 3 : 0);
      if (ki > 8 && since < 0.25) flash = 1 - since / 0.25;
      if (t >= 27.6 && t < 27.9) flash = Math.max(flash, 1 - (t - 27.6) / 0.3);
    }
    gP.spin.rotation.z = (teeth / P) * TAU;
    gQ.spin.rotation.z = -(teeth / Q) * TAU;
    gP.mat.uniforms.uFlash.value = flash * 0.6;
    gQ.mat.uniforms.uFlash.value = flash * 0.6;
    const pCh1 = new THREE.Vector3(-0.6, -0.32, lerp(0.0, 1.25, gearsOut));
    const qCh1 = new THREE.Vector3(-0.6 + RP + RQ, -0.32, lerp(0.0, 1.25, gearsOut));
    const pCh4 = new THREE.Vector3(-0.3, 0.3, 0.3);
    const qCh4 = new THREE.Vector3(-0.3 + (RP + RQ) * MUL_SCALE, 0.3, 0.3);
    const sc = lerp(1, MUL_SCALE, mulIn);
    gP.g.scale.setScalar(sc);
    gQ.g.scale.setScalar(sc);
    if (mulIn > 0) {
      const from = lock.position.clone();
      gP.g.position.lerpVectors(from.clone().add(new THREE.Vector3(-0.6, 0, 0)), pCh4, mulIn);
      gQ.g.position.lerpVectors(from.clone().add(new THREE.Vector3(0.6, 0, 0)), qCh4, mulIn);
      gP.g.visible = gQ.g.visible = true;
    } else {
      gP.g.position.copy(pCh1);
      gQ.g.position.copy(qCh1);
      gP.g.visible = gQ.g.visible = gearsOut > 0.001 || xr > 0.01;
    }
    gP.g.getWorldPosition(v);
    anchors.gearP.copy(v).add(new THREE.Vector3(-RP * 0.7, RP * 0.6, 0));
    gQ.g.getWorldPosition(v);
    anchors.gearQ.copy(v).add(new THREE.Vector3(RQ * 0.7, -RQ * 0.5, 0));
    anchors.mesh.copy(gP.g.position).add(new THREE.Vector3(RP, 0, GEAR_DEPTH / 2));
    anchors.mul.copy(gP.g.position).lerp(gQ.g.position, 0.5).add(new THREE.Vector3(0, -RP * sc - 0.03, 0));

    // envelope
    let ey = 99;
    if (t >= 11.6 && t < 13.15) {
      ey = t < 12.2 ? lerp(3.9, 1.72, easeBack(ramp(t, 11.6, 12.2))) : t < 12.9 ? 1.72 + Math.sin((t - 12.2) * 6) * 0.03 : lerp(1.72, 0.4, easeIn(ramp(t, 12.9, 13.15)));
    } else if (t >= 21.1 && t < 23.4) {
      ey = t < 21.6 ? lerp(0.4, 1.95, easeBack(ramp(t, 21.1, 21.6))) : t < 23.15 ? 1.95 + Math.sin((t - 21.6) * 5) * 0.03 : lerp(1.95, 0.4, easeIn(ramp(t, 23.15, 23.4)));
    }
    env.visible = ey < 50;
    env.position.set(0, ey, 0);
    env.rotation.y = 0.18;
    anchors.envelope.copy(env.position).add(new THREE.Vector3(-0.3, 0.1, 0));

    // keys
    const keyPose = (k: THREE.Group, tIn: number, tTurn: number, tOut: number, tGone: number, jiggle: number) => {
      if (t < tIn || t >= tGone) {
        k.visible = false;
        return;
      }
      k.visible = true;
      const zin = t < tIn + 0.6 ? lerp(3.2, 0, easeOut(ramp(t, tIn, tIn + 0.6))) : t < tOut ? 0 : lerp(0, 3.2, easeIn(ramp(t, tOut, tGone)));
      const turn = t < tTurn ? 0 : t < tTurn + 0.18 ? easeOut(ramp(t, tTurn, tTurn + 0.18)) : 1;
      k.position.copy(lock.position).add(KEYHOLE).add(new THREE.Vector3(0, 0, 0.42 + zin));
      k.rotation.set(0, 0, -turn * (Math.PI / 2) + jiggle);
    };
    const jig = t >= RATTLE_T && t < RATTLE_T + 0.6 ? Math.sin((t - RATTLE_T) * 45) * 0.12 * (1 - ramp(t, RATTLE_T, RATTLE_T + 0.6)) : 0;
    keyPose(keyD, 17.8, 18.85, 23.0, 23.35, 0);
    keyPose(keyE, 23.6, 24.15, 26.0, 26.5, jig);
    keyD.getWorldPosition(anchors.keyD);
    anchors.keyD.z += 0.3;
    keyE.getWorldPosition(anchors.keyE);
    anchors.keyE.z += 0.3;

    // counter
    const cIn = t < 26.9 ? 0 : t < 27.6 ? easeBack(ramp(t, 26.9, 27.6)) : t < 34.4 ? 1 : 1 - easeIn(ramp(t, 34.4, 34.9));
    counter.visible = cIn > 0.001;
    counter.position.set(0, lerp(-4, COUNTER_Y, cIn), 0.15);
    const ki = keyIndexAt(t);
    const bitsNow = t >= 26.8 ? KEY_STEPS[ki].bits : 12;
    const bitsPrev = ki > 0 ? KEY_STEPS[ki - 1].bits : bitsNow;
    const grow = easeOut(clamp01((t - KEY_STEPS[ki].t) / 0.45));
    const nNow = Math.min(COUNTER_MAX, triesDigits(bitsNow));
    const nPrev = Math.min(COUNTER_MAX, triesDigits(t >= 28.0 ? bitsPrev : bitsNow));
    // digits in use (they spin); the bank always holds at least BANK wheels, extra ones read 0
    const BANK = 8;
    const nDigits = lerp(nPrev, nNow, grow);
    let nShow = Math.max(BANK, nDigits);
    if (t >= 34.4) nShow = Math.max(BANK, nNow) * (1 - easeIn(ramp(t, 34.4, 34.8)));
    const nFull = Math.floor(nShow);
    wheels.forEach((w, i) => {
      const vis = i < Math.ceil(nShow);
      w.visible = vis;
      const partial = i === nFull ? nShow - nFull : 1;
      w.scale.set(1, Math.max(0.05, partial), Math.max(0.05, partial));
      // odometer: wheel i turns 10^-i as fast as wheel 0
      const rate = 3.2 / Math.pow(6, i);
      const live = i < Math.round(nDigits);
      const turns = live ? t * rate + wheelSeeds[i] / 10 : 0;
      const stepped = i === 0 ? turns : Math.floor(turns * 10) / 10 + easeOut(clamp01((turns * 10 - Math.floor(turns * 10)) * 4 - 3)) / 10;
      w.rotation.x = -stepped * TAU;
    });
    const len = Math.max(0.2, nShow * WHEEL_STEP + 0.08);
    housing.scale.x = len;
    leftCap.position.set(COUNTER_RIGHT + 0.08 - len, 0, -0.18);
    anchors.counter.set(COUNTER_RIGHT - 0.3, COUNTER_Y + 0.4, 0.3);
    anchors.lock.copy(lock.position).add(new THREE.Vector3(0, -0.1, 0.6));

    // anchors on the lock
    scene.updateMatrixWorld(true);
    screen.getWorldPosition(anchors.lcd);
    anchors.lcd.x -= 0.5;
    face.getWorldPosition(anchors.dial);
    arc.localToWorld(anchors.shackle.set(SHACKLE_X * 0.7, SHACKLE_X * 0.7, 0));
  };

  return { scene, update, anchors };
};
