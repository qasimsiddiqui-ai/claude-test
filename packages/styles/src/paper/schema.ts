// The Paper spec: a narrated investigative explainer on charcoal or off-white
// paper. Every scene is one block; every field that says when something
// happens is a word anchor (AnchorSchema), so visuals land on the word that
// names them. Text never carries colours: tones and the video's one accent.

import { z } from "zod";
import { AnchorSchema, TimingSchema } from "@studio/video-spec";
import { AssetRefSchema, sceneBase, sceneStartField, specSchema } from "../shared/schema";
import { CameraSchema } from "./camera";
import { DataSchema, NumberFormatSchema } from "./data";
import { ToneSchema } from "./palette";

export const PAPER_ID = "paper";
export const PAPER_VERSION = 1;

const n = (min: number, max: number) => z.number().min(min).max(max);
const text = (max: number) => z.string().min(1).max(max);
const at = (what: string) => AnchorSchema.optional().describe(what);

/** Fields every Paper scene has besides its block's own. */
const common = {
  ...sceneStartField,
  paper: z.enum(["dark", "light"]).optional().describe("dark (charcoal, the default) or light (off-white: quote cards, line art, a change of register)"),
  camera: CameraSchema.optional(),
  swoosh: AnchorSchema.optional().describe("Draw the arc swoosh (a beat accent) at this word. Titles and chapters get one at their start by default"),
};

const block = <T extends string>(type: T) => ({ ...sceneBase(type), ...common });

const sourceField = text(140).describe('Where the numbers come from, shown as a small "Source: …" line: "World Gold Council, Gold Demand Trends Q3 2026"');
const illustrativeField = z
  .boolean()
  .optional()
  .describe("The chart is a sketch, not real data: it carries the ILLUSTRATIVE tag. A chart needs a source or illustrative: true");

// ---------------------------------------------------------------------------
// Title and chapter cards

export const TitleSceneSchema = z
  .strictObject({
    ...block("title"),
    kind: z
      .enum(["title", "chapter", "term", "date"])
      .optional()
      .describe("title (default): the hook title, bold, one accent word; chapter: a numbered act card; term: a key-term reveal in large light ice-blue type with the sub below-right; date: a date stamp typed on in serif with the kicker in mono"),
    title: text(72).describe('The words: "Gold crashed. *China* kept buying." (*one* word in the accent). Keep it to 2-7 words for a title, 1-3 for a term'),
    kicker: text(40).optional().describe('Small mono caps line above it: "GOLD, OCTOBER 2026", "PART 2"'),
    sub: text(80).optional().describe("Serif italic line under it (term: offset below-right, e.g. \"Max 8\")"),
    number: z.number().int().min(1).max(20).optional().describe("chapter: the act number, drawn large"),
    subAt: at("When the sub appears (default: shortly after the title)"),
    source: sourceField.optional().describe("Needed when the title shows a figure"),
  })
  .describe("A title card: the hook title, a numbered chapter card, a key-term reveal or a typed date stamp. Big type on paper with a swoosh");

// ---------------------------------------------------------------------------
// Article and quote cards

export const StackCardSchema = z.strictObject({
  outlet: text(40).describe("The outlet's name in plain type (never its logo)"),
  date: text(24).describe('"Mar 13, 2019"'),
  headline: text(140).describe("The headline, verbatim"),
  at: at("When it drops onto the stack (default: before the main card, one after another)"),
});

export const HeadlineSceneSchema = z
  .strictObject({
    ...block("headline"),
    outlet: text(40).describe('The outlet, in plain type: "Reuters", "Financial Times". Never a logo or masthead'),
    date: text(24).describe('Publication date as printed: "Nov 30, 2026"'),
    byline: text(70).optional().describe("Authors, as printed"),
    headline: text(140).describe("The headline, verbatim"),
    highlight: text(90).optional().describe("A phrase of the headline (exact words, at most 8) the highlighter wipes over"),
    highlightAt: at("When the highlighter wipes (default: just after the card lands, or the first word of the phrase if the narration says it)"),
    body: text(240).optional().describe("A sentence from the article, verbatim (with … for cuts), shown under the headline"),
    bodyHighlight: text(90).optional().describe("A phrase of the body (at most 8 words) to highlight"),
    bodyHighlightAt: at("When the body's highlighter wipes"),
    stack: z.array(StackCardSchema).max(3).optional().describe("Up to 3 earlier headlines that drop in first and stay stacked behind the main card: a run of coverage"),
    variant: z.enum(["dark", "light"]).optional().describe("dark (default): white type on a band; light: an off-white sheet"),
  })
  .describe("A news-article card: a neutral re-typeset of a real headline (outlet · date, never a masthead) with the yellow highlighter wiping across the key phrase; optionally a body sentence and a stack of earlier headlines");

export const QuoteSceneSchema = z
  .strictObject({
    ...block("quote"),
    quote: text(280).describe("The quote, verbatim (… for cuts). No quotation marks: the card draws them"),
    highlight: text(90).optional().describe("The damning phrase (exact words of the quote, at most 8) the highlighter wipes over"),
    highlightAt: at("When the highlighter wipes"),
    speaker: text(60).optional().describe('Who said it: "Adam Glapiński, NBP governor"'),
    outlet: text(40).describe('Where it was published, plain type: "Federal Reserve FEDS Notes"'),
    date: text(24).describe('"Sep 3, 2026"'),
    headline: text(140).optional().describe("The article's title, small, bottom right"),
  })
  .describe("A quote card on light paper: the quote with a yellow bar down its left edge, the key phrase highlighted, the article's title, outlet and date bottom right");

// ---------------------------------------------------------------------------
// Numbers

export const StatSceneSchema = z
  .strictObject({
    ...block("stat"),
    value: z.number().describe("The figure, as reported: 2435"),
    format: NumberFormatSchema.optional(),
    label: text(60).optional().describe('Serif label above it: "People\'s Bank of China"'),
    sub: text(60).optional().describe('Mono line under it: "OFFICIAL · END-OCT 2026"'),
    source: sourceField,
    from: z.number().optional().describe("Where the count-up starts (default 0). Counting from a previous reported figure reads honestly (2226 to 2435)"),
    countAt: at("When it counts up (default: the scene's start)"),
    countSeconds: n(0.2, 4).optional().describe("How long the count takes (default 1.1)"),
    ring: z
      .strictObject({
        share: n(0, 100).describe("Percent of the ring in the accent: 8.1"),
        label: text(48).optional().describe('Mono caption: "OF CHINA\'S FX RESERVES"'),
        at: at("When the ring sweeps on"),
      })
      .optional()
      .describe("A donut beside the figure: the share it is of something"),
    estimate: z.boolean().optional().describe("The figure is an estimate: it gets the ESTIMATE tag"),
  })
  .describe("A big number that counts up to the reported figure, with a serif label, a mono sub-line, a source line and optionally a share ring");

const ChartCommon = {
  title: text(80).describe('Bold title, top left: "Central banks\' net gold buying"'),
  unit: text(40).optional().describe('Small unit caption: "TONNES PER YEAR", "US$ PER OUNCE"'),
  source: sourceField.optional(),
  illustrative: illustrativeField,
  data: DataSchema,
  format: NumberFormatSchema.optional(),
};

const SeriesSchema = z.strictObject({
  name: text(32).describe("Its name, in the legend or at the line's end"),
  tone: ToneSchema.optional().describe("Default: accent for the first series, then a, b, neutral"),
  dashed: z.boolean().optional().describe("Line charts: a dashed line (projections, estimates)"),
  area: z.boolean().optional().describe("Line charts: fill under the line"),
});

export const MarkSchema = z
  .strictObject({
    label: text(32).describe('Which row (its label): "2026-01"'),
    series: z.number().int().min(1).max(4).optional().describe("Which series (default 1)"),
    value: z.number().optional().describe("Mark this value instead of the row's (an intraday record above a monthly average)"),
    text: text(24).optional().describe('The big annotation: "$5,595" (default: the value)'),
    sub: text(40).optional().describe('Mono line under it: "29 JAN 2026 · RECORD"'),
    at: at("When the dot and its annotation pop in"),
  })
  .describe("A dot and annotation on a point of the line");

export const LineSceneSchema = z
  .strictObject({
    ...block("line"),
    ...ChartCommon,
    series: z.array(SeriesSchema).min(1).max(4).optional().describe("Names and tones of the series, in data order (default: one accent line)"),
    drawAt: at("When the line starts drawing on (default: the scene's start)"),
    drawUntil: at("When the line has finished drawing (default: about 60% through the scene). Anchor it on the word the peak or end is said"),
    marks: z.array(MarkSchema).max(5).optional(),
    change: z
      .strictObject({
        from: text(32).describe("Label of the first point"),
        to: text(32).describe("Label of the second point"),
        text: text(16).describe('"−34.5%"'),
        at: at("When the bracket draws"),
      })
      .optional()
      .describe("A bracket between two points with the change: the drop from the peak"),
    yMin: z.number().optional().describe("Bottom of the y axis (default 0, or below the data when it never comes near 0)"),
    yMax: z.number().optional(),
  })
  .describe("A line chart on real axes from a data asset or rows: the line draws itself on with a travelling dot, marks pop in on named points, a bracket shows a change");

export const BarsSceneSchema = z
  .strictObject({
    ...block("bars"),
    ...ChartCommon,
    series: z.array(SeriesSchema).min(1).max(2).optional().describe("One series, or two paired bars per row (a vs b)"),
    orientation: z.enum(["vertical", "horizontal"]).optional().describe("vertical columns (years) or horizontal bars (names, rankings). Default: vertical for up to 6 rows of years, else horizontal"),
    sort: z.enum(["none", "desc", "asc"]).optional().describe("desc ranks the rows biggest first (ranked bars; negatives go left of zero)"),
    reference: z
      .strictObject({ value: z.number(), label: text(32).describe('"2010-21 AVERAGE · 473"'), at: at("When it draws") })
      .optional()
      .describe("A dashed reference line: an old average, a target"),
  })
  .describe("Bars from a data asset or rows: vertical columns or horizontal bars, ranked or paired, growing one by one as they are named; estimates hatched, the one that matters in the accent");

export const ShareSceneSchema = z
  .strictObject({
    ...block("share"),
    ...ChartCommon,
    shape: z.enum(["stacked", "donut", "pie"]).optional().describe("stacked: one bar split into segments (reported vs unreported); donut or pie: slices sweeping on clockwise. Default stacked"),
    total: text(24).optional().describe('Text in the donut\'s centre or at the stacked bar\'s end: "321 t"'),
  })
  .describe("Parts of a whole: a stacked bar or a donut or pie whose segments sweep on in turn, labels under or beside each");

// ---------------------------------------------------------------------------
// Time

export const EventSchema = z
  .strictObject({
    date: text(24).describe('When, as shown: "Feb 2022", "Jan 29, 2026", "2022-24"'),
    label: text(60).describe('What happened, a few words in serif: "Russia invades Ukraine"'),
    sub: text(40).optional().describe('Mono line under it: "$300 BN FROZEN", "PEAK · $5,595"'),
    tone: ToneSchema.optional().describe("The dot's colour (default accent; neutral for background events)"),
    at: at("When the travelling dot reaches it and it lands: the word that names it"),
  })
  .describe("One dated event on the timeline");

export const TimelineSceneSchema = z
  .strictObject({
    ...block("timeline"),
    title: text(80).optional().describe('Title, top left: "How we got here"'),
    source: sourceField.optional().describe("Needed when labels or subs show figures"),
    events: z.array(EventSchema).min(2).max(6).describe("2-6 events in time order: a rail draws on and a dot travels from one to the next as each is named"),
  })
  .describe("A timeline replay: a rail that draws itself on with a travelling dot, each dated event landing (date, serif label, mono sub) as the narration names it; earlier events dim. Vertical in 9:16 and 1:1, horizontal in 16:9");

// ---------------------------------------------------------------------------
// Maps

const PlaceMarkSchema = {
  tone: ToneSchema.optional().describe("Default accent"),
  hatch: z.boolean().optional().describe("Diagonal hatch over it: sellers, estimates, disputed"),
  label: text(32).optional().describe("Serif name on a pinned tab (default: none)"),
  sub: text(32).optional().describe('Mono line under the label: "+63 t", "700 T HELD"'),
  raise: n(0, 1).optional().describe("How far it rises out of the map, 0..1 (default 0.5; bigger values for bigger amounts)"),
  at: at("When it lights up and rises: the word that names it"),
};

export const CountrySchema = z
  .strictObject({ country: text(60).describe('A country by name ("Poland", "Czech Republic", "USA") or ISO numeric id'), ...PlaceMarkSchema })
  .describe("A country lit on the map");

export const FlowSchema = z
  .strictObject({
    from: text(60).describe("Country it starts from"),
    to: text(60).describe("Country it points to"),
    label: text(32).optional(),
    tone: ToneSchema.optional(),
    at: at("When the arrow draws"),
  })
  .describe("A curved arrow between two countries: money, goods, people moving");

export const PinSchema = z
  .strictObject({
    lon: n(-180, 180),
    lat: n(-85, 85),
    label: text(32).describe('Serif place name: "Bishoftu, Ethiopia"'),
    sub: text(32).optional(),
    at: at("When it pins"),
  })
  .describe("A place label pinned to a point");

export const WorldSceneSchema = z
  .strictObject({
    ...block("world"),
    title: text(80).optional().describe("Map title, top left"),
    source: sourceField.optional().describe("Needed when labels show figures"),
    view: z
      .strictObject({
        center: z.tuple([n(-180, 180), n(-70, 80)]).describe("[longitude, latitude] at the centre"),
        span: n(8, 360).optional().describe("Degrees of longitude across the frame's width (default 80; Europe ~45, the world 360)"),
      })
      .describe("What the map shows at the start"),
    countries: z.array(CountrySchema).max(16).optional(),
    flows: z.array(FlowSchema).max(6).optional(),
    pins: z.array(PinSchema).max(6).optional(),
  })
  .describe("A tilted, extruded line-art world map: countries light up and rise as they are named, labels pin to them, curved arrows show flows; the camera pushes, pans or racks between countries");

export const StateSchema = z
  .strictObject({ state: text(40).describe('A state by name or postal code: "North Dakota", "ND"'), ...PlaceMarkSchema })
  .describe("A state lit on the map");

export const UsMapSceneSchema = z
  .strictObject({
    ...block("usmap"),
    title: text(80).optional(),
    source: sourceField.optional().describe("Needed when labels show figures"),
    states: z.array(StateSchema).max(20).optional(),
  })
  .describe("A tilted, extruded line-art map of the US states: states light up and rise as they are named, with pinned labels; the camera pushes or racks between states");

// ---------------------------------------------------------------------------
// Objects, line art, photos

export const OBJECT_KINDS = ["gold-bar", "coin", "banknote", "crate", "barrel", "block"] as const;

export const StackSchema = z
  .strictObject({
    value: n(0, 1e12).describe("The amount: the stack holds value / per objects (rounded up)"),
    label: text(40).optional().describe('Serif label: "Reported"'),
    text: text(24).optional().describe('The figure written by the stack (default: the value with the format): "2,435 t"'),
    sub: text(40).optional().describe('Mono line: "OFFICIAL · END-OCT 2026"'),
    tone: ToneSchema.optional().describe("Default accent"),
    estimate: z.boolean().optional().describe("An estimate: drawn as ghost outlines with the ESTIMATE tag"),
    at: at("When it starts stacking"),
  })
  .describe("One stack of objects");

export const ObjectsSceneSchema = z
  .strictObject({
    ...block("objects"),
    object: z.enum(OBJECT_KINDS).describe("What is stacked: gold-bar, coin, banknote (bundles), crate, barrel or block (a plain cube for anything)"),
    per: n(1e-6, 1e12).describe("What one object stands for, in the stacks' unit: 10 (one bar = 10 t)"),
    unit: text(12).optional().describe('The unit after the number: "t", "bn"'),
    perLabel: text(40).optional().describe('The key under the stacks (default "1 <object> = <per> <unit>")'),
    stacks: z.array(StackSchema).min(1).max(3).describe("1-3 stacks side by side: a figure, or reported vs estimated"),
    format: NumberFormatSchema.optional(),
    source: sourceField,
    countSeconds: n(0.4, 8).optional().describe("How long each stack takes to fill (default 1.6)"),
  })
  .describe("A 3D line-art scene of stacked objects built from the numbers: gold bars, coins, banknote bundles, crates, barrels or blocks, one object per unit; estimates as ghost outlines; the stack fills as the figure is said");

export const LabelSchema = z
  .strictObject({
    text: text(40).describe('Serif italic name of a part: "stabilizer", "the vault door"'),
    x: n(0, 1).describe("Where it points, across the drawing (0 left, 1 right)"),
    y: n(0, 1).describe("Down the drawing (0 top, 1 bottom)"),
    side: z.enum(["left", "right", "above", "below"]).optional().describe("Where the label sits from the point (default: away from the centre)"),
    at: at("When it appears: the word that names the part"),
  })
  .describe("A label with a leader line to a point of the drawing");

export const IllustrationSceneSchema = z
  .strictObject({
    ...block("illustration"),
    svg: AssetRefSchema.describe('An SVG asset (upload_asset kind "svg"), drawn as Paper line art: uniform white strokes (grey on light paper), paper fills, and anything drawn in pure red (#FF0000) in the accent'),
    caption: text(60).optional().describe("Serif caption: what it is"),
    sub: text(40).optional().describe("Mono line under the caption"),
    labels: z.array(LabelSchema).max(6).optional(),
    drawAt: at("When the strokes start drawing themselves on (default: the scene's start)"),
    drawSeconds: n(0.3, 6).optional().describe("How long the draw-on takes (default 1.6)"),
    magnify: z
      .strictObject({
        x: n(0, 1),
        y: n(0, 1),
        zoom: n(1.5, 6).optional().describe("Default 2.5"),
        label: text(32).optional(),
        at: at("When the lens pops in"),
      })
      .optional()
      .describe("A dark round magnifier over one detail of the drawing"),
  })
  .describe("An SVG asset as self-drawing line art on paper, with serif labels on leader lines, one part in the accent and an optional magnifier lens");

export const PhotoSchema = z
  .strictObject({
    src: AssetRefSchema.describe("An image asset (add_image or request_upload, with its licence and author)"),
    credit: text(90).describe('Author and licence, shown on the frame: "Photo: J. Smith / Wikimedia Commons, CC BY-SA 4.0"'),
    label: text(48).optional().describe("Serif label on the photo"),
    sub: text(40).optional().describe("Mono sub-label"),
    focus: z.string().regex(/^-?\d+(\.\d+)?% -?\d+(\.\d+)?%$/).optional().describe('Crop focus "x% y%"'),
    at: at("When it drops in (2-3 photos: one after another)"),
  })
  .describe("A photo in a paper frame");

export const PhotoSceneSchema = z
  .strictObject({
    ...block("photo"),
    photos: z.array(PhotoSchema).min(1).max(3).describe("One photo large in its frame, or 2-3 as tilted cards dropping in"),
  })
  .describe("Raster photos in a paper frame with their credit, a slow Ken Burns push, serif labels; 2-3 photos drop in as tilted cards");

// ---------------------------------------------------------------------------
// Ending

export const EndingSceneSchema = z
  .strictObject({
    ...block("ending"),
    title: text(80).describe('The closing line on screen: "Gold crashed. *China* kept buying."'),
    question: text(80).optional().describe("A question for the comments, small under the title"),
    sources: z.array(text(140)).min(1).max(12).describe('Every source the video used, one per line: "World Gold Council: Gold Demand Trends Q3 2026"'),
    credits: text(200).optional().describe("Image and footage credits, when the video used any"),
  })
  .describe("The ending: the closing title, the source list rolling up, the handle, then a fade to black");

export const PaperSceneSchema = z.discriminatedUnion("type", [
  TitleSceneSchema,
  HeadlineSceneSchema,
  QuoteSceneSchema,
  StatSceneSchema,
  LineSceneSchema,
  BarsSceneSchema,
  ShareSceneSchema,
  TimelineSceneSchema,
  WorldSceneSchema,
  UsMapSceneSchema,
  ObjectsSceneSchema,
  IllustrationSceneSchema,
  PhotoSceneSchema,
  EndingSceneSchema,
]);
export type PaperScene = z.infer<typeof PaperSceneSchema>;
export type PaperSceneOf<T extends PaperScene["type"]> = Extract<PaperScene, { type: T }>;

export const PaperSpecSchema = specSchema(
  PAPER_ID,
  PAPER_VERSION,
  {
    fps: z.number().int().min(12).max(60).default(24).describe("Frames per second: 24, film cadence (the default)"),
    timing: TimingSchema.default({ wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.25, endHoldSeconds: 2.2 }).describe(
      "Reading pace before the voice exists (Kokoro am_michael at 1.1 speaks about 2.8 words a second), the pause after each line and the hold at the end",
    ),
    accent: z.enum(["coral", "gold", "blue"]).optional().describe("The video's one accent: coral (default), gold (gold and money stories) or blue"),
    handle: z.string().min(1).max(24).optional().describe('The channel handle, top right (default "@SHORTS.STUDIO")'),
  },
  PaperSceneSchema,
);
export type PaperSpec = z.infer<typeof PaperSpecSchema>;

export const PAPER_BLOCKS = ["title", "headline", "quote", "stat", "line", "bars", "share", "timeline", "world", "usmap", "objects", "illustration", "photo", "ending"] as const;
export type PaperBlock = (typeof PAPER_BLOCKS)[number];
