// Word timings through the app (protocol 6): a tts result's words are stored
// with each clip, come back in get_video and in stills and render payloads, and
// drive the timeline; a line's `display` changes what is shown, not the clip.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { CompleteRequestSchema, StillsPayloadSchema } from "@studio/contracts";
import { getStyle, imageRefs, validateSpec } from "@studio/formats";
import { buildTimeline, clipTimelineOptions, estimateWordTimings } from "@studio/video-spec";
import type { Ctx } from "../context";
import { addImages, registerWorker, runNextJob, setupStudio } from "./test-kit";

vi.mock("server-only", () => ({}));
vi.mock("../env", async () => (await import("./test-kit")).envMock);

const { createVideo, saveScript, setVoice } = await import("./pipeline");
const { queueJob } = await import("./jobs");
const { loadVideoState } = await import("./state");
const { getVideo } = await import("../mcp/tools/videos");
const { getStyleTool } = await import("../mcp/tools/styles");
type Session = import("../mcp/session").McpSession;

let ctx: Ctx;
beforeEach(() => {
  ({ ctx } = setupStudio());
});
const session = () =>
  ({
    ctx: async () => ctx,
    video: async (_ws: unknown, ref: string | number) => ({ ctx, video: (await ctx.repo.videos.get(String(ref))) ?? (await ctx.repo.videos.list()).find((v) => v.number === ref)! }),
    appUrl: () => "https://studio.test",
  }) as unknown as Session;
const text = (r: { content: { type: string; text?: string }[] }) => r.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");

type Spec = { scenes: { lines: { id: string; text: string; display?: string }[] }[] };

async function voicedNewsVideo() {
  const news = getStyle("news")!;
  const v = await createVideo(ctx, { title: "N", styleId: "news" });
  await saveScript(ctx, v.id, news.example);
  await addImages(ctx, v.id, imageRefs(news.example));
  const auth = await registerWorker(ctx);
  await queueJob(ctx, v.id, "tts", {});
  await runNextJob(ctx, auth);
  return { v, auth, news, video: async () => (await ctx.repo.videos.get(v.id))! };
}

describe("word timings through the protocol", () => {
  it("a tts result without words is refused; with words it round-trips", () => {
    const clip = { lineId: "l1", assetId: "a1", durationMs: 1200, inputHash: "h" };
    expect(CompleteRequestSchema.safeParse({ result: { type: "tts", clips: [clip] } }).success).toBe(false);
    const words = estimateWordTimings("Gold fell seven percent.", 1200);
    const wire = JSON.parse(JSON.stringify({ result: { type: "tts", clips: [{ ...clip, words }] } }));
    const parsed = CompleteRequestSchema.parse(wire);
    expect(parsed.result.type === "tts" && parsed.result.clips[0]!.words).toEqual(words);
  });

  it("stores them with each clip, shows them in get_video and passes them in render payloads", async () => {
    const { v, auth, video } = await voicedNewsVideo();
    const state = await loadVideoState(ctx, await video());
    expect(state.audioComplete).toBe(true);
    for (const l of state.lines) {
      expect(l.words).toEqual(estimateWordTimings(l.plain, 1800));
      expect(state.audio[l.lineId]!.words).toEqual(l.words);
    }

    // get_video: markdown and structured
    const r = await getVideo.run({ video: v.id, includeScript: false }, session());
    const first = state.lines[0]!;
    expect(text(r)).toContain(`\`${first.lineId}\` 1.80 s · transcript 100%: ${first.words!.map((w) => `${w.word}@${(w.startMs / 1000).toFixed(2)}`).join(" ")}`);
    const clips = (r.structuredContent as { voiceClips: { lines: { lineId: string; words: unknown }[] } }).voiceClips.lines;
    expect(clips.find((c) => c.lineId === first.lineId)!.words).toEqual(first.words);

    // the stills payload carries them, and the timeline built from it uses them
    await queueJob(ctx, v.id, "stills", {});
    const payload = StillsPayloadSchema.parse(await runNextJob(ctx, auth));
    expect(payload.audio[first.lineId]!.words).toEqual(first.words);
    const t = buildTimeline(payload.spec, clipTimelineOptions(payload.audio));
    const tl = t.scenes.flatMap((s) => s.lines).find((l) => l.lineId === first.lineId)!;
    expect(tl.wordsFromAudio).toBe(true);
    expect(tl.words[1]!.startFrame).toBe(tl.startFrame + Math.round((first.words![1]!.startMs / 1000) * 30));
  });
});

describe("clip freshness", () => {
  it("a display override keeps the clip; a text change or a new voice makes clips out of date", async () => {
    const { v, news, video } = await voicedNewsVideo();
    const spec = structuredClone(news.example) as Spec;
    const line = spec.scenes[0]!.lines[0]!;

    // display only: the clip still matches (the voice reads `text`)
    line.display = line.text.replace(/\bfirst\b/, "1st");
    const shown = await saveScript(ctx, v.id, spec);
    expect(shown.saved).toBe(true);
    let s = await loadVideoState(ctx, await video());
    expect(s.lines.every((l) => l.fresh)).toBe(true);

    // text: only that line
    line.text = "A new opening line for this one";
    delete line.display;
    await saveScript(ctx, v.id, spec);
    s = await loadVideoState(ctx, await video());
    expect(s.lines.filter((l) => !l.fresh).map((l) => l.lineId)).toEqual([line.id]);
    expect(s.audio[line.id]).toBeUndefined();

    // voice: every line
    await setVoice(ctx, v.id, { provider: "kokoro", voiceId: "bm_george" });
    s = await loadVideoState(ctx, await video());
    expect(s.lines.every((l) => !l.fresh)).toBe(true);
    expect(s.audioComplete).toBe(false);
  });

  it("validateSpec checks a display override with the subtitle rules", () => {
    const spec = structuredClone(getStyle("news")!.example) as Spec;
    spec.scenes[0]!.lines[0]!.display = "x".repeat(90);
    const r = validateSpec(spec);
    expect(r.issues.find((i) => i.code === "subtitle.too_long")?.path?.at(-1)).toBe("display");
  });
});

describe("get_style", () => {
  it("explains display text for narrated styles, and not for silent ones", async () => {
    const news = text(await getStyleTool.run({ style: "news", parts: ["guide"] }, session()));
    expect(news).toMatch(/## Spoken and shown: `display`/);
    expect(news).not.toMatch(/## Word anchors/); // legacy styles take no anchors
    const pm = text(await getStyleTool.run({ style: "pixel-machine", parts: ["guide"] }, session()));
    expect(pm).not.toMatch(/Spoken and shown/);
  });

  it("Paper: the guide with word anchors, every block with its fields, the sizes, the assets it draws", async () => {
    const r = await getStyleTool.run({ style: "paper" }, session());
    const t = text(r);
    expect(t).toMatch(/# Style `paper` v1: Paper \(draft\)/);
    expect(t).toMatch(/9:16 \(30–120s, best 45–95s\); 16:9 \(30–720s/);
    expect(t).toMatch(/default voice `kokoro\/am_michael` at speed 1.1/);
    expect(t).toMatch(/`rack` \(Rack focus/);
    expect(t).toMatch(/## Script formula/);
    expect(t).toMatch(/## Word anchors/);
    for (const b of ["title", "headline", "quote", "stat", "line", "bars", "share", "world", "usmap", "objects", "illustration", "photo", "ending"]) expect(t).toContain(`- **${b}**`);
    expect(t).toMatch(/`highlightAt` \(optional\)/);
    expect(t).toMatch(/Kind `data` \(upload_asset kind `data`.*Restyling:/);
    expect(t).toMatch(/Images \(add_image or request_upload/);
    expect(t).toMatch(/"generator":"ambient"/);
    const s = r.structuredContent as { assets: { kind: string; restyle: string | null }[]; blocks: { type: string }[]; sizes: { size: string }[] };
    expect(s.assets.map((a) => a.kind)).toEqual(["data", "svg", "image"]);
    expect(s.blocks).toHaveLength(13);
    expect(s.sizes.map((x) => x.size)).toEqual(["9:16", "16:9", "1:1"]);
  });
});
