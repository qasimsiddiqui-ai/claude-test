# @studio/formats

The registry of styles (docs/GLOSSARY.md), the Worker-safe part of each: its Zod schema (the full spec of that style), its style guide, its blocks and their fields (read from the schema), sizes with length ranges, camera moves, default sound, checks and a complete example. Runtime-light: safe for Cloudflare Workers. The package keeps the name "formats" until milestone 5.

Styles today are the four legacy ones (the old formats), `legacy: true`, `status: "published"`, drawing only 9:16: `news` v1 (news explainer), `versus` v1 (two contenders, rounds, verdict), `listicle` v1 ("top N" countdown), `explainer3d` v1 (3D explainer: extruded-type hook, images on lit 3D cards, exploded layer stacks, 3D column charts, a globe with a pin and an orbit; camera moves orbit, push, tilt). They are removed in milestone 5. The 3D style is drawn with WebGL, so its render machine needs a working Chromium GL backend (see `packages/renderer-remotion/README.md`, "WebGL"); its spec is plain data like the others.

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

`StyleSource` (what a folder exports): `id, version, name, description, status` (`draft` | `published`), `legacy`, `sizes: [{ size, lengthSeconds {min,max}` (outside is an error), `targetSeconds` (outside is a warning) `}]`, `schema`, `guide` (markdown), `example`, `check(spec, opts?)`, `newSpec(title)`, `cameraMoves: [{ id, name, description, usedBy? }]`, `sound: { narration: { voice, speed } | null, musicTags, effectTags }`. `StyleDefinition` adds `blocks: [{ type, description, cues, fields: [{ name, description, required, type }] }]`, read from the schema when the style is first used.

`validateSpec` parses the envelope, picks the style by id and version (`spec.format`), parses with the style's schema (Zod issues become `Issue`s with `path`, `sceneId`, `lineId`), checks the size when one is given (the style must draw it, and `meta.width`/`meta.height` must have its shape), then runs the style's checks. `ok` means no error-severity issue. With `fillIds: true` missing ids are filled first (`ensureIds`). Pass the audio clip lengths as `lineDurationsMs` so the length check uses them.

Schemas are strict: an unknown field is an error, so typos surface. Format-specific data lives in `meta` and in scenes, never at the top level (the job payload schema keeps only the envelope's top-level keys).

## Adding a style

1. Make `src/<id>/` with:
   - `schema.ts`: scene schemas with `sceneBase("<type>")` (lines without cues) or `cuedSceneBase("<type>", ["cue", ...])`, built with `z.strictObject`; images with `ImageSchema`, flags and logos with `AssetRefSchema`; then `specSchema("<id>", 1, { ...meta fields }, z.discriminatedUnion("type", [...]))`. Give every field a `.describe()`: it ends up in the JSON Schema Claude reads.
   - `checks.ts`: `commonChecks(spec, LENGTH, TARGET, opts)` (length, subtitles, emoji, hook) plus your rules; `checkClosing(spec, "<last scene type>")` if the video can use images (credits); `checkImageLabels`, `checkItemCues` where they apply.
   - `guide.ts`: a markdown string: what the video is, its shape, every meta field and scene field, cues and beats, length range, then the shared sections from `shared/guide.ts` (spec shape, lines and subtitle rules, images, layout, honesty, workflow).
   - `example.ts`: a complete valid spec typed as the format's spec type. Use asset ids that exist in `packages/renderer-remotion/fixtures/` (file name without extension) so it renders.
   - `index.ts`: the `StyleSource` (with `newSpec`, `sizes`, `cameraMoves`, `sound`, `status: "draft"` until the owner approves its pilots).
2. Add it to `SOURCES` in `src/index.ts` and export its namespace.
3. `npx vitest run packages/formats`: the registry tests check that the example validates without warnings, `newSpec` is valid, the guide covers every scene type, every scene type is a block with a description, and the JSON Schema builds. (They currently also assert the legacy-only rules, 9:16 and `legacy: true`; scope those to legacy styles when adding the first new one.)
4. Draw it in `packages/renderer-remotion` (see that README); the renderer's `styles()` must list it for a worker to take its jobs.

A new **version** of a style (a change of look) is a new definition with the same id and a higher `version` in `SOURCES`; keep the old one so videos pinned to it still validate and render (ADR-0005). Adding a block, camera move or part is a compatible change within a version.

## Tests

`npx vitest run packages/formats`: every example validates; every legacy shorts-remotion content file (copied to `src/legacy/fixtures/`) migrates, validates, and produces exactly the frames the old project's timeline produced (`src/legacy/old-timelines.json`); broken specs yield issues with paths.

Scripts: `npx tsx packages/formats/scripts/print-migrated.ts <content.json> [--sequential]`, `scripts/gen-example.ts` (how the news and versus examples were generated).
