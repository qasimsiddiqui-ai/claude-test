import { honestySection, imagesSection, layoutSection, linesSection, specShapeSection, workflowSection } from "../shared/guide";
import { NEWS_ICONS } from "./schema";

export const newsGuide = `# News explainer (news v1)

A vertical short that explains one news story in **30 to 45 seconds** (allowed: 25-60 s). Silent-first: every word is a subtitle, and a voice reads the same lines later.

Shape of a good video:

1. **Hook in the first 2 seconds**: a \`headline\` (or a \`profile\` / \`stat\` that is itself the news) whose first line says the news in 5-9 words.
2. **The story in short beats**, one scene each: who (\`profile\`), what happened and when (\`timeline\`, \`photo\`), the key numbers (\`stat\`, \`chart\`), what someone said (\`quote\`). Typically 5-8 scenes of 1-4 lines.
3. **A \`closing\` scene, always last**: a question that invites comments, a few last facts, and the image credits.

${specShapeSection("news", 1)}

## meta

| Field | Required | What it is |
|---|---|---|
| \`title\` | yes | Working title of the video (not shown on screen). |
| \`topicTag\` | yes | Persistent tag in the top bar, uppercase, up to 24 characters: \`"PAKISTAN IN SPACE"\`, \`"IPO"\`. |
| \`topicFlag\` | no | Asset ref of a flag shown with the tag. |
| \`topicLogo\` | no | Asset ref of a logo shown with the tag (white version on dark). |
| \`dateline\` | no | Right side of the top bar: \`"NOV 2026"\`, \`"19 NOV 2026"\`. |
| \`theme\` | no | Palette \`{ bg, deep, accent, accent2, light, backdrop? }\` as #rrggbb. \`bg\` darkest background, \`deep\` panels, \`accent\` key words and numbers, \`accent2\` a second highlight (falls, warnings), \`light\` light text and duotone highlights. \`backdrop\`: \`"stars"\` (default, space and science) or \`"circuit"\` (tech, business). Pick colours that suit the subject (a brand colour as accent works well). Default: deep navy with green and amber. |
| \`timing\` | no | \`{ wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.15, endHoldSeconds: 1.5 }\`. |

## Fields every scene can have

- \`kicker\`: small uppercase label above the scene's main text (up to 28 characters): \`"Who he is"\`, \`"The share price"\`.
- \`background\`: a full-bleed image behind the scene (an image object, see Images). Use \`duotone\` when text sits on it.
- \`illustration\`: a drawn figure or backdrop: \`astronaut\` (a generic suited figure with a closed visor, standing in for a person with no photo; it shows no face), \`orbit\`, \`earth\`, \`stars\`, \`none\`. Where it is drawn depends on the scene.
- \`holdSeconds\`: extra seconds after the last line.

Scenes without a \`background\` draw the theme's backdrop (stars or circuit), so no scene is ever empty.

## Scene types

### headline
Big stacked headline over a full-bleed image. The hook.
- \`title\` (required): 1-3 short lines separated by \`\\n\`, each up to ~12 characters for big type; \`*word*\` colours a word. \`"Pakistan's\\n*first*\\nastronaut"\`.
- \`flag\`, \`logo\`: shown beside the kicker.
- \`background\`: the subject (photo or render) with a label if it is not the event itself.
- \`illustration: "astronaut"\` draws the figure in the lower right (with the flag on its arm); \`orbit\` and \`earth\` draw behind the title.
- Usually 1 line.

### profile
A person or organisation: portrait or logo in a framed card, the name in big type, a role line and up to 3 fact chips.
- \`name\` (required): \`\\n\` breaks it, \`*word*\` colours a word.
- \`role\`: one line under the name; \`flag\` and \`logo\` are shown beside it.
- \`image\`: portrait (natural, \`focus\` on the face) or a logo/symbol (\`treatment: "cutout"\`). **Omit it when there is no photo of the person**: the astronaut figure is drawn instead, and then set \`note: "Illustration: no photo available"\`.
- \`facts\`: up to 3 \`{ label, value }\` chips; they arrive on line 2 (or mid line 1).
- \`note\`: replaces the image label under the card.

### photo
A cropped photo card with a caption above and up to 4 icon items below, over a blurred copy of the photo.
- \`title\` (required), \`image\` (required), \`source\` (top right: \`"According to SUPARCO"\`).
- \`items\`: \`{ icon, title, detail? }\`. Item i arrives during line i; a line with \`"cue": "item2"\` brings item 2 in on that line.
- Cues: \`item1\` ... \`item4\`.

### stat
One big number with its meaning, and **one** lower block.
- \`value\` (required, up to 8 characters): \`"1st"\`, \`"100+"\`, \`"$1.76T"\`, \`"-25%"\`. \`label\` (required): what it means. \`source\`: \`"Source: CNN"\`.
- \`tone\`: \`accent\` (default) or \`accent2\` (e.g. a fall); the subtitle key word takes the same colour.
- \`icon\`: a drawn icon beside the number. \`countUp: true\` counts the number up from 0; only for non-reported or round figures.
- Lower block, at most one of: \`people\` (up to 3 chips \`{ name, role?, flag?, highlight? }\` with \`peopleIcon\`), \`tags\` (up to 3 chips), \`chart\` (\`{ points: number[], labels?: [first, last], caption? }\`, a direction-of-move sparkline, not exact values), \`dots\` (\`{ count, lit, cols?, label? }\`, a share-of-whole grid: 80 of 100 dots lit; all lit dots appear at once).
- The lower block arrives on line 2 (or 40% into line 1).

### chart
A price chart with labelled points and an optional dashed reference line.
- \`title\` (required), \`source\`, \`logo\`, \`prefix\` (\`"$"\` for axis labels), \`caption\` (\`"Not to time scale"\`).
- \`points\` (2-8, required): \`{ label: "Open", value: 111.5, text: "$111.50", note? }\`, drawn left to right at even spacing (not to time scale). A readout above the chart shows the latest point.
- \`reference\`: \`{ label: "IPO price", value: 83, text: "$83", note? }\` drawn as a dashed line.
- Point i arrives on the line cued \`item<i>\`, else 1 s after the previous point (the first on line 2). Cues: \`item1\` ... \`item8\`.

\`\`\`json
{ "id": "s3", "type": "chart", "kicker": "First day of trading", "title": "ANT share price", "prefix": "$", "source": "Source: CNN",
  "reference": { "label": "IPO price", "value": 83, "text": "$83" },
  "points": [ { "label": "Open", "value": 111.5, "text": "$111.50" }, { "label": "Close", "value": 97.17, "text": "$97.17" } ],
  "lines": [ { "id": "s3l1", "text": "The IPO priced each share at *$83*." },
             { "id": "s3l2", "text": "They opened at *$111.50*, about 34% higher.", "cue": "item1" },
             { "id": "s3l3", "text": "They closed at *$97.17*, up 17% on the day.", "cue": "item2" } ] }
\`\`\`

### timeline
Dated events along a vertical line, with an optional image beside it.
- \`title\` (required), \`subtitle\` (\`"25 Nov 2026 · Beijing time"\`), \`image\` (a cut-out works best).
- \`items\` (1-5, required): \`{ when: "8:18 AM", title: "Lift-off", detail? }\`. Item i arrives on the line cued \`item<i>\`, else evenly through the scene.
- \`illustration: "orbit"\` or \`"earth"\` draws behind it. Cues: \`item1\` ... \`item5\`.

### quote
A pull quote with attribution.
- \`quote\` (required): the exact reported words; \`*word*\` colours a word. \`who\` (required), \`whoRole\`, \`flag\`, \`logo\`.
- \`dots\`: \`{ count, label }\` grid under the quote (e.g. 240 dots = 240 million).
- Split the quote over 2-3 lines; the attribution line comes first.

### closing
Always the last scene: up to 3 fact panels, the question in big type, a comment prompt and the credits.
- \`question\` (required): \`\\n\` breaks lines, \`*word*\` colours a word: \`"Would you\\ntake that\\n*seat?*"\`.
- \`facts\`: up to 3 \`{ label, value }\`.
- \`credits\` (required): one line naming the authors and licences of every image used, or \`"No images used."\`.
- The question arrives on line 2 (or right away with one line). End with an invitation: \`"Tell us below."\`.

## Drawn icons

${NEWS_ICONS.map((i) => `\`${i}\``).join(", ")}.

${linesSection}

${imagesSection}

${layoutSection}

${honestySection}

## Checks run on save

Errors: invalid fields, length outside 25-60 s, subtitle too long, more than one highlight, emoji, a cue pointing past the items, the closing scene missing or not last, images used without credits, a stat with two lower blocks, \`dots.lit\` above \`dots.count\`.
Warnings: length outside 30-45 s, 5-9 words, a break that splits a name or number, a photo without a label, a first line longer than 3.5 s, a profile drawn as a figure without a note.

${workflowSection}
`;
