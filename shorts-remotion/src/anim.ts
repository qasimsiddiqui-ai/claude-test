import { Easing, interpolate, spring } from "remotion";

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
export const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);

// 0 -> 1 over `dur` frames starting at `start`, eased.
export const ramp = (frame: number, start: number, dur: number, easing = easeOut) =>
  interpolate(frame, [start, start + dur], [0, 1], { ...clamp, easing });

// Spring that starts at `start`.
export const pop = (frame: number, fps: number, start: number, damping = 14, mass = 0.7) =>
  spring({ frame: frame - start, fps, config: { damping, mass, stiffness: 180 } });

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
