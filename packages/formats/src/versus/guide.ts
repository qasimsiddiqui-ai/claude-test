import { honestySection, layoutSection, linesSection, specShapeSection, workflowSection } from "../shared/guide";
import { VERSUS_FONTS, VERSUS_ICONS, VERSUS_MOTIFS } from "./schema";

export const versusGuide = `# Versus (versus v1)

Two contenders (games, films, products, ideas) face off over a few rounds. Each round awards one point; a verdict names the winner. **25 to 50 seconds** works best (allowed: 10-60 s). No images are needed: each side has its own colours, typeface and drawn motif, and the scoreboard, final score and recap are computed from the rounds.

Shape of a good video:

1. \`hook\`: the face-off. Line 1 asks the question ("Red Dead 2 or Witcher 3?"), line 2 sets the rules ("Four rounds, one winner.").
2. \`intro\` (optional): one line per side: maker and year.
3. 2-5 \`round\` scenes of 3 lines: the round's name, the comparison, the point.
4. \`verdict\`: the score, a tiebreaker only when tied, the winner.
5. \`cta\` (optional): a question for the comments.

${specShapeSection("versus", 1)}

## meta

| Field | Required | What it is |
|---|---|---|
| \`title\` | yes | Working title (not shown). |
| \`background\` | yes | Page background, #rrggbb (dark). |
| \`subtitleHighlight\` | yes | Highlight colour: subtitle key word, awarded points, borders. A warm yellow like \`#ffd54a\` reads on both sides' colours. |
| \`sides\` | yes | \`{ a: Side, b: Side }\`, below. |
| \`timing\` | no | Defaults as for every format; versus reads well with \`minLineSeconds: 0.95\`. |

A **Side** is:

| Field | Required | What it is |
|---|---|---|
| \`name\` | yes | Full title, on the intro card: \`"Red Dead Redemption 2"\`. |
| \`short\` | yes | Short name in big kinetic type, up to 14 characters: \`"Red Dead 2"\`. |
| \`tag\` | yes | 2-5 characters on the scoreboard: \`"RDR2"\`. |
| \`studio\` | no | Maker, on the intro card. |
| \`year\` | no | Year, counted up on the intro card. |
| \`font\` | yes | ${VERSUS_FONTS.map((f) => `\`${f}\``).join(", ")}. Give the two sides different fonts that suit them (slab for a western, serif for fantasy, mono for code). |
| \`motif\` | yes | Drawn background: ${VERSUS_MOTIFS.map((f) => `\`${f}\``).join(", ")}. |
| \`colors\` | yes | \`{ primary, secondary, deep }\`: main colour, light text colour, dark panel shade. Make the two primaries clearly different. |

## Scene types

### hook
Split-screen face-off of the two sides with a VS badge.
- \`kicker\`: banner under the face-off, \`"4 rounds / 1 winner"\`. It arrives on line 2, or on the line cued \`kicker\`.
- Cues: \`kicker\`.

### intro
Two cards with name, maker and year (counted up). Card a arrives on line 1 (cue \`a\`), card b on line 2 (cue \`b\`), or mid-line with one line.
- No fields besides lines. Cues: \`a\`, \`b\`.

### round
One round. Header ("Round 2" and the title with its icon) on line 1, both cards on line 2 (cue \`compare\`), the point awarded on the last line (cue \`winner\`). Write exactly that: name the round, compare, award.
- \`title\` (up to 16 characters), \`icon\` (${VERSUS_ICONS.map((f) => `\`${f}\``).join(", ")}), \`winner\` (\`"a"\` or \`"b"\`), \`a: { detail }\` and \`b: { detail }\` (each up to 30 characters: the one fact that decides the round for that side).
- Rounds are numbered in order automatically.

### verdict
The final score, then the winner's name with \`headline\` after it ("Witcher 3 takes it").
- \`winner\` (required): must match the rounds' score; when the score is tied, a \`tiebreaker\` decides.
- \`headline\` (required, up to 14 characters): \`"takes it"\`, \`"wins"\`.
- \`tiebreaker\`: \`{ title, items[1-3] }\`, only when tied. Title on line 2 (cue \`tiebreaker\`), items on line 3 (cue \`items\`).
- Cues: \`score\`, \`tiebreaker\`, \`items\`, \`winner\`.

### cta
The first line in big type with a comment bubble, and a recap of every round's winner.
- \`prompt\`: small call to action, \`"Comment the round"\`.
- Usually one line, a question: \`"Which round did I get wrong?"\`.

${linesSection}

${layoutSection}

In this format the graphics stay above y 1250 and the scoreboard sits at the top.

${honestySection}

Versus is opinion: say which side wins a round and why in one concrete, checkable detail (a feature, a number, a fact), and keep it fair to the loser.

## Checks run on save

Errors: invalid fields, length outside 10-60 s, subtitle too long, more than one highlight, emoji, no round, a verdict that contradicts the score, more than one verdict.
Warnings: length outside 25-50 s, outside 2-9 words per line (versus allows short punch lines like "Point, Witcher.", but most lines should still be 5-9 words), a tie without a tiebreaker, a tiebreaker when not tied, a slow first line.

${workflowSection}
`;
