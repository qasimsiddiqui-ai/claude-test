// The whole script: timings, HUD states, cards, ribbons, labels and sound cues.
// Shared by the composition (src/) and the audio generator (scripts/audio.ts).

import { C, D, DECRYPTED, DECRYPT_STEPS, E, ENCRYPT_STEPS, M, N, P, Q, RECORD_BITS, TOY_BITS, WRONG, WRONG_STEPS, digitsForBits } from "./rsa";

/** The channel handle shown in the HUD and on the end sign. Change it here. */
export const HANDLE = "@SHORTS.STUDIO";

export const FPS = 30;
export const DURATION = 42; // seconds; 21 bars at 120 BPM
export const TOTAL_FRAMES = DURATION * FPS;
export const BPM = 120;

// ---------------------------------------------------------------- HUD key size

export type KeyStep = { t: number; bits: number; flash?: boolean };

export const KEY_STEPS: KeyStep[] = [
  { t: 0, bits: 2048 },
  { t: 2.0, bits: 1024 },
  { t: 2.3, bits: 512 },
  { t: 2.6, bits: 256 },
  { t: 2.9, bits: 128 },
  { t: 3.2, bits: 64 },
  { t: 3.5, bits: 32 },
  { t: 3.8, bits: 16 },
  { t: 4.1, bits: TOY_BITS },
  { t: 28.0, bits: 16 },
  { t: 28.6, bits: 32, flash: true },
  { t: 29.2, bits: 64, flash: true },
  { t: 29.8, bits: 128, flash: true },
  { t: 30.4, bits: 256, flash: true },
  { t: 31.0, bits: 512, flash: true },
  { t: 31.6, bits: 1024, flash: true },
  { t: 32.2, bits: 2048, flash: true },
];

export const FLASH_LEN = 0.33;

export const keyIndexAt = (t: number) => {
  let i = 0;
  for (let k = 0; k < KEY_STEPS.length; k++) if (KEY_STEPS[k].t <= t) i = k;
  return i;
};

export const keyLabel = (bits: number) => (bits === TOY_BITS ? `TOY ${bits}-BIT` : `${bits}-BIT`);
export const gaugeLit = (bits: number) => Math.floor(Math.log2(bits)) + 1;
export { digitsForBits };

// ---------------------------------------------------------------- cards

export type Ribbon = { t: number; text: string; red?: boolean };
export type Card = {
  t0: number; // pop-in time (may be negative: already settled at frame 0)
  t1: number; // gone at
  num?: number;
  title: string; // "|" = new line, *word* = red
  ribbons: Ribbon[];
  big?: boolean;
};

const HOOK_TITLE = "HOW DOES|*RSA* WORK?";
const HOOK_RIBBON = `2048-BIT KEY: ${digitsForBits(2048)} DIGITS`;

export const CARDS: Card[] = [
  { t0: -1.0, t1: 2.0, title: HOOK_TITLE, ribbons: [{ t: -0.7, text: HOOK_RIBBON, red: true }] },
  { t0: 2.0, t1: 3.7, title: "TOO BIG TO SEE", ribbons: [] },
  {
    t0: 4.4,
    t1: 11.0,
    num: 1,
    title: "WHY *PRIMES*?",
    ribbons: [
      { t: 8.4, text: `${P} × ${Q} = ${N}` },
      { t: 9.7, text: `SHARE ${N}, HIDE ${P} & ${Q}` },
    ],
  },
  {
    t0: 11.2,
    t1: 17.4,
    num: 2,
    title: "WHO CAN *LOCK* IT?",
    ribbons: [
      { t: 14.9, text: `${M}^${E} MOD ${N} = ${C}` },
      { t: 16.1, text: "ANYONE CAN SNAP IT SHUT" },
    ],
  },
  {
    t0: 17.6,
    t1: 23.4,
    num: 3,
    title: "WHO CAN *OPEN* IT?",
    ribbons: [
      { t: 20.8, text: `${C}^${D} MOD ${N} = ${DECRYPTED}` },
      { t: 22.0, text: `D IS BUILT FROM ${P} & ${Q}` },
    ],
  },
  { t0: 23.4, t1: 26.6, title: "WRONG *KEY*?", ribbons: [{ t: 25.3, text: `${WRONG}, NOT ${M}: STAYS LOCKED` }] },
  {
    t0: 26.8,
    t1: 34.4,
    num: 4,
    title: "WHY IS IT *SAFE*?",
    ribbons: [{ t: 28.8, text: "EASY ONE WAY, HOPELESS BACK" }],
  },
  { t0: 34.4, t1: 36.4, title: "ALL TOGETHER", ribbons: [] },
  {
    t0: 36.4,
    t1: 39.4,
    title: `RECORD: *${RECORD_BITS} BITS*`,
    ribbons: [{ t: 36.9, text: "RSA-2048: STILL UNFACTORED", red: true }],
  },
  { t0: 41.0, t1: 42.0, title: HOOK_TITLE, ribbons: [{ t: 41.3, text: HOOK_RIBBON, red: true }] },
];

// ---------------------------------------------------------------- labels

export type Label = { t0: number; t1: number; text: string; anchor: string; side: "left" | "right"; dy?: number };

export const LABELS: Label[] = [
  { t0: 5.3, t1: 11.0, text: `P = ${P}`, anchor: "gearP", side: "left", dy: -40 },
  { t0: 5.6, t1: 11.0, text: `Q = ${Q}`, anchor: "gearQ", side: "right", dy: 60 },
  { t0: 8.1, t1: 11.0, text: `MEET AGAIN AFTER ${N}`, anchor: "mesh", side: "right", dy: 230 },

  { t0: 11.9, t1: 17.4, text: `E = ${E}`, anchor: "shackle", side: "right", dy: -40 },
  { t0: 12.4, t1: 17.4, text: `M = ${M} = '${String.fromCharCode(M)}'`, anchor: "envelope", side: "left", dy: -30 },
  { t0: 13.5, t1: 17.4, text: `WRAPS AT ${N}`, anchor: "dial", side: "left", dy: 150 },

  { t0: 18.4, t1: 23.4, text: `D = ${D}`, anchor: "keyD", side: "right", dy: 110 },
  { t0: 21.3, t1: 23.4, text: `M = ${M}`, anchor: "envelope", side: "left", dy: -30 },

  { t0: 23.9, t1: 26.6, text: `E = ${E}`, anchor: "keyE", side: "right", dy: 110 },
  { t0: 25.0, t1: 26.6, text: `${C}^${E} MOD ${N}`, anchor: "lcd", side: "left", dy: -110 },
];

// ---------------------------------------------------------------- set pieces

export const RING_WIPES = [4.3, 11.0, 17.4, 26.6, 34.4];
/** Chapter openers (① to ④): HUD flash "×2 ZOOM!", gold ×2 sprite, ring wipe, power-up sound. */
export const CHAPTER_FLASHES = [4.3, 11.0, 17.4, 26.6];

/** Text of the red HUD flash at t, or null. */
export const hudFlashAt = (t: number): string | null => {
  for (const c of CHAPTER_FLASHES) if (t >= c && t < c + FLASH_LEN) return "×2 ZOOM!";
  const s = KEY_STEPS[keyIndexAt(t)];
  if (s.flash && t - s.t < FLASH_LEN) return "×2 BITS!";
  return null;
};

/** Start times of the gold ×2 sprite. */
export const X2_TIMES = [...CHAPTER_FLASHES, ...KEY_STEPS.filter((s) => s.flash).map((s) => s.t)];
export const STAMP_T = 35.9;

// LCD step timings
export const COUNT_T0 = 6.0; // ch1 teeth count
export const COUNT_T1 = 8.0;
export const ENC_T0 = 13.1; // 65^k, one step per 0.1 s
export const DEC_T0 = 19.0; // square-and-multiply
export const WRONG_T0 = 24.3; // 2790^k, one step per 0.05 s
export const ENC_DT = 0.1;
export const DEC_DT = 0.1;
export const WRONG_DT = 0.05;

// shackle
export const SHACKLE_OPEN_1 = 11.5;
export const SHACKLE_SHUT_1 = 15.2;
export const SHACKLE_OPEN_2 = 20.8;
export const SHACKLE_SHUT_2 = 23.5;
export const RATTLE_T = 25.2;

// ---------------------------------------------------------------- sound cues

export type Cue = { t: number; kind: string; v?: number };

export const cues = (): Cue[] => {
  const out: Cue[] = [];
  KEY_STEPS.forEach((s, i) => {
    if (i === 0) return;
    const prev = KEY_STEPS[i - 1].bits;
    out.push({ t: s.t, kind: s.flash ? "powerup" : s.bits < prev ? "stepdown" : "blip", v: s.bits });
  });
  for (const c of CARDS) {
    if (c.t0 >= 0) out.push({ t: c.t0, kind: "card" });
    for (const r of c.ribbons) if (r.t >= 0) out.push({ t: r.t, kind: "ribbon" });
  }
  for (const l of LABELS) out.push({ t: l.t0, kind: "label" });
  for (const w of RING_WIPES) out.push({ t: w - 0.1, kind: "whoosh" });
  out.push({ t: STAMP_T, kind: "slam" });
  for (const c of CHAPTER_FLASHES) out.push({ t: c, kind: "powerup" });
  out.push({ t: COUNT_T0, kind: "whirr", v: COUNT_T1 - COUNT_T0 });
  out.push({ t: COUNT_T1, kind: "ding" });
  ENCRYPT_STEPS.forEach((_, k) => out.push({ t: ENC_T0 + k * ENC_DT, kind: "tick", v: k }));
  DECRYPT_STEPS.forEach((_, k) => out.push({ t: DEC_T0 + k * DEC_DT, kind: "tick", v: k }));
  WRONG_STEPS.forEach((_, k) => out.push({ t: WRONG_T0 + k * WRONG_DT, kind: "tick", v: k }));
  out.push({ t: ENC_T0 + ENCRYPT_STEPS.length * ENC_DT, kind: "ding" });
  out.push({ t: DEC_T0 + DECRYPT_STEPS.length * DEC_DT, kind: "ding" });
  out.push({ t: WRONG_T0 + WRONG_STEPS.length * WRONG_DT, kind: "buzz" });
  out.push({ t: SHACKLE_SHUT_1, kind: "clunk" });
  out.push({ t: SHACKLE_SHUT_2, kind: "clunk" });
  out.push({ t: SHACKLE_OPEN_1, kind: "unclunk" });
  out.push({ t: SHACKLE_OPEN_2, kind: "unclunk" });
  out.push({ t: RATTLE_T, kind: "rattle" });
  out.push({ t: 18.0, kind: "keyin" });
  out.push({ t: 18.85, kind: "ratchet" });
  out.push({ t: 23.7, kind: "keyin" });
  out.push({ t: 24.15, kind: "ratchet" });
  out.push({ t: 12.9, kind: "drop" });
  out.push({ t: 4.7, kind: "slide" });
  out.push({ t: 27.0, kind: "slide" });
  out.push({ t: 34.6, kind: "slide" });
  return out.sort((a, b) => a.t - b.t);
};
