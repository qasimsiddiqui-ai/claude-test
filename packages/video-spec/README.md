# @studio/video-spec

The style-independent part of every video: the envelope schema, line timing, subtitle rules, script text, hashing, asset references, and the `Renderer` and `TtsProvider` interfaces. Runtime-light (Zod only, no `node:` imports, no React): it runs in the Cloudflare Worker, the PC worker and the Remotion bundle alike.

## Public API

Types and schemas (`src/types.ts`): `EnvelopeSchema` / `VideoSpec` (specVersion 1, `format {id, version}` (the style: a historical key name, see `StyleRefSchema`), loose `meta` with `title, fps, width, height, timing, voice?`, scenes of `{ id, type, lines: [{ id, text, cue? }], holdSeconds? }`), `Issue`, `Timeline` / `SceneTiming` / `LineTiming`, `TimelineOptions`, `Renderer`, `RenderInput`, `RenderOutput`, `StillOutput`, `TtsProvider`, `ASSET_PREFIX = "asset:"`.

| Function | What it does |
|---|---|
| `buildTimeline(spec, { lineDurationsMs? })` | Frame timings of every scene and line. A line lasts its audio clip when `lineDurationsMs[lineId]` is given, else reading pace (words / `wordsPerSecond`, at least `minLineSeconds`; a 4-digit year is two words). Plus `linePauseSeconds` after each line, a 0.2 s lead-in before every scene but the first, `holdSeconds` (default 0.15 s) at the end of a scene and `endHoldSeconds` after the last. Identical to shorts-remotion for silent videos (tested frame by frame in `@studio/styles`). |
| `estimateDurationSeconds(spec, opts?)` | Length in seconds. |
| `representativeFrames(timeline)` | Middle of each scene's first line: the default still frames. |
| `checkSubtitles(spec, { maxChars?, words? })` | `Issue[]` for the subtitle rules: fits 2 lines of 32 characters with the renderer's own breaking (`subtitle.too_long`, error), no emoji (error), at most one `*highlight*` (error), balanced markup (error), a break that splits a name or a number from its unit (`subtitle.split_name`, warning), 5-9 spoken words (warning). |
| `breakSubtitle(text)`, `parseRuns(text)`, `stripMarkup`, `spokenWords`, `hasEmoji` | The markup and line-breaking primitives renderers draw with. |
| `plainText(text)` | Markup removed, NBSP and `\n` to spaces: the text to speak. |
| `scriptLines(spec)` / `scriptText(spec)` | `{ sceneId, lineId, text, plain }[]` in order / plain script. |
| `lineInputHash(text, voice)` | SHA-256 of the plain text and the voice: a clip is stale when this changes. Recolouring a word does not change it. |
| `hashJson(value)`, `stableStringify(value)` | SHA-256 of JSON with sorted keys (`crypto.subtle`). |
| `assetRefs(value)` | Every `"asset:<id>"` anywhere in a value, as ids. Also `isAssetRef`, `assetIdOf`, `assetRef`, `resolveAsset(ref, assets)`. |
| `newId(prefix)` | Short random id (`ln_k3v9x2ma7q`). |
| `ensureIds(spec)` | Copy with every scene and line id filled in (missing, empty or duplicate ones replaced; plain-string lines become `{ id, text }`). |

Line markup: `*word*` colours one word, U+00A0 keeps words on one subtitle line, `\n` forces the break.

## Tests

`npx vitest run packages/video-spec`
