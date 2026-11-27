import type { Issue, TimelineOptions } from "@studio/video-spec";
import { checkClosing, checkImageLabels, commonChecks } from "../shared/checks";
import type { ListicleSpec } from "./schema";

export const LISTICLE_LENGTH = { min: 20, max: 60 };
export const LISTICLE_TARGET = { min: 30, max: 50 };

export const checkListicle = (spec: ListicleSpec, opts?: TimelineOptions): Issue[] => {
  const issues: Issue[] = [
    ...commonChecks(spec, LISTICLE_LENGTH, LISTICLE_TARGET, opts),
    ...checkClosing(spec, "outro"),
    ...checkImageLabels(spec, ["background", "image"]),
  ];
  if (spec.scenes[0]?.type !== "hook")
    issues.push({ severity: "warning", code: "listicle.hook_first", message: "Start with a hook scene that names the list.", path: ["scenes", 0, "type"] });
  const items = spec.scenes.map((s, i) => ({ s, i })).filter((x) => x.s.type === "item");
  if (items.length < 3 || items.length > 7)
    issues.push({ severity: items.length < 2 ? "error" : "warning", code: "listicle.item_count", message: `${items.length} items; a countdown works best with 3 to 7.`, path: ["scenes"] });
  // Ranks count down from N to 1 with no gaps or repeats.
  const n = items.length;
  items.forEach(({ s, i }, k) => {
    if (s.type !== "item") return;
    const want = n - k;
    if (s.rank !== want)
      issues.push({
        severity: "error",
        code: "listicle.rank_order",
        message: `Item ${k + 1} of ${n} has rank ${s.rank}; count down from ${n} to 1, so this one should be ${want}.`,
        path: ["scenes", i, "rank"],
        sceneId: s.id,
      });
    if (s.image && s.icon)
      issues.push({ severity: "warning", code: "listicle.icon_ignored", message: "The icon is only drawn when the item has no image.", path: ["scenes", i, "icon"], sceneId: s.id });
  });
  const firstItem = items[0]?.i ?? 0;
  spec.scenes.forEach((s, i) => {
    if (s.type === "hook" && i > firstItem) issues.push({ severity: "error", code: "listicle.hook_after_items", message: "The hook must come before the items.", path: ["scenes", i, "type"], sceneId: s.id });
  });
  return issues;
};
