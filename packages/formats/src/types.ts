import type { z } from "zod";
import type { SoundRecipeInput } from "@studio/assets";
import type { Issue, Size, TimelineOptions, VideoSpec, Voice } from "@studio/video-spec";

export type LengthRange = { min: number; max: number };

/** A size a style supports, with the length range a video of that size must keep. */
export type StyleSize = {
  size: Size;
  /** Hard length range in seconds (outside is an error). */
  lengthSeconds: LengthRange;
  /** Length that works best (outside is a warning). */
  targetSeconds: LengthRange;
};

/** A named camera motion a style offers; a video tunes it per scene (docs/GLOSSARY.md). */
export type CameraMove = {
  id: string;
  name: string;
  description: string;
  /** Where a scene picks it, e.g. "card.move". */
  usedBy?: string[];
};

/** The style's default sound. Music and effects are tags: the Library and mixing come later. */
export type StyleSound = {
  /** Default narrator voice and speed, or null when the style has no narration (the Voice step is skipped). */
  narration: { voice: Voice; speed: number } | null;
  musicTags: string[];
  effectTags: string[];
};

/** An issue found in an uploaded asset. */
export type AssetIssue = { severity: "error" | "warning"; code: string; message: string; path?: (string | number)[] };

/**
 * A kind of asset a style takes from upload_asset (ADR-0002: description, never
 * code), with its checks. `parts` is a style's own kind (a parts-kit object,
 * checked by `check` on upload). The checked kinds of @studio/assets (svg,
 * model, data) and images are checked on upload by the studio; a style lists
 * them here to say how it draws them (`description`, `restyle`) and to add its
 * own checks (`check`, run by restyleNotes and the tests).
 */
export type StyleAssetKind = {
  kind: "parts" | "svg" | "model" | "data" | "image";
  /** What the asset is stored as. */
  contentType: string;
  maxBytes: number;
  description: string;
  /** How the style restyles it at render (get_style shows it). */
  restyle?: string;
  /** Where a script uses it, e.g. "illustration.svg". */
  usedBy?: string[];
  /** JSON Schema of the asset, for get_style (JSON kinds the style defines). */
  schema?: () => object;
  /** An example asset that passes the checks (the example spec uses it). */
  example?: { id: string; name: string; value: unknown };
  /** Parse and check an uploaded value. `summary` goes back to Claude. */
  check(value: unknown): { ok: boolean; issues: AssetIssue[]; summary?: unknown };
};

/** Draft: still being proven by its pilot videos. Published: the owner approved its pilots. */
export type StyleStatus = "draft" | "published";

/**
 * What each style folder exports. `blocks` is derived from the schema by the
 * registry (see ./blocks.ts), so it is not written by hand.
 */
export interface StyleSource<S extends VideoSpec = VideoSpec> {
  /** Stable id, e.g. "news". Stored on the video and in spec.format.id. */
  id: string;
  /** Integer version. A change of look is a new version; old videos keep theirs (ADR-0005). */
  version: number;
  /** Human name, e.g. "News explainer". */
  name: string;
  /** One or two sentences: what kind of video this is. */
  description: string;
  status: StyleStatus;
  /** One of the four old formats, kept as the only working path until milestone 5 removes them. */
  legacy: boolean;
  /** The sizes this style draws, each with its length range. */
  sizes: StyleSize[];
  /** Zod schema of the FULL spec of this style (envelope + typed meta and scenes). */
  schema: z.ZodType<S>;
  /** Markdown style guide: look, pacing, script formula, every block and field. Returned by MCP get_style. */
  guide: string;
  /** A complete valid spec. */
  example: S;
  /** Style rules on a schema-valid spec (length, structure, subtitles, images). */
  check(spec: S, opts?: TimelineOptions): Issue[];
  /** A minimal valid starting spec for a new video. */
  newSpec(title: string): S;
  cameraMoves: CameraMove[];
  sound: StyleSound;
  /** Named colours (hex or ramps of hex) and, for styles that draw objects, the palette roles parts pick from. */
  palette?: { colors: Record<string, string | readonly string[]>; roles?: { role: string; description: string; ramp: readonly string[] }[] };
  /** The parts kit, for styles that draw objects: kinds, roles and limits (the asset schema is in `assets`). */
  partsKit?: { id: string; kinds: { kind: string; description: string }[]; roles: { role: string; description: string }[]; limits: Record<string, number> };
  /** Asset kinds upload_asset accepts for videos in this style. */
  assets?: StyleAssetKind[];
  /** Data the worker generates music and effects from when the video picked none (ADR-0002: never code), in the general recipe schema of @studio/assets. */
  soundRecipe?: SoundRecipeInput;
  /**
   * Narrated styles that cut and cue on spoken words: scenes take a `start`
   * anchor (sceneStartField) and fields that say when something happens use
   * AnchorSchema. get_style then explains anchors (anchorsSection).
   */
  wordAnchors?: boolean;
  /** The style's effect cue points: an effect sound picked for a video plays at every cue of the name it is given (`cue`). */
  effectCues?: readonly string[];
  /**
   * What restyling will do to an uploaded SVG or model in this style (role of
   * each material, part ids, ...): notes and warnings for upload_asset's answer.
   */
  restyleNotes?(kind: "svg" | "model" | "data", bytes: Uint8Array, name: string): { notes: string[]; issues: AssetIssue[] } | null;
}

export type BlockField = {
  name: string;
  description: string | null;
  required: boolean;
  /** Short type summary, e.g. "string (max 60)", "one of: orbit, push, tilt", "asset image". */
  type: string;
};

/** A kind of scene a style can draw (docs/GLOSSARY.md), with the fields it takes. */
export type Block = {
  type: string;
  description: string | null;
  /** Values a line's `cue` may take in this block; null when lines take no cue. */
  cues: string[] | null;
  fields: BlockField[];
};

export interface StyleDefinition<S extends VideoSpec = VideoSpec> extends StyleSource<S> {
  blocks: Block[];
}

export type AnyStyleSource = StyleSource<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
