import type { LineTiming, RenderClip, SceneTiming, Timeline, TimelineOptions, Timing, VideoSpec, WordFrame } from "./types";
import { spokenWords } from "./text";
import { resolveAnchor } from "./anchors";
import { alignWordTimings, estimateWordTimings, type WordTiming } from "./words";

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
 *
 * Every line also gets its spoken words in frames: from the clip's word
 * timings (`opts.lineWords`) when there are some, else spread over the line at
 * reading pace (estimateWordTimings).
 *
 * A scene with a `start` anchor starts where the anchor resolves (a word of
 * its own or the previous scene's lines), and the previous scene ends there:
 * the cut moves, the narration does not. Each scene keeps at least one frame.
 */
export const buildTimeline = (spec: VideoSpec, opts: TimelineOptions = {}): Timeline => {
  const fps = spec.meta?.fps ?? DEFAULT_FPS;
  const timing = resolveTiming(spec.meta);
  const durations = opts.lineDurationsMs ?? {};
  const measured = opts.lineWords ?? {};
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
      const startFrame = cursor + start;
      const given = fromAudio ? measured[line.id] : undefined;
      const wordsFromAudio = Boolean(given?.length);
      const timings = wordsFromAudio ? alignWordTimings(line.text, given, ms!) : estimateWordTimings(line.text, ((fromAudio ? ms! : (len * 1000) / fps)));
      const display = (line as { display?: unknown }).display;
      return {
        lineId: line.id,
        sceneId: scene.id,
        text: line.text,
        ...(typeof display === "string" ? { display } : {}),
        startFrame,
        endFrame: startFrame + len,
        fromAudio,
        words: wordFrames(timings, startFrame, startFrame + len, fps),
        wordsFromAudio,
      };
    });
    const hold = scene.holdSeconds ?? (isLast ? timing.endHoldSeconds : SCENE_DEFAULT_HOLD_SECONDS);
    const duration = t + Math.round(hold * fps);
    scenes.push({ sceneId: scene.id, type: scene.type, startFrame: cursor, endFrame: cursor + duration, lines });
    cursor += duration;
  });

  const timeline: Timeline = { fps, totalFrames: cursor, scenes };
  // Scene start anchors move the cut between a scene and the one before it.
  spec.scenes.forEach((scene, k) => {
    const anchor = (scene as { start?: Parameters<typeof resolveAnchor>[1] }).start;
    if (k === 0 || !anchor) return;
    const r = resolveAnchor(timeline, anchor);
    if (!r) return;
    const prev = scenes[k - 1]!;
    const cur = scenes[k]!;
    const frame = Math.max(prev.startFrame + 1, Math.min(cur.endFrame - 1, r.frame));
    prev.endFrame = frame;
    cur.startFrame = frame;
  });
  return timeline;
};

/** Word timings (ms from the line start) as absolute frames inside the line: each at least one frame, in order. */
const wordFrames = (timings: WordTiming[], lineStart: number, lineEnd: number, fps: number): WordFrame[] =>
  timings.map((w) => {
    const startFrame = Math.min(Math.max(lineStart + Math.round((w.startMs / 1000) * fps), lineStart), Math.max(lineEnd - 1, lineStart));
    const endFrame = Math.max(startFrame + 1, Math.min(lineStart + Math.round((w.endMs / 1000) * fps), lineEnd));
    return { word: w.word, startFrame, endFrame };
  });

/** Timeline options from a renderer's clips: their lengths and word timings. */
export const clipTimelineOptions = (audio: Record<string, Pick<RenderClip, "durationMs" | "words">> | undefined): TimelineOptions => {
  const entries = Object.entries(audio ?? {});
  return {
    lineDurationsMs: Object.fromEntries(entries.map(([id, a]) => [id, a.durationMs])),
    lineWords: Object.fromEntries(entries.filter(([, a]) => a.words?.length).map(([id, a]) => [id, a.words!])),
  };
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
