// The RSA padlock from videos/rsa-engineered, rebuilt as one parts-kit object:
// the proof that the kit can draw it, and the example asset of the style.
// Its JSON is also packages/renderer-remotion/fixtures/pixel-padlock.json (the
// example spec's asset); a test keeps the two equal.

import type { PartsObject } from "./parts";

const M = 0.022; // gear module
const RP = (M * 61) / 2;
const RQ = (M * 53) / 2;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

export const PADLOCK: PartsObject = {
  kit: "pixel-machine",
  name: "RSA padlock",
  parts: [
    // The lock itself: one group, so a scene can move it or dither it out while the gears and the counter take the stage
    { id: "lock", name: "The lock", kind: "group" },

    // Shell
    { id: "body", parent: "lock", name: "Yellow housing", kind: "box", role: "body", size: [2.4, 2.1, 1.0], radius: 0.24, shell: true },
    { id: "bumper", parent: "lock", name: "Gunmetal bumper", kind: "box", role: "trim", size: [2.52, 0.42, 1.12], radius: 0.12, position: [0, -0.93, 0], shell: true },
    { id: "brand", name: "Stamped RSA", kind: "label", role: "body", text: "RSA", height: 0.26, parent: "bumper", position: [0, 0, 0.565] },
    { id: "cap", parent: "lock", name: "Top cap", kind: "box", role: "trim", size: [2.2, 0.2, 0.9], radius: 0.08, position: [0, 1.07, 0], shell: true },
    { id: "slot", parent: "lock", name: "Message slot", kind: "box", role: "dark", size: [0.86, 0.04, 0.12], position: [0, 1.165, 0] },
    { id: "collar-left", parent: "lock", kind: "cylinder", role: "metal", radius: 0.21, height: 0.12, position: [-0.7, 1.21, 0], segments: 16 },
    { id: "collar-right", parent: "lock", kind: "cylinder", role: "metal", radius: 0.21, height: 0.12, position: [0.7, 1.21, 0], segments: 16 },
    { id: "accent-left", parent: "lock", kind: "box", role: "accent", size: [0.1, 0.9, 0.5], radius: 0.04, position: [-1.22, 0.05, 0], shell: true },
    { id: "accent-right", parent: "lock", kind: "box", role: "accent", size: [0.1, 0.9, 0.5], radius: 0.04, position: [1.22, 0.05, 0], shell: true },

    // Inside (seen through the x-ray shell)
    { id: "bolt-left", parent: "lock", name: "Latch bolt", kind: "box", role: "metal", size: [0.42, 0.16, 0.2], radius: 0.04, position: [-0.42, 0.82, 0], internal: true },
    { id: "bolt-right", parent: "lock", name: "Latch bolt", kind: "box", role: "metal", size: [0.42, 0.16, 0.2], radius: 0.04, position: [0.42, 0.82, 0], internal: true },
    { id: "latch-spring", parent: "lock", name: "Latch spring", kind: "spring", role: "spring", radius: 0.09, wire: 0.025, coils: 6, length: 0.44, position: [0, 0.82, 0], internal: true },
    { id: "back-plate", parent: "lock", kind: "box", role: "copper", size: [2.0, 0.08, 0.6], radius: 0.03, position: [0, 0.55, -0.1], internal: true },
    { id: "axle-p", parent: "lock", kind: "shaft", role: "metal", radius: 0.05, length: 0.9, axis: "z", position: [-0.6, -0.32, 0], internal: true },
    { id: "axle-q", parent: "lock", kind: "shaft", role: "metal", radius: 0.05, length: 0.9, axis: "z", position: [r3(-0.6 + RP + RQ), -0.32, 0], internal: true },

    // The two prime gears: 61 and 53 teeth, meshing, in one group that slides out of the lock
    { id: "gears", name: "Prime gears", kind: "group", internal: true, anchor: [r3(-0.6 + RP), -0.32, 0] },
    { id: "gear-p", parent: "gears", name: "Prime gear P = 61", kind: "gear", role: "accent", teeth: 61, module: M, thickness: 0.14, hole: 0.07, position: [-0.6, -0.32, 0], anchor: [r3(-RP * 0.7), r3(RP * 0.6), 0] },
    { id: "hub-p", kind: "cylinder", role: "metal", radius: 0.16, height: 0.22, axis: "z", parent: "gear-p" },
    { id: "number-p", kind: "label", role: "cream", font: "pixel", outline: true, text: "61", height: 0.2, parent: "gear-p", position: [0, r3(-RP * 0.55), 0.08] },
    { id: "mark-p", name: "Marked tooth", kind: "box", role: "gold", size: [0.053, 0.048, 0.17], parent: "gear-p", position: [r3(RP + M * 0.1), 0, 0] },
    { id: "gear-q", parent: "gears", name: "Prime gear Q = 53", kind: "gear", role: "accent2", teeth: 53, module: M, thickness: 0.14, hole: 0.07, position: [r3(-0.6 + RP + RQ), -0.32, 0], anchor: [r3(RQ * 0.7), r3(-RQ * 0.5), 0] },
    { id: "hub-q", kind: "cylinder", role: "metal", radius: 0.16, height: 0.22, axis: "z", parent: "gear-q" },
    { id: "number-q", kind: "label", role: "cream", font: "pixel", outline: true, text: "53", height: 0.2, parent: "gear-q", position: [0, r3(-RQ * 0.55), 0.08] },
    { id: "mark-q", name: "Marked tooth", kind: "box", role: "gold", size: [0.053, 0.048, 0.17], parent: "gear-q", position: [r3(-RQ - M * 0.1), r3(-M * 0.6), 0], rotation: [0, 0, 180] },
    { id: "gear-mesh", name: "Where the marked teeth meet", kind: "group", parent: "gears", position: [r3(-0.6 + RP), -0.32, 0.09] },

    // LCD
    { id: "lcd", parent: "lock", kind: "group", position: [0, 0.56, 0.5] },
    { id: "bezel", kind: "box", role: "trim", size: [1.62, 0.52, 0.14], radius: 0.06, parent: "lcd" },
    { id: "lcd-screen", name: "LCD", kind: "screen", size: [1.42, 0.36], text: "75418", digits: 5, parent: "lcd", position: [0, 0, 0.075] },

    // Combination dial (the mod-3233 clock) and its pointer
    { id: "dial", parent: "lock", name: "Combination dial", kind: "dial", radius: 0.4, ticks: 32, label: "MOD", position: [-0.42, -0.28, 0.56] },
    { id: "pointer", parent: "lock", kind: "cone", role: "accent", radius: 0.07, height: 0.14, segments: 3, axis: "y", position: [-0.42, 0.32, 0.55], rotation: [0, 0, 180] },

    // Keyhole
    { id: "keyhole", parent: "lock", kind: "group", position: [0.68, -0.28, 0.5] },
    { id: "escutcheon", kind: "disc", role: "metal", radius: 0.2, thickness: 0.08, parent: "keyhole", position: [0, 0, 0.02] },
    { id: "keyhole-top", kind: "disc", role: "dark", radius: 0.05, thickness: 0.02, parent: "keyhole", position: [0, 0.03, 0.065] },
    { id: "keyhole-slot", kind: "box", role: "dark", size: [0.05, 0.12, 0.02], parent: "keyhole", position: [0, -0.04, 0.065] },

    // Shackle: pivots on its left leg
    { id: "shackle-pivot", parent: "lock", kind: "group", position: [-0.7, 0, 0] },
    { id: "shackle", name: "Shackle", kind: "shackle", role: "metal", width: 1.4, legLength: 1.245, thickness: 0.26, parent: "shackle-pivot", position: [0, 0.655, 0], anchor: [1.19, 1.74, 0] },

    // Things that arrive in scenes (hidden at rest)
    { id: "envelope", name: "Message 65", kind: "group", position: [0, 1.72, 0], rotation: [0, 10, 0], hidden: true },
    { id: "envelope-paper", kind: "box", role: "cream", size: [0.82, 0.52, 0.06], radius: 0.02, parent: "envelope" },
    { id: "envelope-number", kind: "label", role: "dark", font: "pixel", text: "65", height: 0.2, parent: "envelope", position: [0, 0, 0.035] },
    { id: "envelope-seal", kind: "disc", role: "accent", radius: 0.07, thickness: 0.03, parent: "envelope", position: [0.29, 0.14, 0.04] },

    // The brute-force drum counter: below the lock, out of sight until a scene shows it and slides it up 4.6 under the gears
    { id: "factor-counter", name: "Brute-force counter", kind: "counter", wheels: 40, rest: 8, radius: 0.5, width: 0.4, position: [1.45, -7.5, 1.25], hidden: true, anchor: [-1.6, -0.95, 0.5] },

    { id: "key-d", name: "Private key D", kind: "group", position: [0.68, -0.28, 4.12], hidden: true, anchor: [0, 0, 0.3] },
    { id: "key-d-bow", kind: "ring", role: "accent", radius: 0.2, tube: 0.085, axis: "x", parent: "key-d", position: [0, 0, 0.3] },
    { id: "key-d-letter", kind: "label", role: "cream", font: "pixel", outline: true, text: "D", height: 0.14, parent: "key-d", position: [0.09, 0, 0.3], rotation: [0, 90, 0] },
    { id: "key-d-shaft", kind: "shaft", role: "metal", radius: 0.05, length: 0.9, axis: "z", parent: "key-d", position: [0, 0, -0.25] },
    { id: "key-d-bit-1", kind: "box", role: "metal", size: [0.05, 0.12, 0.08], parent: "key-d", position: [0, -0.08, -0.5] },
    { id: "key-d-bit-2", kind: "box", role: "metal", size: [0.05, 0.18, 0.08], parent: "key-d", position: [0, -0.11, -0.38] },
    { id: "key-d-bit-3", kind: "box", role: "metal", size: [0.05, 0.12, 0.08], parent: "key-d", position: [0, -0.08, -0.26] },

    { id: "key-e", name: "Public key E", kind: "group", position: [0.68, -0.28, 4.12], hidden: true, anchor: [0, 0, 0.3] },
    { id: "key-e-bow", kind: "ring", role: "accent2", radius: 0.2, tube: 0.085, axis: "x", parent: "key-e", position: [0, 0, 0.3] },
    { id: "key-e-letter", kind: "label", role: "cream", font: "pixel", outline: true, text: "E", height: 0.14, parent: "key-e", position: [0.09, 0, 0.3], rotation: [0, 90, 0] },
    { id: "key-e-shaft", kind: "shaft", role: "metal", radius: 0.05, length: 0.9, axis: "z", parent: "key-e", position: [0, 0, -0.25] },
    { id: "key-e-bit-1", kind: "box", role: "metal", size: [0.05, 0.12, 0.08], parent: "key-e", position: [0, -0.08, -0.5] },
    { id: "key-e-bit-2", kind: "box", role: "metal", size: [0.05, 0.18, 0.08], parent: "key-e", position: [0, -0.11, -0.38] },
    { id: "key-e-bit-3", kind: "box", role: "metal", size: [0.05, 0.12, 0.08], parent: "key-e", position: [0, -0.08, -0.26] },
  ],
  explode: {
    parts: [
      { part: "dial", offset: [0, 0, 0.9], order: 0 },
      { part: "gears", offset: [0, 0, 1.25], order: 0 },
      { part: "lcd", offset: [0, 0.15, 0.7], order: 1 },
      { part: "keyhole", offset: [0.3, 0, 0.6], order: 1 },
      { part: "pointer", offset: [0, 0.1, 0.7], order: 1 },
      { part: "cap", offset: [0, 0.6, 0], order: 2 },
      { part: "shackle-pivot", offset: [0, 1.0, 0], order: 2 },
      { part: "collar-left", offset: [0, 0.75, 0], order: 2 },
      { part: "collar-right", offset: [0, 0.75, 0], order: 2 },
      { part: "bumper", offset: [0, -0.6, 0], order: 2 },
      { part: "accent-left", offset: [-0.6, 0, 0], order: 3 },
      { part: "accent-right", offset: [0.6, 0, 0], order: 3 },
    ],
    seconds: 0.8,
    stagger: 0.15,
  },
};
