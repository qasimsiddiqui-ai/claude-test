import type { LineTiming, SceneTiming, Timeline, TimelineOptions, Timing, VideoSpec } from "./types";
import { spokenWords } from "./text";

export const DEFAULT_TIMING: Timing = {
  wordsPerSecond: 2.8,
  minLineSeconds: 1.2,
  linePauseSeconds: 0.15,
  endHoldSeconds: 1.5,
};
export const DEFAULT_FPS = 30;

/** Gap before the first line of every scene except the first. */
export const SCENE_LEAD_IN_SECONDS = 0.2;
/** Hold after the last line of a scene that sets no holdSeconds (the last scene uses endHoldSeconds). */
export const SCENE_DEFAULT_HOLD_SECONDS = 0.15;

/** Timing with defaults filled in, for specs that were not parsed through the schema. */
export const resolveTiming = (meta: { timing?: Partial<Timing> } | undefined): Timing => ({
  ...DEFAULT_TIMING,
  ...Object.fromEntries(Object.entries(meta?.timing ?? {}).filter(([, v]) => typeof v === "number")),
});

/** Seconds a line is on screen when it has no audio clip: reading pace, at least minLineSeconds. */
export const readingSeconds = (text: string, timing: Timing) =>
  Math.max(timing.minLineSeconds, spokenWords(text) / timing.wordsPerSecond);

/**
 * Frame timings for every scene and line. The same function drives subtitles
 * in every renderer, the length checks and the composition length.
 *
 * - A line lasts its audio clip (`opts.lineDurationsMs[lineId]`, rounded up to
 *   whole frames) when there is one, else reading pace (words / wordsPerSecond,
 *   at least minLineSeconds).
 * - linePauseSeconds follows every line.
 * - Every scene but the first starts with a 0.2 s lead-in.
 * - A scene ends with its holdSeconds, else 0.15 s; the last scene with
 *   endHoldSeconds unless it sets holdSeconds.
 *
 * `LineTiming.endFrame` is when the line stops being spoken (the pause is not
 * included); a subtitle stays up until the next line starts.
 */
export const buildTimeline = (spec: VideoSpec, opts: TimelineOptions = {}): Timeline => {
  const fps = spec.meta?.fps ?? DEFAULT_FPS;
  const timing = resolveTiming(spec.meta);
  const durations = opts.lineDurationsMs ?? {};
  const pause = Math.round(timing.linePauseSeconds * fps);
  const scenes: SceneTiming[] = [];
  let cursor = 0;

  spec.scenes.forEach((scene, index) => {
    const isLast = index === spec.scenes.length - 1;
    let t = index === 0 ? 0 : Math.round(SCENE_LEAD_IN_SECONDS * fps);
    const lines: LineTiming[] = scene.lines.map((line) => {
      const ms = durations[line.id];
      const fromAudio = typeof ms === "number" && Number.isFinite(ms) && ms > 0;
      const len = fromAudio ? Math.max(1, Math.ceil((ms / 1000) * fps)) : Math.round(readingSeconds(line.text, timing) * fps);
      const start = t;
      t = start + len + pause;
      return { lineId: line.id, sceneId: scene.id, text: line.text, startFrame: cursor + start, endFrame: cursor + start + len, fromAudio };
    });
    const hold = scene.holdSeconds ?? (isLast ? timing.endHoldSeconds : SCENE_DEFAULT_HOLD_SECONDS);
    const duration = t + Math.round(hold * fps);
    scenes.push({ sceneId: scene.id, type: scene.type, startFrame: cursor, endFrame: cursor + duration, lines });
    cursor += duration;
  });

  return { fps, totalFrames: cursor, scenes };
};

export const estimateDurationSeconds = (spec: VideoSpec, opts: TimelineOptions = {}) => {
  const t = buildTimeline(spec, opts);
  return t.totalFrames / t.fps;
};

/** The line timing in effect at `frame` (from its start until the next line starts), if any. */
export const lineAt = (timeline: Timeline, frame: number, pauseFrames: number): LineTiming | undefined => {
  let found: LineTiming | undefined;
  for (const s of timeline.scenes)
    for (const l of s.lines) if (frame >= l.startFrame && frame < l.endFrame + pauseFrames) found = l;
  return found;
};

/** Representative frames: the middle of each scene's first line. */
export const representativeFrames = (timeline: Timeline): number[] =>
  timeline.scenes.map((s) => {
    const l = s.lines[0];
    return l ? Math.floor((l.startFrame + l.endFrame) / 2) : s.startFrame;
  });
