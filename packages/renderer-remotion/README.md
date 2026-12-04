# @studio/renderer-remotion

Remotion compositions for every format, and the adapter that implements the `Renderer` interface of `@studio/video-spec`. Node only: the web app never imports it; the PC worker does.

## Public API

```ts
import { createRemotionRenderer } from "@studio/renderer-remotion";

const renderer = createRemotionRenderer({ concurrency?, chromiumLibPath?, gl?, browserExecutable?, crf?: { final?: 18, draft?: 28 }, logLevel?, onBundleProgress? });
renderer.styles();                                   // [{ id: "news", versions: [1] }, ...] (style ids and versions it draws)
renderer.check(spec);                                // layout warnings (display text too small), unsupported format
await renderer.stills({ spec, assets, audio, outDir, quality, signal? }, frames?);  // PNGs; default frames: middle of each scene's first line
await renderer.render({ spec, assets, audio, outDir, quality, signal? }, (p) => ...); // H.264 yuv420p MP4
await renderer.close();                              // closes the shared browser
```

- The Remotion bundle (`src/remotion/index.ts`) is built once, lazily, and reused; one headless Chrome is shared by every call until `close()`.
- `final`: CRF 18, full size, `final.mp4`. `draft`: CRF 28, `scale: 0.5` (540x960), `draft.mp4`. Stills are half size in draft quality too.
- The spec is validated with its format's schema first (defaults filled in), and every `asset:` id must be in `assets`, else the call throws.
- `RenderOutput` is measured from the file: duration, size, fps, bytes, and `hasAudio` (an audio stream exists).
- `signal` aborts a render through Remotion's `makeCancelSignal`.
- `gl` (or env `STUDIO_CHROMIUM_GL`; default `"angle"`) is Chromium's OpenGL backend, passed as `chromiumOptions.gl` to the browser, `selectComposition`, `renderStill` and `renderMedia`. See "WebGL" below. `parseChromiumGl(value)` validates a name; `CHROMIUM_GL_BACKENDS` lists them.
- `chromiumLibPath` (or env `STUDIO_CHROMIUM_LIBS`) is prepended to `LD_LIBRARY_PATH` for headless Chrome, for machines where its system libraries cannot be installed (see `apps/worker/README.md`).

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
fixtures/                        CC-licensed test images, named <assetId>.<ext>, with CREDITS.md
scripts/render-example.ts        renders a format's example for checking by eye
```

## Trying it

```bash
npx tsx packages/renderer-remotion/scripts/render-example.ts all                 # stills of every example -> packages/renderer-remotion/out/<format>/
npx tsx packages/renderer-remotion/scripts/render-example.ts news --frames 0,300  # chosen frames
npx tsx packages/renderer-remotion/scripts/render-example.ts listicle --video --audio   # draft MP4 with a tone clip per line
npx tsx packages/renderer-remotion/scripts/render-example.ts explainer3d --gl swangle   # 3D format on a machine without a GPU
npx tsx packages/renderer-remotion/scripts/render-example.ts --spec my-spec.json --gl swangle   # any spec file -> out/<format>-my-spec/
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

## Adding a format's drawing code

1. Define the format in `@studio/formats` first.
2. Make `src/remotion/formats/<id>/` with a `<Id>Short` component taking `{ content, timeline }` (`timeline` is the scene-relative view from `shared/timeline.ts`: per scene `from`, `duration`, and lines with `start`/`end` relative to the scene and their `cue`). Render each scene in a `<Sequence from={ts.from} durationInFrames={ts.duration}>`, and put the shared `<Subtitles>` on top. Reuse `formats/news/ui.tsx` (Photo, Kicker, display type, panels, theme context) and `drawn.tsx` for the house look. Resolve images with `useAssetSrc()` (or the `Photo`, `Flag`, `Logo` components, which do).
3. Add a case to the switch in `src/remotion/Short.tsx` and the id and version to `src/remotion/supported.ts`.
4. Add display-text fields to `DISPLAY_FIELDS` in `src/check.ts` if it has big type.
5. Render the example's stills with `scripts/render-example.ts <id>` and look at every frame.
