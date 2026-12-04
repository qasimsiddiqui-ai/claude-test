// The style's example: a short version of the RSA video, in 9:16. Its object
// is the padlock (./padlock.ts), stored in the renderer's fixtures as
// "pixel-padlock". Every number on screen is computed here.

import type { PixelMachineSpec } from "./schema";

const P = 61;
const Q = 53;
const N = P * Q;
const E = 17;
const D = 2753;
const M = 65;
const modpow = (b: bigint, e: bigint, m: bigint) => {
  let r = 1n;
  b %= m;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return r;
};
const C = Number(modpow(BigInt(M), BigInt(E), BigInt(N)));
/** 65^k mod n for k = 1..17: the LCD while locking. */
const LOCK_STEPS = Array.from({ length: E }, (_, i) => String(modpow(BigInt(M), BigInt(i + 1), BigInt(N))));
/** Square-and-multiply of C^D mod n: every intermediate value, ending on 65. */
const OPEN_STEPS = (() => {
  const out: string[] = [];
  let r = 1n;
  for (const bit of D.toString(2)) {
    r = (r * r) % BigInt(N);
    out.push(String(r));
    if (bit === "1") {
      r = (r * BigInt(C)) % BigInt(N);
      out.push(String(r));
    }
  }
  return out.filter((v, i) => !(i === 0 && v === "1"));
})();
const SCROLL = "75418972630415928837".repeat(2);
const scroll = Array.from({ length: 16 }, (_, i) => SCROLL.slice(i, i + 5));

export const pixelMachineExample: PixelMachineSpec = {
  specVersion: 1,
  format: { id: "pixel-machine", version: 1 },
  meta: {
    title: "How does RSA work?",
    fps: 30,
    width: 1080,
    height: 1920,
    timing: { wordsPerSecond: 2.2, minLineSeconds: 1.7, linePauseSeconds: 0.2, endHoldSeconds: 1.0 },
    object: "asset:pixel-padlock",
    handle: "@SHORTS.STUDIO",
    hud: { tag: "2048-BIT", plate: "N DIGITS", counter: 617, gauge: 12, icon: "key", flash: "×2 ZOOM!" },
  },
  scenes: [
    {
      id: "hook",
      type: "hook",
      title: "HOW DOES\n*RSA* WORK?",
      opening: { yaw: -22, pitch: 12, zoom: 1.1, shift: [-0.2, 0.04] },
      camera: { move: "push", to: { zoom: 1.22 } },
      motions: [{ type: "screen", part: "lcd-screen", values: scroll, every: 0.12 }],
      holdSeconds: 0.3,
      lines: [{ id: "hook-1", text: "2048-BIT KEY: *617* DIGITS" }],
    },
    {
      id: "dive",
      type: "machine",
      title: "TOO BIG TO SEE",
      camera: { move: "dive", to: { target: "lcd-screen", zoom: 2.4, shift: [0, -0.1] }, seconds: 2.2 },
      workshop: { to: false, at: "start+0.8" },
      xray: { to: true, at: "start+1.4" },
      hud: {
        steps: [
          { tag: "1024-BIT", counter: 309, gauge: 11 },
          { tag: "512-BIT", counter: 155, gauge: 10 },
          { tag: "256-BIT", counter: 78, gauge: 9 },
          { tag: "128-BIT", counter: 39, gauge: 8 },
          { tag: "64-BIT", counter: 20, gauge: 7 },
          { tag: "32-BIT", counter: 10, gauge: 6 },
          { tag: "16-BIT", counter: 5, gauge: 5 },
          { tag: "TOY 12-BIT", counter: 4, gauge: 4 },
        ],
        every: 0.25,
      },
      lines: [{ id: "dive-1", text: "SHRINK IT TO *12* BITS" }],
    },
    {
      id: "primes",
      type: "chapter",
      number: 1,
      question: "WHY *PRIMES*?",
      camera: { move: "orbit", from: { target: "object", zoom: 1.12, shift: [0, 0.14] }, degrees: 28, to: { pitch: 6 } },
      explode: { to: 1, parts: ["gear-p", "gear-q"], at: "start+0.3" },
      labels: [
        { text: `P = ${P}`, part: "gear-p", side: "left" },
        { text: `Q = ${Q}`, part: "gear-q", side: "right", dy: 60 },
      ],
      motions: [
        { type: "spin", part: "gear-p", rate: 30, unit: "teeth", at: "start+1.0" },
        { type: "spin", part: "gear-q", rate: -30, unit: "teeth", at: "start+1.0" },
        { type: "count", part: "lcd-screen", from: 0, to: N, at: "start+1.0", seconds: 2 },
      ],
      lines: [
        { id: "primes-1", text: `${P} × ${Q} = *${N}*` },
        { id: "primes-2", text: `SHARE ${N}, HIDE ${P} & ${Q}` },
      ],
    },
    {
      id: "lock",
      type: "chapter",
      number: 2,
      question: "WHO CAN *LOCK* IT?",
      camera: { move: "pull", from: { target: "object", yaw: -30, pitch: 14, zoom: 1.35, shift: [0, 0] }, to: { zoom: 1.05, yaw: -14 } },
      explode: 0,
      xray: false,
      show: ["envelope"],
      labels: [
        { text: `E = ${E}`, part: "shackle", side: "right", at: "start+0.8" },
        { text: `M = ${M}`, part: "envelope", side: "left", at: "start+1.2" },
      ],
      motions: [
        { type: "move", part: "shackle-pivot", offset: [0, 0.55, 0], rotate: [0, 72, 0], at: "start+0.3", seconds: 0.4, easing: "back", back: "end-0.5", sound: "unclunk" },
        { type: "move", part: "envelope", offset: [0, -1.4, 0], at: "line1", seconds: 0.35, easing: "in", sound: "drop" },
        { type: "screen", part: "lcd-screen", values: LOCK_STEPS, at: "line1+0.4", every: 0.08 },
      ],
      lines: [
        { id: "lock-1", text: `${M}^${E} MOD ${N} = *${C}*` },
        { id: "lock-2", text: "ANYONE CAN SNAP IT SHUT" },
      ],
    },
    {
      id: "open",
      type: "chapter",
      number: 3,
      question: "WHO CAN *OPEN* IT?",
      camera: { move: "orbit", from: { target: "keyhole", yaw: 10, pitch: 10, zoom: 1.3, shift: [-0.1, 0.12] }, degrees: 22 },
      show: ["key-d"],
      labels: [{ text: `D = ${D}`, part: "key-d", side: "right", dy: 90 }],
      motions: [
        { type: "move", part: "key-d", offset: [0, 0, -3.2], at: "start+0.2", seconds: 0.6, easing: "out", sound: "keyin" },
        { type: "move", part: "key-d", rotate: [0, 0, -90], at: "line1", seconds: 0.2, easing: "out", sound: "ratchet" },
        { type: "screen", part: "lcd-screen", values: OPEN_STEPS, at: "line1+0.3", every: 0.08 },
        { type: "move", part: "shackle-pivot", offset: [0, 0.55, 0], rotate: [0, 72, 0], at: "line2", seconds: 0.35, easing: "back", sound: "unclunk" },
      ],
      lines: [
        { id: "open-1", text: `${C}^${D} MOD ${N} = *${M}*` },
        { id: "open-2", text: `D IS BUILT FROM ${P} & ${Q}` },
      ],
    },
    {
      id: "record",
      type: "stat",
      title: "RECORD: *829 BITS*",
      camera: { move: "pull", from: { target: "object", yaw: -10, pitch: 10, zoom: 1.3, shift: [0, -0.05] }, to: { yaw: -22, zoom: 0.95, shift: [-0.1, 0] } },
      workshop: { to: true, at: "start+0.4" },
      stamp: ["REAL", "KEY"],
      hud: {
        steps: [
          { tag: "16-BIT", counter: 5, gauge: 5 },
          { tag: "64-BIT", counter: 20, gauge: 7, flash: "×2 BITS!" },
          { tag: "256-BIT", counter: 78, gauge: 9, flash: "×2 BITS!" },
          { tag: "1024-BIT", counter: 309, gauge: 11, flash: "×2 BITS!" },
          { tag: "2048-BIT", counter: 617, gauge: 12, flash: "×2 BITS!" },
        ],
        every: 0.4,
      },
      lines: [{ id: "record-1", text: "RSA-2048: STILL UNFACTORED" }],
    },
    {
      id: "follow",
      type: "follow",
      holdSeconds: 2.37,
      lines: [{ id: "follow-1", text: "HOW WOULD YOU CRACK IT?" }],
    },
  ],
};
