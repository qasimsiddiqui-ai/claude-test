import { newId } from "@studio/video-spec";
import { LEGACY_NARRATION } from "../shared/style";
import type { CameraMove, StyleSource } from "../types";
import { checkVersus, VERSUS_LENGTH, VERSUS_TARGET } from "./checks";
import { versusExample } from "./example";
import { versusGuide } from "./guide";
import { VERSUS_ID, VERSUS_VERSION, VersusSpecSchema, type VersusSpec } from "./schema";

export * from "./schema";
export { checkVersus } from "./checks";
export { versusExample } from "./example";

/** Its scenes move on fixed animations; it offers no camera moves to pick. */
const CAMERA_MOVES: CameraMove[] = [];

export const versus: StyleSource<VersusSpec> = {
  id: VERSUS_ID,
  version: VERSUS_VERSION,
  name: "Versus",
  description: "Two contenders (games, products, ideas) face off over a few rounds; each round awards a point, and a verdict names the winner. No images needed: each side has its own colours, font and drawn motif.",
  status: "published",
  legacy: true,
  // The old formats draw only 9:16 (their renderer's layouts are vertical).
  sizes: [{ size: "9:16", lengthSeconds: VERSUS_LENGTH, targetSeconds: VERSUS_TARGET }],
  cameraMoves: CAMERA_MOVES,
  sound: { narration: LEGACY_NARRATION, musicTags: ["epic", "drums", "build-up"], effectTags: ["whoosh", "hit", "bell"] },
  schema: VersusSpecSchema,
  guide: versusGuide,
  example: versusExample,
  check: checkVersus,
  newSpec: (title) => ({
    specVersion: 1,
    format: { id: VERSUS_ID, version: VERSUS_VERSION },
    meta: {
      title,
      fps: 30,
      width: 1080,
      height: 1920,
      timing: { wordsPerSecond: 2.8, minLineSeconds: 0.95, linePauseSeconds: 0.15, endHoldSeconds: 1.3 },
      background: "#0d0b0a",
      subtitleHighlight: "#ffd54a",
      sides: {
        a: { name: "Side A", short: "Side A", tag: "SA", font: "slab", motif: "sunMesa", colors: { primary: "#c8372d", secondary: "#f0dcb8", deep: "#3a0f0b" } },
        b: { name: "Side B", short: "Side B", tag: "SB", font: "serif", motif: "moonPines", colors: { primary: "#8fb3c9", secondary: "#e6eef3", deep: "#0f1d27" } },
      },
    },
    scenes: [
      { id: newId("sc"), type: "hook", kicker: "1 round / 1 winner", lines: [{ id: newId("ln"), text: "Side A or Side B? One round decides." }] },
      {
        id: newId("sc"),
        type: "round",
        title: "Round",
        icon: "star",
        winner: "a",
        a: { detail: "Why A wins" },
        b: { detail: "Why B loses" },
        lines: [
          { id: newId("ln"), text: "Round one: the only round." },
          { id: newId("ln"), text: "Side A does this better than B." },
          { id: newId("ln"), text: "Point, Side A." },
        ],
      },
      { id: newId("sc"), type: "verdict", winner: "a", headline: "wins", lines: [{ id: newId("ln"), text: "Side A wins this one." }] },
    ],
  }),
};
