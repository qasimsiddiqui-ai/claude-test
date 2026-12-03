# vox-kit

Reusable pieces for vertical (1080x1920) investigative-explainer shorts in the
charcoal-paper / line-art / highlighter / lavender-vs-steel-blue look. Plain
TS/TSX, imported by relative path from a standalone Remotion project in
`videos/<name>/` (see `videos/gates-farmland/` for a full example). It uses only
packages installed at the repo root: `remotion`, `@remotion/three`, `three`,
`@react-three/fiber`, `react` (plus `@remotion/bundler`/`renderer` for the
stills script).

## Files

| File | What |
|---|---|
| `tokens.ts` | Palette `C`, font stacks `FONT`, easings (`easeInOutCubic` for objects, `easeOutQuart` for text), `ramp`, `window01`, `lerp` |
| `fonts.ts` + `fonts/` | `useKitFonts()`: loads Inter Tight, Source Serif 4 (+italic), IBM Plex Mono (OFL, shipped as woff2) before the first frame |
| `timeline.ts` | `buildTimeline(timings, { fps, leadIn, gapAfter, tail })` from the TTS `timings.json`; `T.w(line, "word")` gives a word's absolute start, so every visual and sound cue is keyed to the narration |
| `Paper.tsx` | Dark/light paper with drifting low-contrast bands, circle, wedge and grain; `layout` 0-3 re-arranges it per scene |
| `ArticleCard.tsx` | Neutral headline card (dark, or light quote variant with the yellow bar; `band` sets an opaque backing over busy scenes), "Outlet · date" line, `Highlighted` text with the left-to-right highlighter wipe |
| `LineArt.tsx` | `DrawPath` (self-drawing SVG path, solid or dashed), `SerifLabel`, `MonoTag` (type-on), `Swoosh` (pink arc; colours overridable), `CurvedArrow`, `BigStat`, `countUp` |
| `charts.tsx` | `ChartTitle` + `SourceLine`, `LineSketch` (draw-on lines, end labels, ILLUSTRATIVE tag), `HBars` (paired blue/pink bars by year), `Pie`, `Magnifier` lens |
| `Captions.tsx` | `buildCaptionChunks(T, overrides)` + `<Captions>`: word-synced burned-in subtitles in the lower-middle safe zone; overrides show spelled-out numbers as figures |
| `LogoBug.tsx` | `HANDLE` (the one place the `@SHORTS.STUDIO` handle lives) and the corner bug |
| `three/Stage.tsx` | `<Stage rig>`: transparent `<ThreeCanvas>` with two cheap lights; `orbitRig`, `lerpRig`, `project` (pin HTML labels to 3D points) |
| `three/lines.tsx` | `FatLine` (draw-on via `progress`), `FatEdges`, `Outlined` (flat fill + constant-width white edges: 3D line art) |
| `three/USMap3D.tsx` + `geo/us-states.ts` | Extruded US state map (Albers USA, Census shapes via us-atlas); per-state height/fill/hatch every frame; `makeMapGeom().center(id)` for labels. `scripts/us-states-from-topojson.mjs` regenerates the data |
| `dataviz.tsx` | Real-data charts: `DataLine` (line/step chart on true axes, with `overlay`/`labels` render props), `Dot`, `Annotation`, `VBars` (with dashed reference lines, outline and hatched bars), `RankBars` (ranked, handles negatives), `StackedBar`, `Donut`, `EstimateTag`, `HatchDefs`/`hatchFill` |
| `three/WorldMap3D.tsx` + `geo/world-countries.ts` | Extruded world map (Natural Earth 1:110m via world-atlas, equirectangular centred anywhere): countries in `active` are styled per frame (height, fill, hatch); the rest are merged into one slab + one outline draw call. `makeWorldGeom(lon0, lat0, scale).toWorld(lon, lat, h)` for labels. `scripts/world-from-topojson.mjs` regenerates the data |
| `three/GoldBars3D.tsx` | A stack of line-art gold bars that grows with `count` (fraction = the next bar dropping in); one instanced mesh + one fat-line draw call; `ghost` = translucent outlines for estimates; `stackTop()` to pin labels |
| `audio/synth.ts` | `synthBed` (low pulsing ambient bed, ducked under VO spans, swells at act changes) and `renderSfx` (whoosh, tick, thump, shimmer) |
| `audio/mix.ts` | `mixSoundtrack({ timeline, voDir, sfx, out })`: places VO lines, two-pass `loudnorm` to -16 LUFS (measured in stereo), adds bed + SFX, soft-limits, writes a 48 kHz WAV |
| `audio/wav.ts` | WAV read/write and resampling |

## Using it in a new short

1. Script one VO line per line in `vo-lines.txt`, then voice it:
   `nice -n 19 flock <lock> /home/t3/.local/share/kokoro-tts/say vo-lines.txt public/vo`.
2. `src/timeline.ts`: `export const T = buildTimeline(timings, { fps: 24, gapAfter: (i) => (actBreak(i) ? 0.75 : 0.22) })`,
   then list scenes with start times from `T.line(i).t0` / `T.w(i, "word")`.
3. `src/Main.tsx`: call `useKitFonts()`, render each scene in a `<Sequence>` (so 3D canvases
   only exist while on screen), then `<Captions>`, `<Swoosh>` at act changes and `<LogoBug>` on top.
   Pass absolute time (`frame / fps`) into scenes; cue everything from `T.w(...)`.
4. 3D: wrap meshes in `<Stage rig={orbitRig(target, dist, tilt, yaw, fov)}>`; compute every
   transform from the frame (no `useFrame`, clocks or `Math.random`). Keep geometry modest,
   no shadows. Put type in HTML over the canvas and pin it with `project(rig, point)`.
5. `scripts/audio.ts`: build an `Sfx[]` from the same `T.w(...)` cues and call `mixSoundtrack`.
6. Render with `--gl=swangle --concurrency=1` under `nice -n 19 flock <lock>`, mux the WAV with
   ffmpeg. `videos/gates-farmland/render.sh` and `scripts/stills.ts` (one bundle, one browser,
   many stills plus a contact sheet) are templates.

## Rules the components assume

- Article cards are neutral re-typesets: verbatim headline plus "Outlet · date". Never draw a
  publication's masthead, logo or fonts. Highlight 5-8 words at most.
- One accent (coral `C.coral`, or the gold set `C.gold`/`C.goldHot` for gold stories) marks the thing that matters; yellow `C.motion` only for
  arrows/underlines; charts use `C.blue` vs `C.pink` with `C.neutral`.
- Every number on screen carries a source line (`SourceLine` / `ChartTitle source`).
- Stylised (non-data) charts must carry the `ILLUSTRATIVE` tag.
- On this machine (no GPU) a 3D frame costs ~0.3 s at full size with swangle; cards ~0.1 s.
