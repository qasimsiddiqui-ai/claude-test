// The invariant behind core/change.ts: the stored step status is a cache of
// deriveStepStatus(fresh state), so after every command it must equal what is
// computed from scratch. Drives every kind of change, including the paths
// that used to forget to refresh it (research, idea, final, an upload
// finishing, a voice change), and checks after each one.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { getStyle, imageRefs } from "@studio/formats";
import type { Ctx } from "../context";
import { addImages, registerWorker, runNextJob, setupStudio } from "./test-kit";

vi.mock("server-only", () => ({}));
vi.mock("../env", async () => (await import("./test-kit")).envMock);

const pipeline = await import("./pipeline");
const approvals = await import("./approvals");
const jobs = await import("./jobs");
const media = await import("./media");
const notes = await import("./notes");
const { loadVideoState } = await import("./state");
const { deriveStepStatus } = await import("./steps");

let ctx: Ctx;
let claude: Ctx;
let sqlite: ReturnType<typeof setupStudio>["sqlite"];

beforeEach(() => {
  ({ ctx, claude, sqlite } = setupStudio());
});

async function expectInSync(videoId: string, after: string) {
  const v = (await ctx.repo.videos.get(videoId))!;
  const derived = deriveStepStatus(await loadVideoState(ctx, v));
  expect(v.stepStatus, `stored status after ${after}`).toBe(derived);
  const row = (await ctx.repo.steps.list(videoId)).find((r) => r.step === v.step);
  expect(row?.status, `step row after ${after}`).toBe(derived);
}

describe("stored step status", () => {
  it("equals the status computed from fresh state after every command", async () => {
    const news = getStyle("news")!;
    const v = await pipeline.createVideo(ctx, { title: "N", styleId: "news" });
    const id = v.id;
    const commands: [string, () => Promise<unknown>][] = [
      ["updateIdea", () => pipeline.updateIdea(ctx, id, { title: "Pakistan's first astronaut", angle: "First in orbit" })],
      ["move to research", () => pipeline.moveVideo(ctx, id, "research")],
      ["saveResearch (not ready)", () => pipeline.saveResearch(claude, id, { brief: "b", sources: [{ fact: "f", url: "https://example.com" }] })],
      ["saveResearch (ready)", () => pipeline.saveResearch(claude, id, { brief: "b", sources: [{ fact: "f", url: "https://example.com" }], ready: true })],
      ["move to script", () => pipeline.moveVideo(ctx, id, "script")],
      ["saveScript", () => pipeline.saveScript(claude, id, news.example)],
      ["saveStepNote", () => notes.saveStepNote(claude, id, { step: "script", summary: "s" })],
      ["setSound", () => pipeline.setSound(ctx, id, { music: { reason: "fits the pace" } })],
      ["requestApproval", () => approvals.requestApproval(claude, id)],
      ["requestChanges", () => approvals.requestChanges(ctx, id, { stop: "script", note: "shorter" })],
      ["requestApproval again", () => approvals.requestApproval(claude, id)],
      ["approveStop script", () => approvals.approveStop(ctx, id, { stop: "script" })],
      ["an upload finishing (blob PUT)", () => addImages(ctx, id, imageRefs(news.example).slice(0, 1))],
      ["the other uploads", () => addImages(ctx, id, imageRefs(news.example).slice(1))],
      ["updateImageProvenance", () => media.updateImageProvenance(ctx, id, imageRefs(news.example)[0]!, { license: "CC0", author: "B" })],
      ["move to voice (queues tts)", () => pipeline.moveVideo(ctx, id, "voice")],
      ["cancelJob", async () => {
        const [job] = await ctx.repo.jobs.activeForVideo(id, "tts");
        await jobs.cancelJob(ctx, job!.id);
      }],
      ["queueJob tts", () => jobs.queueJob(ctx, id, "tts", {})],
      ["claim and fail (retryable)", async () => {
        const auth = await registerWorker(ctx);
        const claimed = await jobs.claimJob(auth, ["tts"]);
        await expectInSync(id, "claimJob");
        await jobs.failJob(auth, claimed!.id, "boom", true);
      }],
      ["lease expiry", async () => {
        const auth = await registerWorker(ctx);
        await jobs.claimJob(auth, ["tts"]);
        sqlite.prepare("update jobs set heartbeat_at = 0 where status = 'running'").run(); // the worker went silent
        expect(await jobs.reapStaleJobs(ctx.env)).toBe(1); // what the heartbeat and board polling call
      }],
      ["tts done", async () => runNextJob(ctx, await registerWorker(ctx))],
      ["voice change (clips out of date)", () => pipeline.setVoice(ctx, id, { provider: "kokoro", voiceId: "am_adam" })],
      ["voice back to the style default", () => pipeline.setVoice(ctx, id, null)],
      ["move to preview (queues stills, draft)", () => pipeline.moveVideo(ctx, id, "preview")],
      ["stills and draft done", async () => {
        const auth = await registerWorker(ctx);
        await runNextJob(ctx, auth);
        await runNextJob(ctx, auth);
      }],
      ["approveStop preview (queues final)", () => approvals.approveStop(ctx, id, { stop: "preview" })],
      ["final render done (reaches Final)", async () => runNextJob(ctx, await registerWorker(ctx))],
      ["updateFinal", () => pipeline.updateFinal(ctx, id, { caption: "c", hashtags: "#a" })],
      ["send back to script", () => pipeline.moveVideo(ctx, id, "script")],
      ["edit the script upstream", () => pipeline.saveScript(ctx, id, { ...structuredClone(news.example), meta: { ...news.example.meta, title: "Edited" } })],
      ["archive", () => pipeline.archiveVideo(ctx, id)],
    ];
    for (const [label, run] of commands) {
      await run();
      await expectInSync(id, label);
    }
    expect((await ctx.repo.videos.get(id))!.finishedAt).toBeNull();
  });
});
