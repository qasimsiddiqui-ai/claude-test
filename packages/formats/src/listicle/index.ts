import { newId } from "@studio/video-spec";
import { LEGACY_NARRATION } from "../shared/style";
import type { CameraMove, StyleSource } from "../types";
import { checkListicle, LISTICLE_LENGTH, LISTICLE_TARGET } from "./checks";
import { listicleExample } from "./example";
import { listicleGuide } from "./guide";
import { DEFAULT_LISTICLE_THEME, LISTICLE_ID, LISTICLE_VERSION, ListicleSpecSchema, type ListicleSpec } from "./schema";

export * from "./schema";
export { checkListicle } from "./checks";
export { listicleExample } from "./example";

/** Its scenes move on fixed animations; it offers no camera moves to pick. */
const CAMERA_MOVES: CameraMove[] = [];

export const listicle: StyleSource<ListicleSpec> = {
  id: LISTICLE_ID,
  version: LISTICLE_VERSION,
  name: "Top N countdown",
  description: 'A "top N" list counted down to number one: a hook naming the list, one scene per item (rank, title, photo or icon, detail, fact chips), and an outro with a recap question and credits.',
  status: "published",
  legacy: true,
  // The old formats draw only 9:16 (their renderer's layouts are vertical).
  sizes: [{ size: "9:16", lengthSeconds: LISTICLE_LENGTH, targetSeconds: LISTICLE_TARGET }],
  cameraMoves: CAMERA_MOVES,
  sound: { narration: LEGACY_NARRATION, musicTags: ["upbeat", "pop", "countdown"], effectTags: ["whoosh", "pop", "riser"] },
  schema: ListicleSpecSchema,
  guide: listicleGuide,
  example: listicleExample,
  check: checkListicle,
  newSpec: (title) => {
    const item = (rank: number) => ({
      id: newId("sc"),
      type: "item" as const,
      rank,
      title: `Item ${rank}`,
      lines: [{ id: newId("ln"), text: `Number ${rank}: say what this item is.` }],
    });
    return {
      specVersion: 1,
      format: { id: LISTICLE_ID, version: LISTICLE_VERSION },
      meta: {
        title,
        fps: 30,
        width: 1080,
        height: 1920,
        timing: { wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.15, endHoldSeconds: 1.5 },
        theme: DEFAULT_LISTICLE_THEME,
      },
      scenes: [
        { id: newId("sc"), type: "hook", kicker: "Top 3", title: title.slice(0, 60), lines: [{ id: newId("ln"), text: `${title.slice(0, 80)}, counted down.` }] },
        item(3),
        item(2),
        item(1),
        { id: newId("sc"), type: "outro", question: "Which one\nwould you *pick?*", lines: [{ id: newId("ln"), text: "Which one would you pick? Tell us below." }] },
      ],
    };
  },
};
