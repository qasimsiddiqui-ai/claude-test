// The Paper style guide: what Claude reads (get_style) before writing a
// Paper video. The shared sections on `display` and word anchors are appended
// by get_style (wordAnchors: true), so they are not repeated here.

import { specShapeSection } from "../shared/guide";
import { MAX_HIGHLIGHT_WORDS, MAX_STATIC_SECONDS, PAPER_LENGTHS } from "./checks";
import { PAPER_ID, PAPER_VERSION } from "./schema";

const len = (s: keyof typeof PAPER_LENGTHS) => `${PAPER_LENGTHS[s].lengthSeconds.min}-${PAPER_LENGTHS[s].lengthSeconds.max} s (best ${PAPER_LENGTHS[s].targetSeconds.min}-${PAPER_LENGTHS[s].targetSeconds.max} s)`;

export const paperGuide = `# Paper: the narrated investigative explainer

A calm narrator explains one surprising fact and the reason behind it. The picture alternates between three registers, each on charcoal (or off-white) **paper** with large, low-contrast bands and circles that drift and re-arrange between scenes:

1. **Evidence**: article cards (a neutral re-typeset of a real headline, outlet · date, the yellow highlighter wiping across the key phrase), quote cards, photos in a paper frame.
2. **Line art**: white, uniform-stroke drawings and 3D line-art maps and objects, monochrome except **one accent** for the thing that matters.
3. **Data**: line, bar, stacked and donut charts on real numbers in a steel-blue vs lavender-pink pair with grey, the accent for the one that matters, every one with a small source line.

The motion is editorial and calm: things draw themselves on, type types on, highlights wipe left to right, every hold has a slow push or drift, and the camera re-frames on each thing as the narrator names it. Never flashy, no bounces.

## Script formula

An investigation in acts. Each act answers the question the previous one raised.

1. **Cold open (first 3-8 s)**: the concrete, surprising consequence. One fact, one picture: a stat counting up, a headline with the key phrase highlighted, a lit country. End on the question ("Why buy while it's falling?").
2. **Title**: the hook title (a \`title\` scene), 1.5-3 s, with the swoosh.
3. **Backstory (the incentive)**: zoom out. A chart and a map: who, how much, since when.
4. **The mechanism (the constraint or hidden fact)**: line art, a stacked bar of reported vs estimated, quotes from real reporting with the damning phrase highlighted.
5. **Who else / the wider picture**: a map lighting up country by country, a ranked bar chart.
6. **What it means and what is uncertain**: a quote card, a correction ("much of it is price, not new buying"), then the \`ending\`: the closing title and every source.

Use \`chapter\` titles (\`kind: "chapter"\`) between acts only in longer 16:9 videos; in a short the acts flow without cards.

**Lines.** One line is one spoken sentence, 6-22 words, conversational, present tense where possible. On-screen text is nouns, names and figures; the narration carries the sentences. Write numbers as they are said in \`text\` and as figures in \`display\` (see "Spoken and shown" below): the captions show figures.

## Pacing

- Shorts (9:16, 1:1): ${len("9:16")}. 16:9: ${len("16:9")}.
- **Something new lands every 1.5-3 s**: a bar, a country, a mark, a label, a highlight, a camera rack. The check warns when a scene goes ${MAX_STATIC_SECONDS} s without anything new. A scene usually covers 1-3 lines (3-10 s).
- Hard cuts between registers; inside a register, scenes follow one another on the same paper while the background re-arranges.
- Cut on the word: give a scene a \`start\` anchor on the word that calls for it ("…froze about *three hundred billion*" cuts to the stat on "three").
- The narrator's pace: Kokoro \`am_michael\` at speed 1.1 is about 2.8 words a second. Before the voice exists the timeline uses \`meta.timing.wordsPerSecond\`.

## Picking blocks

| You want to show | Block |
|---|---|
| The hook title, a numbered act, a key term, a date | \`title\` (\`kind\`: title, chapter, term, date) |
| A real headline as evidence | \`headline\` (optionally a \`stack\` of earlier headlines, a body sentence) |
| A damning sentence from a report or a person | \`quote\` |
| One figure that matters | \`stat\` (count-up, optional share \`ring\`) |
| A trend over time | \`line\` (marks on points, a change bracket) |
| Amounts by year or by name, a ranking | \`bars\` (vertical, horizontal, ranked, paired a vs b) |
| Parts of a whole, reported vs estimated | \`share\` (stacked, donut, pie) |
| A sequence of dated events: how we got here, a replay | \`timeline\` (2-6 events landing as they are named, a dot travelling between them) |
| Where: countries, flows | \`world\` |
| Where in the US | \`usmap\` |
| How much, physically (tonnes of gold, money) | \`objects\` (gold bars, coins, banknotes, crates, barrels, blocks built from the numbers) |
| How a thing works, what it looks like | \`illustration\` (an SVG asset as line art, labels, a magnifier) |
| The real thing or place, when a licensed photo exists | \`photo\` |
| The close | \`ending\` (always last) |

Alternate registers: never three scenes of the same block in a row (headline runs excepted). A strong short has a stat or headline open, 2-3 charts, a map, an object or line-art scene and one or two quotes.

## Anchoring beats to spoken words

Every element of a block lands on a word: \`highlightAt\`, \`countAt\`, \`drawAt\`/\`drawUntil\`, each row's \`at\`, each country's \`at\`, a mark's \`at\`, the camera's \`focus[].at\`. Anchor on the noun or figure that names the element: a country lights when its name is said, a bar grows when its year is said, the highlighter wipes as the narrator reads the phrase. Elements without an anchor are spread evenly over the scene's words, the first one on the cut, so a scene is never empty and never late. Anchors that resolve outside their scene are held at its edge (a warning). See "Word anchors" below for the syntax.

## Sources, numbers and highlights (checked)

- **Every number on screen has a source line**: \`stat\`, \`objects\` and charts require \`source\` (drawn as "Source: …"); titles, map labels, captions of line art and photo labels that show a figure need the scene's \`source\` too. Article and quote cards are their own source (outlet · date). List every source again in the \`ending\`'s \`sources\` (a warning names any that is missing).
- **Charts without real data** carry the ILLUSTRATIVE tag: set \`illustrative: true\`. A chart needs a source or that flag.
- **Estimates** are never drawn as reported figures: set \`estimate\` on the row, stack or stat: hatched or ghosted with the ESTIMATE tag.
- **Highlights**: at most ${MAX_HIGHLIGHT_WORDS} words, the exact words of the headline, body or quote.
- **Article cards are neutral re-typesets**: the verbatim headline in the style's own type with "Outlet · date"; never a masthead, logo or the outlet's fonts. Quotes are verbatim; mark cuts with "…".
- Count-ups end on the reported figure; prefer counting from a previous reported figure (\`from\`) to counting from zero. Counts, bars, segments, stacks, rings and timeline events are timed to have landed, the final value shown, 0.4 s before the cut, even when anchored on the scene's last word.
- Use only facts from the research brief, attributed as the brief does.

## Sizes: what each one changes

- **9:16 (1080×1920)**: stacked. Titles and card text in the upper half, the chart, map or object below, captions in the lower-middle safe zone (y ≈ 1400-1540), nothing important above y 220 or below y 1560 (platform UI). Big type: chart titles 64 px, labels 54 px.
- **16:9 (1920×1080)**: its own compositions, not a letterbox. Article and quote cards are wide and centred; charts span the width under a top-left title; a stat puts the figure left and its ring or label right; maps fill the frame; object stacks sit right of their labels; captions along the bottom. Longer videos (chapters) work here.
- **1:1 (1080×1080)**: compact stacking: smaller type, charts shorter, captions at the bottom.

Text fits its box in every size (checked with the renderer's own type measures): a text-fit error names the field; shorten it.

${specShapeSection(PAPER_ID, PAPER_VERSION)}

Paper fields of \`meta\`: \`accent\` (\`coral\` default, \`gold\` for gold and money stories, \`blue\`), \`handle\` (default "@SHORTS.STUDIO"). Keep \`fps\` 24 (film cadence) and the frame size of the video's size (9:16 1080×1920, 16:9 1920×1080, 1:1 1080×1080).

Every scene also takes:
- \`start\`: a word anchor where the cut lands (see below);
- \`paper\`: \`dark\` (default) or \`light\` (quote cards default to light);
- \`camera\`: one of the camera moves, tuned (below); default: the block's own move;
- \`swoosh\`: a word anchor for the arc swoosh, a beat accent (titles get one by default);
- \`holdSeconds\`: extra seconds after its last line (a breath before a new act: 0.4-0.8).

## Camera moves

- \`drift\`: a barely visible push with a slight sideways drift (cards and charts by default).
- \`push\`: a slow push in, \`amount\` 0.06 = 6% (titles, stats, photos, line art; maps and objects take more, 0.15-0.4).
- \`pull\`: starts close and pulls out: a country first, then the continent.
- \`pan\`: moves the framing to \`to\` between \`at\` and \`until\`: across a map to \`to.place\` (or \`to.lon\`/\`to.lat\`) with \`to.zoom\`, or across a 2D block to \`to.x\`/\`to.y\`.
- \`rack\`: re-frames on one element after another: \`focus\` lists stops, each with its own \`at\` anchor (\`place\` on maps; \`x\`/\`y\` and \`zoom\` on 2D blocks). The camera arrives at each stop as its word is spoken. The move of the reference's map sequences. On 2D blocks keep it gentle (\`zoom\` 1.05-1.15): the frame only shifts as far as the zoom has room for, so a chart's title and axis stay in view.
- \`orbit\`: turns slowly around a 3D map or object scene by \`degrees\` (default 16) with a gentle push.
- \`hold\`: no movement (rarely: a deliberate still beat).

## Blocks

### title
\`kind\`: \`title\` (default; the hook title, bold grotesk, one *accent* word), \`chapter\` (with \`number\`: the act card), \`term\` (key-term reveal: very large light ice-blue type, \`sub\` offset below-right, e.g. "Boeing 737" / "Max 8"), \`date\` (a date stamp typed on in serif, \`kicker\` typed in mono: "October 29, 2018" / "LION AIR │ FLIGHT 610"). Fields: \`title\`, \`kicker\` (mono caps above), \`sub\` (serif italic under), \`number\`, \`subAt\`, \`source\` when it shows a figure. Titles get a swoosh at their start; the music swells at act changes.

### headline
A real article as evidence: \`outlet\`, \`date\`, optional \`byline\`, \`headline\` (verbatim), \`highlight\` (≤ ${MAX_HIGHLIGHT_WORDS} exact words) and \`highlightAt\` (anchor it on the narration reading the phrase), optional \`body\` (a verbatim sentence) with \`bodyHighlight\`/\`bodyHighlightAt\`, \`stack\` (up to 3 earlier headlines that drop in first, each with \`at\`: a run of coverage), \`variant\` dark or light. The card slides up on a translucent band; the highlighter wipes left to right in about 0.6 s and the words under it turn black.

### quote
Light paper by default: the verbatim \`quote\` with a yellow bar down its left edge, \`highlight\` + \`highlightAt\`, \`speaker\` (serif), and \`headline\`, \`outlet\`, \`date\` small at the bottom right. Use for investigations, officials, papers.

### stat
\`value\` (as reported), \`format\` (\`prefix\` "$" "+" "~", \`suffix\` "%" " t", \`decimals\`, \`signed\`), \`label\` (serif above), \`sub\` (mono under), \`source\` (required), \`countAt\`/\`countSeconds\`/\`from\` for the count-up, \`ring\` (\`share\` in percent, \`label\`, \`at\`: a donut beside the figure: "8.1% of its reserves"), \`estimate\`. In 16:9 and 1:1 the figure sits left and the ring right; in 9:16 the ring sits under the figure.

### line
\`title\`, \`unit\`, \`source\` or \`illustrative\`, \`data\` (a data asset or rows; labels are years "2022", months "2026-01", quarters "2026 Q1" or categories), \`series\` (names and tones; default one accent line), \`format\`, \`drawAt\`/\`drawUntil\` (the line draws on with a travelling dot and value; anchor \`drawUntil\` on the word that names the end or peak), \`marks\` (a dot and annotation on a row: \`label\`, optional \`value\` to mark a figure other than the row's, \`text\`, \`sub\`, \`at\`), \`change\` (a bracket between two rows with "−34.5%"), \`yMin\`/\`yMax\`.

### bars
\`title\`, \`unit\`, \`source\` or \`illustrative\`, \`data\`, \`series\` (one, or two paired bars a vs b with a legend), \`orientation\` (vertical for years, horizontal for names; default by the data), \`sort\` (\`desc\`: a ranking; negative values go left of the zero line in grey), \`reference\` (a dashed line: an old average), \`format\`. Each row grows as its label is said (row \`at\`, or \`rowStyle[].at\` for a table); \`tone: "accent"\` on the one that matters; \`estimate\` rows are hatched; \`note\` replaces a row's value label (">48 t").

### share
\`shape\`: \`stacked\` (one bar split into segments: reported vs unreported), \`donut\` or \`pie\` (slices sweeping on clockwise). \`data\` rows are the segments (labels under or beside each, values formatted with \`format\`), \`total\` in the donut's centre or after the bar, \`source\` or \`illustrative\`. Mark an estimated segment with \`estimate\` (hatched).

### timeline
A replay of dated events, the style's answer to the reference's minute-by-minute crash replay: a rail draws itself on and a dot travels from event to event, each event landing as the narration names it (\`events[].at\`): \`date\` (bold, "Feb 2022"), \`label\` (serif, a few words), \`sub\` (mono: "$300 BN FROZEN"), \`tone\`. The current date is in the accent; earlier events dim as the dot moves on. 2-6 events in time order; vertical in 9:16 and 1:1 (it fills the tall frame), horizontal in 16:9. \`title\` top left; \`source\` when a label or sub shows a figure. Use it for "rewind to 2022" backstories, not for numbers over time (that is a \`line\`).

### world
A tilted, extruded line-art world map. \`view\` (\`center\` [lon, lat], \`span\` degrees of longitude across the frame: ~45 Europe, ~90 Europe to China, 360 the world). \`countries\`: each by name ("Poland", "Czech Republic", "USA") with \`tone\`, \`hatch\` (sellers, estimates), \`label\` and \`sub\` on a pinned tab, \`raise\` (0..1: how far it rises; scale it to the amount), \`at\` (the word that names it). \`flows\`: curved arrows between countries. \`pins\`: place labels at [lon, lat]. Racking the camera from country to country (\`camera: { move: "rack", focus: [{ place: "Poland", zoom: 1.6, at }, …] }\`) or panning (\`move: "pan"\`, \`to: { place: "China", zoom: 1.4 }\`) is what makes a map scene feel alive. \`source\` when labels show figures.

### usmap
The same for US states: \`states\` by name or postal code, with \`tone\`, \`hatch\`, \`label\`, \`sub\`, \`raise\`, \`at\`; \`title\`; \`source\`.

### objects
Physical amounts built from the numbers: \`object\` (\`gold-bar\`, \`coin\`, \`banknote\`, \`crate\`, \`barrel\`, \`block\`), \`per\` (what one object stands for), \`unit\`, \`stacks\` (1-3 side by side, each \`value\`, \`label\`, \`text\`, \`sub\`, \`tone\`, \`estimate\` → ghost outlines, \`at\`), \`source\`, \`countSeconds\`. A stack of \`value / per\` objects fills as its figure is said, the written figure counting with it; the key ("1 BAR = 50 T") sits underneath. Keep each stack to about 20-120 objects (at most 400).

### illustration
An SVG asset (upload_asset kind \`svg\`) as Paper line art: every stroke one 3 px weight, drawing itself on (\`drawAt\`, \`drawSeconds\`); a drawing with light fills becomes white shapes with grey lines, a drawing of lines only becomes white lines; **anything pure red (#FF0000) becomes the accent** (draw only the part that matters in red). \`caption\` (serif) and \`sub\` (mono), \`labels\` (serif italic names on leader lines to points \`x\`, \`y\` of the drawing, each with \`at\`), \`magnify\` (a dark lens over a detail, with \`zoom\` and \`label\`). Draw simple side, top or cut-away views with 20-300 elements; no text inside the SVG (use labels).

### photo
\`photos\`: 1 (large, in a white paper frame with a slow push) or 2-3 (tilted cards dropping in one after another). Each needs \`src\` (an image asset added with its licence and author), \`credit\` (author and licence, printed on the frame), optional \`label\` (serif) and \`sub\` (mono), \`focus\`, \`at\`. Only images you have the rights to; never a photo of one person presented as another.

### ending
\`title\` (the closing line, one *accent* word), \`question\` (optional, for the comments), \`sources\` (every source, one per line: "World Gold Council: Gold Demand Trends Q3 2026"), \`credits\` (image credits when photos were used). The sources roll up, the handle shows, then the picture fades to black.

## Data and assets

- Chart numbers come from a **data asset** (upload_asset kind \`data\`: a CSV with a header row, or JSON rows) or inline \`rows\` in the script. For a data asset: \`data: { table: "asset:<id>", label: "year", columns: ["tonnes"], from: "2015", rowStyle: [{ label: "2024", tone: "accent", at: {…} }] }\`. Upload the table when it has more than about 8 rows or will be reused; inline rows otherwise.
- **SVG assets** become line art (see illustration). Check them with preview_asset.
- **Images** (add_image or request_upload, with licence and author) appear only in \`photo\` scenes, framed, with their credit.
- preview_asset draws a data table as a quick chart, an SVG as line art and an image in its frame, in the video's size.

## Sound

Narrated: default voice \`kokoro/am_michael\` at speed 1.1. Under it a low pulsing ambient bed (D minor, 92 bpm) ducked 12 dB while the voice speaks and swelling at act changes; sparse effects on the schedule's cues: \`whoosh\` (swooshes, arrows, the lens), \`tick\` (highlighter wipes, bars, marks), \`thump\` (a figure lands, a stack completes, a country rises), \`shimmer\` (a ring sweeps on, the ending). The mix is -16 LUFS. A music file picked at Script replaces the bed (ducked the same way); an effect file picked with a \`cue\` replaces that effect.

## Workflow

1. Read the research brief; pick the one surprising fact and the 5-8 beats that explain it.
2. Write the lines first (the script), with \`display\` for figures. Then pick a block for each beat and fill its fields; anchor every element on the word that names it.
3. Upload data tables, SVGs and images; preview_asset them.
4. validate_script until there are no errors; fix warnings unless there is a reason.
5. Ask for stills: look at every scene for clipped text, empty areas, a figure without its source, an element that lands late.
`;
