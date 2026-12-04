// App tables. Every row belongs to one workspace (a Better Auth organization).
// Only code inside packages/db may query these tables: see ../repo.ts.

import { sql } from "drizzle-orm";
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const now = sql`(unixepoch() * 1000)`;
const createdAt = () => integer("created_at", { mode: "timestamp_ms" }).notNull().default(now);
const updatedAt = () => integer("updated_at", { mode: "timestamp_ms" }).notNull().default(now);

export const videos = sqliteTable(
  "videos",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    /** Short human number per workspace, shown as #14 and usable in MCP ("ticket 14"). */
    number: integer("number").notNull(),
    title: text("title").notNull(),
    angle: text("angle"),
    /** The style and the version the video is pinned to (ADR-0005). */
    styleId: text("style_id").notNull(),
    styleVersion: integer("style_version").notNull(),
    /** 9:16 | 16:9 | 1:1 */
    size: text("size").notNull().default("9:16"),
    /** Narration language; "en" only for now. */
    language: text("language").notNull().default("en"),
    /** Made in a draft style to prove it. */
    pilot: integer("pilot", { mode: "boolean" }).notNull().default(false),
    /** idea | research | script | assets | voice | preview | render | final */
    step: text("step").notNull().default("idea"),
    /** Status of the current step, derived from the video's state (core/change.ts keeps it in sync). */
    stepStatus: text("step_status").notNull().default("todo"),
    /** Fractional position inside the column for drag and drop. */
    position: real("position").notNull().default(0),
    assigneeId: text("assignee_id"),
    /** Research brief (markdown). Sources are rows in `sources`. */
    brief: text("brief"),
    briefReady: integer("brief_ready", { mode: "boolean" }).notNull().default(false),
    /** The video spec (JSON, @studio/video-spec envelope + style fields). */
    spec: text("spec", { mode: "json" }),
    specUpdatedAt: integer("spec_updated_at", { mode: "timestamp_ms" }),
    /** The video's own voice, overriding the style's default; null = the style's default. */
    voice: text("voice", { mode: "json" }),
    /** Sound recommended at Script: voice, music and effects, each with a reason. */
    sound: text("sound", { mode: "json" }),
    thumbnailAssetId: text("thumbnail_asset_id"),
    finalAssetId: text("final_asset_id"),
    caption: text("caption"),
    hashtags: text("hashtags"),
    /** When the video reached Final; cleared if it is sent back. */
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    stepEnteredAt: integer("step_entered_at", { mode: "timestamp_ms" }).notNull().default(now),
    createdBy: text("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("videos_ws_step_idx").on(t.workspaceId, t.step, t.position),
    uniqueIndex("videos_ws_number_idx").on(t.workspaceId, t.number),
  ],
);

/** One row per video and step it has visited; at stops, the approval request and decision. */
export const videoSteps = sqliteTable(
  "video_steps",
  {
    videoId: text("video_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    step: text("step").notNull(),
    status: text("status").notNull().default("todo"),
    startedAt: integer("started_at", { mode: "timestamp_ms" }),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    notes: text("notes"),
    error: text("error"),
    approvalRequestedAt: integer("approval_requested_at", { mode: "timestamp_ms" }),
    approvalRequestedBy: text("approval_requested_by"),
    approvalRequestNote: text("approval_request_note"),
    /** approved | changes_requested, by an owner or admin in the web app. */
    decision: text("decision"),
    decidedAt: integer("decided_at", { mode: "timestamp_ms" }),
    decidedBy: text("decided_by"),
    decisionNote: text("decision_note"),
    /** Hash of what was approved; the approval holds only while the video still matches it. */
    approvedHash: text("approved_hash"),
  },
  (t) => [primaryKey({ columns: [t.videoId, t.step] }), index("video_steps_ws_idx").on(t.workspaceId)],
);

/**
 * What a step saved alongside its output (docs/GLOSSARY.md). Append-only: a new
 * note never replaces an older one; readers take the latest per step.
 */
export const stepNotes = sqliteTable(
  "step_notes",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    videoId: text("video_id").notNull(),
    step: text("step").notNull(),
    /** The person the work was done as (for Claude, the signed-in person). */
    authorId: text("author_id"),
    /** user | claude | worker | system */
    actorKind: text("actor_kind").notNull(),
    /** e.g. "claude.ai", "Claude Code". */
    client: text("client"),
    /** e.g. "claude-opus-5-5". */
    model: text("model"),
    summary: text("summary"),
    /** Sources used: [{ title?, url?, note? }] */
    sources: text("sources", { mode: "json" }),
    /** Decisions taken, each with its reason: string[] */
    decisions: text("decisions", { mode: "json" }),
    /** What was deliberately left out and why: string[] */
    leftOut: text("left_out", { mode: "json" }),
    /** Notes for whoever does the next step. */
    nextStep: text("next_step"),
    createdAt: createdAt(),
  },
  (t) => [index("step_notes_video_idx").on(t.workspaceId, t.videoId, t.step, t.createdAt)],
);

export const sources = sqliteTable(
  "sources",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    videoId: text("video_id").notNull(),
    fact: text("fact").notNull(),
    url: text("url").notNull(),
    title: text("title"),
    publisher: text("publisher"),
    publishedAt: text("published_at"),
    createdBy: text("created_by"),
    createdAt: createdAt(),
  },
  (t) => [index("sources_video_idx").on(t.workspaceId, t.videoId)],
);

export const assets = sqliteTable(
  "assets",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    videoId: text("video_id"),
    /** image | audio | still | render | file | parts | preview | svg | model | data | sound | sound_recipe (AssetKindSchema) */
    kind: text("kind").notNull(),
    /** pending (upload link issued) | ready (bytes stored) */
    status: text("status").notNull().default("pending"),
    r2Key: text("r2_key").notNull(),
    filename: text("filename"),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes"),
    durationMs: integer("duration_ms"),
    width: integer("width"),
    height: integer("height"),
    /** Hash of the inputs this file was made from; differs from the current hash when stale. */
    inputHash: text("input_hash"),
    lineId: text("line_id"),
    frame: integer("frame"),
    /** draft | final for renders. */
    quality: text("quality"),
    jobId: text("job_id"),
    // Image provenance (required before the Assets step can finish).
    license: text("license"),
    author: text("author"),
    sourceUrl: text("source_url"),
    label: text("label"),
    meta: text("meta", { mode: "json" }),
    createdBy: text("created_by"),
    createdAt: createdAt(),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("assets_video_idx").on(t.workspaceId, t.videoId, t.kind),
    index("assets_line_idx").on(t.videoId, t.lineId),
  ],
);

/**
 * Library sounds (docs/GLOSSARY.md: a music track or sound effect a person
 * uploaded, usable by any style). The file is an asset row with no video
 * (`asset_id`, kind "sound", under ws/<ws>/library/). Removing one sets
 * `deleted_at`; the file stays, so videos already using it keep working.
 */
export const librarySounds = sqliteTable(
  "library_sounds",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    assetId: text("asset_id").notNull(),
    name: text("name").notNull(),
    /** music | effect */
    kind: text("kind").notNull(),
    /** Mood and genre tags: string[] */
    tags: text("tags", { mode: "json" }).notNull().default(sql`'[]'`),
    /** Beats per minute, for music; optional. */
    tempoBpm: integer("tempo_bpm"),
    /** Optional: uploading a sound means the person has the rights to use it. */
    license: text("license"),
    source: text("source"),
    createdBy: text("created_by"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("library_sounds_ws_idx").on(t.workspaceId, t.kind, t.createdAt), index("library_sounds_asset_idx").on(t.workspaceId, t.assetId)],
);

/**
 * Library assets: objects, SVGs, models and images promoted from a video,
 * tagged with the video's style. The file is copied into its own asset row
 * (no video, under ws/<ws>/library/), so the video's own asset and the Library
 * entry live and die apart. A later video in the style uses one by reference:
 * it gets an asset row of its own pointing at the same stored file.
 */
export const libraryAssets = sqliteTable(
  "library_assets",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    assetId: text("asset_id").notNull(),
    name: text("name").notNull(),
    /** The asset kind: parts | svg | model | image */
    kind: text("kind").notNull(),
    styleId: text("style_id").notNull(),
    styleVersion: integer("style_version").notNull(),
    tags: text("tags", { mode: "json" }).notNull().default(sql`'[]'`),
    /** Where it was promoted from. */
    fromVideoId: text("from_video_id"),
    fromAssetId: text("from_asset_id"),
    createdBy: text("created_by"),
    createdAt: createdAt(),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("library_assets_ws_idx").on(t.workspaceId, t.styleId, t.createdAt), index("library_assets_from_idx").on(t.workspaceId, t.fromAssetId)],
);

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    videoId: text("video_id").notNull(),
    /** tts | stills | render */
    type: text("type").notNull(),
    /** queued | running | done | failed | cancelled */
    status: text("status").notNull().default("queued"),
    /** Job parameters (frames, quality, lineIds). The full payload is built at claim time. */
    params: text("params", { mode: "json" }),
    progress: real("progress").notNull().default(0),
    message: text("message"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    workerId: text("worker_id"),
    claimedAt: integer("claimed_at", { mode: "timestamp_ms" }),
    heartbeatAt: integer("heartbeat_at", { mode: "timestamp_ms" }),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    cancelRequested: integer("cancel_requested", { mode: "boolean" }).notNull().default(false),
    error: text("error"),
    result: text("result", { mode: "json" }),
    createdBy: text("created_by"),
    createdAt: createdAt(),
  },
  (t) => [
    index("jobs_queue_idx").on(t.status, t.createdAt),
    index("jobs_video_idx").on(t.workspaceId, t.videoId, t.createdAt),
  ],
);

export const workers = sqliteTable("workers", {
  id: text("id").primaryKey(),
  /** The Better Auth API key this worker authenticates with. */
  apiKeyId: text("api_key_id").notNull().unique(),
  ownerUserId: text("owner_user_id").notNull(),
  name: text("name").notNull(),
  capabilities: text("capabilities", { mode: "json" }),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
});

/** Which workspaces a worker serves. A worker can serve several (yours and clients'). */
export const workerWorkspaces = sqliteTable(
  "worker_workspaces",
  {
    workerId: text("worker_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.workerId, t.workspaceId] }), index("worker_ws_idx").on(t.workspaceId)],
);

export const events = sqliteTable(
  "events",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    videoId: text("video_id"),
    actorUserId: text("actor_user_id"),
    /** user | claude | worker | system */
    actorKind: text("actor_kind").notNull(),
    type: text("type").notNull(),
    data: text("data", { mode: "json" }),
    createdAt: createdAt(),
  },
  (t) => [index("events_ws_idx").on(t.workspaceId, t.createdAt), index("events_video_idx").on(t.videoId, t.createdAt)],
);

export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    videoId: text("video_id").notNull(),
    authorId: text("author_id").notNull(),
    body: text("body").notNull(),
    viaClaude: integer("via_claude", { mode: "boolean" }).notNull().default(false),
    /** The step tab the comment was written on, if any. */
    step: text("step"),
    createdAt: createdAt(),
  },
  (t) => [index("comments_video_idx").on(t.workspaceId, t.videoId, t.createdAt)],
);

export const workspaceSettings = sqliteTable("workspace_settings", {
  workspaceId: text("workspace_id").primaryKey(),
  /** Style ids switched on for this workspace; null means all published styles. */
  enabledStyles: text("enabled_styles", { mode: "json" }),
  defaultRenderer: text("default_renderer").notNull().default("remotion"),
  updatedAt: updatedAt(),
});

/** Emails allowed to sign in without an invitation (in addition to OWNER_EMAILS). */
export const allowedEmails = sqliteTable("allowed_emails", {
  email: text("email").primaryKey(),
  addedBy: text("added_by"),
  createdAt: createdAt(),
});
