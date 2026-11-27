import { z } from "zod";
import { AssetRefSchema, cuedSceneBase, FactSchema, HEX_COLOR, ImageSchema, itemCues, sceneBase, specSchema } from "../shared/schema";

export const NEWS_ID = "news";
export const NEWS_VERSION = 1;

export const NEWS_ICONS = [
  "algae",
  "seed",
  "dish",
  "rocket",
  "orbit",
  "helmet",
  "calendar",
  "clock",
  "flag",
  "chart",
  "building",
  "person",
  "quote",
  "comment",
] as const;
export const NewsIconSchema = z.enum(NEWS_ICONS).describe("A drawn line icon");

export const ILLUSTRATIONS = ["astronaut", "orbit", "earth", "stars", "none"] as const;

export const NewsThemeSchema = z
  .strictObject({
    bg: HEX_COLOR.describe("Darkest background"),
    deep: HEX_COLOR.describe("Panels and duotone shadows"),
    accent: HEX_COLOR.describe("Highlight colour: subtitle key word, numbers, kicker"),
    accent2: HEX_COLOR.describe("Secondary highlight, e.g. for a fall (stat tone accent2)"),
    light: HEX_COLOR.describe("Duotone highlights and light text"),
    backdrop: z.enum(["stars", "circuit"]).optional().describe("Drawn backdrop behind scenes without a photo: stars (default, space) or circuit (tech and business)"),
  })
  .describe("Palette of the video");
export type NewsTheme = z.infer<typeof NewsThemeSchema>;

export const DEFAULT_NEWS_THEME: NewsTheme = { bg: "#040b1a", deep: "#0c2240", accent: "#3ee08f", accent2: "#ffb547", light: "#dce8ff" };

const common = {
  kicker: z.string().min(1).max(28).optional().describe("Small uppercase label above the scene's main text"),
  background: ImageSchema.optional().describe("Full-bleed image behind the scene"),
  illustration: z.enum(ILLUSTRATIONS).optional().describe("Drawn figure or backdrop: astronaut (stands in for a person with no photo; shows no face), orbit, earth, stars, none"),
};

const flag = AssetRefSchema.optional().describe("Flag image, cropped to 3:2 with a thin frame");
const logo = AssetRefSchema.optional().describe("Logo image, drawn whole at its own aspect ratio (use the white version on dark)");

export const HeadlineSceneSchema = z
  .strictObject({
    ...sceneBase("headline"),
    ...common,
    title: z.string().min(1).max(60).describe('Big stacked headline. "\\n" breaks lines (1-3 short lines of up to ~12 characters); *word* colours a word'),
    flag,
    logo,
  })
  .describe("Hook: big stacked headline over a full-bleed image, optional drawn figure");

export const ProfileSceneSchema = z
  .strictObject({
    ...sceneBase("profile"),
    ...common,
    name: z.string().min(1).max(40).describe('Name in big type; "\\n" breaks it, *word* colours a word'),
    role: z.string().min(1).max(40).optional().describe("One line under the name"),
    image: ImageSchema.optional().describe("Portrait or logo (treatment cutout for a logo). Omit to draw the astronaut figure (when no photo of the person exists)"),
    flag,
    logo: logo.describe("Logo shown whole beside the role"),
    facts: z.array(FactSchema).max(3).optional().describe("Up to 3 fact chips, revealed on line 2 (or mid line 1)"),
    note: z.string().min(1).max(48).optional().describe('Label under the figure, e.g. "Illustration: no photo available". Replaces image.label'),
  })
  .describe("Who: a person or organisation with a portrait or logo and fact chips");

export const PhotoSceneSchema = z
  .strictObject({
    ...cuedSceneBase("photo", itemCues(4)),
    ...common,
    title: z.string().min(1).max(40).describe("Caption in display type above the card; *word* colours a word"),
    image: ImageSchema.describe("The photo on the card (also used blurred behind it)"),
    source: z.string().min(1).max(40).optional().describe('Attribution at the top right, e.g. "According to SUPARCO"'),
    items: z
      .array(z.strictObject({ icon: NewsIconSchema, title: z.string().min(1).max(32), detail: z.string().max(48).optional() }))
      .max(4)
      .optional()
      .describe('Icon items under the card. Item i arrives with line i, or on the line cued "item<i>"'),
  })
  .describe("A cropped photo card with caption and icon items");

export const StatSceneSchema = z
  .strictObject({
    ...sceneBase("stat"),
    ...common,
    value: z.string().min(1).max(8).describe('The big number, e.g. "1st", "100+", "$1.76T", "-25%"'),
    countUp: z.boolean().optional().describe("Animate the leading number up from 0. Avoid for reported figures: a paused frame would show a number that was never reported"),
    label: z.string().min(1).max(60).describe("What the number means, 1-2 short lines"),
    icon: NewsIconSchema.optional().describe("Drawn icon beside the number"),
    source: z.string().min(1).max(60).optional().describe('e.g. "Source: CNN"'),
    tone: z.enum(["accent", "accent2"]).optional().describe("Colour of the number, chart and subtitle key word (accent2 e.g. for a fall)"),
    tags: z.array(z.string().min(1).max(28)).max(3).optional().describe("Chips under the label"),
    people: z
      .array(z.strictObject({ name: z.string().min(1).max(20), role: z.string().max(22).optional(), flag: AssetRefSchema.optional(), highlight: z.boolean().optional() }))
      .max(3)
      .optional()
      .describe("People chips, e.g. a crew"),
    peopleIcon: NewsIconSchema.optional().describe('Icon on each person chip (default "person")'),
    chart: z
      .strictObject({
        points: z.array(z.number()).min(2).max(40),
        labels: z.tuple([z.string(), z.string()]).optional().describe("Labels under the first and last point"),
        caption: z.string().max(60).optional(),
      })
      .optional()
      .describe("A small line chart (direction of a move, not exact values)"),
    dots: z
      .strictObject({
        count: z.number().int().min(2).max(300),
        lit: z.number().int().min(0),
        cols: z.number().int().min(2).max(30).optional(),
        label: z.string().max(60).optional(),
      })
      .optional()
      .describe("Share-of-whole grid: lit of count dots light up together (e.g. 80 of 100)"),
  })
  .describe("A big number with a label, and one of people, tags, chart or dots");

const chartPoint = z.strictObject({
  label: z.string().min(1).max(14).describe('e.g. "Open"'),
  value: z.number().describe("Plotted value"),
  text: z.string().min(1).max(12).describe('Readout text, e.g. "$111.50"'),
  note: z.string().max(48).optional(),
});

export const ChartSceneSchema = z
  .strictObject({
    ...cuedSceneBase("chart", itemCues(8)),
    ...common,
    title: z.string().min(1).max(32).describe("*word* colours a word"),
    source: z.string().max(40).optional(),
    logo,
    prefix: z.string().max(3).optional().describe('Axis label prefix, e.g. "$"'),
    reference: chartPoint.optional().describe("Dashed reference line, e.g. the IPO price"),
    points: z.array(chartPoint).min(2).max(8).describe('Points drawn in order at even spacing (not to time scale). Point i arrives on the line cued "item<i>", else 1 s after the previous one'),
    caption: z.string().max(60).optional().describe('Under the chart, e.g. "Not to time scale"'),
  })
  .describe("A price chart with labelled points and an optional reference line");

export const TimelineSceneSchema = z
  .strictObject({
    ...cuedSceneBase("timeline", itemCues(5)),
    ...common,
    title: z.string().min(1).max(24).describe("*word* colours a word"),
    subtitle: z.string().max(48).optional(),
    image: ImageSchema.optional().describe("Shown beside the line; a cut-out works best"),
    items: z
      .array(z.strictObject({ when: z.string().min(1).max(14), title: z.string().min(1).max(26), detail: z.string().max(40).optional() }))
      .min(1)
      .max(5)
      .describe('Dated events. Item i arrives on the line cued "item<i>", else evenly through the scene'),
  })
  .describe("Dated events along a vertical line");

export const QuoteSceneSchema = z
  .strictObject({
    ...sceneBase("quote"),
    ...common,
    quote: z.string().min(1).max(110).describe("The exact quoted words, as reported. *word* colours a word"),
    who: z.string().min(1).max(30),
    whoRole: z.string().max(40).optional(),
    flag,
    logo: logo.describe("Logo shown whole beside the speaker"),
    dots: z.strictObject({ count: z.number().int().min(2).max(300), label: z.string().max(60) }).optional().describe("Dot grid under the quote, e.g. 240 dots = 240 million"),
  })
  .describe("A pull quote with attribution");

export const ClosingSceneSchema = z
  .strictObject({
    ...sceneBase("closing"),
    ...common,
    question: z.string().min(1).max(48).describe('Closing question in big type; "\\n" breaks lines, *word* colours a word'),
    facts: z.array(FactSchema).max(3).optional(),
    credits: z.string().min(8).max(400).describe("Credit line for every image used: authors and licences"),
  })
  .describe("Closing question, last facts and the image credits. Always the last scene");

export const NewsSceneSchema = z.discriminatedUnion("type", [
  HeadlineSceneSchema,
  ProfileSceneSchema,
  PhotoSceneSchema,
  StatSceneSchema,
  ChartSceneSchema,
  TimelineSceneSchema,
  QuoteSceneSchema,
  ClosingSceneSchema,
]);

export const NewsSpecSchema = specSchema(
  NEWS_ID,
  NEWS_VERSION,
  {
    topicTag: z.string().min(1).max(24).describe('Persistent tag at the top, e.g. "PAKISTAN IN SPACE"'),
    topicFlag: flag.describe("Small flag shown with the topic tag"),
    topicLogo: logo.describe("Small logo shown with the topic tag"),
    dateline: z.string().max(14).optional().describe('e.g. "NOV 2026"'),
    theme: NewsThemeSchema.default(DEFAULT_NEWS_THEME),
  },
  NewsSceneSchema,
).describe("News explainer: hook, the story in short beats, a closing question with credits");

export type NewsSpec = z.infer<typeof NewsSpecSchema>;
export type NewsScene = NewsSpec["scenes"][number];
export type NewsSceneOf<T extends NewsScene["type"]> = Extract<NewsScene, { type: T }>;
