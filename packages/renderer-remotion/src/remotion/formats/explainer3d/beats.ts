// Pure timing and text helpers of the explainer3d scenes (no React, no three.js).

import { pop, ramp } from "../../shared/anim";
import { beatFrame, type TimedLine } from "../../shared/timeline";

/** Frame (scene-relative) at which layer k slides out: its cue "item{k+1}", else one line each after an intro line. */
export const layerBeat = (lines: TimedLine[], n: number, k: number) => {
  const cued = lines.find((l) => l.cue === `item${k + 1}`);
  if (cued) return cued.start + 3;
  const offset = lines.length > n ? 1 : 0;
  const li = k + offset;
  if (li < lines.length) return lines[li]!.start + 3;
  // More layers than lines: the rest share the last line.
  const last = lines[lines.length - 1]!;
  const extra = li - (lines.length - 1);
  return last.start + Math.round(((last.end - last.start) * extra) / (n - lines.length + offset + 1));
};

/** Globe beats: the pin on line 1 (cue "place"), the orbit on line 2 (cue "orbit"; line 1 without a place), the caption on the last line (cue "caption"). */
export const globeBeats = (lines: TimedLine[], hasPlace: boolean, hasOrbit: boolean) => {
  const cued = (cue: string) => lines.some((l) => l.cue === cue);
  return {
    place: hasPlace ? beatFrame(lines, "place", 0) + 8 : Infinity,
    orbit: !hasOrbit ? Infinity : cued("orbit") ? beatFrame(lines, "orbit", 0) : hasPlace ? beatFrame(lines, "orbit", 1) : 4,
    caption: cued("caption") ? beatFrame(lines, "caption", -1) : lines[lines.length - 1]!.start,
  };
};

/** The value as written on a column: the spec's `display`, else the number (at most one decimal). */
export const barText = (b: { value: number; display?: string }) =>
  b.display ?? b.value.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** ramp() and pop() for beats that may never come (Infinity): 0 until a finite start. */
export const rampAt = (frame: number, start: number, dur: number, easing?: (t: number) => number) => (Number.isFinite(start) ? ramp(frame, start, dur, easing) : 0);
export const popAt = (frame: number, fps: number, start: number, damping?: number, mass?: number) => (Number.isFinite(start) ? pop(frame, fps, start, damping, mass) : 0);
