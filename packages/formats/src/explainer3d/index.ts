import { newId } from "@studio/video-spec";
import type { FormatDefinition } from "../types";
import { checkExplainer3d, EXPLAINER3D_LENGTH, EXPLAINER3D_TARGET } from "./checks";
import { explainer3dExample } from "./example";
import { explainer3dGuide } from "./guide";
import { DEFAULT_EXPLAINER3D_THEME, EXPLAINER3D_ID, EXPLAINER3D_VERSION, Explainer3dSpecSchema, type Explainer3dSpec } from "./schema";

export * from "./schema";
export { checkExplainer3d } from "./checks";
export { explainer3dExample } from "./example";

export const explainer3d: FormatDefinition<Explainer3dSpec> = {
  id: EXPLAINER3D_ID,
  version: EXPLAINER3D_VERSION,
  name: "3D explainer",
  description:
    "An explainer drawn in real-time 3D: an extruded-type hook, images on lit 3D cards, exploded layer stacks, growing 3D column charts and a globe with a pin and an orbit, then an outro with a question and credits.",
  lengthSeconds: EXPLAINER3D_LENGTH,
  targetSeconds: EXPLAINER3D_TARGET,
  schema: Explainer3dSpecSchema,
  guide: explainer3dGuide,
  example: explainer3dExample,
  check: checkExplainer3d,
  newSpec: (title) => ({
    specVersion: 1,
    format: { id: EXPLAINER3D_ID, version: EXPLAINER3D_VERSION },
    meta: {
      title,
      fps: 30,
      width: 1080,
      height: 1920,
      timing: { wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.15, endHoldSeconds: 1.5 },
      theme: DEFAULT_EXPLAINER3D_THEME,
    },
    scenes: [
      { id: newId("sc"), type: "hook", kicker: "Explained in 3D", title: title.slice(0, 48), lines: [{ id: newId("ln"), text: `${title.slice(0, 80)}, explained in 3D.` }] },
      {
        id: newId("sc"),
        type: "layers",
        title: "How it is *built*",
        layers: [{ label: "Top part" }, { label: "Middle part" }, { label: "Base" }],
        lines: [
          { id: newId("ln"), text: "Say what the whole thing is made of." },
          { id: newId("ln"), text: "Name the first part and what it does.", cue: "item1" },
        ],
      },
      {
        id: newId("sc"),
        type: "bars",
        title: "By the *numbers*",
        bars: [
          { label: "A", value: 1 },
          { label: "B", value: 2, highlight: true },
        ],
        lines: [{ id: newId("ln"), text: "Compare two numbers from the research brief." }],
      },
      { id: newId("sc"), type: "outro", question: "What would\nyou *ask?*", lines: [{ id: newId("ln"), text: "What would you ask? Tell us below." }] },
    ],
  }),
};
