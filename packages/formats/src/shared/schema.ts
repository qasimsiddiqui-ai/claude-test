// Building blocks for format schemas. Every format schema is the FULL spec of
// that format: it narrows the envelope from @studio/video-spec (format id and
// version become literals, scenes become a discriminated union on `type`).

import { z } from "zod";
import { AnchorSchema, ASSET_PREFIX, MetaBaseSchema, SPEC_VERSION } from "@studio/video-spec";

export const HEX_COLOR = z
  .string()
  .regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "A colour as #rrggbb")
  .describe("Colour as #rrggbb");

/** "asset:<id>": a file stored in the app (image, logo, flag). */
export const AssetRefSchema = z
  .string()
  .regex(new RegExp(`^${ASSET_PREFIX}[A-Za-z0-9._~-]+$`), `An asset reference: "${ASSET_PREFIX}<assetId>"`)
  .describe(`Asset reference "${ASSET_PREFIX}<assetId>" of an image stored with the video`);

export const ImageSchema = z
  .strictObject({
    src: AssetRefSchema,
    label: z
      .string()
      .min(1)
      .max(48)
      .optional()
      .describe('Small on-screen label, e.g. "Archive: Shenzhou-13 launch, 2021". Required for archive or generic images that could be mistaken for the event itself'),
    treatment: z
      .enum(["natural", "duotone", "cutout"])
      .optional()
      .describe("natural (default): colour photo with a palette grade; duotone: recoloured in the theme; cutout: transparent PNG/SVG drawn whole, no crop"),
    focus: z
      .string()
      .regex(/^-?\d+(\.\d+)?% -?\d+(\.\d+)?%$/, 'CSS object-position like "50% 30%"')
      .optional()
      .describe('Crop focus as "x% y%" (object-position), e.g. "50% 30%" keeps the upper middle'),
    zoom: z
      .tuple([z.number().min(0.5).max(3), z.number().min(0.5).max(3)])
      .optional()
      .describe("Slow push-in: zoom at the start and end of the scene. Default [1, 1.08]"),
    blur: z.number().min(0).max(40).optional().describe("Blur in px, to keep a photo as texture when its detail must not be read"),
  })
  .describe("An image placed in the scene");
export type Image = z.infer<typeof ImageSchema>;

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

/** A script line for a scene type without cues (a `cue` key is rejected). */
export const PlainLineSchema = z.strictObject(lineFields);

/** A script line whose optional `cue` is one of the scene type's beats. */
export const cuedLineSchema = <C extends readonly [string, ...string[]]>(cues: C) =>
  z.strictObject({ ...lineFields, cue: z.enum(cues).optional().describe(`Moves a visual beat of this scene to this line: ${cues.join(", ")}`) });

const sceneCommon = {
  id: z.string().min(1).describe("Stable scene id"),
  holdSeconds: z.number().min(0).max(10).optional().describe("Extra seconds held after the last line (default 0.15; last scene: meta.timing.endHoldSeconds)"),
};
const linesDescription = "The script of this scene: one subtitle (and one audio clip) per line";

/** Shared fields of a scene type whose lines take no cue. */
export const sceneBase = <T extends string>(type: T) => ({
  ...sceneCommon,
  type: z.literal(type),
  lines: z.array(PlainLineSchema).min(1).describe(linesDescription),
});

/** Shared fields of a scene type whose lines may carry one of `cues`. */
export const cuedSceneBase = <T extends string, C extends readonly [string, ...string[]]>(type: T, cues: C) => ({
  ...sceneCommon,
  type: z.literal(type),
  lines: z.array(cuedLineSchema(cues)).min(1).describe(linesDescription),
});

/** Top-level spec schema for one format. */
export const specSchema = <M extends z.ZodRawShape, S extends z.ZodType>(id: string, version: number, meta: M, scene: S) =>
  z.strictObject({
    specVersion: z.literal(SPEC_VERSION),
    format: z.strictObject({ id: z.literal(id), version: z.literal(version) }),
    meta: MetaBaseSchema.extend(meta).loose(),
    scenes: z.array(scene).min(1),
  });

export const itemCues = (n: number) => Array.from({ length: n }, (_, i) => `item${i + 1}`) as [`item${number}`, ...`item${number}`[]];

export const FactSchema = z.strictObject({
  label: z.string().min(1).max(24).describe("Small caps label, e.g. Age"),
  value: z.string().min(1).max(48).describe("The value, e.g. 40"),
});
