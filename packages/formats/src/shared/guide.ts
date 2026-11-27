// Guide sections shared by every format. Each format's guide.ts composes them
// with its own scene reference.

export const specShapeSection = (id: string, version: number) => `## The spec

A script is one JSON object:

\`\`\`json
{
  "specVersion": 1,
  "format": { "id": "${id}", "version": ${version} },
  "meta": { "title": "...", "fps": 30, "width": 1080, "height": 1920, "timing": { ... }, ...format fields },
  "scenes": [ { "id": "...", "type": "...", "lines": [ { "id": "...", "text": "..." } ], ...scene fields } ]
}
\`\`\`

- \`fps\`, \`width\`, \`height\` and \`timing\` have defaults (30, 1080, 1920, and the timing below); leave them out unless you have a reason.
- Every scene and every line has an \`id\`. Keep ids when you edit a line: the audio clip of a line is attached to its id, so changing the text of a line regenerates only that clip. New scenes and lines may leave \`id\` out only if the tool you call fills ids in; otherwise use short unique ids like \`"s3"\` and \`"s3l2"\`.
- Unknown fields are rejected, so a typo is reported instead of silently ignored.
- Images, logos and flags are never URLs or paths: they are asset references \`"asset:<assetId>"\` of images stored with the video (add them first, then use the id you get back).`;

export const linesSection = `## Lines: the script, the subtitles and the voice

Each scene has \`lines\`. One line is one subtitle on screen and one voice clip. Together the lines are the whole script: everything that is said is in a line, and nothing else is said.

Timing is derived, never set by hand:

- Before audio exists, a line lasts as long as it takes to read it at \`meta.timing.wordsPerSecond\` (default 2.8; a 4-digit year counts as two words), at least \`minLineSeconds\` (default 1.2 s).
- Once audio exists, a line lasts exactly as long as its clip.
- \`linePauseSeconds\` (default 0.15) follows every line, each scene after the first starts with a 0.2 s lead-in, a scene ends with its \`holdSeconds\` (default 0.15 s), and the last scene with \`endHoldSeconds\` (default 1.5 s).
- So the video's length is the sum of its lines: to make it longer or shorter, add or cut words, not seconds.

Visual beats inside a scene follow the lines (for example "the cards appear on line 2"). A line may carry a \`cue\` that moves a named beat of its scene to that line; the cues each scene type understands are listed with it below. A line with no cue is fine.

## Subtitle rules (checked)

- **5 to 9 spoken words per line** (warning outside). Whole phrases, as if narrated: never 2-3 word flashes.
- **At most 2 subtitle lines of about 32 characters each** (error if it cannot fit). The renderer breaks the line itself, at a plain space, as balanced as it can, preferring a break after punctuation. Write \`\\n\` in the text to force the break where you want it.
- **Never break inside a name or a number with its unit.** Join them with a non-breaking space (U+00A0, \`\\u00a0\` in JSON): \`"Zeeshan\\u00a0Ali"\`, \`"19\\u00a0November"\`, \`"$1.76\\u00a0trillion"\`. The check warns when a break looks like it splits one.
- **At most one highlighted word or number per line**: wrap it in asterisks, \`"the *first* foreign astronaut"\`. It is drawn in the accent colour. Highlight the word that carries the point, not decoration.
- **No emoji** anywhere (error): the render machines have no emoji font. © ® ™ are fine.
- Quotation marks, apostrophes and dashes are fine; use typographic quotes (“ ”) for a spoken quote.`;

export const honestySection = `## Facts and honesty (not checked by code: you are responsible)

- Use only facts from the video's research brief, worded so they stay true. Attribute reported claims as the brief does ("CNN reported", "according to SUPARCO").
- Do not add facts from memory. If a fact you want is not in the brief, verify it with a web search first and add it to the brief with its source.
- Real people: neutral, factual tone. No mockery, no invented quotes, no speculation beyond what the sources say. A \`quote\` is the exact reported words.
- Numbers: write them as reported. Do not animate a reported figure counting up from zero (a paused frame would show a number that was never reported).
- Do not present the video as coming from a news organisation: no outlet logos as branding, no "breaking news" styling.`;

export const imagesSection = `## Images

An image field is an object:

\`\`\`json
{ "src": "asset:<assetId>", "label": "Archive: Shenzhou-13 launch, 2021", "treatment": "natural", "focus": "50% 30%", "zoom": [1.0, 1.08], "blur": 0 }
\`\`\`

- \`src\` (required): the asset reference of a stored image.
- \`label\`: small on-screen label. **Required in practice for any archive or generic image that could be mistaken for the event itself** ("Archive: ...", "Render: ...", "Illustration: ..."). The checks warn on a photo without a label.
- \`treatment\`: \`natural\` (default: colour, graded to the palette), \`duotone\` (recoloured in the theme: good for backgrounds behind text and for mismatched photos), \`cutout\` (a transparent PNG or SVG drawn whole, never cropped: logos, rockets, objects).
- \`focus\`: crop focus as \`"x% y%"\`, e.g. \`"50% 20%"\` keeps a face near the top of a portrait.
- \`zoom\`: \`[start, end]\` slow push-in over the scene, default \`[1, 1.08]\`. Keep the change small (0.05-0.12).
- \`blur\`: pixels; turns a photo into texture when its details must not be read (old ticker numbers, adverts, unrelated faces).

Flags and logos are plain asset references (\`"flag": "asset:flag-pakistan"\`): flags are cropped to 3:2 with a thin frame; logos are drawn whole at their own aspect ratio, never recoloured (use the white version of a logo on a dark theme).

Rules for images:

- Every video should show its subject (a photo, logo or flag of it), not only type and shapes. Use drawn illustrations where there is no photo.
- Never show one person as if they were someone else. If there is no photo of a person, draw the figure instead (and say so with a label).
- Do not edit a photo to change what it shows about a person.
- Only public domain, CC0, CC BY or CC BY-SA images, or images the owner supplied. No news agency photos, broadcast screenshots or social media images.
- Every image needs its author and licence recorded when it is added, and the closing scene's \`credits\` line must name them, e.g. \`"Images via Wikimedia Commons: Shujianyang, CC BY-SA 4.0; China Manned Space Engineering Office, CC BY 4.0. Flags: public domain."\`.`;

export const layoutSection = `## Frame layout (1080 x 1920)

- y 0-200: platform UI (status bar, search). Background only.
- y 200-250: the topic tag row and progress bar.
- y 290-1440: the stage: each scene's graphics.
- y 1480-1600: subtitles, centred on y 1540. Nothing else is ever drawn there.
- y 1630-1920: platform UI (caption, buttons). Background only.

Short fields fit their boxes: the schema caps their length, and the renderer shrinks display type to fit the width. Prefer short words in big type: a 10-character headline line reads at 220 px, a 20-character one at about 100 px.`;

export const workflowSection = `## Workflow

1. Read the research brief and pick the 6-9 beats the video will show.
2. Write the lines first (that is the script), then pick a scene type for each beat and fill its fields.
3. Validate. Fix every error; fix warnings unless you have a reason (say it in a comment on the ticket).
4. Ask for stills, look at every frame: clipped or overlapping text, empty areas, wrong or missing images, a label where one is needed.
5. Save. The card can move on when there are no errors.`;
