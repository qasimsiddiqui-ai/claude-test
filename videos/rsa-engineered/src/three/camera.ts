// One continuous, periodic camera path: cubic Hermite through keyframes with
// Catmull-Rom tangents scaled by real segment durations (C1 in time). The
// first and last keys are the same pose, and tangents wrap, so the loop is seamless.

import { DURATION } from "../timeline";

type V3 = [number, number, number];
export type CamKey = { t: number; pos: V3; tgt: V3; fov: number };

const HERO: Omit<CamKey, "t"> = { pos: [-2.8, 2.6, 12.6], tgt: [0.95, 0.35, 0], fov: 38 };

export const CAM_KEYS: CamKey[] = [
  { t: 0, ...HERO },
  { t: 1.2, pos: [-2.2, 2.2, 10.4], tgt: [0.7, 0.2, 0], fov: 38 },
  { t: 2.4, pos: [-1.1, 1.2, 5.6], tgt: [0.0, 0.1, 0.5], fov: 38 },
  { t: 3.6, pos: [-0.7, 0.6, 4.8], tgt: [-0.2, 0.1, 0.5], fov: 40 },
  { t: 5.2, pos: [0.6, 0.8, 7.6], tgt: [0.05, 0.3, 0.9], fov: 40 },
  { t: 8.0, pos: [1.5, 1.4, 8.0], tgt: [0.05, 0.3, 1.0], fov: 40 },
  { t: 10.4, pos: [-0.6, 1.0, 7.8], tgt: [0.0, 0.15, 0.9], fov: 40 },
  { t: 12.0, pos: [-3.0, 2.6, 9.4], tgt: [0.0, 1.0, 0], fov: 40 },
  { t: 14.6, pos: [-2.0, 2.2, 9.6], tgt: [0.0, 0.95, 0], fov: 40 },
  { t: 17.0, pos: [0.0, 1.9, 9.6], tgt: [0.1, 0.9, 0], fov: 40 },
  { t: 19.0, pos: [2.6, 1.5, 8.6], tgt: [0.3, 0.8, 0], fov: 40 },
  { t: 22.0, pos: [3.0, 2.0, 9.0], tgt: [0.2, 1.0, 0], fov: 40 },
  { t: 24.6, pos: [2.0, 1.2, 8.0], tgt: [0.35, 0.7, 0.2], fov: 40 },
  { t: 27.6, pos: [0.9, 0.5, 7.0], tgt: [0.15, -0.35, 0], fov: 40 },
  { t: 30.4, pos: [0.3, 0.3, 6.8], tgt: [0.12, -0.4, 0], fov: 40 },
  { t: 33.4, pos: [-0.5, 0.4, 7.0], tgt: [0.1, -0.35, 0], fov: 40 },
  { t: 35.2, pos: [-1.4, 1.9, 8.6], tgt: [0.5, 0.3, 0], fov: 38 },
  { t: 37.0, pos: [-1.0, 0.8, 9.6], tgt: [1.6, -1.3, 0], fov: 38 },
  { t: 38.9, pos: [1.6, -2.4, 8.6], tgt: [3.2, -3.7, 0], fov: 38 },
  { t: 40.6, pos: [-1.6, 1.2, 9.6], tgt: [1.1, -0.4, 0], fov: 38 },
  { t: DURATION, ...HERO },
];

const hermite = (p0: number, p1: number, m0: number, m1: number, s: number, h: number) => {
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * h * m1;
};

const K = CAM_KEYS;
const n = K.length - 1; // last == first

const at = (i: number) => {
  // periodic index over keys 0..n-1, with time offsets
  const wrap = Math.floor(i / n);
  const k = K[((i % n) + n) % n];
  return { ...k, t: k.t + wrap * DURATION };
};

const vec = (k: CamKey) => [...k.pos, ...k.tgt, k.fov];

const tangent = (i: number) => {
  const a = at(i - 1);
  const b = at(i + 1);
  const va = vec(a);
  const vb = vec(b);
  return va.map((x, j) => (vb[j] - x) / (b.t - a.t));
};

export const cameraAt = (tRaw: number) => {
  const t = ((tRaw % DURATION) + DURATION) % DURATION;
  let i = 0;
  while (i < n - 1 && K[i + 1].t <= t) i++;
  const a = at(i);
  const b = at(i + 1);
  const h = b.t - a.t;
  const s = (t - a.t) / h;
  const m0 = tangent(i);
  const m1 = tangent(i + 1);
  const va = vec(a);
  const vb = vec(b);
  const out = va.map((x, j) => hermite(x, vb[j], m0[j], m1[j], s, h));
  return { pos: out.slice(0, 3) as V3, tgt: out.slice(3, 6) as V3, fov: out[6] };
};
