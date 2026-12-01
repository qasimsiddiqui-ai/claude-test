# @studio/formats

The registry of video formats. A format is one folder: its Zod schema (the full spec of that format), a writing guide for Claude, its checks and a complete example. Runtime-light: safe for Cloudflare Workers.

Formats: `news` v1 (news explainer), `versus` v1 (two contenders, rounds, verdict), `listicle` v1 ("top N" countdown), `explainer3d` v1 (3D explainer: extruded-type hook, images on lit 3D cards, exploded layer stacks, 3D column charts, a globe with a pin and an orbit). The 3D format is drawn with WebGL, so its render machine needs a working Chromium GL backend (see `packages/renderer-remotion/README.md`, "WebGL"); its spec is plain data like the others.

## Public API

```ts
listFormats(): FormatDefinition[]                 // latest version of each format
getFormat(id, version?): FormatDefinition | undefined
listAllFormatVersions(): { id; versions: number[] }[]
validateSpec(input, { lineDurationsMs?, fillIds? }): { ok; spec?; issues: Issue[] }
formatJsonSchema(id, version?): object            // JSON Schema (input shape) for MCP and generated forms
imageRefs(spec): string[]                         // asset ids of every image used
migrateLegacyContent(json, { imageMap?, ids? }): VideoSpec   // old shorts-remotion content/*.json -> v1 spec
newsFormat, versusFormat, listicleFormat, explainer3dFormat   // namespaces: schemas, scene types, examples, checks
AssetRefSchema, ImageSchema, type Image
```

`FormatDefinition`: `id, version, name, description, lengthSeconds {min,max}` (outside is an error), `targetSeconds` (outside is a warning), `schema`, `guide` (markdown), `example`, `check(spec, opts?)`, `newSpec(title)`.

`validateSpec` parses the envelope, picks the format by id and version, parses with the format's schema (Zod issues become `Issue`s with `path`, `sceneId`, `lineId`), then runs the format's checks. `ok` means no error-severity issue. With `fillIds: true` missing ids are filled first (`ensureIds`). Pass the audio clip lengths as `lineDurationsMs` so the length check uses them.

Schemas are strict: an unknown field is an error, so typos surface. Format-specific data lives in `meta` and in scenes, never at the top level (the job payload schema keeps only the envelope's top-level keys).

## Adding a format

1. Make `src/<id>/` with:
   - `schema.ts`: scene schemas with `sceneBase("<type>")` (lines without cues) or `cuedSceneBase("<type>", ["cue", ...])`, built with `z.strictObject`; images with `ImageSchema`, flags and logos with `AssetRefSchema`; then `specSchema("<id>", 1, { ...meta fields }, z.discriminatedUnion("type", [...]))`. Give every field a `.describe()`: it ends up in the JSON Schema Claude reads.
   - `checks.ts`: `commonChecks(spec, LENGTH, TARGET, opts)` (length, subtitles, emoji, hook) plus your rules; `checkClosing(spec, "<last scene type>")` if the video can use images (credits); `checkImageLabels`, `checkItemCues` where they apply.
   - `guide.ts`: a markdown string: what the video is, its shape, every meta field and scene field, cues and beats, length range, then the shared sections from `shared/guide.ts` (spec shape, lines and subtitle rules, images, layout, honesty, workflow).
   - `example.ts`: a complete valid spec typed as the format's spec type. Use asset ids that exist in `packages/renderer-remotion/fixtures/` (file name without extension) so it renders.
   - `index.ts`: the `FormatDefinition` (with `newSpec`).
2. Add it to `ALL` in `src/index.ts` and export its namespace.
3. `npx vitest run packages/formats`: the registry tests check that the example validates without warnings, `newSpec` is valid, the guide covers every scene type, and the JSON Schema builds.
4. Draw it in `packages/renderer-remotion` (see that README).

A new **version** of a format is a new definition with the same id and a higher `version` in `ALL`; keep the old one so old videos still validate and render.

## Tests

`npx vitest run packages/formats`: every example validates; every legacy shorts-remotion content file (copied to `src/legacy/fixtures/`) migrates, validates, and produces exactly the frames the old project's timeline produced (`src/legacy/old-timelines.json`); broken specs yield issues with paths.

Scripts: `npx tsx packages/formats/scripts/print-migrated.ts <content.json> [--sequential]`, `scripts/gen-example.ts` (how the news and versus examples were generated).
