// Paper's camera moves, as data. A scene picks one (or gets its block's
// default) and tunes it; the schedule resolves its anchors to frames and
// poseAt gives the framing on any frame. 2D blocks read zoom and the focus
// point (x, y as fractions of the frame); maps also read the place (lon/lat)
// and the yaw; object scenes the yaw. Pure.

import { z } from "zod";
import { AnchorSchema } from "@studio/video-spec";

const n = (min: number, max: number) => z.number().min(min).max(max);

export const CAMERA_MOVES = ["hold", "drift", "push", "pull", "pan", "rack", "orbit"] as const;
export type CameraMoveId = (typeof CAMERA_MOVES)[number];

export const CAMERA_MOVE_INFO: { id: CameraMoveId; name: string; description: string }[] = [
  { id: "drift", name: "Drift", description: "A barely visible push (2-3%) with a slight sideways drift: graphics never sit perfectly still. The default for cards and charts." },
  { id: "push", name: "Slow push", description: "A slow push in (`amount`, default 6%; on maps and objects a closer view) over the scene or between `at` and `until`. The default for titles, stats, photos, illustrations and maps." },
  { id: "pull", name: "Pull out", description: "Starts pushed in by `amount` and eases back out: a reveal of the whole picture (a map pulling out from one country to a continent)." },
  { id: "pan", name: "Pan", description: "Moves the framing from the block's view to `to` between `at` and `until`: across a map to another place (`to.place` or `to.lon`/`to.lat`, `to.zoom`), or across a 2D block to a point (`to.x`, `to.y` as fractions of the frame)." },
  { id: "rack", name: "Rack focus", description: "Re-frames on one element after another as each is named: `focus` lists the stops, each with its own word anchor `at` (a country or state by `place`, or a point `x`, `y`), easing from one to the next while the narration names it." },
  { id: "orbit", name: "Orbit", description: "Turns slowly around a 3D map or object scene by `degrees` (default 16) with a gentle push: depth without a cut." },
  { id: "hold", name: "Hold", description: "No movement. Use it only for a deliberate beat of stillness (the ending)." },
];

export const FocusSchema = z
  .strictObject({
    place: z.string().min(1).max(60).optional().describe("Maps: a country (world) or a state (US map) to centre on, by name or code"),
    lon: n(-180, 180).optional().describe("Maps: longitude to centre on (with lat), instead of place"),
    lat: n(-85, 85).optional().describe("Maps: latitude to centre on (with lon)"),
    x: n(0, 1).optional().describe("2D blocks: point of the frame to bring towards the centre, 0 left, 1 right"),
    y: n(0, 1).optional().describe("2D blocks: 0 top, 1 bottom"),
    zoom: n(0.5, 6).optional().describe("How close: 1 is the block's own framing, 2 twice as close"),
  })
  .describe("Where the camera looks");
export type Focus = z.infer<typeof FocusSchema>;

export const CameraSchema = z
  .strictObject({
    move: z.enum(CAMERA_MOVES).describe("The camera move (see the style's camera moves)"),
    amount: n(0, 0.6).optional().describe("push / pull / drift: how much closer, as a fraction (0.06 = 6%; maps and objects take more, e.g. 0.3)"),
    degrees: n(-120, 120).optional().describe("orbit: how far it turns over the scene (default 16)"),
    to: FocusSchema.optional().describe("pan: where it ends up"),
    focus: z
      .array(FocusSchema.extend({ at: AnchorSchema.describe("When the camera arrives here: the word that names it") }))
      .min(1)
      .max(10)
      .optional()
      .describe("rack: the stops in order, each reached as its word is spoken"),
    at: AnchorSchema.optional().describe("When the move starts (default: the scene's start)"),
    until: AnchorSchema.optional().describe("When it ends (default: the scene's end)"),
  })
  .describe("How the camera moves in this scene. Leave it out for the block's default move");
export type Camera = z.infer<typeof CameraSchema>;

/** A camera track with frames resolved (the schedule builds it). */
export type CameraTrack = {
  move: CameraMoveId;
  amount: number;
  degrees: number;
  start: number;
  end: number;
  to: Focus | null;
  stops: { frame: number; focus: Focus }[];
};

export type Pose = {
  zoom: number;
  /** Focus point, fractions of the frame (0.5, 0.5 = centre). */
  x: number;
  y: number;
  /** For maps: where it looks (null: the block's own view) and how close. */
  place: Focus | null;
  /** Degrees turned (orbit). */
  yaw: number;
  /** 0..1 progress of a pan or of the current rack step (for maps that blend views). */
  blend: number;
  /** For rack: the stop it comes from and goes to. */
  from: Focus | null;
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const inOut = (u: number) => {
  const x = clamp01(u);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const sine = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(u));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** Default move and amount per block. */
export const DEFAULT_CAMERA: Record<string, { move: CameraMoveId; amount: number; degrees?: number }> = {
  title: { move: "push", amount: 0.05 },
  headline: { move: "drift", amount: 0.03 },
  quote: { move: "drift", amount: 0.03 },
  stat: { move: "push", amount: 0.06 },
  line: { move: "drift", amount: 0.025 },
  bars: { move: "drift", amount: 0.025 },
  share: { move: "drift", amount: 0.03 },
  timeline: { move: "drift", amount: 0.03 },
  world: { move: "push", amount: 0.18 },
  usmap: { move: "push", amount: 0.12 },
  objects: { move: "orbit", amount: 0.08, degrees: 16 },
  illustration: { move: "push", amount: 0.07 },
  photo: { move: "push", amount: 0.06 },
  ending: { move: "drift", amount: 0.02 },
};

/** Seconds a rack step takes to move from one stop to the next. */
export const RACK_SECONDS = 0.9;

/** The framing on `frame`. Frames before the track's start hold its first pose; after its end, its last. */
export function poseAt(track: CameraTrack, frame: number, fps: number): Pose {
  const base: Pose = { zoom: 1, x: 0.5, y: 0.5, place: null, yaw: 0, blend: 0, from: null };
  const span = Math.max(1, track.end - track.start);
  const u = clamp01((frame - track.start) / span);
  switch (track.move) {
    case "hold":
      return base;
    case "drift":
      return { ...base, zoom: 1 + track.amount * sine(u), x: 0.5 + 0.012 * sine(u) };
    case "push":
      return { ...base, zoom: 1 + track.amount * inOut(u) };
    case "pull":
      return { ...base, zoom: 1 + track.amount * (1 - inOut(u)) };
    case "orbit":
      return { ...base, zoom: 1 + track.amount * sine(u), yaw: track.degrees * (u - 0.5) };
    case "pan": {
      const to = track.to ?? {};
      const k = inOut(u);
      return {
        ...base,
        zoom: lerp(1, to.zoom ?? 1, k) * (1 + 0.02 * sine(u)),
        x: lerp(0.5, to.x ?? 0.5, k),
        y: lerp(0.5, to.y ?? 0.5, k),
        place: track.to,
        blend: k,
      };
    }
    case "rack": {
      // Arrive at each stop as its word is spoken: the move runs over the RACK_SECONDS before it.
      const move = Math.round(RACK_SECONDS * fps);
      let from: Focus | null = null;
      let to: Focus | null = null;
      let k = 0;
      for (const s of track.stops) {
        if (frame >= s.frame - move) {
          from = to;
          to = s.focus;
          k = inOut((frame - (s.frame - move)) / move);
        }
      }
      if (!to) return { ...base, zoom: 1 + 0.02 * sine(u) };
      const a = from ?? {};
      const zoomA = from ? (a.zoom ?? 1.4) : 1;
      const zoomB = to.zoom ?? 1.4;
      return {
        ...base,
        zoom: lerp(zoomA, zoomB, k) * (1 + 0.02 * sine(u)),
        x: lerp(a.x ?? 0.5, to.x ?? 0.5, k),
        y: lerp(a.y ?? 0.5, to.y ?? 0.5, k),
        place: to,
        from,
        blend: k,
      };
    }
  }
}
