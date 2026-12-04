import type { z } from "zod";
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
