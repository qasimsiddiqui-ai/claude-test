import { buildTimeline, hasEmoji, type Issue, type TimelineOptions, type VideoSpec } from "@studio/video-spec";

export type LengthRange = { min: number; max: number };

/** Length must be inside `range` (error); outside `target` is a warning. */
export const checkLength = (spec: VideoSpec, range: LengthRange, target: LengthRange | undefined, opts?: TimelineOptions): Issue[] => {
  const t = buildTimeline(spec, opts);
  const s = t.totalFrames / t.fps;
  const sec = s.toFixed(1);
  if (s < range.min)
    return [{ severity: "error", code: "length.too_short", message: `The video runs ${sec} s; this style needs at least ${range.min} s. Add lines or scenes.`, path: ["scenes"] }];
  if (s > range.max)
    return [{ severity: "error", code: "length.too_long", message: `The video runs ${sec} s; this style allows at most ${range.max} s. Cut lines or scenes.`, path: ["scenes"] }];
  if (target && (s < target.min || s > target.max))
    return [{ severity: "warning", code: "length.off_target", message: `The video runs ${sec} s; ${target.min}-${target.max} s works best for this style.`, path: ["scenes"] }];
  return [];
};

/** No emoji in any on-screen text (meta and scenes). */
export const checkNoEmoji = (spec: VideoSpec): Issue[] => {
  const issues: Issue[] = [];
  const walk = (v: unknown, path: (string | number)[]) => {
    if (typeof v === "string") {
      // Line text is covered by checkSubtitles.
      if (hasEmoji(v) && !(path.at(-1) === "text" && path.at(-3) === "lines"))
        issues.push({ severity: "error", code: "text.emoji", message: `Remove the emoji: there is no emoji font on the render machine ("${v}").`, path });
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i]));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, [...path, k]);
  };
  walk(spec.meta, ["meta"]);
  walk(spec.scenes, ["scenes"]);
  return issues;
};

/** The first subtitle should land the hook fast. */
export const checkHook = (spec: VideoSpec, maxSeconds = 3.5, opts?: TimelineOptions): Issue[] => {
  const t = buildTimeline(spec, opts);
  const first = t.scenes[0]?.lines[0];
  if (!first) return [];
  const s = (first.endFrame - first.startFrame) / t.fps;
  return s > maxSeconds
    ? [{ severity: "warning", code: "structure.slow_hook", message: `The first line takes ${s.toFixed(1)} s. Land the hook within about 2-3 s: shorten the first line.`, path: ["scenes", 0, "lines", 0, "text"], sceneId: first.sceneId, lineId: first.lineId }]
    : [];
};
