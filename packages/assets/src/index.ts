// Checks for uploaded assets (ADR-0002: an asset is description, never code).
// Worker-safe: Web APIs only (no DOM, no node: imports), because the studio
// runs these on Cloudflare Workers when a file is uploaded.

export { type AssetIssue, hasErrors } from "./issues";
export { sanitizeSvg, sanitizeCss, SVG_LIMITS, type SvgLimits, type SvgResult, type SvgSummary } from "./svg";
export {
  inspectModel,
  readModelStructure,
  isGlb,
  decodeBase64,
  MODEL_LIMITS,
  type ModelLimits,
  type ModelResult,
  type ModelSummary,
  type ModelStructure,
  type ModelNode,
  type ModelMaterial,
  type Mat4,
} from "./gltf";
export { normalizeSvg, type SvgNormalizeOptions, type SvgNormalizeResult } from "./svg-normalize";
export {
  parseColor,
  toHex,
  oklab,
  oklch,
  colorDistance,
  makePalette,
  nearestColor,
  nearestIndex,
  linearToSrgb,
  srgbToLinear,
  type Rgb,
  type Rgba,
  type Palette,
} from "./color";
export { imageInfo, type ImageInfo } from "./image-size";
export { parseDataTable, parseCsv, TABLE_LIMITS, type DataTable, type Cell, type ColumnType, type TableResult, type TableSummary } from "./table";
export { inspectAudio, detectAudio, AUDIO_LIMITS, AUDIO_CONTENT_TYPES, type AudioFormat, type AudioResult, type AudioSummary } from "./audio";
export {
  SoundRecipeSchema,
  InstrumentSchema,
  SectionSchema,
  EffectSchema,
  CueSchema,
  checkSoundRecipe,
  soundRecipeJsonSchema,
  chordNotes,
  CHIPTUNE_EXAMPLE,
  RECIPE_VERSION,
  RECIPE_MAX_BYTES,
  type SoundRecipe,
  type SoundRecipeInput,
} from "./recipe";
export { checkAssetFile, CHECKED_KINDS, KIND_RULES, isCheckedKind, type CheckedKind, type CheckedFile } from "./kinds";
