import { honestySection, specShapeSection } from "../shared/guide";
import { CAMERA_MOVE_INFO } from "./camera";
import { PIXEL_MACHINE_LENGTHS } from "./checks";
import { PART_KINDS, PARTS_LIMITS } from "./parts";
import { ROLE_IDS, ROLES } from "./palette";
import { PIXEL_MACHINE_ID, PIXEL_MACHINE_VERSION } from "./schema";

const lengths = Object.entries(PIXEL_MACHINE_LENGTHS)
  .map(([size, r]) => `- **${size}**: ${r.lengthSeconds.min}-${r.lengthSeconds.max} s (best ${r.targetSeconds.min}-${r.targetSeconds.max} s)`)
  .join("\n");

export const pixelMachineGuide = `# Pixel Machine

A slow-motion trip **into** an everyday machine. One continuous camera, no cuts, that loops: the last frame is the first. A chunky, toy-like machine floats on a deep-navy void, cel-shaded with thick dark outlines and rendered at a third of the resolution, upscaled nearest-neighbour, with Bayer dithering and a limited palette: it looks like a pixel-art game. A retro HUD at the top is the hook: a multiplier tag, a 12-screw gauge and a counter that change as the camera dives into each part. The video is a chain of numbered questions, each opened by a gold ×2 flash and a ring wipe. No narration: the words are on cards and ribbons, the sound is a 120 BPM chiptune bed with blips, power-ups and clunks synced to the picture.

Copy rules: ALL CAPS (the renderer prints capitals anyway), numbers as digits, questions end with "?", no full sentences, never more than about 6 words on screen at once (plus labels).

## Sizes and length

${lengths}

Every size is laid out on its own (HUD, card, labels, safe zones), and the camera poses are relative to the object, so the same script works in any size; tune zooms and shifts per size. Pick the size at Idea; meta.width and meta.height must match it (1080×1920, 1920×1080 or 1080×1080).

- **9:16**: HUD and centred card at the top; the object fills the frame below the card down to the platform's caption (about 90 % of the height) and may rise behind the card.
- **16:9**: the card and its ribbons sit left-aligned under the HUD; zoom 1 frames the object to the full height right of centre (shift x about -0.3 centres it, e.g. for a wide counter). Labels sit beside the object, not at the frame edges.
- **1:1**: compact HUD, centred card, the object below the ribbon to the bottom edge.

Make the length a whole number of 2 s bars (the music is 120 BPM): the check tells you how many seconds to add to the last scene's \`holdSeconds\`.

## The script formula

A chain of questions a curious viewer would actually ask, in the order energy or information flows through the machine, then back:

1. **Hook** (0-2 s): the machine at work in the warm workshop, the question card ("HOW DOES A\\n*DRILL* WORK?") and a red ribbon with a shocking comparison stat ("15,360 RPM: FASTER THAN F1").
2. **Problem** (2-4 s): a \`machine\` scene with a card like "TOO FAST TO SEE" / "TOO BIG TO SEE" that justifies the HUD device; the HUD ramps step by step while the camera **dives** in, the workshop dithers away to the void, the shell turns x-ray.
3. **Chapters ① to ⑤** (\`chapter\`): each a 2-4 word question ("WHAT *SPINS* IT?") and ribbons with ≤ 6 word answers ("COILS PULL A MAGNET"), labels naming 1-3 parts, parts sliding out of the housing (explode), moving (motions). One idea per chapter.
4. **Payoff / test** (\`machine\`, e.g. "TOO TIGHT?", "WRONG KEY?"): the mechanism doing its job in a failure case (a shake, a red blinking screen, a buzz).
5. **Reassemble** (\`machine\` "ALL TOGETHER"): explode back to 0, x-ray off, the workshop dithers back in.
6. **Stat** (\`stat\`): the HUD runs back up with ×2 flashes, an arcade stamp slams in ("REAL / SPEED"), one memorable stat on the card.
7. **Follow + loop** (\`follow\`): the camera trucks onto the FOLLOW sign (it carries \`meta.handle\`), then glides back to the opening pose while the hook card pops back: the video replays invisibly.

Rhythm: a new beat about every 2 s; chapters of 3-7 s; the HUD changes on ~1 s pulses. Let the answer land with the action: \`ribbonAt\` holds a chapter's ribbons until the LCD, gears or counter show them (e.g. "61 × 53 = 3233" drops when the count reaches 3233), and \`holdSeconds\` sets each scene's length.

${specShapeSection(PIXEL_MACHINE_ID, PIXEL_MACHINE_VERSION)}

## meta

- \`object\` (required): \`"asset:<id>"\` of the machine: a parts-kit object (\`upload_asset\` kind "parts") or a 3D model (kind "model", GLB or glTF; see "3D models" below), checked with \`preview_asset\`. One machine per video; the camera, labels and motions refer to its part ids.
- \`handle\` (required): the workspace's handle, e.g. "@SHORTS.STUDIO": on the FOLLOW sign and under the HUD.
- \`hud\` (required): \`tag\` (the multiplier, "REAL SPEED", "2048-BIT"), \`plate\` (the counter's label, two words: "MOTOR RPM"), \`counter\` (0-99999), \`gauge\` (lit screws, 0-12), \`icon\` (${["key", "bolt", "gear", "clock", "lock", "heart"].join(", ")}), \`flash\` (what chapters flash, default "×2 FASTER!"). **The HUD is the truth of the scene**: when the camera dives in, slow it down (tag "32X SLOWER", fewer screws, lower counter); on the way back, ramp it up with flashes. Keep tags short (≤ 12 characters: "128X SLOW").
- \`timing\`: lines are read, not spoken: \`wordsPerSecond\` about 2.2 and \`minLineSeconds\` about 1.7 give the answers time to land.

## Lines are the answer ribbons

There is no narration (the Voice step is skipped). Every line of a scene is a ribbon under the card: red in hook, stat and follow, cream with a red outline in chapters and machine scenes. The latest line's ribbon shows; the first drops in half a second after the card, unless \`ribbonAt\` says when (one beat for the first ribbon, or one per line). A line's length sets how long it stays at reading pace (numbers of 4 digits count as two words), so the lines and \`holdSeconds\` set the rhythm; the check warns when a ribbon shows for under a second. \`*word*\` colours one word. 1-6 words per line, capitals, digits; \`^\` before digits makes a superscript ("65^17 MOD 3233"). Each ribbon must fit the frame width (checked per size).

## Beats

Anything that happens inside a scene takes a beat: \`"start"\`, \`"end"\`, \`"lineN"\` (when the Nth line starts), optionally shifted: \`"line2+0.4"\`, \`"end-1"\`, or a number of seconds from the scene's start. Beats follow the lines, so they stay in sync when the text changes.

## Blocks

### hook
Always first. \`title\` (two lines with "\\n", one *red* word), \`opening\` (the opening camera pose, which the video returns to), plus the machine fields below. The card and the first ribbon are already up on frame 0 (the loop). The workshop is on.

### machine
A scene of the machine: \`title\` (optional unnumbered card), plus the machine fields. Use it for the problem, the payoff and the reassembly.

### chapter
\`number\` (1, 2, 3… in order), \`question\` (2-4 words, ends with "?", one *red* word), optional \`flash\`, plus the machine fields. Opens with the HUD's red ×2 flash, the gold ×2 sprite zipping across, a gold ring wipe and a power-up sound; the numbered card pops in.

### stat
\`title\` (the stat), optional \`stamp\` (two words slammed in as a tilted arcade logotype) and \`stampAt\`, plus the machine fields. Lines are red ribbons.

### follow
Always last. Optional \`title\`, \`loop\` (default true), plus the machine fields. With no camera it trucks onto the sign and returns to the opening pose in the last 1.8 s; with your own camera, a \`return\` move is added at the end unless you end with one. Lines are red ribbons (a question for the comments works).

### Machine fields (every block)

- \`camera\`: one move or up to 4 in a row (below).
- \`explode\`: 0 (assembled) to 1 (exploded): a number, or \`{ "to": 1, "at": "line1", "seconds": 0.8, "parts": ["gear-p"] }\` to move only some parts. Parts slide along the offsets in the object's explode description, in its order. Carries over to later scenes.
- \`xray\`: true or false (or \`{ "to": true, "at": … }\`): the shell turns into a pale outline with sparse dither and internal parts show. Carries over.
- \`workshop\`: true or false: the warm stepped rings, the gold riveted rail and the FOLLOW sign, or the navy void. On in the hook; switch it off as you dive in and on again for the reassembly. Carries over.
- \`ribbonAt\`: when the ribbons drop: \`"start+3.2"\` (the first; the rest keep their spacing) or \`["start+3.2", "start+4.5"]\` (one per line). "lineN" beats move with them.
- \`labels\`: up to 4 \`{ "text": "SUN GEAR", "part": "sun", "side": "left", "at": "line1", "dy": -40 }\`: a cream tag beside the object on that side (clamped inside the frame) with a leader line to the part, typed on ~0.3 s apart. They track the part every frame; use \`dy\` to keep two tags on one side apart.
- \`plaques\`: up to 2 \`{ "part": "factor-counter", "head": "FACTOR", "steps": [{ "value": "2^8 TRIES", "sub": "BRUTE FORCE" }, { "value": "2^16 TRIES" }], "at": "start+0.8", "every": 0.55, "dy": 20 }\`: a gold head, a mint value and a small line hanging under a part (dy px below its anchor), stepping like the HUD: the score of a comparison (MULTIPLY: 1 STEP vs FACTOR: 2^1024 TRIES).
- \`pictures\`: up to 2 \`{ "svg": "asset:<id>", "head": "THE KEY", "side": "center", "y": 0.25, "width": 0.62, "at": "line1", "until": "end-0.5" }\`: an SVG asset (kind "svg") as pixel art on a riveted cream plate with an optional gold head, popping in like a card. Its centre sits at \`y\` of the safe area (0 top, 1 bottom) and it is \`width\` of the frame wide; make room with the camera's \`shift\` or a lower \`zoom\`. Use it for what the machine cannot show in 3D: a key's profile, a cross-section, a diagram.
- \`motions\`: what parts do:
  - \`spin\` \`{ part, rate, unit: "turns"|"teeth", axis?, at?, until?, sound? }\`: meshed gears spin with the same teeth rate and opposite signs.
  - \`move\` \`{ part, offset?, rotate?, at?, seconds?, easing?, back?, sound? }\`: relative to rest, in the parent's space; moves on one part add up (slide a key in, then turn it). Groups are pivots: turn a group to swing everything in it.
  - \`screen\` \`{ part, values, every?, blink?, sound? }\`: step a screen through values (ticks, then a ding; \`blink\` ends red with a buzz).
  - \`count\` \`{ part, from, to, seconds? }\`: count a screen up (whirr, then ding).
  - \`shake\` \`{ part, seconds?, amount? }\` (rattle), \`flash\` \`{ part, seconds? }\` (the part flashes white).
  - \`fade\` \`{ part, from?, to, at?, seconds?, back? }\`: dither a part or group out (to 0.1: a faint ghost) or back in (from 0.1 to 1): the lock steps aside so the gears and a counter take the stage.
  - \`glint\` \`{ part, at?, every? }\`: a pixel star on the part's anchor: marked teeth meeting, a shackle catching the light (every 2 s in the hook).
  - \`digits\` \`{ part, values, at?, every?, spin? }\` on a \`counter\` part: the drum odometer grows to each step's number of digits (a wheel per digit, running off its left end) and its live wheels spin like a brute-force search. Step it with the HUD (same \`every\`).
  - \`spin\` also takes \`travel\` instead of \`rate\`: exactly how far it turns between \`at\` and \`until\` (in teeth with unit "teeth"): meshed 61- and 53-tooth gears with travel 3233 bring their marked teeth back together on the last frame. \`move\` also takes \`scale\` (0.7 shrinks a group to make room).
  - Sounds: ${["clunk", "unclunk", "ratchet", "keyin", "drop", "slide", "whirr", "ding", "buzz", "zap", "rattle", "tick", "blip", "slam"].join(", ")}.
- \`show\` / \`hide\`: part ids to draw or not in this scene (hidden and internal parts are not drawn unless shown).
- \`hud\`: \`{ "steps": [{ "tag": "512X SLOW", "counter": 30, "gauge": 3, "flash": "×2 FASTER!" }], "at": "start", "every": 0.3 }\`: the HUD steps in this scene; the counter rolls like an odometer; a step with \`flash\` flashes red with the ×2 sprite and a power-up.

## Camera moves

A pose is relative to the object: \`{ "target": "object" | "sign" | "<part id>" | [x, y, z], "yaw": -20, "pitch": 14, "zoom": 1, "fov": 38, "shift": [0, 0] }\`. zoom 1 frames the whole object on the frame's short side in every size; \`shift\` moves the target on screen (e.g. [-0.15, 0] leaves room on the right). A move \`{ "move": "orbit", "from": {…}, "to": {…}, "degrees": 30, "at": "start", "seconds": 4, "easing": "inOut" }\` starts where the camera is unless \`from\` says otherwise, so the path is one continuous shot. Targeting a part tracks it as it moves.

${CAMERA_MOVE_INFO.map((m) => `- \`${m.id}\` (${m.name}): ${m.description}`).join("\n")}

Lens about 35-45°; three-quarter view slightly above (pitch 10-15); always moving slowly; the subject often sits left of centre or is cropped by the frame edge.

## The parts kit (objects)

The machine is a parts-kit object: JSON \`{ "kit": "pixel-machine", "name": "…", "parts": [...], "explode": {...} }\`, never code. Read \`get_style\`'s parts kit (its JSON Schema and the padlock example) before building one.

- Kinds: ${PART_KINDS.join(", ")}. Every part has an \`id\`, optional \`parent\` (listed before it), \`position\`, \`rotation\` (degrees), \`scale\`, and flags \`shell\` (turns x-ray), \`internal\` (only seen through the x-ray or when shown), \`hidden\` (until a scene shows it), \`anchor\` (where labels point).
- Roles, never colours: ${ROLE_IDS.map((r) => `\`${r}\` (${ROLES[r].description})`).join("; ")}.
- Groups are pivots: put a group where something hinges (a shackle's leg, a lid's hinge) and its parts inside.
- \`explode.parts\`: per part an \`offset\` (and optional \`rotate\`) and an \`order\`; \`seconds\` and \`stagger\` set the timing.
- Build it 2-6 units across (the padlock body is 2.4 wide), chunky and slightly toy-proportioned: oversized dials, fat screws, big screens. Thin parts vanish at this pixel size.
- Group what a scene moves together: the padlock keeps its shell, LCD, dial and shackle in a \`lock\` group (one fade dithers it out) and its gears in a \`gears\` group (one explode entry, one scale). Empty groups make good anchors (\`gear-mesh\`, where the marked teeth meet) for labels, glints and plaques.
- A \`counter\` part (a drum odometer, origin at its right end, wheels running left) is for "how many tries" scenes; keep it \`hidden\` below the machine and slide it up with a move in the scene that shows it.
- zoom 1 frames the object at rest (hidden parts do not count) as seen from the default three-quarter view; parts that slide out or arrive later may need a lower zoom.
- Limits: ${PARTS_LIMITS.maxParts} parts, about ${PARTS_LIMITS.maxTriangles.toLocaleString("en-US")} triangles (warning from ${PARTS_LIMITS.warnTriangles.toLocaleString("en-US")}), ${PARTS_LIMITS.maxBytes / 1024} KB of JSON.

### 3D models

A GLB or glTF model can be the machine instead of a parts-kit object (\`upload_asset\` kind "model"). The style takes over at render:
- Each material becomes a palette role: the role it is named after (material name \`"accent"\` or \`"role:metal"\`, or \`extras.role\`); emissive materials glow (green-blue as a \`screen\`, other hues as \`glow\`); see-through blended ones are \`glass\`; metallic grey is \`metal\`, metallic yellow \`gold\`, metallic orange \`copper\`; anything else takes the role whose colours are nearest its base colour (plain red: accent, yellow: body, blue: accent2, white: cream, black: dark). upload_asset lists the mapping. Textures are ignored.
- It is centred and scaled to the padlock's size, so zoom 1 and every camera move frame it like a parts object.
- Every node is a part: its id is the node's name in lower-case words with dashes ("Key Pin 1" → \`key-pin-1\`); upload_asset lists them. Labels point at the centre of what a node draws; motions move, turn, flash and fade nodes like parts (offsets in the parent's space, in the style's units: the whole model is about 4.8 across, unless its own nodes are scaled).
- It explodes by node: the first level of the tree with two or more nodes slides outward from the centre, outer nodes first. Name every part as its own node and group what moves together under one node.
- Node extras (three.js \`userData\`) \`{ "shell": true }\`, \`{ "internal": true }\` and \`{ "hidden": true }\` work like the parts flags.
- Keep it chunky and low-poly (a few thousand triangles): detail under a pixel is lost.

The style restyles every part at render: its role becomes a four-band toon ramp with Bayer dither between bands, hard blocky specular strips on metal, a rim light, dark outlines from a depth and normal edge pass, and a crisp dithered glow around screens. So any object comes out on-style; what restyling cannot fix (a part thinner than a pixel, text the pixel face lacks, too many triangles) is reported by upload_asset.

## Workflow

1. Idea: pick the size. Research: the facts and numbers the chapters will show.
2. Script: \`get_style\`, then design the machine on paper: which parts, which chapters, which part answers each question. Write the scene plan with placeholder \`meta.object\` if the object is not uploaded yet, and recommend music and effects (the style's recipe is the default). A Library sound (or the video's own audio file) picked as music replaces the chiptune bed: looped or trimmed to the video's length, faded, mixed at the bed's loudness and normalised with the effects to -14 LUFS; a video length of whole 2 s bars keeps a 120 BPM track on the loop. An effect file plays at the style cue named in its \`cue\` (get_style lists them); the other cues stay generated.
3. Assets: build the object (parts or a model), \`upload_asset\`, fix what its checks report, \`preview_asset\` and look at the assembled and exploded stills; fix proportions, roles and explode offsets until it reads. Put its \`asset:<id>\` in \`meta.object\`. Preview SVGs for \`pictures\` the same way.
4. Voice is skipped. Preview: stills, then a draft; look for labels pointing at the wrong part, text over the action, a camera that loses the subject.

${honestySection}
`;
