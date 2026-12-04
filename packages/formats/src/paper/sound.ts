// Paper's sound: a calm narrator (Kokoro am_michael, a little faster than
// default, as the hand-made Gates and gold videos were voiced), a low pulsing
// ambient bed ducked under the voice and swelling at act changes, and sparse
// effects on the schedule's cues: a soft whoosh on swooshes and arrows, a
// subtle tick on highlighter wipes and bars, a low thump when a figure lands,
// a shimmer on accent reveals. The bed and effects come from the sound recipe
// (data, ADR-0002); the generator is in packages/renderer-remotion/src/sound/.

import { chordNotes, SoundRecipeSchema, type SoundRecipeInput } from "@studio/assets";
import type { StyleSound } from "../types";

export const PAPER_SOUND: StyleSound = {
  narration: { voice: { provider: "kokoro", voiceId: "am_michael" }, speed: 1.1 },
  musicTags: ["ambient", "pulsing", "electronic", "documentary", "minimal", "92 bpm"],
  effectTags: ["whoosh", "tick", "thump", "shimmer"],
};

/** The bed as a general sound recipe: what get_style shows and a video's own recipe starts from. */
export const PAPER_SOUND_RECIPE: SoundRecipeInput = {
  recipe: 1,
  name: "Paper ambient bed",
  generator: "ambient",
  kind: "both",
  tempo: { bpm: 92 },
  key: { root: "D", mode: "minor" },
  progression: ["Dm", "Bb", "F", "C"],
  loop: true,
  sections: [{ id: "bed", bars: 8, energy: 0.6 }],
  instruments: [
    { id: "sub", role: "drone", wave: "sine", gain: 0.5, octave: -1, hint: "root an octave down and its fifth, breathing slowly" },
    { id: "pulse", role: "bass", wave: "saw", gain: 0.42, pattern: "x-x-x-x-x-x-x-x-", hint: "gated saw on the root in eighths, low-passed with a slow sweep" },
    { id: "pad", role: "pad", wave: "saw", gain: 0.22, hint: "detuned triad and octave, heavy low-pass" },
    { id: "kick", role: "drums", wave: "sine", gain: 0.35, pattern: "x-------x-------", hint: "a soft heartbeat kick on 1 and 3" },
    { id: "air", role: "fx", wave: "noise", gain: 0.012, hint: "high-passed noise, slow swell" },
  ],
  effects: [
    { cue: "whoosh", sound: "band-passed noise sweeping up and down, panning across", wave: "noise" },
    { cue: "tick", sound: "a subtle high tick (2.1 and 3.4 kHz)" },
    { cue: "thump", sound: "a low soft thump (a figure lands)" },
    { cue: "shimmer", sound: "three high bell partials ringing out", notes: [88, 93, 100] },
  ],
  mix: { loudnessLufs: -16, truePeak: -1.5, musicDb: -18, duckUnderVoiceDb: -12 },
};

/** What the ambient generator plays (packages/renderer-remotion/src/sound/ambient.ts). */
export type AmbientRecipe = {
  kind: "ambient";
  bpm: number;
  /** Chord roots (MIDI, around D3) and whether each is minor; two bars each, repeating. */
  progression: { root: number; minor: boolean }[];
  barsPerChord: number;
  gains: { sub: number; pulse: number; pad: number; kick: number; air: number };
  /** The bed's level under the voice before ducking, and the duck, in dB. */
  musicDb: number;
  duckDb: number;
  loudness: { lufs: number; truePeak: number };
  effects: Record<string, string>;
};

/**
 * The ambient generator's parameters from a general sound recipe: tempo, the
 * chords (root and minor or major), instrument levels by role (drone → sub,
 * bass → pulse, pad or chords → pad, drums → kick, fx → air), and the mix. A
 * role the recipe leaves out is silent. The style's recipe gives the bed the
 * hand-made videos used.
 */
export function ambientFromRecipe(input: unknown): AmbientRecipe {
  const r = SoundRecipeSchema.parse(input);
  const role = (name: string) => r.instruments.find((i) => i.role === name);
  const progression = r.progression.map((c) => {
    const notes = chordNotes(c, 46)!;
    return { root: notes[0]!, minor: notes[1]! - notes[0]! === 3 };
  });
  return {
    kind: "ambient",
    bpm: r.tempo.bpm,
    progression,
    barsPerChord: Math.max(1, Math.round((r.sections[0]?.bars ?? 8) / Math.max(1, progression.length))),
    gains: {
      sub: role("drone")?.gain ?? 0,
      pulse: role("bass")?.gain ?? 0,
      pad: (role("pad") ?? role("chords"))?.gain ?? 0,
      kick: role("drums")?.gain ?? 0,
      air: role("fx")?.gain ?? 0,
    },
    musicDb: r.mix.musicDb === 0 ? -18 : r.mix.musicDb,
    duckDb: r.mix.duckUnderVoiceDb ?? -12,
    loudness: { lufs: r.mix.loudnessLufs, truePeak: r.mix.truePeak },
    effects: Object.fromEntries(r.effects.map((e) => [e.cue, e.sound])),
  };
}
