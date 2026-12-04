// The style's example: the RSA video (videos/rsa-engineered) as the studio
// makes it, in any size: the script of the Pixel Machine pilots (#15-#17 on
// the development studio, videos/pilots/pixel-machine/). Its object is the
// padlock (./padlock.ts), stored in the renderer's fixtures as
// "pixel-padlock". Every number on screen is computed here (BigInt) and
// checked; camera zooms and shifts are tuned per size.

import { buildTimeline, type Size } from "@studio/video-spec";
import type { PixelMachineSpec } from "./schema";

const DIMS: Record<Size, [number, number]> = { "9:16": [1080, 1920], "16:9": [1920, 1080], "1:1": [1080, 1080] };

/** The RSA video in one size, with its object at `object`. */
export function rsaExample(size: Size, object = "asset:pixel-padlock"): PixelMachineSpec {
  const P = 61n, Q = 53n, N = P * Q, E = 17n, D = 2753n, M = 65n;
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
  const C = modpow(M, E, N);
  const WRONG = modpow(C, E, N);
  if (N !== 3233n || C !== 2790n || modpow(C, D, N) !== M || WRONG !== 1452n || (E * D) % ((P - 1n) * (Q - 1n)) !== 1n) throw new Error("RSA numbers");
  const steps = (base: bigint, upTo: bigint) => Array.from({ length: Number(upTo) }, (_, i) => String(modpow(base, BigInt(i + 1), N)));
  const LOCK_STEPS = steps(M, E); // 65^k mod n, k = 1..17, ends on 2790
  const WRONG_STEPS = steps(C, E); // 2790^k mod n, ends on 1452
  const OPEN_STEPS = (() => {
    const out: string[] = [];
    let r = 1n;
    for (const bit of D.toString(2)) {
      r = (r * r) % N;
      out.push(String(r));
      if (bit === "1") {
        r = (r * C) % N;
        out.push(String(r));
      }
    }
    return out.filter((v, i) => !(i === 0 && v === "1"));
  })();
  if (OPEN_STEPS[OPEN_STEPS.length - 1] !== "65") throw new Error("open steps");
  const SCROLL = "75418972630415928837".repeat(2);
  const scroll = Array.from({ length: 16 }, (_, i) => SCROLL.slice(i, i + 5));

  /** Digits of the largest n of a size, and of 2^(bits/2), the trial-division tries. */
  const nDigits = (bits: number) => (2n ** BigInt(bits) - 1n).toString().length;
  const triesDigits = (bits: number) => (2n ** BigInt(bits / 2)).toString().length;
  const gauge = (bits: number) => Math.floor(Math.log2(bits)) + 1;
  const UP = [16, 32, 64, 128, 256, 512, 1024, 2048];
  const DOWN = [1024, 512, 256, 128, 64, 32, 16];

  // Per-size framing: the same shot list, with zooms and shifts tuned to the frame.
  const F = {
    "9:16": { open: { yaw: -22, pitch: 12, zoom: 0.86, shift: [-0.12, 0] }, wide: 0.9, close: 1.0, ch1Zoom: 1.1, ch1Shift: [0, -0.05], safeZoom: 1.15, safeShift: [0, 0], safeX: 0.1, safeY: -1.17, gearsSide: null, mulDy: 170, pan: -0.9 },
    "16:9": { open: { yaw: -24, pitch: 12, zoom: 0.9, shift: [-0.05, 0] }, wide: 0.9, close: 1.0, ch1Zoom: 0.97, ch1Shift: [0, 0.07], safeZoom: 1.45, safeShift: [-0.31, 0], safeX: 1.0, safeY: -1.8, gearsSide: [2.65, -1.58, 0], mulDy: 150, pan: 0.4 },
    "1:1": { open: { yaw: -22, pitch: 12, zoom: 0.86, shift: [-0.1, 0] }, wide: 0.88, close: 0.95, ch1Zoom: 0.99, ch1Shift: [0, 0.06], safeZoom: 1.05, safeShift: [0, 0], safeX: 0.1, safeY: -1.3, gearsSide: null, mulDy: 93, pan: -1.2 },
  }[size] as { open: { yaw: number; pitch: number; zoom: number; shift: [number, number] }; wide: number; close: number; ch1Zoom: number; ch1Shift: [number, number]; safeZoom: number; safeShift: [number, number]; safeX: number; safeY: number; gearsSide: [number, number, number] | null; mulDy: number; pan: number };
  /** How far the counter rises from below the lock into place under the gears. */
  const RISE = 5.7;

  const spec: PixelMachineSpec = {
    specVersion: 1,
    format: { id: "pixel-machine", version: 1 },
    meta: {
      title: "How does RSA encryption work?",
      fps: 30,
      width: DIMS[size][0],
      height: DIMS[size][1],
      timing: { wordsPerSecond: 2.2, minLineSeconds: 1.7, linePauseSeconds: 0.2, endHoldSeconds: 1.0 },
      object,
      handle: "@SHORTS.STUDIO",
      hud: { tag: "2048-BIT", plate: "N DIGITS", counter: nDigits(2048), gauge: gauge(2048), icon: "key", flash: "×2 ZOOM!" },
    },
    scenes: [
      {
        id: "hook",
        type: "hook",
        title: "HOW DOES\n*RSA* WORK?",
        opening: F.open,
        camera: { move: "push", to: { zoom: F.open.zoom * 1.1 } },
        motions: [
          { type: "screen", part: "lcd-screen", values: scroll, every: 0.12 },
          { type: "glint", part: "shackle", at: "start+0.9" },
        ],
        holdSeconds: 0,
        lines: [{ id: "hook-1", text: `2048-BIT KEY: *${nDigits(2048)}* DIGITS` }],
      },
      {
        id: "dive",
        type: "machine",
        title: "TOO BIG TO SEE",
        camera: { move: "dive", to: { target: "lcd-screen", zoom: 2.3, shift: [0, -0.05] }, seconds: 2.0 },
        workshop: { to: false, at: "start+1.0", seconds: 0.6 },
        xray: { to: true, at: "start+1.2" },
        hud: {
          steps: [...DOWN.map((b) => ({ tag: `${b}-BIT`, counter: nDigits(b), gauge: gauge(b) })), { tag: "TOY 12-BIT", counter: 4, gauge: 4 }],
          every: 0.27,
        },
        holdSeconds: 0.1,
        lines: [{ id: "dive-1", text: "SHRINK TO *12* BITS" }],
      },
      {
        id: "primes",
        type: "chapter",
        number: 1,
        question: "WHY *PRIMES*?",
        camera: { move: "orbit", from: { target: "object", yaw: -16, pitch: 10, zoom: F.ch1Zoom, shift: F.ch1Shift }, degrees: 24, to: { pitch: 6 } },
        explode: { to: 1, parts: ["gears"], at: "start+0.3" },
        xray: { to: false, at: "end-0.6" },
        labels: [
          { text: `P = ${P}`, part: "gear-p", side: "left", at: "start+0.9" },
          { text: `Q = ${Q}`, part: "gear-q", side: "right", at: "start+1.2", dy: 60 },
          { text: `MEET AGAIN AFTER ${N}`, part: "gear-mesh", side: "left", at: "start+3.3", dy: 200 },
        ],
        motions: [
          { type: "spin", part: "gear-p", travel: Number(N), unit: "teeth", at: "start+1.2", until: "start+3.2" },
          { type: "spin", part: "gear-q", travel: -Number(N), unit: "teeth", at: "start+1.2", until: "start+3.2" },
          { type: "count", part: "lcd-screen", from: 0, to: Number(N), at: "start+1.2", seconds: 2.0 },
          { type: "glint", part: "gear-mesh", at: "start+3.2" },
        ],
        ribbonAt: ["start+3.4", "start+5.0"],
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
        camera: { move: "pull", from: { target: "object", yaw: -28, pitch: 14, zoom: F.close * 1.15, shift: [0, -0.04] }, to: { zoom: F.wide, yaw: -14, shift: [0, 0] } },
        explode: 0,
        show: ["envelope"],
        labels: [
          { text: `M = ${M} = 'A'`, part: "envelope", side: "left", at: "start+0.8" },
          { text: `E = ${E}`, part: "shackle", side: "right", at: "start+1.2" },
          { text: `WRAPS AT ${N}`, part: "dial", side: "left", at: "start+2.0", dy: 120 },
        ],
        motions: [
          { type: "move", part: "shackle-pivot", offset: [0, 0.55, 0], rotate: [0, 72, 0], at: "start+0.4", seconds: 0.4, easing: "back", back: "start+4.1", sound: "unclunk" },
          { type: "move", part: "envelope", offset: [0, -1.4, 0], at: "start+1.7", seconds: 0.3, easing: "in", sound: "drop" },
          { type: "screen", part: "lcd-screen", values: LOCK_STEPS, at: "start+2.0", every: 0.08 },
          { type: "spin", part: "dial", rate: -1.4, at: "start+2.0", until: "start+3.36" },
          { type: "glint", part: "lcd-screen", at: "start+3.36" },
          { type: "glint", part: "shackle", at: "start+4.25", sound: "clunk" },
        ],
        ribbonAt: ["start+3.4", "start+4.7"],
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
        camera: { move: "orbit", from: { target: "keyhole", yaw: 6, pitch: 10, zoom: F.close * 1.1, shift: [-0.05, -0.2] }, degrees: 20 },
        show: ["key-d", "envelope"],
        labels: [
          { text: `D = ${D}`, part: "key-d", side: "right", at: "start+0.9", dy: 90 },
          { text: `M = ${M}`, part: "envelope", side: "left", at: "start+3.7" },
        ],
        motions: [
          { type: "screen", part: "lcd-screen", values: [String(C)], at: "start" },
          { type: "move", part: "envelope", offset: [0, -1.4, 0], at: "start", seconds: 0.05 },
          { type: "move", part: "key-d", offset: [0, 0, -3.2], at: "start+0.3", seconds: 0.6, easing: "out", sound: "keyin" },
          { type: "move", part: "key-d", rotate: [0, 0, -90], at: "start+1.2", seconds: 0.2, easing: "out", sound: "ratchet" },
          { type: "screen", part: "lcd-screen", values: OPEN_STEPS, at: "start+1.4", every: 0.1 },
          { type: "glint", part: "lcd-screen", at: "start+3.0" },
          { type: "move", part: "shackle-pivot", offset: [0, 0.55, 0], rotate: [0, 72, 0], at: "start+3.2", seconds: 0.35, easing: "back", sound: "unclunk" },
          { type: "move", part: "envelope", offset: [0, 1.1, 0], at: "start+3.4", seconds: 0.4, easing: "out", sound: "slide" },
        ],
        ribbonAt: ["start+3.1", "start+4.6"],
        lines: [
          { id: "open-1", text: `${C}^${D} MOD ${N} = *${M}*` },
          { id: "open-2", text: `D IS BUILT FROM ${P} & ${Q}` },
        ],
      },
      {
        id: "wrong",
        type: "machine",
        title: "WRONG KEY?",
        camera: { move: "push", from: { target: "object", yaw: -4, pitch: 8, zoom: F.wide * 1.05, shift: [0, -0.03] }, to: { zoom: F.wide * 1.2 } },
        show: ["key-e"],
        labels: [{ text: `E = ${E}`, part: "key-e", side: "right", at: "start+0.6", dy: 90 }],
        motions: [
          { type: "screen", part: "lcd-screen", values: [String(C)], at: "start" },
          { type: "move", part: "key-e", offset: [0, 0, -3.2], at: "start+0.2", seconds: 0.5, easing: "out", sound: "keyin" },
          { type: "move", part: "key-e", rotate: [0, 0, -90], at: "start+0.7", seconds: 0.2, easing: "out", sound: "ratchet" },
          { type: "screen", part: "lcd-screen", values: WRONG_STEPS, at: "start+0.85", every: 0.06, blink: true },
          { type: "shake", part: "shackle-pivot", at: "start+1.9", seconds: 0.6, amount: 0.08 },
          { type: "shake", part: "key-e", at: "start+1.9", seconds: 0.6, amount: 0.04 },
        ],
        ribbonAt: "start+1.9",
        lines: [{ id: "wrong-1", text: `${WRONG}, NOT ${M}: STAYS *LOCKED*` }],
      },
      {
        id: "safe",
        type: "chapter",
        number: 4,
        question: "WHY IS IT *SAFE*?",
        camera: [
          { move: "hold", from: { target: [F.safeX, F.safeY, 1.25], yaw: -8, pitch: 6, zoom: F.safeZoom, shift: F.safeShift }, seconds: 1.6 },
          { move: "truck", to: { target: [F.pan, F.safeY - 0.1, 1.25], yaw: -14, zoom: F.safeZoom * 0.95 }, at: "start+1.6", seconds: 5.0 },
        ],
        explode: { to: 1, parts: ["gears"], at: "start+0.1", seconds: 0.5 },
        show: ["gears", "factor-counter"],
        plaques: [
          { part: "gear-mesh", head: "MULTIPLY", steps: [{ value: "1 STEP", sub: `${P} × ${Q} = ${N}` }], at: "start+1.0", dy: F.mulDy },
          {
            part: "factor-counter",
            head: "FACTOR",
            at: "start+0.8",
            every: 0.55,
            dy: 20,
            steps: [12, ...UP].map((b, i, all) => ({ value: `2^${b / 2} TRIES`, sub: i === all.length - 1 ? "≈10^308, BRUTE FORCE" : "BRUTE FORCE" })),
          },
        ],
        motions: [
          { type: "fade", part: "lock", to: 0, at: "start+0.1", seconds: 0.7 },
          // 16:9 is wide: the gears sit beside the counter's right end instead of above it.
          { type: "move", part: "gears", scale: 0.7, ...(F.gearsSide ? { offset: F.gearsSide } : {}), at: "start+0.1", seconds: 0.5 },
          { type: "move", part: "factor-counter", offset: [0, RISE, 0], at: "start+0.2", seconds: 0.6, easing: "back", sound: "slide" },
          { type: "digits", part: "factor-counter", values: [12, ...UP].map(triesDigits), at: "start+0.8", every: 0.55 },
          { type: "spin", part: "gear-p", rate: 6, unit: "teeth", at: "start+1.0", until: "start+1.6" },
          { type: "spin", part: "gear-q", rate: -6, unit: "teeth", at: "start+1.0", until: "start+1.6" },
        ],
        hud: {
          at: "start+1.35",
          every: 0.55,
          steps: UP.map((b, i) => ({ tag: `${b}-BIT`, counter: nDigits(b), gauge: gauge(b), ...(i > 0 ? { flash: "×2 BITS!" } : {}) })),
        },
        flash: "×2 ZOOM!",
        ribbonAt: "start+2.0",
        lines: [{ id: "safe-1", text: "EASY ONE WAY, *HOPELESS* BACK" }],
      },
      {
        id: "together",
        type: "machine",
        title: "ALL TOGETHER",
        camera: { move: "pull", from: { target: "object", yaw: -12, pitch: 10, zoom: F.wide * 1.1, shift: [0, 0] }, to: { yaw: -20, zoom: F.wide * 0.95 } },
        explode: { to: 0, at: "start+0.1", seconds: 0.5 },
        workshop: { to: true, at: "start+0.3", seconds: 1.0 },
        show: ["gears", "factor-counter"],
        motions: [
          { type: "fade", part: "lock", from: 0, to: 1, at: "start", seconds: 0.5 },
          { type: "screen", part: "lcd-screen", values: scroll, every: 0.12, at: "start+0.4" },
          { type: "move", part: "factor-counter", offset: [0, RISE, 0], at: "start", seconds: 0.05, back: "start+0.1" },
          { type: "move", part: "gears", scale: 0.7, ...(F.gearsSide ? { offset: F.gearsSide } : {}), at: "start", seconds: 0.05, back: "start+0.1" },
        ],
        holdSeconds: 0.15,
        lines: [{ id: "together-1", text: "ONE LOCK, *TWO* KEYS" }],
      },
      {
        id: "record",
        type: "stat",
        title: "RECORD: *829 BITS*",
        stamp: ["REAL", "KEY"],
        stampAt: "start+0.3",
        camera: { move: "truck", to: { target: "sign", zoom: 1.4, yaw: -8, pitch: 6 }, at: "start+0.8", seconds: 2.4 },
        motions: [{ type: "screen", part: "lcd-screen", values: scroll, every: 0.12 }],
        lines: [{ id: "record-1", text: "RSA-2048: STILL UNFACTORED" }],
        holdSeconds: 0.6,
      },
      {
        id: "follow",
        type: "follow",
        camera: { move: "hold" },
        holdSeconds: 0.6,
        lines: [{ id: "follow-1", text: "HOW WOULD YOU CRACK IT?" }],
      },
    ],
  };

  // Scene lengths: the original's pacing, set with holdSeconds over each scene's
  // reading-pace length; the follow scene takes the rest of 42 s (21 bars).
  const TARGET: Record<string, number> = { hook: 2.0, dive: 2.3, primes: 7.2, lock: 6.6, open: 6.4, wrong: 3.4, safe: 6.6, together: 2.3, record: 2.4 };
  const TOTAL = 42;
  type Sc = { id: string; holdSeconds?: number };
  const scenes = spec.scenes as Sc[];
  for (const sc of scenes) sc.holdSeconds = 0;
  const natural = buildTimeline(spec).scenes.map((t) => (t.endFrame - t.startFrame) / 30);
  let sum = 0;
  scenes.forEach((sc, i) => {
    const target = TARGET[sc.id];
    const len = target === undefined ? Math.max(natural[i]!, TOTAL - sum) : Math.max(natural[i]!, target);
    sc.holdSeconds = Math.round((len - natural[i]!) * 100) / 100;
    sum += natural[i]! + sc.holdSeconds;
  });
  if (Math.abs(sum - TOTAL) > 0.04) throw new Error(`The RSA example adds up to ${sum.toFixed(2)} s, not ${TOTAL}`);
    return spec;
}

export const pixelMachineExample: PixelMachineSpec = rsaExample("9:16");
