import { assetRefs, buildTimeline, checkSubtitles, hasEmoji, type Issue, type SubtitleCheckOptions, type TimelineOptions, type VideoSpec } from "@studio/video-spec";

export type LengthRange = { min: number; max: number };

/** Length must be inside `range` (error); outside `target` is a warning. */
export const checkLength = (spec: VideoSpec, range: LengthRange, target: LengthRange | undefined, opts?: TimelineOptions): Issue[] => {
  const t = buildTimeline(spec, opts);
  const s = t.totalFrames / t.fps;
  const sec = s.toFixed(1);
  if (s < range.min)
    return [{ severity: "error", code: "length.too_short", message: `The video runs ${sec} s; this format needs at least ${range.min} s. Add lines or scenes.`, path: ["scenes"] }];
  if (s > range.max)
    return [{ severity: "error", code: "length.too_long", message: `The video runs ${sec} s; this format allows at most ${range.max} s. Cut lines or scenes.`, path: ["scenes"] }];
  if (target && (s < target.min || s > target.max))
    return [{ severity: "warning", code: "length.off_target", message: `The video runs ${sec} s; ${target.min}-${target.max} s works best for this format.`, path: ["scenes"] }];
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

/** Scene types that must come last, and that must carry credits when the video uses any image. */
export const checkClosing = (spec: VideoSpec, closingType: string, creditsField = "credits"): Issue[] => {
  const issues: Issue[] = [];
  const last = spec.scenes.length - 1;
  spec.scenes.forEach((s, i) => {
    if (s.type === closingType && i !== last)
      issues.push({ severity: "error", code: "structure.closing_not_last", message: `The ${closingType} scene must be the last scene.`, path: ["scenes", i, "type"], sceneId: s.id });
  });
  const closing = spec.scenes[last];
  if (!closing || closing.type !== closingType) {
    issues.push({ severity: "error", code: "structure.closing_missing", message: `End the video with a ${closingType} scene.`, path: ["scenes", last] });
    return issues;
  }
  const usesImages = assetRefs({ meta: spec.meta, scenes: spec.scenes }).length > 0;
  const credits = (closing as Record<string, unknown>)[creditsField];
  if (usesImages && (typeof credits !== "string" || credits.trim().length < 8))
    issues.push({
      severity: "error",
      code: "credits.missing",
      message: `The video uses images, so the ${closingType} scene needs a "${creditsField}" line naming their authors and licences, e.g. "Images: A. Author / Wikimedia Commons, CC BY-SA 4.0".`,
      path: ["scenes", last, creditsField],
      sceneId: closing.id,
    });
  return issues;
};

/** Photos (not cut-outs) without an honest-use label give a warning. */
export const checkImageLabels = (spec: VideoSpec, fields: string[]): Issue[] => {
  const issues: Issue[] = [];
  spec.scenes.forEach((s, i) => {
    for (const f of fields) {
      const img = (s as Record<string, unknown>)[f] as { label?: string; treatment?: string; src?: string } | undefined;
      if (!img || typeof img !== "object" || img.treatment === "cutout" || img.label) continue;
      issues.push({
        severity: "warning",
        code: "image.label_missing",
        message: `This ${f} image has no label. If it is an archive or generic picture that could be mistaken for the event itself, label it (e.g. "Archive: ..."); if it shows the subject itself, a label like "Name, 2026" still helps.`,
        path: ["scenes", i, f, "label"],
        sceneId: s.id,
      });
    }
  });
  return issues;
};

/** A cue like "item3" that points past the scene's items. */
export const checkItemCues = (spec: VideoSpec, sceneType: string, itemsField: string): Issue[] => {
  const issues: Issue[] = [];
  spec.scenes.forEach((s, si) => {
    if (s.type !== sceneType) return;
    const n = ((s as Record<string, unknown>)[itemsField] as unknown[] | undefined)?.length ?? 0;
    s.lines.forEach((l, li) => {
      const m = l.cue?.match(/^item(\d+)$/);
      if (m && Number(m[1]) > n)
        issues.push({
          severity: "error",
          code: "cue.no_such_item",
          message: `Cue "${l.cue}" points at item ${m[1]}, but this ${sceneType} scene has ${n} ${itemsField}.`,
          path: ["scenes", si, "lines", li, "cue"],
          sceneId: s.id,
          lineId: l.id,
        });
    });
  });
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

export const commonChecks = (
  spec: VideoSpec,
  range: LengthRange,
  target: LengthRange | undefined,
  opts?: TimelineOptions,
  subtitles?: SubtitleCheckOptions,
): Issue[] => [
  ...checkLength(spec, range, target, opts),
  ...checkSubtitles(spec, subtitles),
  ...checkNoEmoji(spec),
  ...checkHook(spec, 3.5, opts),
];
