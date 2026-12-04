// Guide sections shared by every style. Each style's guide.ts composes them
// with its own block reference.

export const specShapeSection = (id: string, version: number) => `## The spec

A script is one JSON object:

\`\`\`json
{
  "specVersion": 1,
  "format": { "id": "${id}", "version": ${version} },
  "meta": { "title": "...", "fps": 30, "width": 1080, "height": 1920, "timing": { ... }, ...style fields },
  "scenes": [ { "id": "...", "type": "...", "lines": [ { "id": "...", "text": "..." } ], ...scene fields } ]
}
\`\`\`

- \`fps\`, \`width\`, \`height\` and \`timing\` have defaults (30, 1080, 1920, and the timing below); leave them out unless you have a reason.
- Every scene and every line has an \`id\`. Keep ids when you edit a line: the audio clip of a line is attached to its id, so changing the text of a line regenerates only that clip. New scenes and lines may leave \`id\` out only if the tool you call fills ids in; otherwise use short unique ids like \`"s3"\` and \`"s3l2"\`.
- Unknown fields are rejected, so a typo is reported instead of silently ignored.
- Images, SVGs, data tables and objects are never URLs or paths: they are asset references \`"asset:<assetId>"\` of assets stored with the video (add them first, then use the id you get back).
- \`format\` names the style: the key keeps its first name so stored scripts stay valid.`;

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
