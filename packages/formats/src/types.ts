import type { z } from "zod";
import type { Issue, TimelineOptions, VideoSpec } from "@studio/video-spec";

export interface FormatDefinition<S extends VideoSpec = VideoSpec> {
  /** Stable id, e.g. "news". Stored in spec.format.id. */
  id: string;
  /** Integer version. A new version is a new folder entry; old specs keep rendering with theirs. */
  version: number;
  /** Human name, e.g. "News explainer". */
  name: string;
  /** One or two sentences: what kind of video this is. */
  description: string;
  /** Hard length range in seconds (outside is an error). */
  lengthSeconds: { min: number; max: number };
  /** Length that works best (outside is a warning). */
  targetSeconds: { min: number; max: number };
  /** Zod schema of the FULL spec of this format (envelope + typed meta and scenes). */
  schema: z.ZodType<S>;
  /** Markdown: how to write a script for this format. Returned by MCP get_format. */
  guide: string;
  /** A complete valid spec. */
  example: S;
  /** Format rules on a schema-valid spec (length, structure, subtitles, images). */
  check(spec: S, opts?: TimelineOptions): Issue[];
  /** A minimal valid starting spec for a new video. */
  newSpec(title: string): S;
}

export type AnyFormatDefinition = FormatDefinition<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
