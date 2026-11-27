// Scene-relative view of the @studio/video-spec timeline, in the shape the
// scene components were written against: line start/end are frames relative
// to the scene, `from`/`duration` are the scene's global frames.

import type { Timeline as SpecTimeline, VideoSpec } from "@studio/video-spec";

export type TimedLine = {
  id: string;
  text: string;
  cue?: string;
  start: number; // frame, relative to the scene
  end: number; // frame the line stops being spoken (excl. pause), relative to the scene
};

export type TimedScene<S> = {
  scene: S;
  index: number;
  from: number; // global frame
  duration: number;
  lines: TimedLine[];
};

export type Timeline<S> = {
  fps: number;
  total: number;
  /** Frames of the pause after each line (subtitles stay up through it). */
  pause: number;
  scenes: TimedScene<S>[];
};

export const toSceneTimeline = <S extends VideoSpec["scenes"][number]>(spec: { scenes: S[]; meta: VideoSpec["meta"] }, t: SpecTimeline): Timeline<S> => ({
  fps: t.fps,
  total: t.totalFrames,
  pause: Math.round((spec.meta.timing?.linePauseSeconds ?? 0.15) * t.fps),
  scenes: t.scenes.map((st, index) => {
    const scene = spec.scenes[index]!;
    return {
      scene,
      index,
      from: st.startFrame,
      duration: st.endFrame - st.startFrame,
      lines: st.lines.map((l, i) => ({
        id: l.lineId,
        text: l.text,
        cue: scene.lines[i]?.cue,
        start: l.startFrame - st.startFrame,
        end: l.endFrame - st.startFrame,
      })),
    };
  }),
});

export const lineText = (l: { text: string } | string) => (typeof l === "string" ? l : l.text);

// A later beat that would land on the same line as an earlier one starts
// halfway through that line instead, so the two never collide.
export const afterBeat = (lines: TimedLine[], earlier: number, later: number) => {
  if (later > earlier) return later;
  const l = lines.find((x) => x.start === earlier) ?? lines[lines.length - 1]!;
  return earlier + Math.round((l.end - l.start) / 2);
};

// Frame (relative to the scene) at which a visual beat starts: the line with a
// matching cue, else the line at `fallbackIndex` (clamped; negative counts from the end).
export const beatFrame = (lines: TimedLine[], cue: string, fallbackIndex: number) => {
  const byCue = lines.find((l) => l.cue === cue);
  if (byCue) return byCue.start;
  const i = Math.max(0, Math.min(lines.length - 1, fallbackIndex < 0 ? lines.length + fallbackIndex : fallbackIndex));
  return lines[i]!.start;
};
