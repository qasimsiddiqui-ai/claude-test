import type { Issue, TimelineOptions } from "@studio/video-spec";
import { checkClosing, checkImageLabels, checkItemCues, commonChecks } from "../shared/checks";
import type { NewsSpec } from "./schema";

export const NEWS_LENGTH = { min: 25, max: 60 };
export const NEWS_TARGET = { min: 30, max: 45 };

export const checkNews = (spec: NewsSpec, opts?: TimelineOptions): Issue[] => {
  const issues: Issue[] = [
    ...commonChecks(spec, NEWS_LENGTH, NEWS_TARGET, opts),
    ...checkClosing(spec, "closing"),
    ...checkImageLabels(spec, ["background", "image"]),
    ...checkItemCues(spec, "photo", "items"),
    ...checkItemCues(spec, "timeline", "items"),
    ...checkItemCues(spec, "chart", "points"),
  ];
  spec.scenes.forEach((s, i) => {
    const at = (field: string) => ({ path: ["scenes", i, field], sceneId: s.id });
    if (s.type === "stat") {
      const lower = [s.people, s.tags, s.chart, s.dots].filter(Boolean).length;
      if (lower > 1)
        issues.push({ severity: "error", code: "news.stat_lower_block", message: "A stat scene shows one of people, tags, chart or dots, not several.", ...at("people") });
      if (s.dots && s.dots.lit > s.dots.count)
        issues.push({ severity: "error", code: "news.dots_lit", message: `dots.lit (${s.dots.lit}) is more than dots.count (${s.dots.count}).`, ...at("dots") });
      if (s.countUp && !/^\D*[\d,.]+/.test(s.value))
        issues.push({ severity: "warning", code: "news.count_up", message: `countUp needs a value that starts with a number ("${s.value}").`, ...at("countUp") });
    }
    if ((s.type === "headline" || s.type === "closing" || s.type === "profile") && s.illustration === "astronaut" && "image" in s && s.image)
      issues.push({ severity: "warning", code: "news.astronaut_with_photo", message: "The astronaut figure stands in for a person with no photo; this scene also has an image.", ...at("illustration") });
    if (s.type === "profile" && !s.image && !s.note)
      issues.push({
        severity: "warning",
        code: "news.profile_note",
        message: 'This profile draws the astronaut figure instead of a photo. Add note: "Illustration: no photo available" so it is not mistaken for the person.',
        ...at("note"),
      });
  });
  return issues;
};
