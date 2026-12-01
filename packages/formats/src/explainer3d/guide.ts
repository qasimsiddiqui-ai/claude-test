import { honestySection, imagesSection, layoutSection, linesSection, specShapeSection, workflowSection } from "../shared/guide";

export const explainer3dGuide = `# 3D explainer (explainer3d v1)

An explainer drawn in real-time 3D: lit objects on a dark studio stage, a slow camera move in every scene, and big extruded type on top. **30 to 55 seconds** works best (allowed: 20-75 s). Pick it when the subject has a shape worth turning around: something built from parts, a set of numbers to compare, a place on Earth or an orbit, a few strong pictures.

Every scene is one 3D set piece with one idea. You describe *what* to show (an image, the parts, the numbers, a place); the renderer builds the geometry, the lighting and the camera move. There is no free 3D modelling: if a beat fits none of the scene types, say it on a \`card\` with an image.

Shape of a good video:

1. \`hook\` (first): the topic in 1-3 huge words, over a 3D card of the subject's image.
2. 3-5 middle scenes, one per beat. Mix the types: a \`layers\` for "what it is made of", a \`bars\` for "how big", a \`globe\` for "where", a \`card\` for "what it looks like". Two cards in a row are fine; two of the same chart in a row are not.
3. \`outro\` (last): a recap line, then a question for the comments. It carries the image credits.

${specShapeSection("explainer3d", 1)}

## meta

| Field | Required | What it is |
|---|---|---|
| \`title\` | yes | Working title (not shown). |
| \`topicTag\` | no | Tag in the top bar, uppercase, up to 24 characters. |
| \`theme\` | no | Palette \`{ bg, deep, accent, accent2, light }\` as #rrggbb. \`bg\` is the studio void, \`deep\` the panels, the oceans and the darker slabs, \`accent\` the key colour (subtitle key word, kicker, columns, pins, rim light, the type's extrusion), \`accent2\` the second highlight (the highlighted column, the orbit), \`light\` the land dots and light text. Keep \`bg\` and \`deep\` dark: the lighting is designed for a dark stage. Default: deep navy with sky blue and orange. |
| \`timing\` | no | Defaults as for every format. |

## Scene types

Every scene but the hook and the outro has a \`title\` at the top (up to 40 characters, \`\\n\` for two lines, \`*word*\` colours a word). Keep it short: 2-4 words per line read best ("Three *modules*", "How *heavy*\\nis it?").

### hook
- \`title\` (required, up to 48 characters): 1-3 lines of up to ~11 characters, separated by \`\\n\`, drawn huge in extruded 3D type: \`"Tiangong\\nin *3D*"\`.
- \`kicker\`: label above the title, \`"Explained in 3D"\`.
- \`image\`: the subject on a thick glossy card that swings in under the title (cropped to about 5:4; use \`focus\`). Without an image a glass emblem is drawn: always prefer an image of the subject.
- One line, landing the topic within 2-3 seconds.

### card
- \`title\` (required).
- \`image\` (required): a photo on a thick lit card, or a transparent cut-out (\`treatment: "cutout"\`) standing on a glowing pedestal. Photos are cropped to about 3:2 (landscape works best; use \`focus\`). \`zoom\` slowly pushes into the picture on the card's face.
- \`move\`: the camera move. \`orbit\` (default) circles the card, \`push\` dollies in, \`tilt\` tips the card back like a page. For a cut-out use \`push\` (a cut-out is flat, so the camera stays near the front).
- \`caption\`: one or two short sentences under the card (up to 90 characters). \`facts\`: up to 3 \`{ label, value }\` chips. They arrive on line 2, or on the line cued \`caption\`.
- \`source\`: attribution, \`"Source: ESA"\`.
- Cues: \`caption\`.

### layers
An exploded view: the parts start as one tight stack of slabs; on each part's beat the stack opens around it, the slab glows and slides out, and its label appears at the end of a leader line.
- \`title\` (required).
- \`layers\` (required): 2-5 \`{ label, detail? }\`, **top to bottom**. \`label\` up to 20 characters in display type, \`detail\` a short line (up to 40) such as \`"Core module, April 2021"\`.
- Beats: part *k* is revealed on the line cued \`item<k>\` (\`item1\` is the top part). Without cues, line 1 introduces the whole stack and each following line reveals the next part from the top; if there are fewer lines, the remaining parts share the last line. Cue them to tell the story in any order (bottom-up for something that was built from the base).
- \`source\`.
- Cues: \`item1\` ... \`item5\`.

### bars
A 3D column chart on a lit grid floor: the columns rise one after another on the first line; each value appears on top once its column has fully grown.
- \`title\` (required).
- \`unit\`: shown once under the title, \`"tonnes"\`.
- \`bars\` (required): 2-5 \`{ label, value, display?, highlight? }\`, left to right. \`label\` up to 12 characters (short: "ISS", "Skylab"). \`value\` is the number as reported and sets the height (columns share one scale, starting at zero). \`display\` is how the value is written on the column, up to 10 characters (\`"~100"\`, \`"1.2 bn"\`); default the number itself. Mark at most one column \`highlight: true\`: on its beat it glows in \`accent2\`, the others dim and the camera leans towards it.
- The highlight arrives on the line cued \`highlight\`, else on the last line.
- \`source\` (strongly recommended for numbers): \`"Source: NASA"\`.
- Cues: \`highlight\`.
- A value under 3% of the largest is a sliver (warning). Five columns is the most that stays readable on a phone.

### globe
A dot-matrix Earth with a glowing atmosphere. It turns to the place and a pin rises there with pulsing rings; an orbit ring can draw itself around the globe with a craft riding along it.
- \`title\` (required).
- \`place\`: \`{ label, lat, lon }\` in degrees (north and east positive), e.g. \`{ "label": "Wenchang", "lat": 19.61, "lon": 110.95 }\`. The label is up to 24 characters. Check the coordinates in the brief: the pin lands exactly where you say.
- \`orbit\`: \`{ inclination, label? }\`: the ring's tilt against the equator in degrees, and the craft's label. The orbit's height is **not to scale** (it is drawn well above the surface): never say "as you can see, it is close to the ground".
- At least one of \`place\` and \`orbit\` (error otherwise).
- \`caption\`, \`facts\`, \`source\` as on a card.
- Beats: the pin rises on line 1 (or the line cued \`place\`); the orbit draws on line 2 (or the line cued \`orbit\`; on line 1 if there is no place); the caption arrives on the last line (or the line cued \`caption\`).
- Cues: \`place\`, \`orbit\`, \`caption\`.

### outro
Always last: the question in big extruded type over a slowly turning glass emblem, and the credits.
- \`question\` (required, up to 48 characters): \`\\n\` breaks lines, \`*word*\` colours a word.
- \`kicker\`: label above, \`"Your turn"\`.
- \`credits\`: required when any image is used: authors and licences.

## Cues that point at nothing

A line cued for a beat the scene cannot show (\`orbit\` on a globe without an orbit, \`highlight\` on a chart with no highlighted column, \`caption\` with no caption or facts) is a warning: the line plays, but nothing happens on it.

${linesSection}

${imagesSection}

In this format an image is always on a 3D object, never full-bleed: the photo is cropped to its card (hook about 5:4, card about 3:2), so set \`focus\` on the part that matters. Labels are drawn under the card.

${layoutSection}

The 3D objects stay inside the stage. Titles sit at the top of the stage; captions and fact chips at its bottom (y 1170-1430). Keep captions to two lines.

${honestySection}

Charts: columns always start at zero and share one scale, so their heights compare honestly. Use the reported numbers; round only as the source does, and write approximations in \`display\` ("~100"). Say what a number includes when it matters ("with visiting craft").

## Checks run on save

Errors: invalid fields, length outside 20-75 s, subtitle too long, more than one highlight in a subtitle, emoji, the outro missing or not last, images used without credits, a layer cue past the last layer, more than one highlighted column, a chart whose values are all zero, a globe with neither a place nor an orbit.
Warnings: length outside 30-55 s, no hook first, 5-9 words per line, a break that splits a name or number, a photo without a label, a column under 3% of the largest, a cue whose beat has nothing to show.

## Rendering

3D scenes are drawn with WebGL. On the render PC this uses its GPU; without one the worker falls back to software rendering, which is several times slower. Stills take a few seconds more than in the other formats. This does not change how you write the script.

${workflowSection}
`;
