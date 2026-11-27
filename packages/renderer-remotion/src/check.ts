// Layout problems specific to this renderer: display text that the fitted type
// would draw too small to read on a phone. Runs on the plain spec (no React).

import { stripMarkup, type Issue, type VideoSpec } from "@studio/video-spec";
import { SUPPORTED_FORMATS } from "./remotion/supported";

// Same estimate as fitDisplay() in the news compositions: Anton, ~0.47 em per character.
const DISPLAY_CHAR_EM = 0.47;
const fitDisplay = (line: string, width: number, max: number) => Math.min(max, Math.floor(width / (Math.max(1, stripMarkup(line).length) * DISPLAY_CHAR_EM)));

/** Display fields per format and scene type: [field, box width, max size, min readable size]. */
const DISPLAY_FIELDS: Record<string, Record<string, [string, number, number, number][]>> = {
  news: {
    headline: [["title", 940, 220, 90]],
    profile: [["name", 940, 128, 70]],
    photo: [["title", 940, 120, 64]],
    chart: [["title", 940, 110, 60]],
    timeline: [["title", 940, 120, 64]],
    closing: [["question", 940, 150, 80]],
  },
  listicle: {
    hook: [["title", 940, 230, 90]],
    item: [["title", 560, 130, 60]],
    outro: [["question", 940, 140, 80]],
  },
};

export const checkLayout = (spec: VideoSpec): Issue[] => {
  const supported = SUPPORTED_FORMATS.find((f) => f.id === spec.format.id);
  if (!supported || !supported.versions.includes(spec.format.version))
    return [
      {
        severity: "error",
        code: "renderer.unsupported_format",
        message: `The Remotion renderer cannot draw format ${spec.format.id} v${spec.format.version}. Update the worker.`,
        path: ["format"],
      },
    ];
  const issues: Issue[] = [];
  const fields = DISPLAY_FIELDS[spec.format.id] ?? {};
  spec.scenes.forEach((scene, si) => {
    for (const [field, width, max, min] of fields[scene.type] ?? []) {
      const value = (scene as Record<string, unknown>)[field];
      if (typeof value !== "string") continue;
      value.split("\n").forEach((line) => {
        const size = fitDisplay(line, width, max);
        if (size < min)
          issues.push({
            severity: "warning",
            code: "layout.display_text_small",
            message: `"${stripMarkup(line)}" in ${scene.type}.${field} is drawn at ${size} px (below ${min} px). Break it with "\\n" or shorten it.`,
            path: ["scenes", si, field],
            sceneId: scene.id,
          });
      });
    }
  });
  return issues;
};
