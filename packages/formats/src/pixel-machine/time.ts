// Beats (when something happens inside a scene) and easings, shared by the
// schedule, the camera and the renderer. Pure.

import { z } from "zod";
import type { SceneTiming } from "@studio/video-spec";

/**
 * When something happens in a scene: "start", "end" or "lineN" (the Nth line
 * of the scene starts), optionally shifted by seconds: "line2+0.4",
 * "end-1.5". A number is seconds from the scene's start.
 */
export const BeatSchema = z
  .union([
    z.number().min(0).max(120),
    z
      .string()
      .regex(/^(start|end|line[1-9])([+-]\d{1,2}(\.\d+)?)?$/, 'A beat like "start", "line2", "line2+0.4" or "end-1"'),
  ])
  .describe('When, inside the scene: "start", "end" or "lineN" (when the Nth line starts), optionally shifted by seconds ("line2+0.4", "end-1"), or a number of seconds from the scene\'s start');
export type Beat = z.infer<typeof BeatSchema>;

/** Global frame of a beat in a scene (clamped to the scene). */
export function beatFrame(beat: Beat | undefined, scene: Pick<SceneTiming, "startFrame" | "endFrame" | "lines">, fps: number, fallback: Beat = "start"): number {
  const b = beat ?? fallback;
  let f: number;
  if (typeof b === "number") f = scene.startFrame + Math.round(b * fps);
  else {
    const m = /^(start|end|line([1-9]))([+-]\d+(?:\.\d+)?)?$/.exec(b);
    if (!m) return scene.startFrame;
    let base = scene.startFrame;
    if (m[1] === "end") base = scene.endFrame;
    else if (m[2]) {
      const i = Math.min(scene.lines.length, Number(m[2])) - 1;
      base = scene.lines[i]?.startFrame ?? scene.startFrame;
    }
    f = base + Math.round(Number(m[3] ?? 0) * fps);
  }
  return Math.max(scene.startFrame, Math.min(scene.endFrame, f));
}

/** Does the beat name a line the scene does not have? */
export function beatMissingLine(beat: Beat | undefined, lineCount: number): number | null {
  if (typeof beat !== "string") return null;
  const m = /^line([1-9])/.exec(beat);
  return m && Number(m[1]) > lineCount ? Number(m[1]) : null;
}

export const EASINGS = ["linear", "in", "out", "inOut", "back"] as const;
export type Easing = (typeof EASINGS)[number];
export const EasingSchema = z
  .enum(EASINGS)
  .describe("linear; in (accelerates); out (decelerates); inOut (mechanical ease, the default); back (overshoots a little and settles, for parts snapping out)");

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

export function ease(kind: Easing, x: number): number {
  const u = clamp01(x);
  switch (kind) {
    case "linear":
      return u;
    case "in":
      return u * u * u;
    case "out":
      return 1 - Math.pow(1 - u, 3);
    case "inOut":
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case "back": {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
    }
  }
}

/** A value that changes from `from` to `to` over [at, at + frames). */
export type Transition = { from: number; to: number; at: number; frames: number; easing: Easing };

export const transitionAt = (tr: Transition, frame: number): number =>
  tr.frames <= 0 ? (frame >= tr.at ? tr.to : tr.from) : lerp(tr.from, tr.to, ease(tr.easing, (frame - tr.at) / tr.frames));
