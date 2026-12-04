// Scripts for the core tests, from the Paper style's example. Every real style
// is a draft until the owner publishes it: videos made in them are pilots, and
// tests of the published-style rules use publishStyles (test-kit.ts).

import { getStyle, imageRefs } from "@studio/formats";

export type PaperScript = {
  meta: { width: number; height: number; fps: number };
  scenes: { id: string; type: string; lines: { id: string; text: string; display?: string }[] }[];
};

/** Paper's example script: narrated, 14 lines, three assets (a data table, an SVG, an image; upload them with addImages). */
export const paperScript = () => structuredClone(getStyle("paper")!.example) as unknown as PaperScript;

/** The asset ids paperScript() uses. */
export const paperAssets = () => imageRefs(getStyle("paper")!.example);

/** Paper's example without the scenes that use assets: Assets is skipped. */
export function paperScriptWithoutAssets(): PaperScript {
  const s = paperScript();
  s.scenes = s.scenes.filter((x) => !JSON.stringify(x).includes('"asset:'));
  return s;
}

/** A line of paperScript() that no anchor points at (s3l1, the title card): safe to rewrite. */
export const freeLine = (s: PaperScript) => s.scenes.find((x) => x.id === "s3")!.lines[0]!;
