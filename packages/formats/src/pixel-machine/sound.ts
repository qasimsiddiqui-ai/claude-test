// The Pixel Machine sound recipe: data the worker generates the music bed and
// the effects from when a video picked nothing from the Library. The
// generator (packages/renderer-remotion/src/sound/) reads this recipe and the
// schedule's `sfx` cues, so every effect lands on its frame. A sound recipe is
// description, never code (ADR-0002).

import type { StyleSound } from "../types";

export const PIXEL_MACHINE_SOUND: StyleSound = {
  narration: null,
  musicTags: ["chiptune", "8-bit", "120 bpm", "upbeat", "loop"],
  effectTags: ["blip", "power-up", "whoosh", "ratchet", "zap", "clunk", "tick", "slam"],
};

export type SoundRecipe = {
  kind: "chiptune";
  bpm: number;
  /** Chords as MIDI note numbers, one per bar, repeating. */
  progression: number[][];
  /** Chord of the last bar, leading back into the first (the loop). */
  turnaround: number[];
  bass: { wave: "square"; duty: number; gain: number };
  arp: { wave: "square"; duty: number; gain: number; quietGain: number };
  lead: { wave: "square"; duty: number; gain: number; motif: number[] };
  drums: { kick: number; snare: number; hat: number };
  /** A motor hum whose pitch follows the HUD gauge: down a step per slowdown, up on every ×2. */
  drone: { baseHz: number; semitonesPerGaugeStep: number; gain: number };
  /** Loudness of the final mix (EBU R128). */
  loudness: { lufs: number; truePeak: number };
  /** What each effect cue sounds like. */
  effects: Record<string, string>;
};

export const PIXEL_MACHINE_RECIPE: SoundRecipe = {
  kind: "chiptune",
  bpm: 120,
  // A minor: Am F C G; the last bar is E and leads back into Am.
  progression: [
    [57, 60, 64],
    [53, 57, 60],
    [48, 52, 55],
    [55, 59, 62],
  ],
  turnaround: [52, 56, 59],
  bass: { wave: "square", duty: 0.5, gain: 0.12 },
  arp: { wave: "square", duty: 0.25, gain: 0.045, quietGain: 0.03 },
  lead: { wave: "square", duty: 0.5, gain: 0.028, motif: [0, 2, 1, 2, 0, -1] },
  drums: { kick: 0.32, snare: 0.16, hat: 0.035 },
  drone: { baseHz: 55, semitonesPerGaugeStep: 2, gain: 0.035 },
  loudness: { lufs: -14, truePeak: -1.5 },
  effects: {
    card: "two rising square blips",
    ribbon: "one short rising blip",
    label: "a high double tick",
    stepdown: "a falling blip, lower as the gauge drops",
    blip: "a rising blip",
    powerup: "a four-note arpeggio up (C E G C)",
    whoosh: "filtered noise sweeping up (ring wipe)",
    slide: "filtered noise sweeping down (parts sliding)",
    tick: "a short square tick, a little higher each step",
    ding: "a bell at G6",
    buzz: "a low buzzing square (wrong answer)",
    clunk: "a low thump and a click (something shuts)",
    unclunk: "a noise click and a rising blip (something opens)",
    rattle: "six quick noise taps",
    keyin: "a soft slide and a click",
    ratchet: "four quick clicks",
    drop: "a falling blip",
    whirr: "a square motor whirr that rises and falls",
    slam: "a heavy thump and a five-note fanfare",
    zap: "a crackle of noise and a falling square (x-ray, electricity)",
  },
};
