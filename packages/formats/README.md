# @studio/formats

The registry of styles (docs/GLOSSARY.md), the Worker-safe part of each: its Zod schema (the full spec of that style), its style guide, its blocks and their fields (read from the schema), sizes with length ranges, camera moves, default sound, checks and a complete example. Runtime-light: safe for Cloudflare Workers. The package keeps the name "formats" until milestone 5.

Styles today: **Pixel Machine** (`pixel-machine` v1) and **Paper** (`paper` v1), both `status: "draft"` until the owner approves their pilots, drawing 9:16, 16:9 and 1:1, and the four legacy ones (the old formats), `legacy: true`, `status: "published"`, drawing only 9:16: `news` v1 (news explainer), `versus` v1 (two contenders, rounds, verdict), `listicle` v1 ("top N" countdown), `explainer3d` v1 (3D explainer: extruded-type hook, images on lit 3D cards, exploded layer stacks, 3D column charts, a globe with a pin and an orbit; camera moves orbit, push, tilt). They are removed in milestone 5. The 3D style is drawn with WebGL, so its render machine needs a working Chromium GL backend (see `packages/renderer-remotion/README.md`, "WebGL"); its spec is plain data like the others.

A spec still names its style in `spec.format` (`{ id, version }`): the stored specs kept that key in milestone 1.

## Public API

```ts
listStyles(): StyleDefinition[]                   // latest version of each style
getStyle(id, version?): StyleDefinition | undefined
listAllStyleVersions(): { id; versions: number[] }[]
styleSize(style, size): StyleSize | undefined     // the style's entry for "9:16" | "16:9" | "1:1"
validateSpec(input, { lineDurationsMs?, fillIds?, size? }): { ok; spec?; issues: Issue[] }
checkSize(style, spec, size): Issue[]             // size.unsupported, size.mismatch
styleJsonSchema(id, version?): object             // JSON Schema (input shape) for MCP and generated forms
blocksFromJsonSchema(schema): Block[]             // blocks and their fields, as StyleDefinition.blocks
imageRefs(spec): string[]                         // asset ids of every image used
migrateLegacyContent(json, { imageMap?, ids? }): VideoSpec   // old shorts-remotion content/*.json -> v1 spec
newsStyle, versusStyle, listicleStyle, explainer3dStyle      // namespaces: schemas, scene types, examples, checks
AssetRefSchema, ImageSchema, type Image
```

`StyleSource` (what a folder exports): `id, version, name, description, status` (`draft` | `published`), `legacy`, `sizes: [{ size, lengthSeconds {min,max}` (outside is an error), `targetSeconds` (outside is a warning) `}]`, `schema`, `guide` (markdown), `example`, `check(spec, opts?)`, `newSpec(title)`, `cameraMoves: [{ id, name, description, usedBy? }]`, `sound: { narration: { voice, speed } | null, musicTags, effectTags }`, and for styles that draw objects: `palette` (colours and palette roles), `partsKit` (kinds, roles, limits), `assets` (the asset kinds upload_asset takes, each with `contentType`, `maxBytes`, `schema()`, an `example` and `check(value)`), `soundRecipe` (data the worker generates music and effects from), `effectCues` (the cue names a picked effect file can play at) and `restyleNotes(kind, bytes, name)` (what restyling will do to an uploaded SVG, model or data table, for upload_asset's answer). An `assets` entry is either a style's own kind (`parts`: checked by its `check` on upload, with `schema()` and `example`) or a kind the studio checks itself (`svg`, `model`, `data`) or `image`, listed to say how the style draws it (`description`, `restyle`, `usedBy`) and to add its own `check`. `StyleDefinition` adds `blocks: [{ type, description, cues, fields: [{ name, description, required, type }] }]`, read from the schema when the style is first used.

`validateSpec` parses the envelope, picks the style by id and version (`spec.format`), parses with the style's schema (Zod issues become `Issue`s with `path`, `sceneId`, `lineId`), checks the size when one is given (the style must draw it, and `meta.width`/`meta.height` must have its shape), then runs the style's checks. `ok` means no error-severity issue. With `fillIds: true` missing ids are filled first (`ensureIds`). Pass the audio clip lengths as `lineDurationsMs` so the length check uses them.

Schemas are strict: an unknown field is an error, so typos surface. Format-specific data lives in `meta` and in scenes, never at the top level (the job payload schema keeps only the envelope's top-level keys).

## Pixel Machine (`src/pixel-machine/`)

The first new style, built from `videos/rsa-engineered`. Its files show how a style is built now:

| File | What |
|---|---|
| `schema.ts` | The spec: `meta.object` (a parts-kit object or a 3D model asset), `meta.handle`, `meta.hud`; blocks `hook`, `machine`, `chapter`, `stat`, `follow`, sharing the machine fields (camera, explode, xray, workshop, `ribbonAt`, labels, plaques, `pictures` (SVG assets on plates), motions, show/hide, HUD steps). Motions: spin (rate or exact `travel`), move (offset, rotate, scale), screen, count, shake, flash, fade, glint, digits |
| `parts.ts` | The parts kit: `PartsObjectSchema` (17 kinds, including the `counter` drum odometer, each part a palette role, groups as pivots, an explode description), `checkPartsObject` (ids, parents, explode, complexity, thin parts, glyphs), `summarizeParts`, `restPose` (bounds) |
| `palette.ts` | Colours and the palette roles parts pick (`ROLES`: ramp, specular, rim, emissive, glass) |
| `model.ts` | A 3D model as the machine (restyling, ADR-0002): `roleForMaterial` (a named role, else emission → screen/glow, blending → glass, metalness by hue → metal/gold/copper, else the role whose ramp is nearest in OKLab), `modelObject(structure)` (every node a group part with a kit id and an anchor; the normalising centre and scale, which the renderer bakes into every translation and the geometry so node spaces are in the style's units; an explode description: the first level with two or more nodes slides away from its biggest node), `describeModel` (upload notes), `objectFileKind` |
| `picture.ts` | How an SVG becomes pixel art: `pixelate(rgba, w, h)` (alpha threshold, every pixel snapped to `SVG_PIXEL_COLORS`, a one-pixel ink outline). The renderer rasterises the SVG after `normalizeSvg` (crisp edges, strokes at least a pixel) from `@studio/assets` |
| `camera.ts` | Camera moves (`hold`, `push`, `pull`, `dive`, `orbit`, `truck`, `return`) as data; `cameraSegments` (the path), `poseAt`, `blendPose` |
| `time.ts` | Beats (`"line2+0.4"`, `"end-1"`), easings, transitions |
| `schedule.ts` | `buildSchedule(spec, timeline)`: one pure function giving every block's beats (cards, ribbons, wipes, labels, plaques, explode/x-ray/workshop changes, motions, stamp, the loop), the HUD states and flashes, the camera path and the sound cues. The renderer and the sound generator both read it. `sceneTimings` moves lines by `ribbonAt`; `spinTurns` and `digitsAt` are the motion curves the renderer samples |
| `layout.ts` | Boxes per size (HUD, card and its alignment, ribbons, labels beside the object, plaques, safe area) and the text measures; the renderer draws in them and `checks.ts` measures against them |
| `font.ts`, `slab-font.ts` | The 5×7 and 3×5 bitmap faces and the pixel slab title face (DejaVu Serif Bold baked to 1-bit by `scripts/gen-slab-font.ts`) |
| `checks.ts` | Lengths per size, structure, text fit per size, glyphs, beats, the loop; `checkObjectRefs(spec, object)` (parts the scenes name exist) |
| `sound.ts` | Default sound (no narration, chiptune tags) and the sound recipe; `effectCues` are the schedule's `SFX_KINDS` |
| `padlock.ts`, `example.ts`, `guide.ts` | The RSA padlock as one parts-kit object (lock and gears groups, the drum counter), the example (the 9:16 RSA pilot's script), the style guide |

## Paper (`src/paper/`)

The narrated investigative explainer, built from `videos/vox-kit` and the two hand-made videos made with it (`videos/gates-farmland`, `videos/gold-rush`), reworked against the reference breakdown (bigger type that fills each size's stage, constant camera motion, something new on every spoken beat, labels that never collide, maps racking between places). `wordAnchors: true`: every field that says when something happens is a word anchor.

| File | What |
|---|---|
| `schema.ts` | 14 blocks: `title` (title, chapter, term, date), `headline` (article card with highlighter, body, stack of earlier headlines), `quote`, `stat` (count-up, share ring), `line`, `bars`, `share` (stacked, donut, pie; the stacked bar is a tall column in 9:16), `timeline` (2-6 dated events landing as they are named, a dot travelling between them; vertical in 9:16 and 1:1, horizontal in 16:9), `world`, `usmap`, `objects`, `illustration`, `photo`, `ending`. Every scene: `start`, `paper` (dark/light), `camera`, `swoosh`. `meta.accent` (coral, gold, blue), `meta.handle`; fps 24 |
| `data.ts` | `DataSchema` (a data asset `table` with `label`, `columns`, `from`/`to`, `rowStyle`; or inline `rows`), `resolveRows(data, table)`, `xValue` (years, months, quarters), `formatValue`, `niceTicks` |
| `camera.ts` | Camera moves as data (`drift`, `push`, `pull`, `pan`, `rack`, `orbit`, `hold`), block defaults, `poseAt(track, frame)` |
| `schedule.ts` | `buildSchedule(spec, timeline, { tables })`: scene windows, paper mode and arrangement, every element's beat (anchors resolved with `resolveAnchor`; the rest spread over the scene's spoken words, kept in order between anchored ones: `spread`, `between`), the camera track, swooshes, swells, the closing fade and the sound cues; counts, bars, segments, stacks, rings and timeline events are timed to have landed on their final value 0.4 s before the cut (`finishBy`) (`whoosh`, `tick`, `thump`, `shimmer`) |
| `layout.ts` | `LAYOUTS` per size (stage, head, body, text/visual boxes, captions, handle, base type sizes), `textWidth` / `wrapText` / `fit` on the bundled fonts' widths (`metrics.ts`, generated by `scripts/gen-paper-metrics.py`), `fitRules(layout)` per block field, `statRing`/`statColumn` (the stat's ring beside the figure in 16:9 and 1:1, under it in 9:16), `timelineColumn`: the renderer sets text with them, the checks measure with them |
| `checks.ts` | Length per size; lines (one spoken sentence, 3-26 words); ending last; three same blocks in a row; text fit per size; a source under every figure (`hasFigure`: years and dates do not count) and listed in the ending; charts need a source or `illustrative`; highlights ≤ 8 words and verbatim; article cards neutral; places on the maps (`geo.ts`); camera targets; object counts; beats outside their scene; nothing new for 5 s (a data asset's `rowStyle` anchors count, though the table is not loaded at check time) |
| `lineart.ts` | `restyleSvg` (normalizeSvg: one 3 px stroke, non-scaling by default; the renderer restyles at the drawn width with scaling strokes instead, because Chrome cuts the pathLength draw-on of non-scaling strokes short on a drawing scaled up; colours by lightness, red to the accent; light-filled drawings as white plates with grey lines), `analyzeLineArt`, `describeLineArt` |
| `geo.ts`, `geo-data.ts` | Country and state names, aliases, codes and label points (generated by `scripts/gen-paper-geo.ts` from the renderer's shapes) |
| `palette.ts` | Colours, accents, tones (`accent`, `a`, `b`, `neutral`, `muted`), inks per paper |
| `sound.ts` | Default sound (`kokoro/am_michael` at 1.1), the `ambient` sound recipe and `ambientFromRecipe` |
| `example.ts`, `guide.ts` | `paperExample(size)`: a 68 s gold slice using every block but `timeline` (the pilots use it) (fixtures `paper-gold-price`, `paper-vault`, `paper-bullion`); the style guide (script formula, pacing, picking blocks, anchoring, sources and highlights, sizes, every block) |

## Adding a style

1. Make `src/<id>/` with:
   - `schema.ts`: scene schemas with `sceneBase("<type>")` (lines without cues) or `cuedSceneBase("<type>", ["cue", ...])`, built with `z.strictObject`; images with `ImageSchema`, flags and logos with `AssetRefSchema`; then `specSchema("<id>", 1, { ...meta fields }, z.discriminatedUnion("type", [...]))`. Give every field a `.describe()`: it ends up in the JSON Schema Claude reads.
   - `checks.ts`: `commonChecks(spec, LENGTH, TARGET, opts)` (length, subtitles, emoji, hook) plus your rules; `checkClosing(spec, "<last scene type>")` if the video can use images (credits); `checkImageLabels`, `checkItemCues` where they apply.
   - `guide.ts`: a markdown string: what the video is, its shape, every meta field and scene field, cues and beats, length range, then the shared sections from `shared/guide.ts` (spec shape, lines and subtitle rules, images, layout, honesty, workflow).
   - `example.ts`: a complete valid spec typed as the format's spec type. Use asset ids that exist in `packages/renderer-remotion/fixtures/` (file name without extension) so it renders.
   - `index.ts`: the `StyleSource` (with `newSpec`, `sizes`, `cameraMoves`, `sound`, `status: "draft"` until the owner approves its pilots).
   - For anything timed inside a block, a pure schedule function next to the schema (like `pixel-machine/schedule.ts`), tested on its own; components only draw what it says.
   - For text the renderer draws in boxes, the boxes and measures in a module both the renderer and `checks.ts` import (like `pixel-machine/layout.ts`), so the text-fit check and the drawing agree.
   - For narrated styles that cut and cue on spoken words: spread `sceneStartField` into each scene schema (a scene's `start` anchor), use `AnchorSchema` for every field that says when something happens, set `wordAnchors: true` (get_style then appends the shared `displaySection` and `anchorsSection` to the guide, so do not repeat them). `validateSpec` checks every anchor (`checkAnchors`) for every style. In the renderer, resolve anchors with `resolveAnchor`/`anchorFrame` on the timeline (built with `clipTimelineOptions(audio)` so measured word timings are used) and draw captions from `captionPages(timeline)` + `captionAt(pages, frame)`; never time words yourself.
   - For styles that draw objects or take assets: `assets` (kinds with `check`), `partsKit`, `palette`, and a `soundRecipe` if it has no narration. Put the example assets in `packages/renderer-remotion/fixtures/` (`scripts/write-fixture-objects.ts` writes them from the registry).
2. Add it to `SOURCES` in `src/index.ts` and export its namespace.
3. `npx vitest run packages/formats`: the registry tests check that the example validates without warnings, `newSpec` is valid, the guide covers every scene type, every scene type is a block with a description, and the JSON Schema builds (the 9:16-only, `legacy: true` assertions apply to legacy styles only). Add the style's own tests next to it (`pixel-machine/pixel-machine.test.ts`: parts kit, beats, camera, schedule, checks per size).
4. Draw it in `packages/renderer-remotion` (see that README); the renderer's `styles()` must list it for a worker to take its jobs.

A new **version** of a style (a change of look) is a new definition with the same id and a higher `version` in `SOURCES`; keep the old one so videos pinned to it still validate and render (ADR-0005). Adding a block, camera move or part is a compatible change within a version.

## Tests

`npx vitest run packages/formats`: every example validates; Pixel Machine's parts kit, beats, camera path, schedule and per-size checks; Paper's checks, schedule with and without word timings, layout and text fit per size, data-asset charts and the SVG line-art path (`paper/paper.test.ts`); every legacy shorts-remotion content file (copied to `src/legacy/fixtures/`) migrates, validates, and produces exactly the frames the old project's timeline produced (`src/legacy/old-timelines.json`); broken specs yield issues with paths.

Scripts: `npx tsx packages/formats/scripts/print-migrated.ts <content.json> [--sequential]`, `scripts/gen-example.ts` (how the news and versus examples were generated), `scripts/gen-paper-metrics.py` (Paper's font widths; `uv run --no-project --with fonttools --with brotli python …`), `scripts/gen-paper-geo.ts` (Paper's place names).
