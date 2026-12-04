import { newId } from "@studio/video-spec";
import type { CameraMove, StyleSource } from "../types";
import { CAMERA_MOVE_INFO } from "./camera";
import { checkPixelMachine, PIXEL_MACHINE_LENGTHS } from "./checks";
import { pixelMachineExample } from "./example";
import { pixelMachineGuide } from "./guide";
import { PALETTE, ROLE_IDS, ROLES } from "./palette";
import { PADLOCK } from "./padlock";
import { PARTS_LIMITS, partsJsonSchema, partsKitInfo, summarizeParts, validatePartsObject } from "./parts";
import { PIXEL_MACHINE_ID, PIXEL_MACHINE_VERSION, PixelMachineSpecSchema, type PixelMachineSpec } from "./schema";
import { PIXEL_MACHINE_SOUND, PIXEL_MACHINE_SOUND_RECIPE } from "./sound";
import { describeModel, modelObject } from "./model";
import { readModelStructure } from "@studio/assets";
import { SFX_KINDS } from "./schedule";

export * from "./schema";
export * from "./parts";
export * from "./camera";
export * from "./schedule";
export * from "./layout";
export * from "./font";
export * from "./time";
export { PALETTE, ROLES, ROLE_IDS, type Role, type RoleLook, type Ramp } from "./palette";
export { checkPixelMachine, checkObjectRefs, PIXEL_MACHINE_LENGTHS, BAR_SECONDS } from "./checks";
export { pixelMachineExample, rsaExample } from "./example";
export { PADLOCK } from "./padlock";
export { MODEL_RADIUS, COLOR_ROLES, roleForMaterial, materialColor, modelObject, modelObjectFromBytes, describeModel, partIdFor, objectFileKind, type ModelObject, type RoleChoice } from "./model";
export { pixelPalette, pixelate, SVG_PIXEL_COLORS } from "./picture";
export { PIXEL_MACHINE_RECIPE, PIXEL_MACHINE_SOUND, PIXEL_MACHINE_SOUND_RECIPE, chiptuneFromRecipe, type SoundRecipe } from "./sound";

/** Asset id of the example's object in the renderer's fixtures. */
export const EXAMPLE_OBJECT_ID = "pixel-padlock";

const CAMERA_MOVES: CameraMove[] = CAMERA_MOVE_INFO.map((m) => ({ ...m, usedBy: ["<scene>.camera"] }));

export const pixelMachine: StyleSource<PixelMachineSpec> = {
  id: PIXEL_MACHINE_ID,
  version: PIXEL_MACHINE_VERSION,
  name: "Pixel Machine",
  description:
    "A slow-motion, one-shot trip into an everyday machine: cel-shaded pixel art, exploded and x-ray views with callout labels, a retro HUD, numbered question chapters, chiptune and a seamless loop. No narration.",
  status: "draft",
  legacy: false,
  sizes: (["9:16", "16:9", "1:1"] as const).map((size) => ({ size, ...PIXEL_MACHINE_LENGTHS[size] })),
  cameraMoves: CAMERA_MOVES,
  sound: PIXEL_MACHINE_SOUND,
  soundRecipe: PIXEL_MACHINE_SOUND_RECIPE,
  effectCues: SFX_KINDS,
  restyleNotes(kind, bytes, name) {
    if (kind === "svg") return { notes: ["Shown with a scene's `pictures`: rasterised on the style's pixel grid, every colour snapped to the palette, outlined in ink. Flat fills read best; strokes thinner than a pixel are thickened."], issues: [] };
    const s = readModelStructure(bytes);
    if (!s) return null;
    const m = modelObject(s, name);
    return {
      notes: ["Use it as meta.object. The style replaces its materials with palette roles, scales it to fit and explodes it by node.", ...describeModel(m, s.materials)],
      issues: m.issues,
    };
  },
  palette: { colors: PALETTE, roles: ROLE_IDS.map((r) => ({ role: r, description: ROLES[r].description, ramp: ROLES[r].ramp })) },
  partsKit: partsKitInfo() as NonNullable<StyleSource["partsKit"]>,
  assets: [
    {
      kind: "parts",
      contentType: "application/json",
      maxBytes: PARTS_LIMITS.maxBytes,
      description: "A parts-kit object: the machine, assembled from the kit's parts as JSON, each part with a palette role. Restyled at render.",
      schema: partsJsonSchema,
      example: { id: EXAMPLE_OBJECT_ID, name: PADLOCK.name, value: PADLOCK },
      check(value) {
        const r = validatePartsObject(value);
        return { ok: r.ok, issues: r.issues, summary: r.object ? summarizeParts(r.object) : undefined };
      },
    },
  ],
  schema: PixelMachineSpecSchema,
  guide: pixelMachineGuide,
  example: pixelMachineExample,
  check: checkPixelMachine,
  newSpec: (title) => ({
    specVersion: 1,
    format: { id: PIXEL_MACHINE_ID, version: PIXEL_MACHINE_VERSION },
    meta: {
      title,
      fps: 30,
      width: 1080,
      height: 1920,
      timing: { wordsPerSecond: 2.2, minLineSeconds: 1.7, linePauseSeconds: 0.2, endHoldSeconds: 1.0 },
      object: `asset:${EXAMPLE_OBJECT_ID}`,
      handle: "@SHORTS.STUDIO",
      hud: { tag: "REAL SPEED", plate: "MOTOR RPM", counter: 15360, gauge: 12, icon: "bolt" },
    },
    scenes: [
      { id: newId("sc"), type: "hook", title: "HOW DOES A\n*MACHINE* WORK?", lines: [{ id: newId("ln"), text: "A SHOCKING NUMBER HERE" }] },
      {
        id: newId("sc"),
        type: "machine",
        title: "TOO FAST TO SEE",
        camera: { move: "dive" },
        workshop: { to: false, at: "start+0.8" },
        hud: { steps: [{ tag: "2X SLOWER", counter: 7680, gauge: 11 }, { tag: "4X SLOWER", counter: 3840, gauge: 10 }] },
        lines: [{ id: newId("ln"), text: "SO SLOW IT DOWN" }],
      },
      { id: newId("sc"), type: "chapter", number: 1, question: "WHAT *SPINS* IT?", camera: { move: "orbit" }, lines: [{ id: newId("ln"), text: "A FIVE WORD ANSWER HERE" }] },
      { id: newId("sc"), type: "stat", title: "ONE BIG *STAT*", workshop: true, lines: [{ id: newId("ln"), text: "THE STAT IN A RIBBON" }] },
      { id: newId("sc"), type: "follow", lines: [{ id: newId("ln"), text: "WHAT SHOULD WE OPEN NEXT?" }] },
    ],
  }),
};
