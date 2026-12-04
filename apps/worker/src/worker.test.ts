import { rm } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lineWords, type RenderInput } from "@studio/video-spec";
import { probe } from "./ffmpeg";
import { sleep } from "./retry";
import { FakeStudio } from "./test/fake-studio";
import { ensureFfmpeg, FAST_TIMING, stubRenderer, tempDir, testApi, testLogger, testSpec, writeBytes } from "./test/helpers";
import { FakeTtsProvider } from "./tts/fake";
import { Worker, type WorkerDeps } from "./worker";

const hasFfmpeg = ensureFfmpeg();

let studio: FakeStudio;
let cacheDir: string;
let workers: Worker[] = [];

beforeEach(async () => {
  studio = await new FakeStudio().start();
  cacheDir = await tempDir();
});

afterEach(async () => {
  await Promise.all(workers.map((w) => w.stop(0)));
  workers = [];
  await studio.close();
  await rm(cacheDir, { recursive: true, force: true });
});

function startWorker(over: Partial<WorkerDeps> = {}) {
  const log = testLogger();
  const w = new Worker({
    api: testApi(studio, log.child("api")),
    tts: new FakeTtsProvider(),
    renderer: stubRenderer(),
    log,
    jobTypes: ["tts", "stills", "render"],
    cacheDir,
    host: "test host",
    timing: FAST_TIMING,
    ...over,
  });
  workers.push(w);
  const running = w.run();
  return { worker: w, log, running };
}

const ttsPayload = (lines = [{ lineId: "l1", text: "Hello world, this is a test.", inputHash: "h1" }]) => ({
  type: "tts",
  videoId: "v1",
  voice: { provider: "fake", voiceId: "tone" },
  lines,
  minTranscriptScore: 0.85,
});

function renderPayload(extra: Record<string, unknown> = {}) {
  const img = studio.addFile("assets/a1.png", Buffer.from("not really a png"), "image/png");
  const clip = studio.addFile("audio/l1.m4a", Buffer.from("not really audio"), "audio/mp4");
  return {
    type: "render",
    videoId: "v1",
    renderer: "remotion",
    spec: testSpec(),
    assets: { a1: img },
    audio: { l1: { url: clip, durationMs: 1200, words: [{ word: "Hi", startMs: 0, endMs: 400 }] } },
    inputHash: "rh1",
    quality: "draft",
    ...extra,
  };
}

describe.skipIf(!hasFfmpeg)("worker against a fake Studio API", { timeout: 30_000 }, () => {
  it("heartbeats with capabilities", async () => {
    startWorker();
    const hb = await studio.waitFor(() => studio.heartbeats[0], 5000, "heartbeat");
    expect(hb.runningJobIds).toEqual([]);
    expect(hb.capabilities.jobTypes).toEqual(["tts", "stills", "render"]);
    expect(hb.capabilities.renderers[0]).toMatchObject({ id: "remotion", styles: [{ id: "stacked", versions: [1] }] });
    expect(hb.capabilities.voices.map((v) => `${v.provider}:${v.id}`)).toContain("fake:tone");
    expect(hb.capabilities.host).toBe("test host");
  });

  it("runs a tts job: claim -> progress -> normalised m4a upload -> complete", async () => {
    const job = studio.enqueue(
      ttsPayload([
        { lineId: "l1", text: "Hello world, this is a test.", inputHash: "h1" },
        { lineId: "l2", text: "Second line.", inputHash: "h2" },
      ]),
    );
    startWorker();
    await studio.waitFor(() => job.status === "done", 20_000, "tts job done");

    expect(job.progress.length).toBeGreaterThan(0);
    expect(job.progress[0]!.progress).toBe(0);
    const result = job.result!;
    expect(result.type).toBe("tts");
    if (result.type !== "tts") return;
    expect(result.clips.map((c) => c.lineId)).toEqual(["l1", "l2"]);
    for (const clip of result.clips) {
      expect(clip.transcriptScore).toBe(1);
      expect(clip.durationMs).toBeGreaterThan(500);
      const asset = studio.assets.get(clip.assetId)!;
      expect(asset).toMatchObject({ kind: "audio", contentType: "audio/mp4", lineId: clip.lineId, durationMs: clip.durationMs });
      expect(asset.putContentType).toBe("audio/mp4");
      expect(asset.bytes!.subarray(4, 8).toString("latin1")).toBe("ftyp"); // MP4 container
      const f = await writeBytes(cacheDir, `${clip.lineId}.m4a`, asset.bytes!);
      const facts = await probe(f);
      expect(facts.audio).toMatchObject({ codec: "aac", sampleRate: 48000, channels: 1 });
      // One timing per spoken word, in order, inside the clip (the fake voice paces them evenly).
      const line = clip.lineId === "l1" ? "Hello world, this is a test." : "Second line.";
      expect(clip.words.map((w) => w.word)).toEqual(lineWords(line));
      expect(clip.words[0]!.startMs).toBe(0);
      expect(clip.words.at(-1)!.endMs).toBeLessThanOrEqual(clip.durationMs);
      for (let i = 1; i < clip.words.length; i++) expect(clip.words[i]!.startMs).toBeGreaterThanOrEqual(clip.words[i - 1]!.endMs);
    }
    expect(studio.assets.get(result.clips[0]!.assetId)!.inputHash).toBe("h1");
  });

  it("regenerates a line whose transcript does not match, and reports the score", async () => {
    let synths = 0;
    const tts = new FakeTtsProvider({ hear: (text, call) => (call === 1 ? "hello word this a" : text) });
    const orig = tts.synthesize.bind(tts);
    tts.synthesize = (...a) => (synths++, orig(...a));
    const job = studio.enqueue(ttsPayload());
    startWorker({ tts });
    await studio.waitFor(() => job.status === "done", 20_000, "tts job done");
    expect(synths).toBe(2);
    expect(job.result).toMatchObject({ type: "tts", clips: [{ lineId: "l1", transcriptScore: 1 }] });
  });

  it("matches a provider's words to the line, and estimates them when it reports none", async () => {
    const tts = new FakeTtsProvider();
    const orig = tts.synthesize.bind(tts);
    let call = 0;
    tts.synthesize = async (...a) => {
      const r = await orig(...a);
      // first line: a model that splits "farmland" and drops "In"; second: no timings at all
      return ++call === 1
        ? { ...r, words: [{ word: "Gates", startMs: 100, endMs: 400 }, { word: "bought", startMs: 450, endMs: 700 }, { word: "farm", startMs: 720, endMs: 900 }, { word: "land", startMs: 900, endMs: 1200 }] }
        : { ...r, words: undefined };
    };
    const job = studio.enqueue(
      ttsPayload([
        { lineId: "l1", text: "In short, Gates bought farmland.", inputHash: "h1" },
        { lineId: "l2", text: "Nobody saw it coming.", inputHash: "h2" },
      ]),
    );
    startWorker({ tts });
    await studio.waitFor(() => job.status === "done", 20_000, "tts job done");
    if (job.result?.type !== "tts") throw new Error("no tts result");
    const [a, b] = job.result.clips;
    expect(a!.words.map((w) => w.word)).toEqual(["In", "short", "Gates", "bought", "farmland"]);
    expect(a!.words[2]).toEqual({ word: "Gates", startMs: 100, endMs: 400 });
    expect(a!.words[4]).toEqual({ word: "farmland", startMs: 720, endMs: 1200 });
    expect(a!.words[0]!.startMs).toBe(0);
    expect(b!.words.map((w) => w.word)).toEqual(["Nobody", "saw", "it", "coming"]);
    expect(b!.words.at(-1)!.endMs).toBe(b!.durationMs);
  });

  it("keeps the best attempt after 3 low scores and still completes", async () => {
    const tts = new FakeTtsProvider({ hear: (_t, call) => (call === 2 ? "hello world this is" : "nonsense") });
    const job = studio.enqueue(ttsPayload());
    startWorker({ tts });
    await studio.waitFor(() => job.status === "done", 20_000, "tts job done");
    const clip = job.result!.type === "tts" ? job.result!.clips[0]! : undefined;
    expect(clip?.transcript).toBe("hello world this is");
    expect(clip?.transcriptScore).toBeCloseTo(4 / 6, 3);
  });

  it("runs a render job with cached downloads served over local HTTP", async () => {
    const seen: Record<string, string> = {};
    const renderer = stubRenderer({
      beforeRender: async (input: RenderInput, onProgress) => {
        for (const url of [input.assets.a1!, input.audio.l1!.url]) {
          expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\//);
          const res = await fetch(url, { headers: { Range: "bytes=0-2" } });
          expect(res.status).toBe(206);
          expect(res.headers.get("access-control-allow-origin")).toBe("*");
          seen[url] = await res.text();
        }
        onProgress(0.5);
      },
    });
    const first = studio.enqueue(renderPayload());
    startWorker({ renderer });
    await studio.waitFor(() => first.status === "done", 20_000, "render done");

    expect(Object.values(seen).sort()).toEqual(["not", "not"]);
    expect(first.result).toMatchObject({ type: "render", quality: "draft", width: 64, height: 64, fps: 30, hasAudio: true });
    if (first.result?.type !== "render") return;
    expect(first.result.durationSec).toBeGreaterThan(0.9);
    const asset = studio.assets.get(first.result.assetId)!;
    expect(asset).toMatchObject({ kind: "render", contentType: "video/mp4", width: 64, height: 64, inputHash: "rh1" });
    expect(asset.bytes!.length).toBe(first.result.sizeBytes);
    expect(renderer.inputs[0]!.audio.l1!.durationMs).toBe(1200);
    expect(renderer.inputs[0]!.audio.l1!.words).toEqual([{ word: "Hi", startMs: 0, endMs: 400 }]);
    expect(first.progress.some((p) => p.message?.startsWith("rendering draft"))).toBe(true);

    // Same assets with fresh signatures: served from the cache, not downloaded again.
    const second = studio.enqueue(renderPayload({ quality: "final" }));
    await studio.waitFor(() => second.status === "done", 20_000, "second render done");
    expect(studio.downloads.get("assets/a1.png")).toBe(1);
    expect(studio.downloads.get("audio/l1.m4a")).toBe(1);
  });

  it("runs a stills job", async () => {
    const job = studio.enqueue({ ...renderPayload(), type: "stills", quality: undefined, frames: [0, 15] });
    startWorker();
    await studio.waitFor(() => job.status === "done", 20_000, "stills done");
    expect(job.result).toMatchObject({ type: "stills", stills: [{ frame: 0 }, { frame: 15 }] });
    if (job.result?.type !== "stills") return;
    const a = studio.assets.get(job.result.stills[1]!.assetId)!;
    expect(a).toMatchObject({ kind: "still", contentType: "image/png", frame: 15 });
    expect(a.bytes!.subarray(1, 4).toString("latin1")).toBe("PNG");
  });

  it("runs an asset_still job: the asset drawn alone, uploaded as preview stills", async () => {
    const url = studio.addFile("assets/obj.json", Buffer.from(JSON.stringify({ kit: "pixel-machine" })), "application/json");
    const job = studio.enqueue({ type: "asset_still", videoId: "v1", renderer: "remotion", assetId: "obj", kind: "parts", url, style: { id: "stacked", version: 1 }, size: "1:1", inputHash: "ah1" });
    const { worker } = startWorker({ jobTypes: ["asset_still"] });
    expect((await worker.capabilities()).renderers[0]!.assets).toEqual([{ id: "stacked", versions: [1], kinds: ["parts"] }]);
    await studio.waitFor(() => job.status === "done", 20_000, "asset still done");
    expect(job.result).toMatchObject({ type: "asset_still", assetId: "obj", stills: [{ view: "assembled" }, { view: "exploded" }] });
    if (job.result?.type !== "asset_still") return;
    expect(studio.assets.get(job.result.stills[1]!.assetId)).toMatchObject({ kind: "preview", contentType: "image/png", view: "exploded", inputHash: "ah1" });
  });

  it("stops a job the app cancels, reports nothing, and moves on", async () => {
    let abortedWith: unknown;
    const renderer = stubRenderer({
      beforeRender: (input) =>
        new Promise((_, reject) => {
          input.signal!.addEventListener("abort", () => {
            abortedWith = input.signal!.reason;
            reject(input.signal!.reason);
          });
        }),
    });
    const job = studio.enqueue(renderPayload());
    const next = studio.enqueue(ttsPayload());
    // Only render first, so `next` is claimed after the cancellation.
    const { worker } = startWorker({ renderer });
    await studio.waitFor(() => job.progress.length > 0, 5000, "render started");
    studio.cancel(job.id);
    await studio.waitFor(() => abortedWith, 5000, "renderer aborted");
    await studio.waitFor(() => next.status === "done", 20_000, "next job done");
    expect(String(abortedWith)).toMatch(/cancelled/);
    expect(job.status).toBe("cancelled");
    expect(studio.callsTo(new RegExp(`/jobs/${job.id}/(complete|fail)`))).toEqual([]);
    await studio.waitFor(() => worker.currentJobId === undefined, 5000, "worker idle");
  });

  it("stops a job cancelled through the heartbeat", async () => {
    let aborted = false;
    const renderer = stubRenderer({
      beforeRender: (input) =>
        new Promise((_, reject) => input.signal!.addEventListener("abort", () => ((aborted = true), reject(input.signal!.reason)))),
    });
    const job = studio.enqueue(renderPayload());
    // Keepalive far away so only the heartbeat can deliver the cancel.
    startWorker({ renderer, timing: { ...FAST_TIMING, progressKeepaliveMs: 60_000, progressThrottleMs: 60_000 } });
    await studio.waitFor(() => studio.heartbeats.some((h) => h.runningJobIds.includes(job.id)), 5000, "heartbeat with running job");
    studio.cancel(job.id);
    await studio.waitFor(() => aborted, 5000, "aborted via heartbeat");
  });

  it("retries 5xx from the app and never retries 4xx", async () => {
    studio.failNext(/\/complete$/, 2, 503);
    studio.failNext(/\/assets$/, 1, 502);
    const job = studio.enqueue(ttsPayload());
    startWorker();
    await studio.waitFor(() => job.status === "done", 20_000, "done despite 5xx");
    expect(studio.callsTo(/\/complete$/).map((c) => c.status)).toEqual([503, 503, 200]);
    expect(studio.callsTo(/\/assets$/).map((c) => c.status)).toEqual([502, 200]);

    // A 400 on asset creation is final: one call, job failed as not retryable.
    studio.failNext(/\/assets$/, 1, 400);
    const bad = studio.enqueue(ttsPayload());
    await studio.waitFor(() => bad.status === "failed", 20_000, "failed on 4xx");
    expect(studio.callsTo(new RegExp(`/jobs/${bad.id}/assets$`))).toHaveLength(1);
    expect(bad.failure).toMatchObject({ retryable: false });
    expect(bad.failure!.error).toMatch(/HTTP 400/);
  });

  it("keeps the lease alive with progress posts while a step is silent", async () => {
    const renderer = stubRenderer({ beforeRender: () => sleep(800) });
    const job = studio.enqueue(renderPayload());
    startWorker({ renderer, timing: { ...FAST_TIMING, progressKeepaliveMs: 100, progressThrottleMs: 50 } });
    await studio.waitFor(() => job.status === "done", 20_000, "render done");
    const times = studio.callsTo(new RegExp(`/jobs/${job.id}/progress$`)).map((c) => c.at);
    expect(times.length).toBeGreaterThanOrEqual(6);
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    expect(Math.max(...gaps)).toBeLessThan(400);
  });

  it("fails a job as retryable when the worker shuts down mid-job", async () => {
    const renderer = stubRenderer({
      beforeRender: (input) => new Promise((_, reject) => input.signal!.addEventListener("abort", () => reject(input.signal!.reason))),
    });
    const job = studio.enqueue(renderPayload());
    const { worker, running } = startWorker({ renderer });
    await studio.waitFor(() => job.progress.length > 0, 5000, "job started");
    await worker.stop(50);
    await running;
    expect(job.status).toBe("failed");
    expect(job.failure).toMatchObject({ retryable: true });
    expect(job.failure!.error).toMatch(/shut down/);
  });

  it("lets the current job finish within the shutdown grace period", async () => {
    const renderer = stubRenderer({ beforeRender: () => sleep(200) });
    const job = studio.enqueue(renderPayload());
    const { worker } = startWorker({ renderer });
    await studio.waitFor(() => job.progress.length > 0, 5000, "job started");
    await worker.stop(10_000);
    expect(job.status).toBe("done");
  });

  it("fails an invalid payload as not retryable", async () => {
    const job = studio.enqueue({ type: "tts", videoId: "v1", voice: { provider: "fake", voiceId: "tone" }, lines: [] });
    startWorker();
    await studio.waitFor(() => job.status === "failed", 5000, "invalid job failed");
    expect(job.failure).toMatchObject({ retryable: false });
    expect(job.failure!.error).toMatch(/invalid job payload/);
  });

  it("fails a job for an unsupported style as not retryable", async () => {
    const spec = { ...testSpec(), format: { id: "nope", version: 1 } };
    const job = studio.enqueue(renderPayload({ spec }));
    startWorker();
    await studio.waitFor(() => job.status === "failed", 5000, "failed");
    expect(job.failure).toMatchObject({ retryable: false });
    expect(job.failure!.error).toMatch(/style nope v1 is not supported/);
  });

  it("claims only tts when no renderer is loaded", async () => {
    const { worker } = startWorker({ renderer: null });
    expect(worker.jobTypes).toEqual(["tts"]);
    const claim = await studio.waitFor(() => studio.callsTo(/claim$/)[0], 5000, "claim");
    expect(claim.body).toEqual({ types: ["tts"] });
  });

  it("keeps retrying while the app is unreachable, then connects", async () => {
    const port = Number(new URL(studio.url).port);
    await studio.close();
    const { log } = startWorker();
    await sleep(250);
    expect(log.lines.some((l) => l.includes("studio unreachable"))).toBe(true);
    expect(log.lines.some((l) => l.includes("claim failed") && l.includes("ECONNREFUSED"))).toBe(true);
    // Bring the app back on the same port.
    studio = await new FakeStudio().start(port);
    await studio.waitFor(() => log.lines.some((l) => l.includes("connected to studio")), 5000, "reconnect");
  });
});
