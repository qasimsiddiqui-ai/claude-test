import { describe, expect, it } from "vitest";
import { getStyle } from "@studio/formats";
import { buildPreview, playheadAt, usableClips, voiceChanged, type PreviewLine } from "./model";

const example = () => structuredClone(getStyle("pixel-machine")!.example) as {
  meta: Record<string, unknown>;
  scenes: { id: string; type: string; lines: { id: string; text: string }[] }[];
};

function clipFor(lineId: string, plain: string, over: Partial<PreviewLine> = {}): PreviewLine {
  return { lineId, plain, fresh: true, clip: { id: `clip_${lineId}`, durationMs: 2000, url: `https://x/${lineId}.wav` }, ...over };
}


describe("usableClips", () => {
  const spec = { scenes: [{ lines: [{ id: "l1", text: "Three *big* things" }, { id: "l2", text: "Second line" }] }] };
  const opts = { silent: false, voiceChanged: false };

  it("uses a fresh clip while the draft line says the same words", () => {
    const audio = usableClips([clipFor("l1", "Three big things")], spec, opts);
    expect(audio).toEqual({ l1: { url: "https://x/l1.wav", durationMs: 2000 } });
  });

  it("keeps the clip when only the emphasis markup changed", () => {
    const moved = { scenes: [{ lines: [{ id: "l1", text: "*Three* big things" }] }] };
    expect(Object.keys(usableClips([clipFor("l1", "Three big things")], moved, opts))).toEqual(["l1"]);
  });

  it("drops the clip once the words change, so the line falls back to reading pace", () => {
    const edited = { scenes: [{ lines: [{ id: "l1", text: "Three huge things" }] }] };
    expect(usableClips([clipFor("l1", "Three big things")], edited, opts)).toEqual({});
  });

  it("reads a half-written draft without throwing", () => {
    const loose = { scenes: [null, { lines: [{ id: "l1", text: "Three big things" }, { id: "l2" }, "text"] }, { lines: "nope" }] };
    expect(Object.keys(usableClips([clipFor("l1", "Three big things"), clipFor("l2", "x")], loose, opts))).toEqual(["l1"]);
    expect(usableClips([clipFor("l1", "Three big things")], null, opts)).toEqual({});
  });

  it("ignores stale clips, clips without a length, removed lines, a silent video and a changed voice", () => {
    expect(usableClips([clipFor("l1", "Three big things", { fresh: false })], spec, opts)).toEqual({});
    expect(usableClips([clipFor("l1", "Three big things", { clip: { id: "c", durationMs: null, url: "u" } })], spec, opts)).toEqual({});
    expect(usableClips([clipFor("gone", "Gone")], spec, opts)).toEqual({});
    expect(usableClips([clipFor("l1", "Three big things")], spec, { silent: true, voiceChanged: false })).toEqual({});
    expect(usableClips([clipFor("l1", "Three big things")], spec, { silent: false, voiceChanged: true })).toEqual({});
  });
});

describe("voiceChanged", () => {
  const kokoro = { provider: "kokoro", voiceId: "af_heart" };
  it("compares the spec voices when the video has no voice of its own", () => {
    expect(voiceChanged(null, { meta: {} }, { meta: {} })).toBe(false);
    expect(voiceChanged(null, { meta: { voice: kokoro } }, { meta: { voice: { voiceId: "af_heart", provider: "kokoro" } } })).toBe(false);
    expect(voiceChanged(null, { meta: {} }, { meta: { voice: kokoro } })).toBe(true);
  });
  it("ignores voice fields the clips do not depend on", () => {
    expect(voiceChanged(null, { meta: { voice: kokoro } }, { meta: { voice: { ...kokoro, settings: {} } } })).toBe(false);
  });
  it("is never changed when the video sets its voice", () => {
    expect(voiceChanged(kokoro, { meta: {} }, { meta: { voice: { provider: "fake", voiceId: "x" } } })).toBe(false);
  });
});

describe("buildPreview", () => {
  it("plays the spec with its defaults filled in, the images and the clips given", () => {
    const spec = example();
    const first = spec.scenes[0]!.lines[0]!;
    const p = buildPreview(spec, [{ id: "img1", url: "https://x/img1.jpg" }], { [first.id]: { url: "https://x/a.wav", durationMs: 2000 } });
    if (!p.ok) throw new Error(p.error);
    expect(p.props.assets).toEqual({ img1: "https://x/img1.jpg" });
    expect(p.props.spec.meta.fps).toBe(30);
    // The first line lasts its 2 s clip (60 frames at 30 fps).
    const t = p.timeline.scenes[0]!.lines[0]!;
    expect([t.startFrame, t.endFrame, t.fromAudio]).toEqual([0, 60, true]);
    expect(p.timeline.scenes[1]!.lines[0]!.fromAudio).toBe(false);
    expect(p.timeline.scenes.map((s) => s.sceneId)).toEqual(spec.scenes.map((s) => s.id));
  });

  it("still plays a spec that breaks a check (subtitle too long)", () => {
    const spec = example();
    spec.scenes[0]!.lines[0]!.text = "This line is far too long to fit on two subtitle lines of thirty-two characters each, really.";
    expect(buildPreview(spec, [], {}).ok).toBe(true);
  });

  it("refuses a spec the style's schema rejects, without throwing", () => {
    const spec = example();
    spec.scenes[0]!.type = "nonsense";
    expect(buildPreview(spec, [], {})).toEqual({ ok: false, error: "The script has 1 structural error." });
    expect(buildPreview({ scenes: [] }, [], {}).ok).toBe(false);
    expect(buildPreview({ format: { id: "nope", version: 1 } }, [], {}).ok).toBe(false);
  });
});

describe("playheadAt", () => {
  const p = buildPreview(example(), [], {});
  if (!p.ok) throw new Error(p.error);
  const t = p.timeline;
  const [s1, s2] = t.scenes;

  it("finds the scene and the line being spoken", () => {
    expect(playheadAt(t, 0)).toEqual({ sceneId: s1!.sceneId, lineId: s1!.lines[0]!.lineId });
    expect(playheadAt(t, s2!.lines[0]!.startFrame + 1)).toEqual({ sceneId: s2!.sceneId, lineId: s2!.lines[0]!.lineId });
  });

  it("has no line during a scene's lead-in, and stays on the last scene at the end", () => {
    expect(playheadAt(t, s2!.startFrame)).toEqual({ sceneId: s2!.sceneId, lineId: null });
    const last = t.scenes.at(-1)!;
    expect(playheadAt(t, t.totalFrames).sceneId).toBe(last.sceneId);
  });
});
