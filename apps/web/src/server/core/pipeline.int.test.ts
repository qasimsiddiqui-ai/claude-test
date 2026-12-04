// Videos through the eight steps with the real services: SQLite with the real
// migrations, a fake R2 bucket, and the worker protocol driven by hand.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { PROTOCOL_VERSION } from "@studio/contracts";
import { systemRepo } from "@studio/db";
import type { Ctx } from "../context";
import { addImages, registerWorker, runNextJob, setupStudio } from "./test-kit";
import { freeLine, paperAssets, paperScript, paperScriptWithoutAssets } from "./test-styles";

vi.mock("server-only", () => ({}));
vi.mock("../env", async () => (await import("./test-kit")).envMock);

const { createVideo, moveVideo, saveResearch, saveScript, setVoice, updateIdea } = await import("./pipeline");
const { approveStop, requestApproval, requestChanges } = await import("./approvals");
const { claimJob, createJobAsset, completeJob, failJob, queueJob } = await import("./jobs");
const { loadVideoState } = await import("./state");
const { listStepNotes } = await import("./notes");

let ctx: Ctx;
let claude: Ctx;
let person: ReturnType<typeof setupStudio>["person"];

beforeEach(() => {
  ({ ctx, claude, person } = setupStudio());
});

const video = async (id: string) => (await ctx.repo.videos.get(id))!;
const research = { brief: "Facts with sources.", sources: [{ fact: "Gold fell 7% in October", url: "https://example.com/a" }], ready: true };

describe("the eight steps", () => {
  it("takes a Paper pilot from Idea to Final through both stops", async () => {
    const script = paperScript();
    const v = await createVideo(ctx, { title: "Gold crashed. China kept buying.", styleId: "paper" });
    expect(v).toMatchObject({ number: 1, styleId: "paper", styleVersion: 1, size: "9:16", language: "en", step: "idea", pilot: true });

    // Forward moves run the checks of every step passed.
    expect(await moveVideo(ctx, v.id, "script")).toMatchObject({ moved: false, blockedAt: "research" });
    await moveVideo(ctx, v.id, "research");
    await saveResearch(claude, v.id, { ...research, note: { summary: "Checked two agencies.", leftOut: ["The launch date: no second source."], model: "claude-test" } });
    expect((await moveVideo(ctx, v.id, "script")).moved).toBe(true);

    // A script with errors is refused unless saved as a draft.
    const bad = paperScript();
    freeLine(bad).text = "Why *buy* while it's *falling*?";
    delete freeLine(bad).display;
    expect((await saveScript(ctx, v.id, bad)).saved).toBe(false);

    const saved = await saveScript(claude, v.id, script, {
      sound: { music: { tags: ["pulse"], reason: "Keeps the pace of a news short." }, effects: [{ tags: ["whoosh"], reason: "Marks each new fact." }] },
      note: { nextStep: "Upload the price table, the vault and the photo." },
    });
    expect(saved).toMatchObject({ saved: true });
    const scriptNote = (await listStepNotes(ctx, v.id, "script"))[0]!;
    expect(scriptNote.decisions).toEqual(["Music [pulse]: Keeps the pace of a news short.", "Effect [whoosh]: Marks each new fact."]);
    expect(scriptNote).toMatchObject({ viaClaude: true, nextStep: "Upload the price table, the vault and the photo." });

    // Script is a stop: the checks pass, but the video waits for an owner or admin.
    expect((await video(v.id)).stepStatus).toBe("needs_review");
    const waiting = await moveVideo(claude, v.id, "assets");
    expect(waiting).toMatchObject({ moved: false, blockedAt: "script", waitingForApproval: true, approvalRequested: true });
    expect((await loadVideoState(ctx, await video(v.id))).approvals.script.requestedAt).toBeTruthy();

    // Approve: Claude cannot, a member cannot, an owner can, and the video moves on.
    await expect(approveStop(claude, v.id, { stop: "script" })).rejects.toThrow(/Only a person/);
    await expect(approveStop(person("mia", "member"), v.id, { stop: "script" })).rejects.toThrow(/owner or admin/);
    const approved = await approveStop(person("ada", "admin"), v.id, { stop: "script", note: "Good hook." });
    expect(approved).toMatchObject({ approved: true, move: { moved: true } });
    expect((await video(v.id)).step).toBe("assets");

    // Assets: every asset the script uses must be stored, with credits.
    expect(await moveVideo(ctx, v.id, "voice")).toMatchObject({ moved: false, blockedAt: "assets" });
    await addImages(ctx, v.id, paperAssets());
    expect((await video(v.id)).stepStatus).toBe("done");

    // Entering Voice queues the clips.
    const toVoice = await moveVideo(ctx, v.id, "voice");
    expect(toVoice.moved && toVoice.queued).toHaveLength(1);
    expect((await video(v.id)).stepStatus).toBe("queued");
    const auth = await registerWorker(ctx);
    expect((await runNextJob(ctx, auth)).type).toBe("tts");
    expect((await video(v.id)).stepStatus).toBe("done");

    // Entering Preview queues stills and a draft; Preview is a stop too.
    const toPreview = await moveVideo(ctx, v.id, "preview");
    expect(toPreview.moved && toPreview.queued).toHaveLength(2);
    const types = [(await runNextJob(ctx, auth)).type, (await runNextJob(ctx, auth)).type].sort();
    expect(types).toEqual(["render", "stills"]);
    expect((await video(v.id)).stepStatus).toBe("needs_review");
    await expect(queueJob(ctx, v.id, "render", { quality: "final" })).rejects.toThrow(/Preview stop/);

    // Approving Preview moves to Render and queues the final render, with audio and assets.
    const previewOk = await approveStop(ctx, v.id, { stop: "preview" });
    expect(previewOk.move).toMatchObject({ moved: true, queued: [expect.any(String)] });
    expect((await video(v.id)).step).toBe("render");
    const render = await runNextJob(ctx, auth);
    expect(render.type === "render" && render.quality).toBe("final");
    expect(render.type === "render" && Object.keys(render.assets).sort()).toEqual(paperAssets().sort());

    // The render passed its file checks: Final is reached by itself.
    const done = await video(v.id);
    expect(done).toMatchObject({ step: "final", stepStatus: "done" });
    expect(done.finishedAt).toBeTruthy();
    expect(done.finalAssetId).toBeTruthy();

    // Upstream edits delete nothing; they mark dependents out of date. One changed line: one clip.
    const edited = paperScript();
    freeLine(edited).text = "A new opening line for this one";
    delete freeLine(edited).display;
    expect((await saveScript(ctx, v.id, edited)).saved).toBe(true);
    const state = await loadVideoState(ctx, await video(v.id));
    expect(state.lines.filter((l) => !l.fresh)).toHaveLength(1);
    expect(state.finalFresh).toBe(false);
    expect(state.latestFinal).not.toBeNull();
    expect(state.approvals.script).toMatchObject({ valid: false, outdated: true });
    expect(state.approvals.preview).toMatchObject({ valid: false, outdated: true });
  });

  it("skips Assets without assets and Voice without narration", async () => {
    const v = await createVideo(ctx, { title: "Gold, silent", styleId: "paper" });
    await setVoice(ctx, v.id, "none");
    await saveResearch(ctx, v.id, research);
    await moveVideo(ctx, v.id, "script");
    await saveScript(ctx, v.id, paperScriptWithoutAssets());
    const r = await approveStop(ctx, v.id, { stop: "script" });
    expect(r.move).toMatchObject({ moved: true, skipped: ["assets", "voice"] });
    const after = await video(v.id);
    expect(after.step).toBe("preview");
    const rows = await ctx.repo.steps.list(v.id);
    expect(rows.filter((x) => x.status === "skipped").map((x) => x.step).sort()).toEqual(["assets", "voice"]);

    // Sent back to a skipped step, the video shows it as skipped.
    await moveVideo(ctx, v.id, "voice");
    expect((await video(v.id)).stepStatus).toBe("skipped");
  });

  it("lets an owner or admin ask for changes, and anyone send a video back", async () => {
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });
    await saveResearch(ctx, v.id, research);
    await moveVideo(ctx, v.id, "script");
    expect((await requestApproval(claude, v.id)).result).toMatchObject({ requested: false, issues: [expect.objectContaining({ code: "script.missing" })] });
    await saveScript(ctx, v.id, paperScript());
    expect((await requestApproval(claude, v.id, { note: "Unsure about scene 3." })).result).toEqual({ requested: true, stop: "script" });

    await expect(requestChanges(claude, v.id, { stop: "script", note: "no" })).rejects.toThrow(/Only a person/);
    await requestChanges(ctx, v.id, { stop: "script", note: "Shorter hook." });
    let s = await loadVideoState(ctx, await video(v.id));
    expect(s.approvals.script).toMatchObject({ decision: "changes_requested", decisionNote: "Shorter hook." });
    expect((await video(v.id)).stepStatus).toBe("todo");

    // Asking again clears the old decision.
    await requestApproval(claude, v.id);
    s = await loadVideoState(ctx, await video(v.id));
    expect(s.approvals.script.decision).toBeNull();
    expect((await video(v.id)).stepStatus).toBe("needs_review");

    // A member can send it back.
    expect((await moveVideo(person("mia", "member"), v.id, "idea")).moved).toBe(true);
  });

  it("changing the voice marks every clip out of date", async () => {
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });
    await saveScript(ctx, v.id, paperScript());
    await addImages(ctx, v.id, paperAssets());
    const auth = await registerWorker(ctx);
    await queueJob(ctx, v.id, "tts", {});
    await runNextJob(ctx, auth);
    expect((await loadVideoState(ctx, await video(v.id))).audioComplete).toBe(true);
    await setVoice(ctx, v.id, { provider: "kokoro", voiceId: "am_adam" });
    const s = await loadVideoState(ctx, await video(v.id));
    expect(s.lines.every((l) => !l.fresh && l.clip)).toBe(true);
    const events = await ctx.repo.events.list({ videoId: v.id });
    expect(events.find((e) => e.event.type === "voice.changed")?.event.data).toMatchObject({ clipsOutOfDate: s.lines.length });
  });

  it("a second voice request keeps the lines of the one still queued", async () => {
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });
    await saveScript(ctx, v.id, paperScript());
    const all = await queueJob(ctx, v.id, "tts", {});
    const lines = (all.job!.params as { lineIds: string[] }).lineIds;
    expect(lines.length).toBeGreaterThan(2);
    // Force one line again while the first job waits: the new job covers both, the old one is cancelled.
    const one = await queueJob(ctx, v.id, "tts", { lineIds: [lines[0]!], force: true });
    expect(one.message).toContain(all.job!.id);
    expect(new Set((one.job!.params as { lineIds: string[] }).lineIds)).toEqual(new Set(lines));
    expect((one.job!.params as { force?: boolean }).force).toBe(true);
    const active = await ctx.repo.jobs.activeForVideo(v.id, "tts");
    expect(active.filter((j) => j.status === "queued").map((j) => j.id)).toEqual([one.job!.id]);
  });

  it("checks a recommended voice against the voices the workers report", async () => {
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });
    await registerWorker(ctx, { protocol: PROTOCOL_VERSION, jobTypes: ["tts"], renderers: [], voices: [{ provider: "kokoro", id: "bf_emma", name: "Emma" }] });
    await expect(saveScript(claude, v.id, paperScript(), { sound: { voice: { provider: "kokoro", voiceId: "nope", reason: "Calm and clear." } } })).rejects.toThrow(/kokoro\/bf_emma/);
    const r = await saveScript(claude, v.id, paperScript(), { sound: { voice: { provider: "kokoro", voiceId: "bf_emma", reason: "Calm and clear." } } });
    expect(r.saved).toBe(true);
    expect((await video(v.id)).voice).toEqual({ provider: "kokoro", voiceId: "bf_emma" });
    expect((await listStepNotes(ctx, v.id, "script"))[0]!.decisions).toEqual(["Voice kokoro/bf_emma: Calm and clear."]);
  });

  it("enforces sizes the style draws and English only", async () => {
    await expect(createVideo(ctx, { title: "N", styleId: "paper", size: "4:3" })).rejects.toThrow(/not a size/);
    await expect(createVideo(ctx, { title: "N", styleId: "paper", language: "fr" })).rejects.toThrow(/English only/);
    await expect(createVideo(ctx, { title: "N", styleId: "news" })).rejects.toThrow(/There is no style "news"\. Styles: pixel-machine, paper/);
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });
    await expect(updateIdea(ctx, v.id, { size: "4:3" })).rejects.toThrow(/not a size/);

    // A script laid out for another frame is refused.
    const wide = paperScript();
    wide.meta.width = 1920;
    wide.meta.height = 1080;
    const r = await saveScript(ctx, v.id, wide);
    expect(r.saved).toBe(false);
    expect(r.issues.map((i) => i.code)).toContain("size.mismatch");
  });

  it("refuses a final render whose file is wrong, and stays in Render", async () => {
    const v = await createVideo(ctx, { title: "Gold, silent", styleId: "paper" });
    await setVoice(ctx, v.id, "none");
    await saveResearch(ctx, v.id, research);
    await moveVideo(ctx, v.id, "script");
    await saveScript(ctx, v.id, paperScriptWithoutAssets());
    await approveStop(ctx, v.id, { stop: "script" });
    const auth = await registerWorker(ctx);
    await runNextJob(ctx, auth);
    await runNextJob(ctx, auth);
    await approveStop(ctx, v.id, { stop: "preview" });
    await runNextJob(ctx, auth, { width: 1920, height: 1080 });
    const after = await video(v.id);
    expect(after.step).toBe("render");
    const s = await loadVideoState(ctx, after);
    const { renderFileChecks } = await import("./steps");
    expect(renderFileChecks(s).map((i) => i.code)).toEqual(["render.size"]);
  });
});

describe("size limits (D1 keeps at most 2 MB a row)", () => {
  it("refuses an oversized brief, too many sources, a huge source field and a huge script", async () => {
    const { LIMITS } = await import("./pipeline");
    const v = await createVideo(ctx, { title: "Gold", styleId: "paper" });
    await expect(saveResearch(ctx, v.id, { ...research, brief: "x".repeat(LIMITS.briefChars + 1) })).rejects.toThrow(/brief is .* characters/);
    const many = Array.from({ length: LIMITS.sources + 1 }, (_, i) => ({ fact: `f${i}`, url: `https://example.com/${i}` }));
    await expect(saveResearch(ctx, v.id, { ...research, sources: many })).rejects.toThrow(/at most 300/);
    await expect(saveResearch(ctx, v.id, { ...research, sources: [{ fact: "x".repeat(3000), url: "https://example.com" }] })).rejects.toThrow(/source field/);
    // 120 sources go in, in statements D1 accepts (the save_research crash at 19 sources).
    const ok = Array.from({ length: 120 }, (_, i) => ({ fact: `f${i}`, url: `https://example.com/${i}`, title: "t", publisher: "p", publishedAt: "2026-12-04" }));
    await saveResearch(ctx, v.id, { ...research, sources: ok });
    expect(await ctx.repo.sources.list(v.id)).toHaveLength(120);

    const huge = paperScript() as PaperScriptWithPadding;
    huge.meta.padding = "x".repeat(LIMITS.specBytes);
    const r = await saveScript(ctx, v.id, huge);
    expect(r).toMatchObject({ saved: false, issues: [expect.objectContaining({ code: "script.too_large" })] });
  });
});

type PaperScriptWithPadding = ReturnType<typeof paperScript> & { meta: { padding?: string } };

describe("the worker queue", () => {
  it("requeues retryable failures and gives up after max attempts", async () => {
    const v = await createVideo(ctx, { title: "Gold", styleId: "paper" });
    await saveScript(ctx, v.id, paperScriptWithoutAssets());
    const { job } = await queueJob(ctx, v.id, "render", { quality: "draft" });
    const auth = await registerWorker(ctx);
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
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });
    await saveScript(ctx, v.id, paperScript());
    await addImages(ctx, v.id, paperAssets());
    await queueJob(ctx, v.id, "stills", {});
    const auth = await registerWorker(ctx);
    expect(await claimJob({ ...auth, workspaceIds: ["other"] }, ["stills"])).toBeNull();
    expect(await claimJob(auth, ["stills"])).not.toBeNull();
  });

  it("only hands out jobs the worker's heartbeat says it can run, in this protocol", async () => {
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });
    await saveScript(ctx, v.id, paperScript());
    await addImages(ctx, v.id, paperAssets());
    await queueJob(ctx, v.id, "render", { quality: "draft" });
    await queueJob(ctx, v.id, "tts", {});
    const auth = await registerWorker(ctx);
    const sys = systemRepo(ctx.db);
    const caps = (styles: { id: string; versions: number[] }[], provider: string, protocol = PROTOCOL_VERSION) => ({
      protocol,
      jobTypes: ["tts", "render"] as ("tts" | "render")[],
      renderers: [{ id: "remotion", version: "1", styles }],
      voices: [{ provider, id: "v", name: "v" }],
    });
    await sys.workers.touch(auth.worker.id, { capabilities: caps([{ id: "pixel-machine", versions: [1] }], "chatterbox") });
    expect(await claimJob(auth, ["render", "tts"])).toBeNull();
    await sys.workers.touch(auth.worker.id, { capabilities: caps([{ id: "paper", versions: [1] }], "kokoro", PROTOCOL_VERSION - 1) });
    expect(await claimJob(auth, ["render", "tts"])).toBeNull();
    await sys.workers.touch(auth.worker.id, { capabilities: caps([{ id: "paper", versions: [1] }], "kokoro") });
    const first = await claimJob(auth, ["render", "tts"]);
    const second = await claimJob(auth, ["render", "tts"]);
    expect([first?.payload.type, second?.payload.type].sort()).toEqual(["render", "tts"]);
  });

  it("answers a late result for a reassigned job with a conflict", async () => {
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });
    await saveScript(ctx, v.id, paperScript());
    await addImages(ctx, v.id, paperAssets());
    const { job } = await queueJob(ctx, v.id, "stills", {});
    const auth = await registerWorker(ctx);
    await claimJob(auth, ["stills"]);
    await systemRepo(ctx.db).jobs.reapStale(-1000); // lease expired: back to the queue
    await expect(failJob(auth, job!.id, "late", true)).rejects.toThrow(/no longer assigned|queued/);
  });

  it("rejects outputs of the wrong kind or type, and results for cancelled jobs", async () => {
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });
    await saveScript(ctx, v.id, paperScript());
    await addImages(ctx, v.id, paperAssets());
    const { job } = await queueJob(ctx, v.id, "render", { quality: "draft" });
    const auth = await registerWorker(ctx);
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

  it("only assigns members", async () => {
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });
    await expect(updateIdea(ctx, v.id, { assigneeId: "stranger" })).rejects.toThrow(/not in this workspace/);
    await updateIdea(ctx, v.id, { assigneeId: "owner" });
  });
});

describe("comments", () => {
  it("shows comments from a person and from Claude to anyone who loads the video, oldest first", async () => {
    const { addComment } = await import("./pipeline");
    const { videoDetailView } = await import("./views");
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });

    await addComment(ctx, v.id, "  Use the 2024 numbers.  ", "research");
    await addComment(claude, v.id, "Saved the brief; one fact needs a better source.");

    // What the page's polling (GET /api/videos/[id]) and get_video both read.
    const view = await videoDetailView(ctx, await video(v.id));
    expect(view.comments).toMatchObject([
      { body: "Use the 2024 numbers.", viaClaude: false, authorName: "owner", step: "research" },
      { body: "Saved the brief; one fact needs a better source.", viaClaude: true, authorName: "owner", step: null },
    ]);
    expect(view.events.filter((e) => e.type === "comment.added")).toHaveLength(2);
  });

  it("refuses an empty comment", async () => {
    const { addComment } = await import("./pipeline");
    const v = await createVideo(ctx, { title: "N", styleId: "paper" });
    await expect(addComment(ctx, v.id, "   ")).rejects.toThrow(/empty/);
  });
});

describe("a video whose style was removed", () => {
  // What the dev database holds after milestone 5: #20 in "versus", one of the four old formats.
  const oldVideo = async () => {
    const spec = { specVersion: 1, format: { id: "versus", version: 1 }, meta: { title: "A vs B" }, scenes: [{ id: "s1", type: "intro", lines: [{ id: "s1l1", text: "Two rivals, one winner." }] }] };
    // Its stored status is from before the removal ("done": it could have moved on then).
    const v = await ctx.repo.videos.create({ title: "Nvidia vs AMD", styleId: "versus", styleVersion: 1, size: "9:16", createdBy: "owner", spec, step: "voice", stepStatus: "done" });
    return v;
  };

  it("shows it as no longer available on the board, the video page and get_video", async () => {
    const v = await oldVideo();
    const { boardView, videoDetailView } = await import("./views");
    const card = (await boardView(ctx)).cards.find((c) => c.id === v.id)!;
    expect(card).toMatchObject({ styleId: "versus", styleGone: true, stepStatus: "todo" });

    const d = await videoDetailView(ctx, await video(v.id));
    expect(d.style).toBeNull();
    expect(d.video.stepStatus).toBe("todo");
    expect(d.styleGone).toMatch(/^Style no longer available: "versus" v1 was removed/);
    expect(d.steps.find((s) => s.step === "voice")!.check.issues.map((i) => i.code)).toEqual(["style.gone"]);

    const { getVideo, listVideos } = await import("../mcp/tools/videos");
    const session = {
      ctx: async () => ctx,
      video: async () => ({ ctx, video: await video(v.id) }),
      appUrl: () => "https://studio.test",
    } as unknown as import("../mcp/session").McpSession;
    const r = await getVideo.run({ video: v.id }, session);
    expect(r.content[0]!.type === "text" && r.content[0]!.text).toMatch(/\*\*Style no longer available: "versus" v1/);
    expect((r.structuredContent as { styleGone: string | null }).styleGone).toBeTruthy();
    const list = await listVideos.run({}, session);
    expect(list.content[0]!.type === "text" && list.content[0]!.text).toMatch(/Nvidia vs AMD\*\* · versus · 9:16 · Voice \(todo\) · style no longer available/);
  });

  it("cannot move on, voice or render, but can be sent back and archived", async () => {
    const v = await oldVideo();
    const moved = await moveVideo(ctx, v.id, "preview");
    expect(moved).toMatchObject({ moved: false, blockedAt: "voice" });
    expect(!moved.moved && moved.issues.map((i) => i.code)).toEqual(["style.gone"]);
    for (const type of ["tts", "stills", "render"] as const) await expect(queueJob(ctx, v.id, type, {})).rejects.toThrow(/Style no longer available/);
    expect((await saveScript(ctx, v.id, (await video(v.id)).spec, { allowErrors: true })).saved).toBe(false);

    expect((await moveVideo(ctx, v.id, "idea")).moved).toBe(true);
    expect((await video(v.id)).stepStatus).toBe("todo");
    const { archiveVideo } = await import("./pipeline");
    await archiveVideo(ctx, v.id);
    expect((await video(v.id)).archivedAt).toBeTruthy();
  });
});
