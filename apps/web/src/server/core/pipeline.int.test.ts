// One video from idea to approval through the real services: SQLite with the
// real migrations, a fake R2 bucket, and the worker protocol driven by hand.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, seedWorkspace } from "../../../../../packages/db/src/test-utils";
import { systemRepo, workspaceRepo, type Database } from "@studio/db";
import { getFormat, imageRefs } from "@studio/formats";
import { JobPayloadSchema } from "@studio/contracts";
import type { Ctx } from "../context";

const holder: { db?: Database; env?: Record<string, unknown> } = {};

vi.mock("server-only", () => ({}));
vi.mock("../env", () => ({
  getDb: () => holder.db,
  getEnv: () => holder.env,
  appUrl: () => "https://studio.test",
  background: () => {},
}));

const { createVideo, moveVideo, saveResearch, saveScript, markReviewed, updateFinal, approveVideo } = await import("./pipeline");
const { claimJob, createJobAsset, completeJob, failJob, queueJob } = await import("./jobs");
const { loadVideoState } = await import("./state");

class FakeR2 {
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

let ctx: Ctx;
let r2: FakeR2;

beforeEach(() => {
  const { db, sqlite } = createTestDatabase();
  seedWorkspace(sqlite, "ws1", "owner");
  r2 = new FakeR2();
  holder.db = db;
  holder.env = { APP_URL: "https://studio.test", BETTER_AUTH_SECRET: "s".repeat(40), MEDIA: r2 };
  ctx = {
    env: holder.env as never,
    db,
    repo: workspaceRepo(db, "ws1"),
    workspaceId: "ws1",
    userId: "owner",
    role: "owner",
    actor: { kind: "user", userId: "owner" },
  };
});

async function registerWorker() {
  const sys = systemRepo(ctx.db);
  const id = await sys.workers.create({ apiKeyId: "key1", ownerUserId: "owner", name: "Test PC", workspaceIds: ["ws1"] });
  return { worker: (await sys.workers.get(id))!, ownerUserId: "owner", workspaceIds: ["ws1"], env: ctx.env };
}

/** What the PC does for one job: claim, upload outputs, report completion. */
async function runNextJob(auth: Awaited<ReturnType<typeof registerWorker>>) {
  const job = await claimJob(auth, ["tts", "stills", "render"]);
  expect(job).not.toBeNull();
  const payload = JobPayloadSchema.parse(job!.payload);
  const upload = async (input: Parameters<typeof createJobAsset>[2]) => {
    const { assetId, uploadUrl } = await createJobAsset(auth, job!.id, input);
    expect(uploadUrl).toContain(`/api/blob/ws1/${assetId}?op=put`);
    await ctx.repo.assets.update(assetId, { status: "ready" }); // what the PUT route does
    return assetId;
  };
  if (payload.type === "tts") {
    const clips = [];
    for (const l of payload.lines) {
      const assetId = await upload({ kind: "audio", contentType: "audio/mp4", sizeBytes: 10, filename: `${l.lineId}.m4a`, lineId: l.lineId, durationMs: 1800, inputHash: l.inputHash });
      clips.push({ lineId: l.lineId, assetId, durationMs: 1800, inputHash: l.inputHash, transcript: l.text, transcriptScore: 1 });
    }
    await completeJob(auth, job!.id, { type: "tts", clips });
  } else if (payload.type === "stills") {
    const stills = [];
    for (const frame of [10, 200]) {
      stills.push({ frame, assetId: await upload({ kind: "still", contentType: "image/png", sizeBytes: 10, filename: `${frame}.png`, frame, inputHash: payload.inputHash }) });
    }
    await completeJob(auth, job!.id, { type: "stills", stills });
  } else {
    const assetId = await upload({ kind: "render", contentType: "video/mp4", sizeBytes: 1000, filename: "out.mp4", inputHash: payload.inputHash });
    await completeJob(auth, job!.id, { type: "render", assetId, quality: payload.quality, durationSec: 40, width: 1080, height: 1920, fps: 30, sizeBytes: 1000, hasAudio: true });
  }
  return payload;
}

describe("pipeline end to end", () => {
  it("takes a news video from idea to approved", async () => {
    const format = getFormat("news")!;
    const video = await createVideo(ctx, { title: "Pakistan's first astronaut", formatId: "news" });
    expect(video.number).toBe(1);

    // Forward moves run the checks of every stage passed.
    const blocked = await moveVideo(ctx, video.id, "script");
    expect(blocked).toMatchObject({ moved: false, blockedAt: "research" });

    await moveVideo(ctx, video.id, "research");
    await saveResearch(ctx, video.id, {
      brief: "Facts with sources.",
      sources: [{ fact: "Selected for Tiangong", url: "https://example.com/a" }],
      ready: true,
    });

    // A script with errors is refused unless saved as a draft.
    const bad = structuredClone(format.example) as { scenes: { lines: { text: string }[] }[] };
    bad.scenes[0]!.lines[0]!.text = "x".repeat(200);
    const refused = await saveScript(ctx, video.id, bad);
    expect(refused.saved).toBe(false);
    expect(refused.issues.some((i) => i.severity === "error")).toBe(true);

    const saved = await saveScript(ctx, video.id, format.example);
    expect(saved).toMatchObject({ saved: true });
    expect((await moveVideo(ctx, video.id, "images")).moved).toBe(true);

    // Images: the script's asset refs must exist with credits.
    const blockedImages = await moveVideo(ctx, video.id, "audio");
    expect(blockedImages).toMatchObject({ moved: false, blockedAt: "images" });
    for (const id of imageRefs(format.example)) {
      await ctx.repo.assets.create({ id, videoId: video.id, kind: "image", contentType: "image/jpeg", filename: `${id}.jpg`, status: "ready", license: "CC BY-SA 4.0", author: "A. Author" });
    }

    // Entering Audio queues voice generation for every line.
    const toAudio = await moveVideo(ctx, video.id, "audio");
    expect(toAudio).toMatchObject({ moved: true });
    expect(toAudio.moved && toAudio.queued).toHaveLength(1);
    expect((await ctx.repo.videos.get(video.id))!.stageStatus).toBe("queued");

    const auth = await registerWorker();
    const tts = await runNextJob(auth);
    expect(tts.type).toBe("tts");
    let state = await loadVideoState(ctx, (await ctx.repo.videos.get(video.id))!);
    expect(state.audioComplete).toBe(true);
    expect((await ctx.repo.videos.get(video.id))!.stageStatus).toBe("needs_review");

    expect(await moveVideo(ctx, video.id, "video")).toMatchObject({ moved: false, blockedAt: "audio" });
    await markReviewed(ctx, video.id, "audio");

    // Entering Video queues stills and the final render; render payload carries audio.
    const toVideo = await moveVideo(ctx, video.id, "video");
    expect(toVideo.moved && toVideo.queued).toHaveLength(2);
    const stills = await runNextJob(auth);
    expect(stills.type).toBe("stills");
    const render = await runNextJob(auth);
    expect(render.type === "render" && Object.keys(render.audio).length).toBe(state.lines.length);
    expect(render.type === "render" && Object.keys(render.assets).sort()).toEqual(imageRefs(format.example).sort());

    state = await loadVideoState(ctx, (await ctx.repo.videos.get(video.id))!);
    expect(state.finalFresh).toBe(true);
    expect((await ctx.repo.videos.get(video.id))!.thumbnailAssetId).toBeTruthy();
    await markReviewed(ctx, video.id, "video");
    expect((await moveVideo(ctx, video.id, "final")).moved).toBe(true);

    const notYet = await approveVideo(ctx, video.id);
    expect(notYet.approved).toBe(false);
    await updateFinal(ctx, video.id, { items: { facts: true, credits: true, subtitles: true, voice: true, caption: true }, caption: "c" });
    expect((await approveVideo(ctx, video.id)).approved).toBe(true);
    expect((await ctx.repo.videos.get(video.id))!.approvedAt).toBeTruthy();

    // Changing one line makes only that clip and the render stale.
    const edited = structuredClone(format.example) as { scenes: { lines: { text: string }[] }[] };
    edited.scenes[0]!.lines[0]!.text = "A new opening line for this one";
    await saveScript(ctx, video.id, edited);
    state = await loadVideoState(ctx, (await ctx.repo.videos.get(video.id))!);
    expect(state.lines.filter((l) => !l.fresh)).toHaveLength(1);
    expect(state.finalFresh).toBe(false);
    const retts = await queueJob(ctx, video.id, "tts", {});
    const p = await runNextJob(auth);
    expect(retts.job).toBeTruthy();
    expect(p.type === "tts" && p.lines).toHaveLength(1);
  });

  it("requeues retryable failures and gives up after max attempts", async () => {
    const format = getFormat("versus")!;
    const video = await createVideo(ctx, { title: "A vs B", formatId: "versus" });
    await saveScript(ctx, video.id, format.example);
    for (const id of imageRefs(format.example)) {
      await ctx.repo.assets.create({ id, videoId: video.id, kind: "image", contentType: "image/png", status: "ready", license: "CC0", author: "x" });
    }
    const { job } = await queueJob(ctx, video.id, "render", { quality: "draft" });
    const auth = await registerWorker();
    for (let attempt = 1; attempt <= 3; attempt++) {
      const claimed = await claimJob(auth, ["render"]);
      expect(claimed?.id).toBe(job!.id);
      expect(claimed?.attempt).toBe(attempt);
      await failJob(auth, job!.id, "Chrome crashed", true);
    }
    expect((await ctx.repo.jobs.get(job!.id))!.status).toBe("failed");
    expect(await claimJob(auth, ["render"])).toBeNull();
  });

  it("never hands a worker jobs from workspaces it does not serve", async () => {
    const format = getFormat("news")!;
    const video = await createVideo(ctx, { title: "N", formatId: "news" });
    await saveScript(ctx, video.id, format.example);
    for (const id of imageRefs(format.example)) {
      await ctx.repo.assets.create({ id, videoId: video.id, kind: "image", contentType: "image/png", status: "ready", license: "CC0", author: "x" });
    }
    await queueJob(ctx, video.id, "stills", {});
    const auth = await registerWorker();
    expect(await claimJob({ ...auth, workspaceIds: ["other"] }, ["stills"])).toBeNull();
    expect(await claimJob(auth, ["stills"])).not.toBeNull();
  });

  it("only hands out jobs the worker's heartbeat says it can run", async () => {
    const format = getFormat("news")!;
    const video = await createVideo(ctx, { title: "N", formatId: "news" });
    await saveScript(ctx, video.id, format.example);
    for (const id of imageRefs(format.example)) {
      await ctx.repo.assets.create({ id, videoId: video.id, kind: "image", contentType: "image/png", status: "ready", license: "CC0", author: "x" });
    }
    await queueJob(ctx, video.id, "render", { quality: "draft" });
    await queueJob(ctx, video.id, "tts", {});
    const auth = await registerWorker();
    const sys = systemRepo(ctx.db);
    const caps = (formats: { id: string; versions: number[] }[], provider: string) => ({
      protocol: 1,
      jobTypes: ["tts", "render"] as ("tts" | "render")[],
      renderers: [{ id: "remotion", version: "1", formats }],
      voices: [{ provider, id: "v", name: "v" }],
    });
    await sys.workers.touch(auth.worker.id, { capabilities: caps([{ id: "versus", versions: [1] }], "chatterbox") });
    expect(await claimJob(auth, ["render", "tts"])).toBeNull();
    await sys.workers.touch(auth.worker.id, { capabilities: caps([{ id: "news", versions: [1] }], "kokoro") });
    const first = await claimJob(auth, ["render", "tts"]);
    const second = await claimJob(auth, ["render", "tts"]);
    expect([first?.payload.type, second?.payload.type].sort()).toEqual(["render", "tts"]);
  });

  it("answers a late result for a cancelled job with a conflict", async () => {
    const format = getFormat("news")!;
    const video = await createVideo(ctx, { title: "N", formatId: "news" });
    await saveScript(ctx, video.id, format.example);
    for (const id of imageRefs(format.example)) {
      await ctx.repo.assets.create({ id, videoId: video.id, kind: "image", contentType: "image/png", status: "ready", license: "CC0", author: "x" });
    }
    const { job } = await queueJob(ctx, video.id, "stills", {});
    const auth = await registerWorker();
    await claimJob(auth, ["stills"]);
    await systemRepo(ctx.db).jobs.reapStale(-1000); // lease expired: back to the queue
    await expect(failJob(auth, job!.id, "late", true)).rejects.toThrow(/no longer assigned|queued/);
  });

  it("rejects outputs of the wrong kind or type, and results for cancelled jobs", async () => {
    const format = getFormat("news")!;
    const video = await createVideo(ctx, { title: "N", formatId: "news" });
    await saveScript(ctx, video.id, format.example);
    for (const id of imageRefs(format.example)) {
      await ctx.repo.assets.create({ id, videoId: video.id, kind: "image", contentType: "image/png", status: "ready", license: "CC0", author: "x" });
    }
    const { job } = await queueJob(ctx, video.id, "render", { quality: "draft" });
    const auth = await registerWorker();
    await claimJob(auth, ["render"]);
    await expect(createJobAsset(auth, job!.id, { kind: "still", contentType: "image/png", sizeBytes: 10, filename: "x.png" })).rejects.toThrow(/render files/);
    await expect(createJobAsset(auth, job!.id, { kind: "render", contentType: "text/html", sizeBytes: 10, filename: "x.html" })).rejects.toThrow(/cannot be text\/html/);
    const { assetId } = await createJobAsset(auth, job!.id, { kind: "render", contentType: "video/mp4", sizeBytes: 10, filename: "x.mp4" });
    await ctx.repo.assets.update(assetId, { status: "ready" });
    await ctx.repo.jobs.cancel(job!.id);
    await expect(
      completeJob(auth, job!.id, { type: "render", assetId, quality: "draft", durationSec: 1, width: 1, height: 1, fps: 30, sizeBytes: 10, hasAudio: false }),
    ).rejects.toThrow(/cancelled/);
    expect((await ctx.repo.jobs.get(job!.id))!.status).toBe("cancelled");
  });

  it("keeps Final for people and only assigns members", async () => {
    const video = await createVideo(ctx, { title: "N", formatId: "news" });
    const claude = { ...ctx, actor: { kind: "claude" as const, userId: "owner" } };
    await expect(moveVideo(claude, video.id, "final")).rejects.toThrow(/Only a person/);
    const { updateIdea } = await import("./pipeline");
    await expect(updateIdea(ctx, video.id, { assigneeId: "stranger" })).rejects.toThrow(/not in this workspace/);
    await updateIdea(ctx, video.id, { assigneeId: "owner" });
  });
});

describe("comments", () => {
  it("shows comments from a person and from Claude to anyone who loads the video, oldest first", async () => {
    const { addComment } = await import("./pipeline");
    const { videoDetailView } = await import("./views");
    const video = await createVideo(ctx, { title: "N", formatId: "news" });
    const claude: Ctx = { ...ctx, actor: { kind: "claude", userId: "owner" } };

    await addComment(ctx, video.id, "  Use the 2024 numbers.  ", "research");
    await addComment(claude, video.id, "Saved the brief; one fact needs a better source.");

    // What the page's polling (GET /api/videos/[id]) and get_video both read.
    const view = await videoDetailView(ctx, (await ctx.repo.videos.get(video.id))!);
    expect(view.comments).toMatchObject([
      { body: "Use the 2024 numbers.", viaClaude: false, authorName: "owner", stage: "research" },
      { body: "Saved the brief; one fact needs a better source.", viaClaude: true, authorName: "owner", stage: null },
    ]);
    expect(view.events.filter((e) => e.type === "comment.added")).toHaveLength(2);
  });

  it("refuses an empty comment", async () => {
    const { addComment } = await import("./pipeline");
    const video = await createVideo(ctx, { title: "N", formatId: "news" });
    await expect(addComment(ctx, video.id, "   ")).rejects.toThrow(/empty/);
  });
});
