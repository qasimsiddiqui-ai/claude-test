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
- Quotation marks, apostrophes and dashes are fine; use typographic quotes (“ ”) for a spoken quote.
- **Numbers the voice must say as words**: write them in \`text\` as they are said and put the figures in the line's \`display\` (see "Spoken and shown" below).`;

/** How a line's spoken text and its shown text differ: the `display` override. For every narrated style. */
export const displaySection = `## Spoken and shown: \`display\`

The voice reads a line's \`text\` word for word, so write numbers, years, symbols and abbreviations the way the narrator should say them. When the subtitle should show them differently, give the line a \`display\`: the subtitle shows it instead of \`text\`.

\`\`\`json
{ "id": "s2l1", "text": "Rewind to twenty twenty-two.", "display": "Rewind to 2022." }
{ "id": "s3l2", "text": "The West froze about three hundred billion dollars.", "display": "The West froze about $300\\u00a0billion." }
\`\`\`

- \`display\` has the same markup and the same subtitle rules as \`text\` (checked as shown). Keep the same words apart from the figures: word-synced captions match shown words to spoken ones, so "2022" lights up while "twenty twenty-two" is said.
- Changing \`display\` does not touch the voice clip; changing \`text\` regenerates that line's clip.`;

/**
 * Word anchors, for styles whose scenes cut and cue on spoken words
 * (`wordAnchors: true`): the syntax, how they resolve and what is checked.
 */
export const anchorsSection = `## Word anchors: cutting and cueing on spoken words

Every voice clip carries the time of each spoken word, so a scene can start, and a beat can land, on the word that calls for it, not only at line boundaries. Write the moment as an **anchor** object:

\`\`\`json
{ "line": "s3l2" }                                     // when line s3l2 starts
{ "line": "s3l2", "edge": "end" }                      // when it ends
{ "line": "s3l2", "word": 4 }                          // its 4th spoken word (1 = the first)
{ "line": "s3l2", "word": "froze" }                    // the first word "froze"
{ "line": "s3l2", "word": "gold", "nth": 2 }           // the second "gold"
{ "line": "s3l2", "word": "Bill Gates" }               // the place where "Bill Gates" is said
{ "line": "s3l2", "word": "froze", "offsetSeconds": -0.1 }   // just before "froze"
{ "line": "s3l2", "word": "billion", "edge": "end" }   // when "billion" has been said
\`\`\`

- **Words** are the line's \`text\` split at spaces, punctuation ignored: "twenty-one," is one word, "wasn't" is one word, a lone dash is none, and non-breaking spaces separate words. Text matching ignores case; a word that starts with the text matches when none is equal ("Russia" finds "Russia's"). Anchor on \`text\` words, never on \`display\`.
- **A scene's \`start\`** is an anchor on a word of its own lines or of the previous scene's lines. The picture cuts there while the narration runs on: \`"start": { "line": "s2l3", "word": "froze", "offsetSeconds": -0.06 }\` cuts to the scene as "froze" is said, mid-line. Without \`start\` a scene starts just before its first line. Starts must stay in narration order.
- **Beats** inside a scene use the same anchor object wherever the block's fields take one (the block reference lists them).
- **Before the voice exists** word times come from reading pace, so stills and drafts already cut on the right words, roughly; once the clips are made they land on the measured words. get_video lists each clip's word times.
- **Checked at save** (validate_script, save_script): an unknown line, a word number past the end of the line, a word the line does not say (the error lists the line's words with their numbers), an \`nth\` that does not occur, a scene start outside its own or the previous scene's lines, or out of order. If you rewrite a line, check the anchors on it.
- Prefer a word's text to its number: it survives small edits to the line.`;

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
