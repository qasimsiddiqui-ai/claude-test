import { describe, expect, it } from "vitest";
import { STEPS } from "@studio/contracts";
import { getStyle } from "@studio/formats";
import { checkStepExit, deriveStepStatus, isSkipped, nextStep, renderFileChecks } from "./steps";
import type { ApprovalState, LineState, VideoState } from "./state";

function line(over: Partial<LineState> = {}): LineState {
  return { sceneId: "s1", lineId: "l1", text: "Hi", plain: "Hi", inputHash: "h1", clip: { id: "a1" } as never, fresh: true, transcriptScore: 0.97, transcript: "hi", words: null, ...over };
}

const approval = (over: Partial<ApprovalState> = {}): ApprovalState => ({
  requestedAt: null,
  requestedBy: null,
  requestNote: null,
  decision: null,
  decidedAt: null,
  decidedBy: null,
  decisionNote: null,
  currentHash: "H",
  valid: false,
  outdated: false,
  ...over,
});
const approved = approval({ decision: "approved", valid: true });

type Over = Omit<Partial<VideoState>, "video"> & { video?: Partial<VideoState["video"]> };

/** A video that passes every check, at `step`. */
function state(over: Over = {}): VideoState {
  const { video, ...rest } = over;
  const step = (video?.step ?? rest.step ?? "idea") as VideoState["step"];
  return {
    video: { title: "T", styleId: "paper", styleVersion: 1, size: "9:16", language: "en", pilot: false, brief: "brief", briefReady: true, spec: {}, step, ...video } as VideoState["video"],
    step,
    style: getStyle("paper")!,
    size: "9:16",
    styleEnabled: true,
    spec: { meta: { fps: 30 } } as never,
    specIssues: [],
    voice: { provider: "fake", voiceId: "v" },
    silent: false,
    sound: { voiceReason: null, music: { reason: "fits" }, effects: [], recommendedBy: null, confirmedBy: null },
    lines: [line()],
    audio: {},
    audioComplete: true,
    images: [],
    usedImageIds: ["img1"],
    missingImages: [],
    imagesWithoutCredit: [],
    renderHash: "RH",
    latestDraft: { id: "d1" } as never,
    latestFinal: { id: "fin1", width: 1080, height: 1920, durationMs: 40_000, meta: { fps: 30, hasAudio: true } } as never,
    finalFresh: true,
    draftFresh: true,
    latestStills: [],
    stillsFresh: true,
    sources: [{ id: "s" } as never],
    stepRows: [],
    approvals: { script: approved, preview: approved },
    jobs: { active: [], last: null },
    ...rest,
  } as VideoState;
}

const codes = (st: Parameters<typeof checkStepExit>[0], s: VideoState) => checkStepExit(st, s).issues.filter((i) => i.severity === "error").map((i) => i.code);

describe("step exit checks", () => {
  it("a video whose style was removed cannot leave any step", () => {
    const gone = state({ style: null, styleEnabled: false, video: { styleId: "versus" } });
    for (const st of STEPS) expect(codes(st, gone), st).toEqual(["style.gone"]);
    expect(checkStepExit("voice", gone).issues[0]!.message).toMatch(/^Style no longer available: "versus" v1 was removed/);
  });

  it("passes a complete video through every step", () => {
    for (const st of STEPS) expect(checkStepExit(st, state()).ok, st).toBe(true);
  });

  it("idea needs a title, a style that is switched on, a size the style draws, English", () => {
    expect(codes("idea", state({ video: { title: " " } }))).toEqual(["idea.title"]);
    expect(codes("idea", state({ styleEnabled: false }))).toEqual(["idea.style_off"]);
    const tallOnly = { ...getStyle("paper")!, sizes: getStyle("paper")!.sizes.filter((z) => z.size === "9:16") };
    expect(codes("idea", state({ style: tallOnly, size: "16:9", video: { size: "16:9" } }))).toEqual(["idea.size"]);
    expect(codes("idea", state({ size: null, video: { size: "4:3" } }))).toEqual(["idea.size"]);
    expect(codes("idea", state({ video: { language: "fr" } }))).toEqual(["idea.language"]);
  });

  it("research needs a brief, sources and the ready flag", () => {
    expect(codes("research", state({ video: { brief: " ", briefReady: false }, sources: [] }))).toEqual(["research.brief", "research.sources", "research.ready"]);
  });

  it("script blocks on a missing spec and on error issues only; no music is a warning", () => {
    expect(codes("script", state({ video: { spec: null } }))).toEqual(["script.missing"]);
    const s = state({
      specIssues: [
        { severity: "warning", code: "subtitle.words", message: "w" },
        { severity: "error", code: "size.mismatch", message: "e" },
      ],
    });
    expect(codes("script", s)).toEqual(["size.mismatch"]);
    const quiet = checkStepExit("script", state({ sound: null }));
    expect(quiet.ok).toBe(true);
    expect(quiet.issues.map((i) => i.code)).toEqual(["script.music"]);
  });

  it("assets need every used asset stored and credited", () => {
    expect(codes("assets", state({ missingImages: ["x"], imagesWithoutCredit: ["y"] }))).toEqual(["assets.missing", "assets.credit"]);
  });

  it("voice needs an up-to-date, clean clip per line", () => {
    expect(codes("voice", state({ lines: [line({ fresh: false })] }))).toEqual(["voice.missing"]);
    expect(codes("voice", state({ lines: [line({ transcriptScore: 0.5 })] }))).toEqual(["voice.transcript"]);
    expect(codes("voice", state({ lines: [] }))).toEqual(["voice.no_lines"]);
  });

  it("preview needs fresh stills and a fresh draft", () => {
    expect(codes("preview", state({ stillsFresh: false, draftFresh: false }))).toEqual(["preview.stills", "preview.draft"]);
  });

  it("render runs the file checks: fresh, frame size, frame rate, length, audio", () => {
    expect(codes("render", state({ finalFresh: false }))).toEqual(["render.final"]);
    const bad = { id: "f", width: 1920, height: 1080, durationMs: 130_000, meta: { fps: 25, hasAudio: false } } as never;
    expect(renderFileChecks(state({ latestFinal: bad })).map((i) => i.code)).toEqual(["render.size", "render.fps", "render.length", "render.audio"]);
    expect(renderFileChecks(state({ latestFinal: bad, silent: true })).map((i) => i.code)).not.toContain("render.audio");
  });
});

describe("skips", () => {
  it("skips Assets when the script uses none, and Voice without narration", () => {
    expect(isSkipped("assets", state({ usedImageIds: [] }))).toBe(true);
    expect(isSkipped("assets", state({ usedImageIds: [], spec: null }))).toBe(false);
    expect(isSkipped("voice", state({ silent: true, voice: null }))).toBe(true);
    expect(isSkipped("voice", state())).toBe(false);
    // A skipped step's check passes whatever its state.
    expect(checkStepExit("voice", state({ silent: true, lines: [line({ fresh: false })] }))).toMatchObject({ ok: true, skipped: true });
  });

  it("the next step passes over skipped ones", () => {
    expect(nextStep("script", state())).toBe("assets");
    expect(nextStep("script", state({ usedImageIds: [] }))).toBe("voice");
    expect(nextStep("script", state({ usedImageIds: [], silent: true }))).toBe("preview");
    expect(nextStep("final", state())).toBeNull();
  });
});

describe("step status", () => {
  const at = (step: VideoState["step"], over: Over = {}) => state({ ...over, video: { ...over.video, step } });

  it("reflects the step's own jobs first, then its check", () => {
    const tts = { type: "tts", status: "running", params: {} } as never;
    const draft = { type: "render", status: "queued", params: { quality: "draft" } } as never;
    const final = { type: "render", status: "queued", params: { quality: "final" } } as never;
    expect(deriveStepStatus(at("voice", { jobs: { active: [tts], last: null } }))).toBe("running");
    expect(deriveStepStatus(at("voice", { jobs: { active: [draft], last: null } }))).toBe("done");
    expect(deriveStepStatus(at("preview", { jobs: { active: [draft], last: null } }))).toBe("queued");
    expect(deriveStepStatus(at("preview", { jobs: { active: [final], last: null } }))).toBe("done");
    expect(deriveStepStatus(at("render", { jobs: { active: [final], last: null } }))).toBe("queued");
    expect(deriveStepStatus(at("research", { video: { briefReady: false } }))).toBe("todo");
  });

  it("waits at a stop until approved; changes requested means more work", () => {
    expect(deriveStepStatus(at("script", { approvals: { script: approval(), preview: approval() } }))).toBe("needs_review");
    expect(deriveStepStatus(at("script", { approvals: { script: approval({ decision: "approved", outdated: true }), preview: approval() } }))).toBe("needs_review");
    expect(deriveStepStatus(at("script", { approvals: { script: approval({ decision: "changes_requested" }), preview: approval() } }))).toBe("todo");
    expect(deriveStepStatus(at("script"))).toBe("done");
    expect(deriveStepStatus(at("preview", { approvals: { script: approved, preview: approval() } }))).toBe("needs_review");
  });

  it("is failed after the step's last job failed, skipped on a skipped step, done at Final", () => {
    const failed = { type: "tts", status: "failed", params: {}, error: "boom" } as never;
    expect(deriveStepStatus(at("voice", { lines: [line({ fresh: false })], jobs: { active: [], last: failed } }))).toBe("failed");
    expect(deriveStepStatus(at("research", { video: { briefReady: false }, jobs: { active: [], last: failed } }))).toBe("todo");
    expect(deriveStepStatus(at("voice", { silent: true }))).toBe("skipped");
    expect(deriveStepStatus(at("final", { finalFresh: false }))).toBe("done");
  });
});
