import { z } from "zod";
import { cuedSceneBase, HEX_COLOR, sceneBase, specSchema } from "../shared/schema";

export const VERSUS_ID = "versus";
export const VERSUS_VERSION = 1;

export const VERSUS_FONTS = ["display", "slab", "serif", "sans", "mono"] as const;
export const VERSUS_MOTIFS = ["sunMesa", "moonPines", "waves", "grid"] as const;
export const VERSUS_ICONS = ["book", "compass", "swords", "scroll", "crown", "bolt", "ruler", "eye", "star"] as const;

export const SideKeySchema = z.enum(["a", "b"]).describe('"a" or "b"');

export const SideSchema = z.strictObject({
  name: z.string().min(1).max(40).describe("Full title, shown on the intro card"),
  short: z.string().min(1).max(14).describe("Short name in big kinetic type"),
  tag: z.string().min(2).max(5).describe("2-5 characters, shown on the scoreboard"),
  studio: z.string().max(30).optional().describe("Maker, shown on the intro card"),
  year: z.number().int().min(1000).max(3000).optional().describe("Year, counted up on the intro card"),
  font: z.enum(VERSUS_FONTS).describe("display (condensed), slab, serif, sans, mono"),
  motif: z.enum(VERSUS_MOTIFS).describe("Drawn background motif: sunMesa, moonPines, waves, grid"),
  colors: z.strictObject({
    primary: HEX_COLOR.describe("Main colour of the side"),
    secondary: HEX_COLOR.describe("Light colour for text on the side's panels"),
    deep: HEX_COLOR.describe("Dark shade for panel backgrounds"),
  }),
});
export type Side = z.infer<typeof SideSchema>;

export const HookSceneSchema = z
  .strictObject({
    ...cuedSceneBase("hook", ["kicker"] as const),
    kicker: z.string().max(28).optional().describe('Banner under the face-off, e.g. "4 rounds / 1 winner". Arrives on line 2 or the line cued "kicker"'),
  })
  .describe("Split-screen face-off of the two sides");

export const IntroSceneSchema = z
  .strictObject({ ...cuedSceneBase("intro", ["a", "b"] as const) })
  .describe('Intro cards for side a (line 1 or cue "a") and side b (line 2 or cue "b"): name, studio, year');

export const RoundSceneSchema = z
  .strictObject({
    ...cuedSceneBase("round", ["compare", "winner"] as const),
    title: z.string().min(1).max(16).describe('Round title, e.g. "Story"'),
    icon: z.enum(VERSUS_ICONS).describe("Drawn icon for the round"),
    winner: SideKeySchema.describe("Who takes the point"),
    a: z.strictObject({ detail: z.string().min(1).max(30) }).describe("Side a's card text"),
    b: z.strictObject({ detail: z.string().min(1).max(30) }).describe("Side b's card text"),
  })
  .describe('One round: header on line 1, both cards on line 2 (cue "compare"), point awarded on the last line (cue "winner")');

export const VerdictSceneSchema = z
  .strictObject({
    ...cuedSceneBase("verdict", ["score", "tiebreaker", "items", "winner"] as const),
    winner: SideKeySchema.describe("Overall winner; must match the round score (or the tiebreaker when tied)"),
    headline: z.string().min(1).max(14).describe('Shown after the winner\'s name, e.g. "takes it"'),
    tiebreaker: z
      .strictObject({ title: z.string().min(1).max(20), items: z.array(z.string().min(1).max(28)).min(1).max(3) })
      .optional()
      .describe('Only when the rounds are tied: title on line 2 (cue "tiebreaker"), items on line 3 (cue "items")'),
  })
  .describe("Final score and the winner");

export const CtaSceneSchema = z
  .strictObject({
    ...sceneBase("cta"),
    prompt: z.string().max(24).optional().describe('Small call to action, e.g. "Comment the round"'),
  })
  .describe("Closing question (the first line is shown in big type) with a recap of the rounds");

export const VersusSceneSchema = z.discriminatedUnion("type", [HookSceneSchema, IntroSceneSchema, RoundSceneSchema, VerdictSceneSchema, CtaSceneSchema]);

export const VersusSpecSchema = specSchema(
  VERSUS_ID,
  VERSUS_VERSION,
  {
    background: HEX_COLOR.describe("Page background"),
    subtitleHighlight: HEX_COLOR.describe("Highlight colour: subtitle key word, points, accents"),
    sides: z.strictObject({ a: SideSchema, b: SideSchema }).describe("The two contenders"),
  },
  VersusSceneSchema,
).describe("Versus: two contenders, a few rounds, a verdict");

export type VersusSpec = z.infer<typeof VersusSpecSchema>;
export type VersusScene = VersusSpec["scenes"][number];
export type VersusSceneOf<T extends VersusScene["type"]> = Extract<VersusScene, { type: T }>;
