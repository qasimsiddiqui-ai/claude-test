import type { Issue } from "@studio/video-spec";
import type { VideoDetailView } from "@/server/core/views";

/** The JSON form of a value (dates become strings), as fetched from the API. */
export type Jsonify<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Jsonify<U>[]
    : T extends object
      ? { [K in keyof T]: Jsonify<T[K]> }
      : T;

export type Detail = Jsonify<VideoDetailView>;
export type DetailImage = Detail["images"][number];
export type DetailLine = Detail["lines"][number];
export type DetailJob = Detail["jobs"][number];
export type DetailCheck = Detail["checks"][number];

export type { Issue };

/** How the script editor draws a field, derived from the style's JSON schema (see script/schema-fields.ts). */
export type FieldType =
  | { kind: "text"; multiline: boolean; maxLength: number | null }
  | { kind: "number"; integer: boolean; min: number | null; max: number | null }
  | { kind: "boolean" }
  | { kind: "enum"; options: string[] }
  /** "asset:<id>" of one of the video's images. */
  | { kind: "asset" }
  /** "#rrggbb" */
  | { kind: "color" }
  /** Array of strings. */
  | { kind: "texts"; min: number | null; max: number | null }
  /** Array or fixed tuple of numbers. */
  | { kind: "numbers"; min: number | null; max: number | null }
  | { kind: "object"; fields: SceneField[] }
  /** Array of objects whose fields are all simple inputs. */
  | { kind: "list"; fields: SceneField[]; min: number | null; max: number | null }
  /** Anything the form cannot express: edited as JSON. */
  | { kind: "json" };

export type SceneField = {
  name: string;
  description: string | null;
  required: boolean;
  type: FieldType;
  /** The schema's default for a primitive field, shown as a placeholder. */
  default?: string | number | boolean;
};

export type SceneTypeInfo = {
  type: string;
  description: string | null;
  /** Allowed `cue` values on this scene type's lines; null when lines take no cue. */
  cues: string[] | null;
  fields: SceneField[];
  /** A starting scene of this type (ids are replaced when added). */
  template: Record<string, unknown>;
};

/** What the script editor needs to know about the video's style (app/(app)/videos/[id]/style-info.ts). */
export type StyleInfo = {
  id: string;
  version: number;
  name: string;
  description: string;
  lengthSeconds: { min: number; max: number };
  targetSeconds: { min: number; max: number };
  guide: string;
  example: unknown;
  starter: unknown;
  sceneTypes: SceneTypeInfo[];
  /** Fields of `meta` (video settings) the form shows. */
  metaFields: SceneField[];
};

export type PageStatic = {
  videoId: string;
  currentUserId: string;
  archived: boolean;
  /** The video's style, as the script editor needs it (null when the studio no longer has that style version). */
  styleInfo: StyleInfo | null;
};

/** Loose shape of a script while it is being edited. */
export type DraftLine = { id: string; text: string; cue?: string } & Record<string, unknown>;
export type DraftScene = { id: string; type: string; lines: DraftLine[] } & Record<string, unknown>;
export type DraftSpec = {
  specVersion?: number;
  format?: { id: string; version: number };
  meta?: Record<string, unknown>;
  scenes: DraftScene[];
} & Record<string, unknown>;
