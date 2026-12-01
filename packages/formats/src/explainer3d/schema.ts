import { z } from "zod";
import { cuedSceneBase, FactSchema, HEX_COLOR, ImageSchema, itemCues, sceneBase, specSchema } from "../shared/schema";

export const EXPLAINER3D_ID = "explainer3d";
export const EXPLAINER3D_VERSION = 1;

export const Explainer3dThemeSchema = z
  .strictObject({
    bg: HEX_COLOR.describe("Darkest background (the studio void behind the 3D objects)"),
    deep: HEX_COLOR.describe("Panels, the globe's oceans, the darker layers and bars"),
    accent: HEX_COLOR.describe("Key light colour: subtitle key word, kicker, bars, pins, the active layer"),
    accent2: HEX_COLOR.describe("Second highlight: the highlighted bar, the orbit"),
    light: HEX_COLOR.describe("Light text, land dots on the globe, duotone highlights"),
  })
  .describe("Palette of the video");
export type Explainer3dTheme = z.infer<typeof Explainer3dThemeSchema>;
export const DEFAULT_EXPLAINER3D_THEME: Explainer3dTheme = { bg: "#05070f", deep: "#13203f", accent: "#4cc9ff", accent2: "#ff8a3d", light: "#e8efff" };

const title = (max: number) =>
  z.string().min(1).max(max).describe('Headline at the top of the scene in display type; "\\n" breaks it into two lines, *word* colours a word');
const caption = z.string().min(1).max(90).optional().describe('One or two short sentences under the 3D object. Arrives on line 2, or on the line cued "caption"');
const facts = z.array(FactSchema).max(3).optional().describe("Up to 3 fact chips; they arrive with the caption");
const source = z.string().min(1).max(60).optional().describe('Attribution of the numbers or facts, e.g. "Source: NASA"');

export const HookSceneSchema = z
  .strictObject({
    ...sceneBase("hook"),
    kicker: z.string().min(1).max(28).optional().describe('Small uppercase label above the title, e.g. "Explained in 3D"'),
    title: z.string().min(1).max(48).describe('The hook in huge extruded type: 1-3 lines of up to ~11 characters separated by "\\n"; *word* colours a word'),
    image: ImageSchema.optional().describe("The subject on a thick 3D card that swings in under the title. Without it, a glass emblem is drawn"),
  })
  .describe("Hook: huge extruded title over a 3D card of the subject (or a glass emblem) that swings into place");

export const CardSceneSchema = z
  .strictObject({
    ...cuedSceneBase("card", ["caption"] as const),
    title: title(40),
    image: ImageSchema.describe('The picture on the 3D card. treatment "cutout" stands a transparent PNG on a lit pedestal instead of a card'),
    move: z
      .enum(["orbit", "push", "tilt"])
      .optional()
      .describe("Camera move: orbit (default: the camera circles the card a little), push (slow dolly in), tilt (the card tips back like a page)"),
    caption,
    facts,
    source,
  })
  .describe("An image on a thick, lit 3D card (or a cut-out on a pedestal) with a camera move, a title, a caption and fact chips");

export const LayerSchema = z.strictObject({
  label: z.string().min(1).max(20).describe("Name of the part, in display type"),
  detail: z.string().min(1).max(40).optional().describe('Short line under the label, e.g. "Core module, 2021"'),
});

export const LayersSceneSchema = z
  .strictObject({
    ...cuedSceneBase("layers", itemCues(5)),
    title: title(40),
    layers: z.array(LayerSchema).min(2).max(5).describe("The parts, top to bottom. Each slab slides out of the stack on its beat"),
    source,
  })
  .describe("Exploded view: a stack of 3D slabs that separates one part at a time, each with its label");

export const BarSchema = z.strictObject({
  label: z.string().min(1).max(12).describe("Category under the column"),
  value: z.number().min(0).describe("The number as reported; sets the column height"),
  display: z
    .string()
    .min(1)
    .max(10)
    .optional()
    .describe('How the value is written on top of the column, e.g. "~100". Default: the value as a number'),
  highlight: z.boolean().optional().describe("Draw this column in accent2 with a glow (at most one)"),
});

export const BarsSceneSchema = z
  .strictObject({
    ...cuedSceneBase("bars", ["highlight"] as const),
    title: title(40),
    unit: z.string().min(1).max(12).optional().describe('Unit of the values, shown once under the title, e.g. "tonnes"'),
    bars: z.array(BarSchema).min(2).max(5).describe("2-5 columns, left to right. They grow on the first line"),
    source,
  })
  .describe("3D column chart: columns grow out of a lit floor, values on top, one optional highlighted column");

export const PlaceSchema = z.strictObject({
  label: z.string().min(1).max(24).describe("Name shown on the pin"),
  lat: z.number().min(-90).max(90).describe("Latitude in degrees, north positive"),
  lon: z.number().min(-180).max(180).describe("Longitude in degrees, east positive"),
});

export const OrbitSchema = z.strictObject({
  inclination: z.number().min(0).max(180).describe("Orbital inclination in degrees (the ring's tilt against the equator)"),
  label: z.string().min(1).max(24).optional().describe('Label on the orbiting craft, e.g. "Tiangong"'),
});

export const GlobeSceneSchema = z
  .strictObject({
    ...cuedSceneBase("globe", ["place", "orbit", "caption"] as const),
    title: title(40),
    place: PlaceSchema.optional().describe("A location: the globe turns to it and a pin rises there"),
    orbit: OrbitSchema.optional().describe("An orbit ring with a craft on it (altitude not to scale)"),
    caption,
    facts,
    source,
  })
  .describe("A dot-matrix globe that turns to a place and drops a pin, with an optional orbit ring and craft");

export const OutroSceneSchema = z
  .strictObject({
    ...sceneBase("outro"),
    kicker: z.string().min(1).max(28).optional(),
    question: z.string().min(1).max(48).describe('Closing question in big type; "\\n" breaks lines, *word* colours a word'),
    credits: z.string().min(8).max(400).optional().describe("Credit line for every image used: authors and licences. Required when the video uses any image"),
  })
  .describe("A question for the comments over a slowly turning glass emblem, and the image credits. Always the last scene");

export const Explainer3dSceneSchema = z.discriminatedUnion("type", [
  HookSceneSchema,
  CardSceneSchema,
  LayersSceneSchema,
  BarsSceneSchema,
  GlobeSceneSchema,
  OutroSceneSchema,
]);

export const Explainer3dSpecSchema = specSchema(
  EXPLAINER3D_ID,
  EXPLAINER3D_VERSION,
  {
    topicTag: z.string().min(1).max(24).optional().describe("Persistent tag at the top"),
    theme: Explainer3dThemeSchema.default(DEFAULT_EXPLAINER3D_THEME),
  },
  Explainer3dSceneSchema,
).describe("3D explainer: a hook, then 3D scenes (image cards, exploded layers, column charts, a globe), an outro");

export type Explainer3dSpec = z.infer<typeof Explainer3dSpecSchema>;
export type Explainer3dScene = Explainer3dSpec["scenes"][number];
export type Explainer3dSceneOf<T extends Explainer3dScene["type"]> = Extract<Explainer3dScene, { type: T }>;
