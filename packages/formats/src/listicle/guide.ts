import { honestySection, imagesSection, layoutSection, linesSection, specShapeSection, workflowSection } from "../shared/guide";
import { NEWS_ICONS } from "../news/schema";

export const listicleGuide = `# Top N countdown (listicle v1)

A "top N" list counted down to number one: **30 to 50 seconds** works best (allowed: 20-60 s), with 3 to 7 items. It shares the look of the news explainer: big display type, photo cards, the theme's drawn backdrop.

Shape of a good video:

1. \`hook\` (first): names the list in 5-9 words. The title is drawn huge with the number of items.
2. One \`item\` scene per entry, **counting down**: the first item scene has the highest rank, the last has rank 1. Each item: 2-3 lines. Line 1 names it ("Number three: it is built from three modules."), the next lines give the detail.
3. \`outro\` (last): a recap line, then a question for the comments. It carries the image credits.

${specShapeSection("listicle", 1)}

## meta

| Field | Required | What it is |
|---|---|---|
| \`title\` | yes | Working title (not shown). |
| \`topicTag\` | no | Tag in the top bar, uppercase, up to 24 characters. |
| \`theme\` | no | Palette \`{ bg, deep, accent, accent2, light, backdrop? }\` as #rrggbb. \`accent\` colours rank numbers and key words, \`accent2\` the number-one item. \`backdrop\`: \`"stars"\` or \`"circuit"\`. Default: dark violet with gold and coral. |
| \`timing\` | no | Defaults as for every format. |

## Scene types

### hook
- \`title\` (required): 1-3 short lines separated by \`\\n\` (up to ~12 characters each); \`*word*\` colours a word: \`"Tiangong\\nin *3*\\nfacts"\`.
- \`kicker\`: label above the title, \`"Top 3"\`.
- \`background\`: an image of the subject (label it if it is a render or archive).

### item
- \`rank\` (required): 1-10. Ranks must count down without gaps: 3, 2, 1.
- \`title\` (required, up to 28 characters): the item's name in big type; \`*word*\` colours a word.
- \`image\`: photo card (natural or duotone, \`focus\` to crop) or a cut-out (\`treatment: "cutout"\`, drawn whole). Without an image, a drawn \`icon\` panel is shown: ${NEWS_ICONS.map((i) => `\`${i}\``).join(", ")}.
- \`detail\`: one or two short sentences under the title (up to 90 characters). It arrives on line 2, or on the line cued \`detail\`.
- \`facts\`: up to 3 \`{ label, value }\` chips that arrive with the detail.
- \`source\`: attribution, \`"Source: ESA"\`.
- Cues: \`detail\`.

### outro
Always last: a recap of every item's rank and title (drawn automatically), the question in big type, and the credits.
- \`question\` (required): \`\\n\` breaks lines, \`*word*\` colours a word.
- \`kicker\`, \`background\`.
- \`credits\`: required when any image is used: authors and licences.

${linesSection}

${imagesSection}

${layoutSection}

${honestySection}

A ranking is an opinion unless it is a measured order (sales, distance, date). Say which: "by launch date", "my pick". Every item's detail must be a fact from the brief.

## Checks run on save

Errors: invalid fields, length outside 20-60 s, subtitle too long, more than one highlight, emoji, ranks that do not count down to 1, fewer than 2 items, the outro missing or not last, images used without credits, the hook after the items.
Warnings: length outside 30-50 s, 3-7 items, 5-9 words per line, a break that splits a name or number, a photo without a label, an icon set on an item that has an image.

${workflowSection}
`;
