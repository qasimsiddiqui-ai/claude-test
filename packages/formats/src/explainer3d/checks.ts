import type { Issue, TimelineOptions } from "@studio/video-spec";
import { checkClosing, checkImageLabels, checkItemCues, commonChecks } from "../shared/checks";
import type { Explainer3dSpec } from "./schema";

export const EXPLAINER3D_LENGTH = { min: 20, max: 75 };
export const EXPLAINER3D_TARGET = { min: 30, max: 55 };

export const checkExplainer3d = (spec: Explainer3dSpec, opts?: TimelineOptions): Issue[] => {
  const issues: Issue[] = [
    ...commonChecks(spec, EXPLAINER3D_LENGTH, EXPLAINER3D_TARGET, opts),
    ...checkClosing(spec, "outro"),
    ...checkImageLabels(spec, ["image"]),
    ...checkItemCues(spec, "layers", "layers"),
  ];
  if (spec.scenes[0]?.type !== "hook")
    issues.push({ severity: "warning", code: "explainer3d.hook_first", message: "Open with a hook scene: the title in big 3D type lands the topic in the first seconds.", path: ["scenes", 0, "type"] });
  spec.scenes.forEach((s, i) => {
    if (s.type === "bars") issues.push(...checkBars(s.bars, i, s.id));
    if (s.type === "globe" && !s.place && !s.orbit)
      issues.push({ severity: "error", code: "explainer3d.globe_empty", message: "A globe scene needs a place (a pin) or an orbit (a ring), or both.", path: ["scenes", i], sceneId: s.id });
    // A cue whose beat draws nothing: the line still plays, but nothing happens on it.
    const shows: Record<string, unknown> =
      s.type === "globe" ? { place: s.place, orbit: s.orbit, caption: s.caption ?? s.facts?.length } : s.type === "card" ? { caption: s.caption ?? s.facts?.length } : s.type === "bars" ? { highlight: s.bars.some((b) => b.highlight) } : {};
    s.lines.forEach((l, li) => {
      const cue = (l as { cue?: string }).cue;
      if (cue && cue in shows && !shows[cue])
        issues.push({
          severity: "warning",
          code: "explainer3d.cue_unused",
          message: `This line is cued "${cue}", but the ${s.type} scene has nothing for that beat. Add the field or drop the cue.`,
          path: ["scenes", i, "lines", li, "cue"],
          sceneId: s.id,
          lineId: l.id,
        });
    });
  });
  return issues;
};

/** Below this share of the largest value a column is too thin to read. */
const TINY_BAR = 0.03;

const checkBars = (bars: { label: string; value: number; highlight?: boolean }[], i: number, sceneId: string): Issue[] => {
  const issues: Issue[] = [];
  if (bars.filter((b) => b.highlight).length > 1)
    issues.push({ severity: "error", code: "explainer3d.bars_highlight", message: "Highlight at most one column: it is the one the line cued \"highlight\" talks about.", path: ["scenes", i, "bars"], sceneId });
  const max = Math.max(...bars.map((b) => b.value));
  if (max <= 0) {
    issues.push({ severity: "error", code: "explainer3d.bars_zero", message: "Every value is 0, so there is nothing to draw. Use the reported numbers.", path: ["scenes", i, "bars"], sceneId });
    return issues;
  }
  bars.forEach((b, k) => {
    if (b.value > 0 && b.value / max < TINY_BAR)
      issues.push({
        severity: "warning",
        code: "explainer3d.bar_tiny",
        message: `"${b.label}" (${b.value}) is under ${TINY_BAR * 100}% of the largest value, so its column is a sliver. Compare fewer or closer numbers, or say the gap in a line instead.`,
        path: ["scenes", i, "bars", k, "value"],
        sceneId,
      });
  });
  return issues;
};
