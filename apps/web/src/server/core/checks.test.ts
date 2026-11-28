import { describe, expect, it } from "vitest";
import { checkStageExit, computeStageStatus } from "./checks";
import type { VideoState, LineState } from "./state";

function line(over: Partial<LineState> = {}): LineState {
  return { sceneId: "s1", lineId: "l1", text: "Hi", plain: "Hi", inputHash: "h1", clip: { id: "a1" } as never, fresh: true, transcriptScore: 0.97, transcript: "hi", ...over };
}

function state(over: Omit<Partial<VideoState>, "video"> & { video?: Partial<VideoState["video"]> } = {}): VideoState {
  const { video, ...rest } = over;
  return {
    video: { title: "T", formatId: "news", formatVersion: 1, brief: "brief", briefReady: true, spec: {}, approvedAt: null, ...video } as VideoState["video"],
    format: { id: "news" } as never,
    spec: {} as never,
    specIssues: [],
    voice: { provider: "fake", voiceId: "v" },
    silent: false,
    lines: [line()],
    audio: {},
    audioComplete: true,
    audioHash: "AH",
    images: [],
    usedImageIds: [],
    missingImages: [],
    imagesWithoutCredit: [],
    renderHash: "RH",
    latestDraft: null,
    latestFinal: { id: "fin1" } as never,
    finalFresh: true,
    draftFresh: false,
    latestStills: [],
    stillsFresh: false,
    sources: [{ id: "s" } as never],
    stageRows: [],
    checklist: { reviews: { audio: "AH", video: "fin1" }, items: { facts: true, credits: true, subtitles: true, voice: true, caption: true } },
    ...rest,
  } as VideoState;
}

const codes = (st: Parameters<typeof checkStageExit>[0], s: VideoState) => checkStageExit(st, s).issues.map((i) => i.code);

describe("stage exit checks", () => {
  it("passes a complete video through every stage", () => {
    for (const st of ["idea", "research", "script", "images", "audio", "video", "final"] as const) {
      expect(checkStageExit(st, state()).ok, st).toBe(true);
    }
  });

  it("research needs a brief, sources and the ready flag", () => {
    expect(codes("research", state({ video: { brief: " ", briefReady: false }, sources: [] }))).toEqual([
      "research.brief",
      "research.sources",
      "research.ready",
    ]);
  });

  it("script blocks on missing spec and on error issues only", () => {
    expect(codes("script", state({ video: { spec: null } }))).toEqual(["script.missing"]);
    const s = state({
      specIssues: [
        { severity: "warning", code: "subtitle.words", message: "w" },
        { severity: "error", code: "subtitle.too_long", message: "e" },
      ],
    });
    expect(codes("script", s)).toEqual(["subtitle.too_long"]);
  });

  it("images need every used image uploaded and credited", () => {
    expect(codes("images", state({ missingImages: ["x"], imagesWithoutCredit: ["y"] }))).toEqual(["images.missing", "images.credit"]);
  });

  it("audio: silent videos pass; stale clips, garbled clips and missing review block", () => {
    expect(checkStageExit("audio", state({ silent: true, lines: [line({ fresh: false })] })).ok).toBe(true);
    expect(codes("audio", state({ lines: [line({ fresh: false })] }))).toEqual(["audio.missing"]);
    expect(codes("audio", state({ lines: [line({ transcriptScore: 0.5 })] }))).toEqual(["audio.transcript"]);
    expect(codes("audio", state({ checklist: { reviews: { audio: "old" } } }))).toEqual(["audio.review"]);
  });

  it("video needs a fresh final render that was reviewed", () => {
    expect(codes("video", state({ finalFresh: false }))).toEqual(["video.final"]);
    expect(codes("video", state({ checklist: { reviews: { video: "older" } } }))).toEqual(["video.review"]);
  });

  it("final needs every checklist item", () => {
    expect(codes("final", state({ checklist: { items: { facts: true } } }))).toEqual([
      "final.credits",
      "final.subtitles",
      "final.voice",
      "final.caption",
    ]);
  });
});

describe("card status", () => {
  it("reflects jobs first, then checks", () => {
    expect(computeStageStatus("audio", state(), [{ type: "tts", status: "running" }], false)).toBe("running");
    expect(computeStageStatus("audio", state(), [{ type: "tts", status: "queued" }], false)).toBe("queued");
    expect(computeStageStatus("audio", state(), [{ type: "render", status: "running" }], false)).toBe("done");
    expect(computeStageStatus("audio", state({ checklist: {} }), [], false)).toBe("needs_review");
    expect(computeStageStatus("video", state({ finalFresh: false }), [], true)).toBe("failed");
    expect(computeStageStatus("research", state({ video: { briefReady: false } }), [], false)).toBe("todo");
  });
});
