# @studio/renderer-remotion

Remotion compositions for every format, and the adapter that implements the `Renderer` interface of `@studio/video-spec`. Node only: the web app never imports it; the PC worker does.

## Public API

```ts
import { createRemotionRenderer } from "@studio/renderer-remotion";

const renderer = createRemotionRenderer({ concurrency?, chromiumLibPath?, gl?, browserExecutable?, crf?: { final?: 18, draft?: 28 }, logLevel?, onBundleProgress? });
renderer.styles();                                   // [{ id: "news", versions: [1] }, ...] (style ids and versions it draws)
renderer.check(spec);                                // layout warnings (display text too small), unsupported format
await renderer.stills({ spec, assets, audio, outDir, quality, signal? }, frames?);  // PNGs; default frames: middle of each scene's first line
await renderer.render({ spec, assets, audio, sound?, outDir, quality, signal? }, (p) => ...); // H.264 yuv420p MP4 with the mixed sound; result.sounds says what was mixed
renderer.assetPreviews();                            // [{ id: "pixel-machine", versions: [1], kinds: ["parts", "model", "svg"] }, { id: "paper", versions: [1], kinds: ["data", "svg", "image"] }]
await renderer.assetStills({ style, size, kind, url, name?, credit?, outDir, signal? });  // [{ view: "assembled" | "exploded" | "plate" | "chart" | "frame", file }]
mixSoundtrack(spec, { lineDurationsMs? }, chosen?);  // { track, used } for styles without narration, or null
mixNarration(voice, music, { tempo? });              // a narrated style's chosen music ducked under the voice, -16 LUFS
mixPaper(spec, timelineOptions, voice | null, chosen?, { tables? });  // Paper: voice + ambient bed (or chosen music) ducked + effects on its cues, -16 LUFS
soundtrackFor(spec, { lineDurationsMs? });           // WAV bytes of the style's generated soundtrack (nothing chosen), or null
await renderer.close();                              // closes the shared browser
```

- The Remotion bundle (`src/remotion/index.ts`) is built once, lazily, and reused; one headless Chrome is shared by every call until `close()`.
- `final`: CRF 18, full size, `final.mp4`. `draft`: CRF 28, `scale: 0.5` (540x960), `draft.mp4`. Stills are half size in draft quality too.
- The spec is validated with its format's schema first (defaults filled in), and every `asset:` id must be in `assets`, else the call throws.
- `RenderOutput` is measured from the file: duration, size, fps, bytes, and `hasAudio` (an audio stream exists).
- `signal` aborts a render through Remotion's `makeCancelSignal`.
- `gl` (or env `STUDIO_CHROMIUM_GL`; default `"angle"`) is Chromium's OpenGL backend, passed as `chromiumOptions.gl` to the browser, `selectComposition`, `renderStill` and `renderMedia`. See "WebGL" below. `parseChromiumGl(value)` validates a name; `CHROMIUM_GL_BACKENDS` lists them.
- `chromiumLibPath` (or env `STUDIO_CHROMIUM_LIBS`) is prepended to `LD_LIBRARY_PATH` for headless Chrome, for machines where its system libraries cannot be installed (see `apps/worker/README.md`).
- **Sound at render** (`src/sound/`, pure; the adapter decodes files with ffmpeg: `ffmpegPath`, env `FFMPEG_PATH`, else `ffmpeg` on PATH). A style without narration (Pixel Machine) has no voice clips; `render()` mixes its soundtrack after the picture renders (`mixSoundtrack`), in this order: a chosen music file (`input.sound.music`, a Library sound or the video's own) replaces the generated bed, fitted to the length (`fitMusic`: trimmed, or looped on whole bars when the tempo is known, seams crossfaded, faded in and out, starting on frame 0 so it turns over with the video's loop) at the generated bed's loudness; a chosen recipe is generated instead of the style's; nothing chosen, the style's recipe (chiptune bed and effects on their cue frames, ported from `videos/rsa-engineered/scripts/audio.ts`). Effect files play at every cue of their `cue` name, at the peak level of the generated effect they replace; other cues stay generated. The mix is normalised to the recipe's loudness (−14 LUFS integrated, BS.1770 gating in `integratedLufs`) with a soft limit at −1.5 dBTP, then encoded as AAC. Paper (`mixPaper`, the narrated style with a generated bed): the rendered voice is normalised to −16 LUFS; under it the bed (a chosen music file, else a chosen recipe, else the style's `ambient` recipe: sub drone, gated saw pulse, pad, air, heartbeat kick, swelling at act changes, `src/sound/ambient.ts`, ported from `videos/vox-kit/audio/synth.ts`) sits 18 dB below and ducks 12 dB while the voice speaks; whoosh, tick, thump and shimmer land on the schedule's cues (an effect file picked with that `cue` replaces it); the mix is set to −16 LUFS with a soft limit. The adapter fetches the spec's data tables so ticks land on every bar. Other narrated styles with a chosen music file use `mixNarration` (same levels, no effects). Stills are silent.
- **Objects.** Before rendering a Pixel Machine spec the adapter loads its object (a parts-kit object or a GLB/glTF model, told apart by `objectFileKind`) and runs `checkObjectRefs`: a label or motion naming a part the object lacks fails the job with a readable message.
- **Asset stills** (`preview_asset`): the `AssetPreview` composition draws one asset alone in its style and size, at half size: parts-kit objects and models on frame 0 assembled and frame 1 exploded (framed on what is drawn), SVGs on frame 0 on their plate (`ASSET_VIEWS`).

Composition props (`ShortProps`): `{ spec, assets: Record<assetId, url>, audio: Record<lineId, { url, durationMs }> }`. `calculateMetadata` sets size, fps and length from `buildTimeline(spec, { lineDurationsMs })`, so a voiced video is as long as its clips. Each clip plays from its line's first frame (`<Audio>` from `@remotion/media`); lines without a clip are silent and timed by reading pace.

## Layout

```
src/index.ts                     adapter (createRemotionRenderer)
src/check.ts                     renderer-specific checks
src/remotion/index.ts            registerRoot (Studio and bundle entry)
src/remotion/Root.tsx            composition "Short" (+ Studio previews of the other examples)
src/remotion/Short.tsx           switches on spec.format.id; assets context; audio track
src/remotion/shared/             timeline adapter, subtitles, assets, fonts, animation helpers
src/remotion/formats/news/       news explainer (ported from shorts-remotion)
src/remotion/formats/versus/     versus (ported; subtitles now the shared style)
src/remotion/formats/listicle/   top-N countdown (new, in the news visual language)
src/remotion/formats/explainer3d/  3D explainer: WebGL scenes with @remotion/three (three.js + react-three-fiber)
src/remotion/formats/pixel-machine/  Pixel Machine v1: engine (low-res pass, outlines, glow, upscale), materials (restyling),
                                 parts3d (parts kit -> three.js), world (object, workshop, camera), ui (HUD, cards, labels…)
src/remotion/formats/paper/      Paper v1: PaperShort (scenes, paper, swooshes, captions), blocks/ (cards, charts, maps,
                                 objects, art), three/ (stage, fat lines, world and US maps, object stacks), PaperAsset
                                 (preview_asset), font-data.ts (generated), geo/ (Natural Earth, US Census shapes)
fonts/paper/                     Inter Tight, Source Serif 4, IBM Plex Mono (OFL, OFL.txt): the source of font-data.ts
src/sound/                       generated soundtracks (chiptune and Paper's ambient bed from sound recipes and the schedule's cues), mixing, WAV encoder
fixtures/                        CC-licensed test images, named <assetId>.<ext>, with CREDITS.md
scripts/render-example.ts        renders a format's example for checking by eye
scripts/gen-paper-fonts.ts       writes paper/font-data.ts from fonts/paper/*.woff2
scripts/make-paper-bullion.py    draws fixtures/paper-bullion.jpg (the Paper example's photo, own work)
```

## Trying it

```bash
npx tsx packages/renderer-remotion/scripts/render-example.ts all                 # stills of every example -> packages/renderer-remotion/out/<format>/
npx tsx packages/renderer-remotion/scripts/render-example.ts news --frames 0,300  # chosen frames
npx tsx packages/renderer-remotion/scripts/render-example.ts listicle --video --audio   # draft MP4 with a tone clip per line
npx tsx packages/renderer-remotion/scripts/render-example.ts explainer3d --gl swangle   # 3D format on a machine without a GPU
npx tsx packages/renderer-remotion/scripts/render-example.ts --spec my-spec.json --gl swangle   # any spec file -> out/<format>-my-spec/
npx tsx packages/renderer-remotion/scripts/render-example.ts pixel-machine --gl swangle --size 16:9   # the example in another size
npx tsx packages/renderer-remotion/scripts/render-example.ts pixel-machine --gl swangle --video       # draft MP4 with the generated soundtrack
npx tsx packages/renderer-remotion/scripts/render-example.ts pixel-machine --gl swangle --asset pixel-padlock   # a fixture object alone, assembled and exploded
npx tsx packages/renderer-remotion/scripts/render-example.ts paper --gl swangle --size 1:1 --asset paper-gold-price  # a Paper data table as a chart (also paper-vault, paper-bullion)
npx tsx videos/pilots/paper/stills.ts --size 16:9          # every Paper block in one size + a contact sheet (videos/pilots/paper/out/)
npm run studio -w @studio/renderer-remotion                                     # Remotion Studio with the examples and fixtures
```

## WebGL and the 3D format

`explainer3d` draws each scene on a transparent `<ThreeCanvas>` (from `@remotion/three`) between a CSS backdrop and HTML type. Rules it follows, and any 3D scene should:

- Every transform is computed from `useCurrentFrame()` (with `interpolate`/`spring`); never r3f's `useFrame`, clocks or `Math.random` (use Remotion's seeded `random()`). `<ThreeCanvas>` renders exactly one frame per Remotion frame.
- Images become textures through `useImageTexture` (`formats/explainer3d/texture.ts`): it holds the render with `delayRender` while the image loads, crops and grades it on a 2D canvas (focus, duotone, blur), and releases the hold in the same commit that mounts the canvas, so no frame is captured without its texture. Scenes do not mount their canvas until the texture is ready.
- No fonts in WebGL: type is HTML over the canvas (the extruded look is stacked CSS text shadows). Labels that follow 3D points use `project(rig, point)` with the same camera rig the canvas uses.
- The land dots of the globe come from a 1-degree land mask (`landmask.ts`, from Natural Earth, public domain) shipped as data.
- Browser-safe: no Node APIs, so `@remotion/player` previews it too (`./compositions`).

Headless Chrome needs a working GL backend for WebGL, set with `gl` / `STUDIO_CHROMIUM_GL`:

- `angle` (default): the GPU through ANGLE; right for a Linux or Windows PC with a GPU.
- `swangle`: SwiftShader software WebGL through ANGLE, for machines without a GPU. On this repository's dev machine (no GPU) every 3D render uses it: `npx tsx packages/renderer-remotion/scripts/render-example.ts explainer3d --gl swangle`. With `angle` there, a 3D render fails with `Error creating WebGL context`; 2D formats render with either.
- Cost with `swangle` on the dev machine (draft, 540x960): about 8-20 s per still (each still is a fresh page: WebGL context, shaders, reflections), about 0.4 s per video frame (the 43.5 s example in 8.5 min). A GPU with `angle` should be far faster.
- `angle-egl`, `egl`, `vulkan`: alternatives for Linux GPU machines where `angle` does not work.

The 2D formats render with any backend.

## Pixel Machine: how the style draws

One `<canvas>` for WebGL (three.js directly, no react-three-fiber) and one 2D canvas for the UI, drawn synchronously in a layout effect per frame, held by `delayRender` until the object asset (parts or model) and every picture are loaded, checked and rasterised. Everything is a function of the frame and of `buildSchedule(spec, timeline)` from `@studio/formats`; no clock, no `Math.random` (Remotion's `random()`).

- **Engine** (`engine.ts`): the scene renders at a third of the output size (360×640, 640×360, 360×360) into colour and normal+depth targets; the post pass draws ink outlines from depth and normal edges, a crisp dithered glow around mint screens and orange sparks, and the vignette; a nearest-neighbour blit upscales it so every 3D pixel is 3×3.
- **Models** (`model3d.ts`): GLTFLoader reads the shapes and the node tree; every material is replaced by its palette role's material (`pm.roleForMaterial`), lines and points are hidden, missing normals computed; the normalising scale (`pm.modelObject`) is baked into every translation and the geometry, so motion offsets are in the style's units; every node is a part (moves, flashes, fades, labels, explode by node).
- **Pictures** (`picture.ts`, `ui.ts`): a scene's `pictures` (SVG assets) are fetched and rasterised before the first frame: `normalizeSvg` (crisp edges, strokes at least 1.15 px), drawn by the browser at the style's pixel size (one pixel = `layout.scale` output pixels), `pm.pixelate` (palette, alpha threshold, ink outline); the UI pass draws them on a riveted cream plate with an optional gold head, popping in at 12 fps.
- **Restyling** (`materials.ts`, `parts3d.ts`): each part's palette role becomes a four-band toon ramp with Bayer dither between the bands, hard specular strips, rim light; emissive roles are flat and glow; `glass` and x-rayed shells are a pale silhouette line with sparse dither; screens, dials, labels and the counter's digit wheels are canvas textures in the bitmap faces. Every material has its own opacity, so a `fade` dithers one part or group out. Nothing in an asset can pick a colour or a shader.
- **World** (`world.ts`): the object plus the workshop (stepped rings, gold riveted rail, the FOLLOW sign with `meta.handle`) placed around the object's bounds; per frame the explode (per part, with the object's order and stagger), x-ray, workshop dither, motions (moves add up and may scale; spins ease in and out, or turn an exact `travel`; fades; the counter's odometer from `digits`), screens, visibility, and the camera. `frameCamera` turns a pose (target, yaw, pitch, zoom, shift) into a camera that fits the object's box, as seen from the default three-quarter view, into the size's safe area (zoom 1 fills it; the distance does not change with the angle, so orbits keep their size), so one camera path works in every size.
- **UI** (`ui.ts`): HUD, cards and ribbons (centred, or left-aligned in 16:9), labels placed beside the object's projected screen box (`engine.bounds`) with leader lines to projected part anchors, plaques under parts, glints, ring wipes, the ×2 sprite, the stamp, sparks; all positions from `LAYOUTS[size]` in `@studio/formats` (the boxes the text-fit checks measure), UI motion stepped at 12 fps.
- **Versioning**: `Short.tsx` switches on `id@version` (`pixel-machine@1` → `PixelMachineV1`), so a later version never falls back to v1's components; `supported.ts` lists what the worker reports.

## Paper: how the style draws

HTML and SVG over the paper, three.js (react-three-fiber through `@remotion/three`) only for the map and object scenes, each scene in a `<Sequence>` so a 3D canvas exists only while its scene is on screen. Every frame is a function of the frame and of `buildSchedule(spec, timeline, { tables })` from `@studio/formats` (scene windows, every element's beat with word anchors resolved, camera tracks, swooshes, the closing fade); data tables and SVGs are fetched before the first frame (`delayRender`).

- **Paper** (`chrome.tsx`): charcoal or off-white with bands, a huge circle and a wedge that drift and morph to the next scene's arrangement over its first second; grain.
- **Camera**: 2D blocks sit in a `CameraLayer` (zoom about the stage's centre, focus shifted towards a point, never further than the zoom has room for, so a gentle rack does not slide the title off-frame) from `pp.poseAt`; maps turn the pose into an orbit rig (target, distance from the view's span, yaw), racking from place to place; object scenes orbit.
- **Type**: the bundled faces (`kit.tsx` loads `font-data.ts` with `FontFace`), sized with `pp.fit` on the rules of `pp.fitRules(layout)` (the boxes and measures the text-fit checks use). Captions are `captionPages` / `captionAt` pages with the spoken word lit.
- **Blocks** (`blocks/`): title cards (title, chapter, term, date), article cards with the highlighter wipe (word by word, so it wraps line by line) and earlier headlines fanned above them, quote cards, the stat with count-up and ring (under the figure in 9:16, beside it in 16:9 and 1:1), line, bars and share charts from `pp.resolveRows` (in 9:16 the stacked share is one tall column with its labels beside each segment), the timeline (`blocks/timeline.tsx`: a rail drawing on, a dot travelling to each event as it lands, earlier events dimmed), the world and US maps (countries rise and fill as named; labels avoid each other with leader lines and drop below their point rather than run into the title; big countries are labelled where they are in view; in 9:16 the US map frames the named states, seen more from above, and bleeds off the sides), stacks of objects (`three/Objects3D.tsx`: one instanced mesh and one fat-line draw per stack; several stacks in 9:16 take a two-column footprint and run back into the picture), SVG line art (`pp.restyleSvg` at the drawn width, drawn on with `pathLength`; a magnifier lens, in 9:16 on the drawing's lower edge; labels on tabs), framed photos with their credit, the ending with the sources rolling under their heading.
- **Asset stills** (`PaperAsset.tsx`): a data table as a line (years, dates) or bar chart, an SVG as line art, an image in its frame with the credit from the job (`credit`).
- **Versioning**: `paper@1` → `PaperV1` in `Short.tsx`.

## Adding a format's drawing code

1. Define the format in `@studio/formats` first.
2. Make `src/remotion/formats/<id>/` with a `<Id>Short` component taking `{ content, timeline }` (`timeline` is the scene-relative view from `shared/timeline.ts`: per scene `from`, `duration`, and lines with `start`/`end` relative to the scene and their `cue`). Render each scene in a `<Sequence from={ts.from} durationInFrames={ts.duration}>`, and put the shared `<Subtitles>` on top. Reuse `formats/news/ui.tsx` (Photo, Kicker, display type, panels, theme context) and `drawn.tsx` for the house look. Resolve images with `useAssetSrc()` (or the `Photo`, `Flag`, `Logo` components, which do).
3. Add a case for `<id>@<version>` to the switch in `src/remotion/Short.tsx` and the id and version to `src/remotion/supported.ts` (and `ASSET_PREVIEWS` plus a case in `AssetPreview` if it previews assets).
4. Add display-text fields to `DISPLAY_FIELDS` in `src/check.ts` if it has big type.
5. Render the example's stills with `scripts/render-example.ts <id>` and look at every frame.
