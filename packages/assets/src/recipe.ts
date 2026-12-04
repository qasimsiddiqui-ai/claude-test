// The sound recipe (docs/GLOSSARY.md): data the worker turns into music and
// effects, never code (ADR-0002). A style gives one as its fallback; Claude may
// write one for a single video (upload_asset kind "sound_recipe"). It names a
// generator the worker has (Pixel Machine: "chiptune"), the tempo and key, a
// chord progression and sections, instrument hints by role, what each effect
// cue sounds like, extra timed cues, and the mix. Generators read what they
// understand and ignore hints they cannot use, so one schema serves every
// style. Web APIs only.

import { z } from "zod";
import { error, warning, type AssetIssue } from "./issues";

export const RECIPE_VERSION = 1;

const NOTE_NAMES = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"] as const;
const PITCH: Record<string, number> = { C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11 };

/** Chord qualities and their intervals in semitones from the root. */
const QUALITIES: Record<string, number[]> = {
  "": [0, 4, 7],
  m: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  "7": [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  add9: [0, 4, 7, 14],
  "5": [0, 7],
};
const CHORD = /^([A-G](?:#|b)?)(m7|maj7|m|dim|aug|sus2|sus4|add9|7|5)?$/;

/** MIDI notes of a chord symbol ("Am", "F#m7", "Bb"), root between C3 (48) and B3 (59). Null when it does not parse. */
export function chordNotes(symbol: string, lowest = 48): number[] | null {
  const m = CHORD.exec(symbol.trim());
  if (!m) return null;
  const root = lowest + ((PITCH[m[1]!]! - (lowest % 12) + 12) % 12);
  return QUALITIES[m[2] ?? ""]!.map((i) => root + i);
}

const id = z.string().regex(/^[a-z][a-z0-9-]{0,29}$/, "lower-case letters, digits and dashes");
const Chord = z.string().refine((s) => CHORD.test(s), { message: 'a chord symbol such as "Am", "F", "C#m7", "Bbmaj7", "Gsus4"' });
const Wave = z.enum(["square", "pulse", "triangle", "saw", "sine", "noise"]);
const gain = z.number().min(0).max(1);

/**
 * When something happens: seconds from the start (a number), or a moment of
 * the video: "bar:8" (the 8th bar, from 1), "scene:<sceneId>" (its start),
 * "scene:<sceneId>+1.5" (seconds after it), "end" (the last frame).
 */
const At = z.union([
  z.number().min(0).max(3600),
  z.string().regex(/^(bar:\d{1,4}|scene:[\w-]{1,60}([+-]\d{1,4}(\.\d{1,3})?)?|end)$/, '"bar:<n>", "scene:<id>", "scene:<id>+<seconds>" or "end"'),
]);

export const InstrumentSchema = z.strictObject({
  id,
  role: z.enum(["bass", "chords", "arp", "lead", "pad", "drums", "drone", "fx"]).describe("What it does in the arrangement."),
  wave: Wave.optional().describe("Oscillator, for synthesising generators."),
  duty: z.number().min(0.05).max(0.95).optional().describe("Pulse width of a square/pulse wave (0.5 = square)."),
  gain: gain.default(0.5).describe("Level before the mix, 0..1."),
  pan: z.number().min(-1).max(1).optional(),
  octave: z.number().int().min(-3).max(3).optional().describe("Shift from the generator's usual register."),
  pattern: z.string().regex(/^[x.-]{1,32}$/).optional().describe('Rhythm over one bar of 16ths: "x" hit, "-" or "." rest, e.g. "x-x-x-x-x-x-x-x-".'),
  motif: z.array(z.number().int().min(-14).max(14)).max(32).optional().describe("A melody as scale or chord degrees, e.g. [0, 2, 1, 2, 0, -1]."),
  hint: z.string().max(200).optional().describe('Free words for what the generator cannot take as numbers, e.g. "kick on 1 and 3-and, snare on 2 and 4".'),
});

export const SectionSchema = z.strictObject({
  id,
  bars: z.number().int().min(1).max(64),
  energy: z.number().min(0).max(1).default(0.7).describe("0 = near silence, 1 = everything playing loud."),
  progression: z.array(Chord).min(1).max(16).optional().describe("Chords for this section (one per bar, repeating); default the recipe's."),
  instruments: z.array(id).max(12).optional().describe("Instrument ids that play; default all."),
  at: At.optional().describe("Where the section starts; default right after the previous one."),
});

export const EffectSchema = z.strictObject({
  cue: id.describe('The effect cue it voices: one the style schedules (Pixel Machine: card, ribbon, slam, zap...) or one named in `cues`.'),
  sound: z.string().min(3).max(200).describe('What it sounds like, e.g. "a heavy thump and a five-note fanfare".'),
  wave: Wave.optional(),
  notes: z.array(Chord.or(z.number().int().min(0).max(127))).max(16).optional().describe("Pitches as MIDI numbers or chord symbols, for tonal effects."),
  gain: gain.optional(),
  durationMs: z.number().int().min(10).max(10_000).optional(),
});

export const CueSchema = z.strictObject({ at: At, effect: id, gain: gain.optional() });

export const SoundRecipeSchema = z.strictObject({
  recipe: z.literal(RECIPE_VERSION).describe("Schema version of the recipe."),
  name: z.string().min(1).max(80).optional(),
  generator: id.describe('The worker generator that plays it, e.g. "chiptune". get_style says which generator a style has.'),
  kind: z.enum(["music", "effects", "both"]).default("both").describe("What the recipe makes: a music bed, the effects, or both."),
  tempo: z.strictObject({ bpm: z.number().min(40).max(240), swing: z.number().min(0).max(0.5).optional() }),
  key: z.strictObject({
    root: z.enum(NOTE_NAMES),
    mode: z.enum(["major", "minor", "dorian", "mixolydian", "phrygian", "lydian", "pentatonic-major", "pentatonic-minor", "blues"]),
  }),
  beatsPerBar: z.number().int().min(2).max(12).default(4),
  progression: z.array(Chord).min(1).max(16).describe("The default chord loop, one chord per bar."),
  turnaround: Chord.optional().describe("Chord of the last bar, leading back into the first, so the music loops."),
  loop: z.boolean().default(true).describe("Repeat the sections to fill the video (true), or play them once and stop."),
  sections: z.array(SectionSchema).min(1).max(16),
  instruments: z.array(InstrumentSchema).min(1).max(12),
  effects: z.array(EffectSchema).max(40).default([]),
  cues: z.array(CueSchema).max(200).default([]).describe("Extra effects at moments of the video, on top of the ones the style schedules."),
  mix: z
    .strictObject({
      loudnessLufs: z.number().min(-30).max(-8).default(-14),
      truePeak: z.number().min(-6).max(0).default(-1.5),
      musicDb: z.number().min(-40).max(6).default(0).describe("Music level against the effects."),
      duckUnderVoiceDb: z.number().min(-30).max(0).optional().describe("How far music dips under narration."),
    })
    .default({ loudnessLufs: -14, truePeak: -1.5, musicDb: 0 }),
});
export type SoundRecipe = z.infer<typeof SoundRecipeSchema>;
export type SoundRecipeInput = z.input<typeof SoundRecipeSchema>;

export const RECIPE_MAX_BYTES = 64 * 1024;

export const soundRecipeJsonSchema = () => z.toJSONSchema(SoundRecipeSchema, { io: "input", unrepresentable: "any" });

/** Parse and check a recipe: the schema, then that sections name real instruments and cues have a sound. */
export function checkSoundRecipe(value: unknown): { ok: boolean; recipe: SoundRecipe | null; issues: AssetIssue[] } {
  const parsed = SoundRecipeSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      recipe: null,
      issues: parsed.error.issues.slice(0, 20).map((i) => error("recipe.schema", i.message, i.path.map((p) => (typeof p === "symbol" ? String(p) : p)))),
    };
  }
  const r = parsed.data;
  const issues: AssetIssue[] = [];
  const instrumentIds = new Set<string>();
  for (const [i, ins] of r.instruments.entries()) {
    if (instrumentIds.has(ins.id)) issues.push(error("recipe.duplicate_id", `Instrument "${ins.id}" appears twice.`, ["instruments", i, "id"]));
    instrumentIds.add(ins.id);
  }
  const sectionIds = new Set<string>();
  for (const [i, s] of r.sections.entries()) {
    if (sectionIds.has(s.id)) issues.push(error("recipe.duplicate_id", `Section "${s.id}" appears twice.`, ["sections", i, "id"]));
    sectionIds.add(s.id);
    for (const ins of s.instruments ?? []) if (!instrumentIds.has(ins)) issues.push(error("recipe.unknown_instrument", `Section "${s.id}" names instrument "${ins}", which the recipe does not define.`, ["sections", i, "instruments"]));
  }
  const effectCues = new Set(r.effects.map((e) => e.cue));
  if (effectCues.size !== r.effects.length) issues.push(error("recipe.duplicate_id", "Two effects voice the same cue.", ["effects"]));
  for (const [i, c] of r.cues.entries()) {
    if (!effectCues.has(c.effect)) issues.push(warning("recipe.cue_without_sound", `Cue ${i + 1} plays "${c.effect}", which no effect in the recipe describes: the generator uses its own sound for it, if it has one.`, ["cues", i, "effect"]));
  }
  const bars = r.sections.reduce((n, s) => n + s.bars, 0);
  if (bars > 256) issues.push(error("recipe.too_long", `${bars} bars in all; at most 256.`, ["sections"]));
  if (r.kind !== "effects" && !r.instruments.some((i) => i.role !== "fx")) issues.push(warning("recipe.no_music", "The recipe makes music but has only fx instruments."));
  return { ok: !issues.some((i) => i.severity === "error"), recipe: r, issues };
}

/**
 * Pixel Machine's chiptune as a general recipe: the RSA video's bed (A minor,
 * Am F C G with an E turnaround at 120 bpm) and its effect cues. The style
 * gives it as its fallback; it is also the example for get_style.
 */
export const CHIPTUNE_EXAMPLE: SoundRecipeInput = {
  recipe: 1,
  name: "Pixel Machine chiptune",
  generator: "chiptune",
  kind: "both",
  tempo: { bpm: 120 },
  key: { root: "A", mode: "minor" },
  progression: ["Am", "F", "C", "G"],
  turnaround: "E",
  loop: true,
  sections: [{ id: "loop", bars: 4, energy: 0.8 }],
  instruments: [
    { id: "bass", role: "bass", wave: "square", duty: 0.5, gain: 0.12, octave: -2, pattern: "x-x-x-x-x-x-x-x-", hint: "chord roots on eighths, up an octave on the 7th eighth" },
    { id: "arp", role: "arp", wave: "square", duty: 0.25, gain: 0.045, pan: 0.3, hint: "16th-note arpeggio of the chord, an octave up every three notes; quieter in quiet stretches" },
    { id: "lead", role: "lead", wave: "square", duty: 0.5, gain: 0.028, motif: [0, 2, 1, 2, 0, -1], hint: "the motif every other bar from bar 3, with a slight vibrato" },
    { id: "drums", role: "drums", wave: "noise", gain: 0.32, pattern: "x-------x-x-----", hint: "kick on 1, 3 and 3-and; snare on 2 and 4; hats on eighths" },
    { id: "hum", role: "drone", wave: "sine", gain: 0.035, hint: "a motor hum at 55 Hz that drops two semitones per HUD gauge step" },
  ],
  effects: [
    { cue: "card", sound: "two rising square blips" },
    { cue: "ribbon", sound: "one short rising blip" },
    { cue: "label", sound: "a high double tick" },
    { cue: "stepdown", sound: "a falling blip, lower as the gauge drops" },
    { cue: "blip", sound: "a rising blip" },
    { cue: "powerup", sound: "a four-note arpeggio up (C E G C)", notes: [72, 76, 79, 84] },
    { cue: "whoosh", sound: "filtered noise sweeping up (ring wipe)", wave: "noise" },
    { cue: "slide", sound: "filtered noise sweeping down (parts sliding)", wave: "noise" },
    { cue: "tick", sound: "a short square tick, a little higher each step" },
    { cue: "ding", sound: "a bell at G6", notes: [91] },
    { cue: "buzz", sound: "a low buzzing square (wrong answer)" },
    { cue: "clunk", sound: "a low thump and a click (something shuts)" },
    { cue: "unclunk", sound: "a noise click and a rising blip (something opens)" },
    { cue: "rattle", sound: "six quick noise taps" },
    { cue: "keyin", sound: "a soft slide and a click" },
    { cue: "ratchet", sound: "four quick clicks" },
    { cue: "drop", sound: "a falling blip" },
    { cue: "whirr", sound: "a square motor whirr that rises and falls" },
    { cue: "slam", sound: "a heavy thump and a five-note fanfare" },
    { cue: "zap", sound: "a crackle of noise and a falling square (x-ray, electricity)" },
  ],
  cues: [],
  mix: { loudnessLufs: -14, truePeak: -1.5, musicDb: 0 },
};
