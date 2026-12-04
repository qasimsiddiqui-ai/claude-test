// Building blocks for style schemas. Every style schema is the FULL spec of
// that style: it narrows the envelope from @studio/video-spec (the style id and
// version in `format` become literals, scenes become a discriminated union on `type`).

import { z } from "zod";
import { AnchorSchema, ASSET_PREFIX, MetaBaseSchema, SPEC_VERSION } from "@studio/video-spec";

/** "asset:<id>": a file stored in the app (image, logo, flag). */
export const AssetRefSchema = z
  .string()
  .regex(new RegExp(`^${ASSET_PREFIX}[A-Za-z0-9._~-]+$`), `An asset reference: "${ASSET_PREFIX}<assetId>"`)
  .describe(`Asset reference "${ASSET_PREFIX}<assetId>" of an image stored with the video`);

const lineFields = {
  id: z.string().min(1).describe("Stable line id. Keep it when editing the text; audio clips attach to it"),
  text: z
    .string()
    .min(1)
    .describe("What is said and shown as one subtitle. *word* colours ONE word; U+00A0 (non-breaking space) keeps a name or number together; \\n forces the subtitle break"),
  display: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Shown in the subtitle instead of `text` when they differ: write numbers in `text` as they are said and here as figures ("twenty twenty-two" / "2022", "seven percent" / "7%"). The voice reads `text`; same markup and subtitle rules as `text`',
    ),
};

/**
 * Word anchors for a style that cuts on words (narrated styles): a scene's
 * `start`, and the schema to use for any field that says when something
 * happens ("at": a word of a line). Every anchor is checked at save
 * (checkAnchors) and resolved with resolveAnchor from @studio/video-spec.
 */
export { AnchorSchema };
export const sceneStartField = {
  start: AnchorSchema.optional().describe(
    "Where this scene's picture starts: a word of one of its own lines or of the previous scene's lines, so the cut can land mid-line on the word that calls for it. Default: just before its first line",
  ),
};

/** A script line (a `cue` key is rejected). */
const PlainLineSchema = z.strictObject(lineFields);

const sceneCommon = {
  id: z.string().min(1).describe("Stable scene id"),
  holdSeconds: z.number().min(0).max(10).optional().describe("Extra seconds held after the last line (default 0.15; last scene: meta.timing.endHoldSeconds)"),
};
const linesDescription = "The script of this scene: one subtitle (and one audio clip) per line";

/** Shared fields of every block: id, type, lines and hold. */
export const sceneBase = <T extends string>(type: T) => ({
  ...sceneCommon,
  type: z.literal(type),
  lines: z.array(PlainLineSchema).min(1).describe(linesDescription),
});

/** Top-level spec schema for one style version. */
export const specSchema = <M extends z.ZodRawShape, S extends z.ZodType>(id: string, version: number, meta: M, scene: S) =>
  z.strictObject({
    specVersion: z.literal(SPEC_VERSION),
    format: z.strictObject({ id: z.literal(id), version: z.literal(version) }),
    meta: MetaBaseSchema.extend(meta).loose(),
    scenes: z.array(scene).min(1),
  });
