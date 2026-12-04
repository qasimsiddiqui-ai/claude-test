// Wire types between the web app and the PC worker. Both sides validate with
// these schemas, so a change here is a protocol change: bump PROTOCOL_VERSION.
//
// Worker API (all under /api/worker, header `Authorization: Bearer <api key>`,
// plus `X-Worker-Name: <name>`):
//
//   POST /api/worker/heartbeat           HeartbeatRequest   -> HeartbeatResponse
//   POST /api/worker/jobs/claim          ClaimRequest       -> ClaimResponse
//   POST /api/worker/jobs/:id/progress   ProgressRequest    -> ProgressResponse
//   POST /api/worker/jobs/:id/assets     CreateAssetRequest -> CreateAssetResponse
//        then PUT the bytes to `uploadUrl` (Content-Type must match)
//   POST /api/worker/jobs/:id/complete   CompleteRequest    -> { ok: true }
//   POST /api/worker/jobs/:id/fail       FailRequest        -> { ok: true }
//
// Download URLs inside payloads are signed and expire after JOB_URL_TTL_SECONDS.
//
// Rules both sides rely on:
// - The app only hands out jobs the worker can run, judged from the
//   capabilities of its latest heartbeat (protocol version, voice providers,
//   the styles and style versions each renderer draws). A worker reporting
//   another PROTOCOL_VERSION gets no jobs.
// - The app validates every payload before handing it out; a claimed job always
//   carries a valid payload and an id.
// - Progress answers `cancelled: true` when the job was cancelled OR is no longer
//   this worker's (lease expired and reassigned). The worker stops either way.
// - complete/fail for a job that is no longer running for this worker answer
//   409; the worker drops its result.
// - 429 and 5xx are retryable; other 4xx are not.

import { z } from "zod";
import { EnvelopeSchema, VoiceSchema, WordTimingSchema } from "@studio/video-spec";

/**
 * 2 (milestone 1): eight steps replace the seven stages (STEPS); renderers
 * report the `styles` they draw instead of `formats`.
 * 3 (milestone 2): the `asset_still` job (preview_asset: one asset alone in its
 * style), renderers report the asset kinds they preview (`assets`), and the
 * asset kinds `parts` (a parts-kit object) and `preview` (an asset still).
 * 4 (milestone 3): the asset kinds `svg`, `model`, `data`, `sound` (an uploaded
 * music track or effect) and `sound_recipe`, which render payloads can carry.
 * 5 (milestone 3, part B): `asset_still` draws models and SVGs too; render
 * payloads carry the video's chosen sound (`sound`: music and effects as files
 * or recipes) and render results record what was mixed in (`sounds`).
 * 6 (milestone 4, part A): every voice clip in a tts result carries its word
 * timings (`words`: one {word, startMs, endMs} per spoken word of the line),
 * and stills and render payloads pass them on with each clip (`audio[].words`).
 * 7 (milestone 4, part B): `asset_still` draws data tables (as a chart) and
 * images (in their frame) too, for Paper; its payload carries an image's
 * `credit` (author and licence).
 */
export const PROTOCOL_VERSION = 7;
export const JOB_URL_TTL_SECONDS = 6 * 60 * 60;
/** A running job without progress or heartbeat for this long goes back to the queue. */
export const JOB_LEASE_SECONDS = 120;
export const HEARTBEAT_INTERVAL_SECONDS = 20;
export const CLAIM_POLL_SECONDS = 5;

export const JobTypeSchema = z.enum(["tts", "stills", "render", "asset_still"]);
export type JobType = z.infer<typeof JobTypeSchema>;

export const JobStatusSchema = z.enum(["queued", "running", "done", "failed", "cancelled"]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

/**
 * Kinds of stored file. `audio` is a voice clip of one line; `parts` is a
 * parts-kit object (JSON description an object-drawing style restyles at
 * render); `preview` is a still of one asset alone in its style. Uploaded
 * assets (ADR-0002, checked by @studio/assets): `svg` (sanitised SVG), `model`
 * (GLB or glTF with embedded buffers), `data` (a table, stored as
 * { columns, rows } JSON), `sound` (a WAV/MP3/Ogg music track or effect, for a
 * video or the Library) and `sound_recipe` (JSON the worker generates sound from).
 */
export const AssetKindSchema = z.enum(["image", "audio", "still", "render", "file", "parts", "preview", "svg", "model", "data", "sound", "sound_recipe"]);
export type AssetKind = z.infer<typeof AssetKindSchema>;

const SignedUrl = z.string().url();

// ---------------------------------------------------------------------------
// Payloads (what a claimed job carries)

export const TtsLineSchema = z.object({
  lineId: z.string(),
  /** Plain text to speak: markup already removed. */
  text: z.string(),
  /** Hash of text + voice; the result clip records it so staleness can be detected. */
  inputHash: z.string(),
});

export const TtsPayloadSchema = z.object({
  type: z.literal("tts"),
  videoId: z.string(),
  voice: VoiceSchema,
  lines: z.array(TtsLineSchema).min(1),
  /** Regenerate when the transcript similarity is below this (0..1). */
  minTranscriptScore: z.number().min(0).max(1).default(0.85),
});
export type TtsPayload = z.infer<typeof TtsPayloadSchema>;

const RendererRef = z.object({ id: z.string(), version: z.string() });

const RenderBase = z.object({
  videoId: z.string(),
  renderer: z.string().default("remotion"),
  spec: EnvelopeSchema,
  /** assetId -> signed download URL. */
  assets: z.record(z.string(), SignedUrl),
  /** lineId -> clip download URL, measured length and word timings (absent for clips made before protocol 6). */
  audio: z.record(z.string(), z.object({ url: SignedUrl, durationMs: z.number(), words: z.array(WordTimingSchema).optional() })),
  /** Hash of spec + assets + audio; recorded on outputs for staleness checks. */
  inputHash: z.string(),
});

export const StillsPayloadSchema = RenderBase.extend({
  type: z.literal("stills"),
  /** Omit for one representative frame per scene. */
  frames: z.array(z.number().int().min(0)).optional(),
});
export type StillsPayload = z.infer<typeof StillsPayloadSchema>;

/**
 * One chosen sound: an audio file (a Library sound or the video's own) or a
 * sound recipe the worker generates from. `assetId` is the video's asset.
 */
export const SoundSourceSchema = z.object({
  source: z.enum(["file", "recipe"]),
  assetId: z.string(),
  url: SignedUrl,
  name: z.string().optional(),
  /** The Library entry it came from ("library:<id>"), if any. */
  library: z.string().optional(),
  /** Beats per minute, when known (Library music): loops are cut on whole bars. */
  tempo: z.number().positive().nullable().optional(),
});
export type SoundSource = z.infer<typeof SoundSourceSchema>;

/**
 * The video's chosen sound, resolved by the app. Music: a file or a recipe;
 * null means nothing was chosen, so the worker generates it from the style's
 * recipe. Effects: files placed at every style cue of their `cue` name; cues
 * without one are generated.
 */
export const RenderSoundSchema = z.object({
  music: SoundSourceSchema.nullable(),
  effects: z.array(SoundSourceSchema.extend({ source: z.literal("file"), cue: z.string() })).max(32),
});
export type RenderSound = z.infer<typeof RenderSoundSchema>;

export const RenderPayloadSchema = RenderBase.extend({
  type: z.literal("render"),
  quality: z.enum(["draft", "final"]),
  /** The chosen sound; absent: nothing chosen (generated from the style's recipe, as before). */
  sound: RenderSoundSchema.optional(),
});
export type RenderPayload = z.infer<typeof RenderPayloadSchema>;

/** Kinds of asset an `asset_still` job can draw: parts-kit objects and models (assembled, exploded), SVGs (as the style shows them), data tables (as a chart), images (framed). */
export const PreviewableAssetKindSchema = z.enum(["parts", "model", "svg", "data", "image"]);
export type PreviewableAssetKind = z.infer<typeof PreviewableAssetKindSchema>;

export const AssetStillPayloadSchema = z.object({
  type: z.literal("asset_still"),
  videoId: z.string(),
  renderer: z.string().default("remotion"),
  /** The asset to draw and its signed download URL. */
  assetId: z.string(),
  kind: PreviewableAssetKindSchema,
  url: SignedUrl,
  name: z.string().optional(),
  /** An image's author and licence, printed beside it (kind image). */
  credit: z.string().max(300).optional(),
  /** The video's style (id and version) and size: the asset is drawn as that video would draw it. */
  style: z.object({ id: z.string(), version: z.number().int().min(1) }),
  size: z.enum(["9:16", "16:9", "1:1"]),
  /** Hash of the asset's content + style + size; recorded on the stills. */
  inputHash: z.string(),
});
export type AssetStillPayload = z.infer<typeof AssetStillPayloadSchema>;

export const JobPayloadSchema = z.discriminatedUnion("type", [
  TtsPayloadSchema,
  StillsPayloadSchema,
  RenderPayloadSchema,
  AssetStillPayloadSchema,
]);
export type JobPayload = z.infer<typeof JobPayloadSchema>;

export const ClaimedJobSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  attempt: z.number().int(),
  payload: JobPayloadSchema,
});
export type ClaimedJob = z.infer<typeof ClaimedJobSchema>;

// ---------------------------------------------------------------------------
// Results (what the worker reports on completion)

export const TtsClipResultSchema = z.object({
  lineId: z.string(),
  assetId: z.string(),
  durationMs: z.number(),
  inputHash: z.string(),
  transcript: z.string().optional(),
  /** 0..1 similarity between transcript and line text. */
  transcriptScore: z.number().min(0).max(1).optional(),
  /**
   * One timing per spoken word of the line (lineWords order), ms from the
   * start of the uploaded clip: measured by the voice model, or estimated at
   * the clip's pace when the provider measures none.
   */
  words: z.array(WordTimingSchema).max(500),
});

export const TtsResultSchema = z.object({
  type: z.literal("tts"),
  clips: z.array(TtsClipResultSchema),
});

export const StillsResultSchema = z.object({
  type: z.literal("stills"),
  stills: z.array(z.object({ frame: z.number().int(), assetId: z.string() })),
  renderer: RendererRef.optional(),
});

export const RenderResultSchema = z.object({
  type: z.literal("render"),
  assetId: z.string(),
  quality: z.enum(["draft", "final"]),
  durationSec: z.number(),
  width: z.number().int(),
  height: z.number().int(),
  fps: z.number(),
  sizeBytes: z.number().int(),
  hasAudio: z.boolean(),
  /** Which renderer and version made the file (recorded on the asset). */
  renderer: RendererRef.optional(),
  /** The sound mixed in: where the music and each effect came from, and the loudness. */
  sounds: z
    .object({
      music: z.object({ source: z.enum(["file", "recipe", "style", "none"]), assetId: z.string().optional(), name: z.string().optional(), library: z.string().optional() }),
      effects: z.array(z.object({ cue: z.string(), source: z.enum(["file", "generated"]), assetId: z.string().optional(), name: z.string().optional(), count: z.number().int() })),
      /** Integrated loudness the mix was normalised to (LUFS). */
      loudnessLufs: z.number(),
      /** Ducked under narration. */
      ducked: z.boolean().optional(),
    })
    .optional(),
});

export const AssetStillResultSchema = z.object({
  type: z.literal("asset_still"),
  /** The asset that was drawn. */
  assetId: z.string(),
  /** One `preview` asset per view ("assembled", "exploded"; "plate" for an SVG). */
  stills: z.array(z.object({ view: z.string(), assetId: z.string() })).min(1),
  renderer: RendererRef.optional(),
});

export const JobResultSchema = z.discriminatedUnion("type", [
  TtsResultSchema,
  StillsResultSchema,
  RenderResultSchema,
  AssetStillResultSchema,
]);
export type JobResult = z.infer<typeof JobResultSchema>;

// ---------------------------------------------------------------------------
// Requests / responses

export const WorkerCapabilitiesSchema = z.object({
  protocol: z.number().int(),
  jobTypes: z.array(JobTypeSchema),
  renderers: z.array(
    z.object({
      id: z.string(),
      version: z.string(),
      /** Styles (ids and versions) this renderer draws. */
      styles: z.array(z.object({ id: z.string(), versions: z.array(z.number().int()) })),
      /** Asset kinds it draws alone per style and version (asset_still jobs). */
      assets: z.array(z.object({ id: z.string(), versions: z.array(z.number().int()), kinds: z.array(z.string()) })).optional(),
    }),
  ),
  voices: z.array(
    z.object({ provider: z.string(), id: z.string(), name: z.string(), language: z.string().optional() }),
  ),
  /** Free text shown in Settings, e.g. "RTX 4070, 12 GB". */
  host: z.string().optional(),
});
export type WorkerCapabilities = z.infer<typeof WorkerCapabilitiesSchema>;

export const HeartbeatRequestSchema = z.object({
  capabilities: WorkerCapabilitiesSchema,
  runningJobIds: z.array(z.string()),
});
export const HeartbeatResponseSchema = z.object({
  workerId: z.string(),
  serverTime: z.string(),
  /** Jobs the worker should stop (cancelled by a user or reassigned). */
  cancelJobIds: z.array(z.string()),
});

export const ClaimRequestSchema = z.object({ types: z.array(JobTypeSchema).min(1) });
export const ClaimResponseSchema = z.object({ job: ClaimedJobSchema.nullable() });

export const ProgressRequestSchema = z.object({
  progress: z.number().min(0).max(1),
  message: z.string().max(500).optional(),
});
export const ProgressResponseSchema = z.object({ ok: z.literal(true), cancelled: z.boolean() });

export const CreateAssetRequestSchema = z.object({
  kind: AssetKindSchema,
  contentType: z.string(),
  sizeBytes: z.number().int().min(1),
  filename: z.string(),
  lineId: z.string().optional(),
  frame: z.number().int().optional(),
  durationMs: z.number().optional(),
  width: z.number().int().optional(),
  height: z.number().int().optional(),
  inputHash: z.string().optional(),
  /** preview: which view of the asset this still shows ("assembled", "exploded"). */
  view: z.string().optional(),
});
export const CreateAssetResponseSchema = z.object({ assetId: z.string(), uploadUrl: SignedUrl });

export const CompleteRequestSchema = z.object({ result: JobResultSchema });
export const FailRequestSchema = z.object({
  error: z.string().max(4000),
  /** False for errors a retry cannot fix (invalid spec, unsupported style). */
  retryable: z.boolean(),
});

export type HeartbeatRequest = z.infer<typeof HeartbeatRequestSchema>;
export type HeartbeatResponse = z.infer<typeof HeartbeatResponseSchema>;
export type ClaimRequest = z.infer<typeof ClaimRequestSchema>;
export type ClaimResponse = z.infer<typeof ClaimResponseSchema>;
export type ProgressRequest = z.infer<typeof ProgressRequestSchema>;
export type ProgressResponse = z.infer<typeof ProgressResponseSchema>;
export type CreateAssetRequest = z.infer<typeof CreateAssetRequestSchema>;
export type CreateAssetResponse = z.infer<typeof CreateAssetResponseSchema>;
export type CompleteRequest = z.infer<typeof CompleteRequestSchema>;
export type FailRequest = z.infer<typeof FailRequestSchema>;

// ---------------------------------------------------------------------------
// Pipeline vocabulary shared by UI, MCP and API (docs/GLOSSARY.md: step, stop)

export const STEPS = ["idea", "research", "script", "assets", "voice", "preview", "render", "final"] as const;
export const StepSchema = z.enum(STEPS);
export type Step = z.infer<typeof StepSchema>;

export const STEP_LABELS: Record<Step, string> = {
  idea: "Idea",
  research: "Research",
  script: "Script",
  assets: "Assets",
  voice: "Voice",
  preview: "Preview",
  render: "Render",
  final: "Final",
};

/** Steps where a video waits for an owner or admin to approve it before moving on. */
export const STOPS = ["script", "preview"] as const satisfies readonly Step[];
export type Stop = (typeof STOPS)[number];
export const isStop = (step: string): step is Stop => (STOPS as readonly string[]).includes(step);

/**
 * Status of a video's current step. `needs_review` at a stop means it waits for
 * approval; `skipped` marks a step the video does not need (Assets without
 * assets, Voice in a style without narration).
 */
export const StepStatusSchema = z.enum(["todo", "queued", "running", "needs_review", "done", "failed", "skipped"]);
export type StepStatus = z.infer<typeof StepStatusSchema>;
