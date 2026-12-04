// Pixel Machine camera moves: one continuous camera, no cuts. Each scene picks
// one or more of the style's moves and tunes them as data (start and end
// pose, when, how long, easing). A pose is relative to the object (aim point,
// yaw, pitch, zoom), so the same path works in every size: the renderer turns
// zoom 1 into the distance at which the object fills the frame's short side.
// Pure: cameraSegments() is the schedule, poseAt() samples it.

import { z } from "zod";
import type { SceneTiming } from "@studio/video-spec";
import { BeatSchema, beatFrame, ease, EasingSchema, type Easing } from "./time";

const n = (min: number, max: number) => z.number().min(min).max(max);

export const PoseSchema = z
  .strictObject({
    target: z
      .union([z.string().min(1).max(32), z.tuple([n(-30, 30), n(-30, 30), n(-30, 30)])])
      .optional()
      .describe('What the camera looks at: "object" (the whole machine, default), "sign" (the FOLLOW sign), a part id of the object (tracks the part as it moves), or a point [x, y, z]'),
    yaw: n(-360, 360).optional().describe("Degrees around the target, from the front: negative swings the camera to the left, positive to the right (default -20)"),
    pitch: n(-80, 80).optional().describe("Degrees above the target (positive looks down on it; default 14)"),
    zoom: n(0.2, 12).optional().describe("1 = the whole object fills the frame's short side; 2 = twice as close; 0.5 = twice as far (default 1)"),
    fov: n(20, 75).optional().describe("Vertical field of view in degrees (default 38, a mild telephoto)"),
    shift: z
      .tuple([n(-0.8, 0.8), n(-0.8, 0.8)])
      .optional()
      .describe("Where the target sits on screen, as a fraction of half the frame: [-0.3, 0] puts it left of centre, [0, 0.2] above (default [0, 0])"),
  })
  .describe("A camera pose relative to its target");
export type PoseInput = z.infer<typeof PoseSchema>;

/** A pose with every field resolved. */
export type Pose = { target: string | [number, number, number]; yaw: number; pitch: number; zoom: number; fov: number; shift: [number, number] };

export const DEFAULT_POSE: Pose = { target: "object", yaw: -20, pitch: 14, zoom: 1, fov: 38, shift: [0, 0] };

export const CAMERA_MOVES = ["hold", "push", "pull", "dive", "orbit", "truck", "return"] as const;
export type CameraMoveId = (typeof CAMERA_MOVES)[number];

/** The style's camera moves, for get_style and the Styles page. */
export const CAMERA_MOVE_INFO: { id: CameraMoveId; name: string; description: string }[] = [
  { id: "hold", name: "Hold", description: "Stays on the pose with a slow 4° drift, so the frame never freezes. The default when a scene sets no camera." },
  { id: "push", name: "Push in", description: "Glides towards the target: zoom × 1.8 unless `to.zoom` says otherwise." },
  { id: "pull", name: "Pull out", description: "Glides back from the target: zoom ÷ 1.8 unless `to.zoom` says otherwise." },
  { id: "dive", name: "Dive", description: "Accelerates into the target (zoom × 3, a little steeper and wider), as if falling into the machine; pair it with x-ray or a workshop fade." },
  { id: "orbit", name: "Orbit", description: "Circles the target by `degrees` (default 30) at the same distance." },
  { id: "truck", name: "Truck", description: "Slides sideways to a new target (`to.target`, e.g. \"sign\"), keeping the angle: the move onto the FOLLOW sign." },
  { id: "return", name: "Return to start", description: "Glides back to the video's opening pose, so the last frame matches the first and the video loops." },
];

export const CameraMoveSchema = z
  .strictObject({
    move: z.enum(CAMERA_MOVES).describe(CAMERA_MOVE_INFO.map((m) => `${m.id}: ${m.description}`).join(" ")),
    from: PoseSchema.optional().describe("Start pose; fields left out continue from where the camera is (the end of the previous move)"),
    to: PoseSchema.optional().describe("End pose; fields left out come from the move's defaults"),
    degrees: n(-360, 360).optional().describe("orbit only: degrees to circle (positive moves the camera to the right)"),
    at: BeatSchema.optional().describe("When the move starts (default: the scene's start, or the end of the previous move)"),
    seconds: n(0.1, 120).optional().describe("How long it takes (default: until the next move or the end of the scene)"),
    easing: EasingSchema.optional().describe("Default inOut (dive: in)"),
  })
  .describe("One camera move");
export type CameraMoveInput = z.infer<typeof CameraMoveSchema>;

export const CameraSchema = z
  .union([CameraMoveSchema, z.array(CameraMoveSchema).min(1).max(4)])
  .describe("The camera in this scene: one move, or up to 4 in a row");
export type CameraInput = z.infer<typeof CameraSchema>;

export type CameraSegment = { start: number; end: number; move: CameraMoveId; from: Pose; to: Pose; easing: Easing; sceneIndex: number };

const merge = (base: Pose, over?: PoseInput): Pose => ({
  target: over?.target ?? base.target,
  yaw: over?.yaw ?? base.yaw,
  pitch: over?.pitch ?? base.pitch,
  zoom: over?.zoom ?? base.zoom,
  fov: over?.fov ?? base.fov,
  shift: over?.shift ?? base.shift,
});

/** End pose of a move from `from`, before the video's explicit `to` is applied. */
function moveDefaults(m: CameraMoveInput, from: Pose, start: Pose): Pose {
  switch (m.move) {
    case "hold":
      return { ...from, yaw: from.yaw + 4 };
    case "push":
      return { ...from, zoom: from.zoom * 1.8 };
    case "pull":
      return { ...from, zoom: from.zoom / 1.8 };
    case "dive":
      return { ...from, zoom: from.zoom * 3, pitch: from.pitch - 8, fov: from.fov + 4 };
    case "orbit":
      return { ...from, yaw: from.yaw + (m.degrees ?? 30) };
    case "truck":
      return { ...from };
    case "return":
      return { ...start };
  }
}

export type CameraScene = { camera?: CameraInput; timing: Pick<SceneTiming, "startFrame" | "endFrame" | "lines"> };

/**
 * The whole video's camera as consecutive segments covering every frame.
 * Moves start from where the camera is unless they set `from`; gaps between
 * moves hold the pose. `return` goes back to the first segment's start pose.
 */
export function cameraSegments(scenes: CameraScene[], fps: number, total: number, opening?: PoseInput): CameraSegment[] {
  const start = merge(DEFAULT_POSE, opening);
  const out: CameraSegment[] = [];
  let pose = start;
  let cursor = 0;
  const hold = (from: number, to: number, sceneIndex: number) => {
    if (to > from) out.push({ start: from, end: to, move: "hold", from: pose, to: pose, easing: "linear", sceneIndex });
  };
  scenes.forEach((s, si) => {
    const moves = s.camera === undefined ? [{ move: "hold" as const }] : Array.isArray(s.camera) ? s.camera : [s.camera];
    moves.forEach((m, mi) => {
      const next = moves[mi + 1];
      const at = Math.max(cursor, m.at !== undefined ? beatFrame(m.at, s.timing, fps) : cursor);
      const nextAt = next?.at !== undefined ? beatFrame(next.at, s.timing, fps) : undefined;
      let end = m.seconds !== undefined ? at + Math.round(m.seconds * fps) : (nextAt ?? s.timing.endFrame);
      if (nextAt !== undefined) end = Math.min(end, nextAt);
      end = Math.min(Math.max(end, at + 1), Math.max(total, at + 1));
      hold(cursor, at, si);
      const from = merge(pose, m.from);
      const to = merge(moveDefaults(m, from, out[0]?.from ?? start), m.to);
      out.push({ start: at, end, move: m.move, from, to, easing: m.easing ?? (m.move === "dive" ? "in" : "inOut"), sceneIndex: si });
      pose = to;
      cursor = end;
    });
    hold(cursor, s.timing.endFrame, si);
    cursor = Math.max(cursor, s.timing.endFrame);
  });
  hold(cursor, total, scenes.length - 1);
  if (out.length === 0) out.push({ start: 0, end: Math.max(1, total), move: "hold", from: start, to: start, easing: "linear", sceneIndex: 0 });
  // The first segment starts the video: make sure frame 0 is covered.
  out[0]!.start = 0;
  return out;
}

/** The segment in effect at a frame and the eased progress through it. */
export function poseAt(segments: CameraSegment[], frame: number): { from: Pose; to: Pose; u: number; segment: CameraSegment } {
  let seg = segments[0]!;
  for (const s of segments) if (frame >= s.start) seg = s;
  const len = Math.max(1, seg.end - seg.start);
  const u = ease(seg.easing, (frame - seg.start) / len);
  return { from: seg.from, to: seg.to, u, segment: seg };
}

/** Linear blend of the numeric fields; zoom blends in log space so pushes feel even. The target is blended by the caller (it may be a part that moves). */
export function blendPose(a: Pose, b: Pose, u: number): Omit<Pose, "target"> {
  const l = (x: number, y: number) => x + (y - x) * u;
  return {
    yaw: l(a.yaw, b.yaw),
    pitch: l(a.pitch, b.pitch),
    zoom: Math.exp(l(Math.log(a.zoom), Math.log(b.zoom))),
    fov: l(a.fov, b.fov),
    shift: [l(a.shift[0], b.shift[0]), l(a.shift[1], b.shift[1])],
  };
}
