// Shared setup for the core integration tests: SQLite with the real
// migrations, a fake R2 bucket, contexts for each kind of actor, and a fake
// worker that runs the next job. Test files mock "../env" with `holder`:
//
//   vi.mock("../env", async () => (await import("./test-kit")).envMock);
//
// and import the core modules dynamically after that.

import { expect } from "vitest";
import { JobPayloadSchema, type JobPayload } from "@studio/contracts";
import { systemRepo, workspaceRepo, type Database } from "@studio/db";
import { estimateWordTimings } from "@studio/video-spec";
import { createTestDatabase, seedWorkspace } from "../../../../../packages/db/src/test-utils";
import type { Ctx, Role } from "../context";

type Registry = typeof import("@studio/formats");

/**
 * The style registry with `ids` published, as the owner does after watching
 * their pilots (every real style is a draft until then). For tests of the
 * published-style rules; this file does not import the registry, so a mock
 * factory can use it:
 *
 *   vi.mock("@studio/formats", async (orig) => (await import("./test-kit")).publishStyles(await orig(), ["paper"]));
 */
export function publishStyles(mod: Registry, ids: string[]): Registry {
  const pub = <T extends { id: string; status: string } | undefined>(s: T): T => (s && ids.includes(s.id) ? { ...s, status: "published" } : s);
  return { ...mod, getStyle: (id, version) => pub(mod.getStyle(id, version)), listStyles: () => mod.listStyles().map(pub) };
}

export const holder: { db?: Database; env?: Record<string, unknown> } = {};

export const envMock = {
  getDb: () => holder.db,
  getEnv: () => holder.env,
  appUrl: () => "https://studio.test",
  background: () => {},
};

export class FakeR2 {
  objects = new Map<string, Uint8Array>();
  async put(key: string, body: ArrayBuffer | Uint8Array | string) {
    const bytes = typeof body === "string" ? new TextEncoder().encode(body) : new Uint8Array(body as ArrayBuffer);
    this.objects.set(key, bytes);
    return { size: bytes.byteLength };
  }
  async delete(key: string) {
    this.objects.delete(key);
  }
  async get(key: string) {
    return this.objects.get(key) ?? null;
  }
}

/** A fresh database with workspace ws1 owned by "owner"; returns the owner's web context. */
export function setupStudio() {
  const { db, sqlite } = createTestDatabase();
  seedWorkspace(sqlite, "ws1", "owner");
  const r2 = new FakeR2();
  holder.db = db;
  holder.env = { APP_URL: "https://studio.test", BETTER_AUTH_SECRET: "s".repeat(40), MEDIA: r2 };
  const ctx: Ctx = {
    env: holder.env as never,
    db,
    repo: workspaceRepo(db, "ws1"),
    workspaceId: "ws1",
    userId: "owner",
    role: "owner",
    actor: { kind: "user", userId: "owner" },
  };
  /** Another person in ws1 with `role`. */
  const person = (userId: string, role: Role): Ctx => {
    const now = Date.now();
    sqlite.prepare(`insert or ignore into user (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, 1, ?, ?)`).run(userId, userId, `${userId}@example.com`, now, now);
    sqlite.prepare(`insert or ignore into member (id, organization_id, user_id, role, created_at) values (?, 'ws1', ?, ?, ?)`).run(`m_${userId}`, userId, role, now);
    return { ...ctx, userId, role, actor: { kind: "user", userId } };
  };
  /** Claude, signed in as the owner (what an MCP tool call gets). */
  const claude: Ctx = { ...ctx, actor: { kind: "claude", userId: "owner" } };
  return { db, sqlite, r2, ctx, person, claude };
}

export async function registerWorker(ctx: Ctx, capabilities?: unknown) {
  const sys = systemRepo(ctx.db);
  const id = await sys.workers.create({ apiKeyId: `key_${Math.random()}`, ownerUserId: "owner", name: "Test worker", workspaceIds: ["ws1"] });
  if (capabilities) await sys.workers.touch(id, { capabilities });
  return { worker: (await sys.workers.get(id))!, ownerUserId: "owner", workspaceIds: ["ws1"], env: ctx.env };
}

export type Render = { durationSec?: number; width?: number; height?: number; hasAudio?: boolean };

/** What a worker does for one job: claim, upload outputs, report completion. */
export async function runNextJob(ctx: Ctx, auth: Awaited<ReturnType<typeof registerWorker>>, render: Render = {}): Promise<JobPayload> {
  const { claimJob, createJobAsset, completeJob } = await import("./jobs");
  const { completeUpload } = await import("./media");
  const job = await claimJob(auth, ["tts", "stills", "render", "asset_still"]);
  expect(job).not.toBeNull();
  const payload = JobPayloadSchema.parse(job!.payload);
  const upload = async (input: Parameters<typeof createJobAsset>[2]) => {
    const { assetId, uploadUrl } = await createJobAsset(auth, job!.id, input);
    expect(uploadUrl).toContain(`/api/blob/ws1/${assetId}?op=put`);
    await completeUpload(ctx.env, "ws1", assetId, input.sizeBytes); // what the PUT route does
    return assetId;
  };
  if (payload.type === "tts") {
    const clips = [];
    for (const l of payload.lines) {
      const assetId = await upload({ kind: "audio", contentType: "audio/mp4", sizeBytes: 10, filename: `${l.lineId}.m4a`, lineId: l.lineId, durationMs: 1800, inputHash: l.inputHash });
      clips.push({ lineId: l.lineId, assetId, durationMs: 1800, inputHash: l.inputHash, transcript: l.text, transcriptScore: 1, words: estimateWordTimings(l.text, 1800) });
    }
    await completeJob(auth, job!.id, { type: "tts", clips });
  } else if (payload.type === "stills") {
    const stills = [];
    for (const frame of [10, 200]) {
      stills.push({ frame, assetId: await upload({ kind: "still", contentType: "image/png", sizeBytes: 10, filename: `${frame}.png`, frame, inputHash: payload.inputHash }) });
    }
    await completeJob(auth, job!.id, { type: "stills", stills });
  } else if (payload.type === "asset_still") {
    const stills = [];
    for (const view of payload.kind === "svg" ? ["plate"] : ["assembled", "exploded"]) {
      stills.push({ view, assetId: await upload({ kind: "preview", contentType: "image/png", sizeBytes: 10, filename: `${view}.png`, view, inputHash: payload.inputHash }) });
    }
    await completeJob(auth, job!.id, { type: "asset_still", assetId: payload.assetId, stills });
  } else {
    const assetId = await upload({ kind: "render", contentType: "video/mp4", sizeBytes: 1000, filename: "out.mp4", inputHash: payload.inputHash });
    await completeJob(auth, job!.id, {
      type: "render",
      assetId,
      quality: payload.quality,
      durationSec: render.durationSec ?? 40,
      width: render.width ?? 1080,
      height: render.height ?? 1920,
      fps: payload.spec.meta.fps,
      sizeBytes: 1000,
      hasAudio: render.hasAudio ?? true,
      // What a worker reports it mixed in: the payload's sound, else the style's recipe.
      sounds: {
        music: payload.sound?.music ? { source: payload.sound.music.source, assetId: payload.sound.music.assetId, name: payload.sound.music.name, library: payload.sound.music.library } : { source: "style" },
        effects: (payload.sound?.effects ?? []).map((e) => ({ cue: e.cue, source: "file" as const, assetId: e.assetId, name: e.name, count: 1 })),
        loudnessLufs: -14,
      },
    });
  }
  return payload;
}

/** Upload every image the spec uses as a credited asset, through the same core call the blob route makes. */
export async function addImages(ctx: Ctx, videoId: string, ids: string[]) {
  const { completeUpload } = await import("./media");
  for (const id of ids) {
    await ctx.repo.assets.create({ id, videoId, kind: "image", contentType: "image/jpeg", filename: `${id}.jpg`, status: "pending", license: "CC BY-SA 4.0", author: "A. Author" });
    await completeUpload(ctx.env, ctx.workspaceId, id, 100);
  }
}
