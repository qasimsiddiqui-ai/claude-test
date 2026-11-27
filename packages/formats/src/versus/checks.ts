import type { Issue, TimelineOptions } from "@studio/video-spec";
import { commonChecks } from "../shared/checks";
import type { VersusSpec } from "./schema";

export const VERSUS_LENGTH = { min: 10, max: 60 };
export const VERSUS_TARGET = { min: 25, max: 50 };
/** Versus keeps short punch lines ("Point, Witcher."), so 2-9 words. */
export const VERSUS_WORDS = { min: 2, max: 9 };

export const checkVersus = (spec: VersusSpec, opts?: TimelineOptions): Issue[] => {
  const issues: Issue[] = [...commonChecks(spec, VERSUS_LENGTH, VERSUS_TARGET, opts, { words: VERSUS_WORDS })];
  const score = { a: 0, b: 0 };
  let rounds = 0;
  spec.scenes.forEach((s) => {
    if (s.type === "round") {
      rounds += 1;
      score[s.winner] += 1;
    }
  });
  if (rounds === 0) issues.push({ severity: "error", code: "versus.no_rounds", message: "A versus video needs at least one round scene.", path: ["scenes"] });
  spec.scenes.forEach((s, i) => {
    if (s.type !== "verdict") return;
    const at = { sceneId: s.id };
    const tied = score.a === score.b;
    if (!tied && score[s.winner] < score[s.winner === "a" ? "b" : "a"])
      issues.push({
        severity: "error",
        code: "versus.verdict_contradicts_score",
        message: `The rounds score ${score.a}-${score.b}, but the verdict names side ${s.winner} as winner.`,
        path: ["scenes", i, "winner"],
        ...at,
      });
    if (tied && !s.tiebreaker)
      issues.push({ severity: "warning", code: "versus.tie_without_tiebreaker", message: `The rounds are tied ${score.a}-${score.b}; add a tiebreaker to justify the winner.`, path: ["scenes", i, "tiebreaker"], ...at });
    if (!tied && s.tiebreaker)
      issues.push({ severity: "warning", code: "versus.needless_tiebreaker", message: `The rounds are not tied (${score.a}-${score.b}); the tiebreaker is not needed.`, path: ["scenes", i, "tiebreaker"], ...at });
  });
  const verdicts = spec.scenes.filter((s) => s.type === "verdict").length;
  if (verdicts !== 1) issues.push({ severity: verdicts ? "error" : "warning", code: "versus.verdict_count", message: `Use exactly one verdict scene (found ${verdicts}).`, path: ["scenes"] });
  return issues;
};
