// The style-independent part of every video. A style (see @studio/formats)
// adds its own blocks and fields on top of this envelope; everything that
// works across styles (timing, subtitles, voice, checks, the board, MCP) only
// relies on what is declared here.

import { z } from "zod";
import { AnchorSchema } from "./anchors";
import type { WordTiming } from "./words";

export const SPEC_VERSION = 1 as const;

/** Images, audio and other files are referenced as "asset:<assetId>". */
export const ASSET_PREFIX = "asset:";

export const LineSchema = z.object({
  /** Stable id. Audio clips attach to it, so it survives edits and reordering. */
  id: z.string().min(1),
  /**
   * What is said and shown as one subtitle. Markup: wrap ONE word in *asterisks*
   * to colour it; a non-breaking space (U+00A0) keeps words on one subtitle
   * line; "\n" forces a break.
   */
  text: z.string().min(1),
  /** Moves a visual beat of the scene to this line. Values depend on the scene type. */
  cue: z.string().optional(),
  /**
   * Shown instead of `text` in the subtitle when the two differ: numbers spoken
   * as words but shown as figures ("twenty twenty-two" said, "2022" shown).
   * The voice always reads `text`. Same markup as `text`.
   */
  display: z.string().min(1).optional(),
});
export type Line = z.infer<typeof LineSchema>;

export const SceneBaseSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  lines: z.array(LineSchema).min(1),
  /** Extra seconds held after the last line of the scene. */
  holdSeconds: z.number().min(0).max(10).optional(),
  /**
   * Where the scene's picture starts, as a word anchor: on a word of one of its
   * own lines or of the previous scene's lines, so the cut can fall mid-line.
   * Only styles whose schema accepts it use it; the narration timing is unchanged.
   */
  start: AnchorSchema.optional(),
});
export type SceneBase = z.infer<typeof SceneBaseSchema>;

export const TimingSchema = z.object({
  /** Reading pace used when a line has no audio clip yet. */
  wordsPerSecond: z.number().min(0.5).max(8).default(2.8),
  minLineSeconds: z.number().min(0.3).max(10).default(1.2),
  linePauseSeconds: z.number().min(0).max(3).default(0.15),
  endHoldSeconds: z.number().min(0).max(10).default(1.5),
});
export type Timing = z.infer<typeof TimingSchema>;

export const VoiceSchema = z.object({
  provider: z.string().min(1), // "chatterbox" | "kokoro" | "fake" | ...
  voiceId: z.string().min(1),
  settings: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});
export type Voice = z.infer<typeof VoiceSchema>;

export const MetaBaseSchema = z.object({
  title: z.string().min(1),
  fps: z.number().int().min(12).max(60).default(30),
  width: z.number().int().min(320).max(4096).default(1080),
  height: z.number().int().min(320).max(4096).default(1920),
  timing: TimingSchema.default({
    wordsPerSecond: 2.8,
    minLineSeconds: 1.2,
    linePauseSeconds: 0.15,
    endHoldSeconds: 1.5,
  }),
  voice: VoiceSchema.optional(),
});

/**
 * The style a spec is written for: the video's style id and version.
 *
 * `spec.format` is a historical name. Styles were called "formats" until
 * milestone 1; the key stayed because it is in every stored spec (D1
 * `videos.spec`) and in the wire protocol (job payloads, @studio/contracts).
 * Renaming it would need a migration of stored specs and a protocol bump, so
 * it stays `format` while everything else says "style". This is the one place
 * that records why.
 */
export const StyleRefSchema = z.object({
  id: z.string().min(1),
  version: z.number().int().min(1),
});

/** Envelope every spec satisfies. Style schemas extend meta and scenes. */
export const EnvelopeSchema = z.object({
  specVersion: z.literal(SPEC_VERSION),
  /** The style (historical key name: see StyleRefSchema). */
  format: StyleRefSchema,
  meta: MetaBaseSchema.loose(),
  scenes: z.array(SceneBaseSchema.loose()).min(1),
});

export type VideoSpec = z.infer<typeof EnvelopeSchema>;

export type IssueSeverity = "error" | "warning";
export type Issue = {
  severity: IssueSeverity;
  /** Stable machine code, e.g. "subtitle.line_too_long", "length.too_short". */
  code: string;
  message: string;
  /** Path into the spec, e.g. ["scenes", 2, "lines", 0, "text"]. */
  path?: (string | number)[];
  sceneId?: string;
  lineId?: string;
};

// ---------------------------------------------------------------------------
// Timing

/** A spoken word on the timeline: absolute frames, end exclusive (at least one frame long). */
export type WordFrame = { word: string; startFrame: number; endFrame: number };

export type LineTiming = {
  lineId: string;
  sceneId: string;
  text: string;
  /** The line's subtitle override (figures for numbers spoken as words), if any. */
  display?: string;
  startFrame: number;
  endFrame: number; // exclusive
  /** True when the duration came from an audio clip, false when from reading pace. */
  fromAudio: boolean;
  /** Every spoken word of the line (lineWords order), from the clip's word timings or estimated at reading pace. */
  words: WordFrame[];
  /** True when `words` came from the clip's measured word timings. */
  wordsFromAudio: boolean;
};

export type SceneTiming = {
  sceneId: string;
  type: string;
  startFrame: number;
  endFrame: number; // exclusive
  lines: LineTiming[];
};

export type Timeline = {
  fps: number;
  totalFrames: number;
  scenes: SceneTiming[];
};

export type TimelineOptions = {
  /** Measured clip lengths. Lines present here use them instead of reading pace. */
  lineDurationsMs?: Record<string, number>;
  /** Word timings of the clips (ms from the clip start). Lines without them get estimated timings. */
  lineWords?: Record<string, readonly WordTiming[]>;
};

// ---------------------------------------------------------------------------
// Renderer: implemented by @studio/renderer-remotion (and any future renderer).
// The pipeline only ever talks to this interface.

export type RenderQuality = "draft" | "final";

/** One line's voice clip as a renderer gets it. `words` is absent for clips made before word timings existed. */
export type RenderClip = { url: string; durationMs: number; words?: WordTiming[] };

export type RenderInput = {
  spec: VideoSpec;
  /** assetId -> URL the renderer's browser can load. */
  assets: Record<string, string>;
  /** lineId -> clip URL, measured length and word timings. Lines without an entry are silent. */
  audio: Record<string, RenderClip>;
  /** Directory the renderer writes into. */
  outDir: string;
  quality: RenderQuality;
  /** The video's chosen music and effects (local files); absent or music null: generated from the style's recipe. */
  sound?: RenderSoundInput;
  signal?: AbortSignal;
};

/** A chosen sound, downloaded: an audio file, or a sound recipe (JSON) the renderer generates from. */
export type RenderSoundSource = { source: "file" | "recipe"; assetId: string; path: string; name?: string; library?: string; tempo?: number | null };
export type RenderSoundInput = { music: RenderSoundSource | null; effects: (RenderSoundSource & { source: "file"; cue: string })[] };

/** What a render mixed in: where the music and each effect cue came from, and the loudness. */
export type SoundsUsed = {
  music: { source: "file" | "recipe" | "style" | "none"; assetId?: string; name?: string; library?: string };
  effects: { cue: string; source: "file" | "generated"; assetId?: string; name?: string; count: number }[];
  loudnessLufs: number;
  ducked?: boolean;
};

export type RenderOutput = {
  file: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  sizeBytes: number;
  hasAudio: boolean;
  sounds?: SoundsUsed;
};

export type StillOutput = { frame: number; file: string };

/** Style ids and versions a renderer draws (spec.format holds the style id and version). */
export type RendererStyleSupport = { id: string; versions: number[] };

/** Asset kinds a renderer can draw alone in a style (preview_asset), per style id and version. */
export type RendererAssetSupport = { id: string; versions: number[]; kinds: string[] };

/** One asset drawn alone in its style: what to draw and where to write the stills. */
export type AssetStillInput = {
  style: { id: string; version: number };
  /** "9:16" | "16:9" | "1:1" */
  size: "9:16" | "16:9" | "1:1";
  /** The asset kind, e.g. "parts". */
  kind: string;
  /** URL the renderer's browser can load the asset from. */
  url: string;
  name?: string;
  /** An image's author and licence, as the style prints it beside the image. */
  credit?: string;
  outDir: string;
  signal?: AbortSignal;
};

/** A still of an asset: which view it shows ("assembled", "exploded") and the PNG. */
export type AssetStillOutput = { view: string; file: string };

export interface Renderer {
  id: string;
  version: string;
  styles(): RendererStyleSupport[];
  /** Layout problems specific to this renderer (text that will not fit, etc). */
  check(spec: VideoSpec): Issue[];
  /** Representative frames when `frames` is omitted (one per scene). */
  stills(input: RenderInput, frames?: number[]): Promise<StillOutput[]>;
  render(input: RenderInput, onProgress: (progress: number) => void): Promise<RenderOutput>;
  /** Asset kinds this renderer previews per style (optional: renderers without it take no asset_still jobs). */
  assetPreviews?(): RendererAssetSupport[];
  /** Stills of one asset alone in its style, restyled: e.g. assembled and exploded. */
  assetStills?(input: AssetStillInput): Promise<AssetStillOutput[]>;
  /** Release browsers, bundles, servers. */
  close?(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Voice: implemented by the worker's providers.

export type TtsRequest = { lineId: string; text: string; voice: Voice };
/** A synthesized line. `words`: one timing per spoken word, ms from the start of `file`, when the provider measures them. */
export type TtsResult = { file: string; durationMs: number; contentType: string; words?: WordTiming[] };

export interface TtsProvider {
  id: string;
  voices(): Promise<{ id: string; name: string; language?: string }[]>;
  synthesize(req: TtsRequest, outFile: string, signal?: AbortSignal): Promise<TtsResult>;
}
