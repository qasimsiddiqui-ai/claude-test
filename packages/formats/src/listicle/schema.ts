import { z } from "zod";
import { cuedSceneBase, FactSchema, HEX_COLOR, ImageSchema, sceneBase, specSchema } from "../shared/schema";
import { NewsIconSchema } from "../news/schema";

export const LISTICLE_ID = "listicle";
export const LISTICLE_VERSION = 1;

export const ListicleThemeSchema = z
  .strictObject({
    bg: HEX_COLOR.describe("Darkest background"),
    deep: HEX_COLOR.describe("Panels and duotone shadows"),
    accent: HEX_COLOR.describe("Rank numbers, subtitle key word, kicker"),
    accent2: HEX_COLOR.describe("Secondary highlight (the number-one item)"),
    light: HEX_COLOR.describe("Duotone highlights and light text"),
    backdrop: z.enum(["stars", "circuit"]).optional().describe("Drawn backdrop behind scenes without a photo"),
  })
  .describe("Palette of the video");
export type ListicleTheme = z.infer<typeof ListicleThemeSchema>;
export const DEFAULT_LISTICLE_THEME: ListicleTheme = { bg: "#0d0a14", deep: "#241a3a", accent: "#ffcc33", accent2: "#ff6b6b", light: "#efe8ff", backdrop: "stars" };

export const ListHookSceneSchema = z
  .strictObject({
    ...sceneBase("hook"),
    kicker: z.string().min(1).max(28).optional().describe('Small label above the title, e.g. "Top 3"'),
    title: z.string().min(1).max(60).describe('The list title in big stacked type; "\\n" breaks lines (1-3 lines of up to ~12 characters), *word* colours a word'),
    background: ImageSchema.optional().describe("Full-bleed image behind the title"),
  })
  .describe("Hook: the list title over an image, with the count of items");

export const ItemSceneSchema = z
  .strictObject({
    ...cuedSceneBase("item", ["detail"] as const),
    rank: z.number().int().min(1).max(10).describe("Position in the list. Count down: the first item scene has the highest rank, the last has rank 1"),
    title: z.string().min(1).max(28).describe("The item's name in big type; *word* colours a word"),
    detail: z.string().min(1).max(90).optional().describe('One or two sentences under the title. Arrives on line 2, or the line cued "detail"'),
    image: ImageSchema.optional().describe("Photo card for the item (or a cut-out). Omit for a drawn icon panel"),
    icon: NewsIconSchema.optional().describe("Drawn icon shown when there is no image"),
    facts: z.array(FactSchema).max(3).optional().describe("Up to 3 fact chips, arrive with the detail"),
    source: z.string().min(1).max(40).optional().describe('Attribution, e.g. "Source: ESA"'),
  })
  .describe("One entry of the list: rank, title, photo card, detail and fact chips");

export const OutroSceneSchema = z
  .strictObject({
    ...sceneBase("outro"),
    kicker: z.string().min(1).max(28).optional(),
    question: z.string().min(1).max(48).describe('Closing question in big type; "\\n" breaks lines, *word* colours a word'),
    background: ImageSchema.optional(),
    credits: z.string().min(8).max(400).optional().describe("Credit line for every image used: authors and licences. Required when the video uses any image"),
  })
  .describe("Recap of the list, a question for the comments and the image credits. Always the last scene");

export const ListicleSceneSchema = z.discriminatedUnion("type", [ListHookSceneSchema, ItemSceneSchema, OutroSceneSchema]);

export const ListicleSpecSchema = specSchema(
  LISTICLE_ID,
  LISTICLE_VERSION,
  {
    topicTag: z.string().min(1).max(24).optional().describe("Persistent tag at the top"),
    theme: ListicleThemeSchema.default(DEFAULT_LISTICLE_THEME),
  },
  ListicleSceneSchema,
).describe('"Top N" countdown: a hook, one scene per item counting down to number 1, an outro');

export type ListicleSpec = z.infer<typeof ListicleSpecSchema>;
export type ListicleScene = ListicleSpec["scenes"][number];
export type ListicleSceneOf<T extends ListicleScene["type"]> = Extract<ListicleScene, { type: T }>;
