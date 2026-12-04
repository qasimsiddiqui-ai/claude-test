import { describe, expect, it } from "vitest";
import { buildTimeline, SIZE_DIMENSIONS, type SceneTiming, type Size } from "@studio/video-spec";
import { getStyle, validateSpec } from "../index";
import {
  beatFrame,
  beatMissingLine,
  blendPose,
  buildSchedule,
  cameraSegments,
  cardBox,
  chiptuneFromRecipe,
  PIXEL_MACHINE_RECIPE,
  checkObjectRefs,
  DEFAULT_POSE,
  digitsAt,
  explodeStateAt,
  hudAt,
  LAYOUTS,
  measure5,
  PADLOCK,
  PARTS_LIMITS,
  pixelMachineExample,
  plaqueBox,
  poseAt,
  restPose,
  ribbonBox,
  sceneTimings,
  spinTurns,
  slabWidth,
  summarizeParts,
  validatePartsObject,
  type PartsObject,
  type PixelMachineSpec,
} from "./index";

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const errors = <T extends { severity: string }>(xs: T[]) => xs.filter((i) => i.severity === "error");
const codes = (xs: { code: string }[]) => xs.map((i) => i.code);
const inSize = (spec: PixelMachineSpec, size: Size): PixelMachineSpec => ({ ...clone(spec), meta: { ...clone(spec.meta), ...SIZE_DIMENSIONS[size] } });
const parsed = (spec: unknown) => validateSpec(spec).spec as PixelMachineSpec;
const scheduleOf = (spec: PixelMachineSpec) => buildSchedule(parsed(spec), buildTimeline(parsed(spec)));

describe("the style", () => {
  const style = getStyle("pixel-machine")!;

  it("is a draft, narration-free style in all three sizes, with a parts kit, recipe and camera moves", () => {
    expect(style.status).toBe("draft");
    expect(style.legacy).toBe(false);
    expect(style.version).toBe(1);
    expect(style.sizes.map((s) => s.size)).toEqual(["9:16", "16:9", "1:1"]);
    expect(style.sizes.find((s) => s.size === "9:16")!.lengthSeconds).toEqual({ min: 20, max: 60 });
    expect(style.sound.narration).toBeNull();
    expect(style.sound.musicTags).toContain("chiptune");
    expect(style.sound.effectTags).toEqual(expect.arrayContaining(["blip", "power-up", "whoosh", "ratchet", "zap"]));
    expect(style.cameraMoves.map((m) => m.id)).toEqual(expect.arrayContaining(["dive", "push", "orbit", "pull", "return"]));
    expect(style.blocks.map((b) => b.type)).toEqual(["hook", "machine", "chapter", "stat", "follow"]);
    expect(style.partsKit?.kinds.map((k) => k.kind)).toEqual(expect.arrayContaining(["box", "cylinder", "shackle", "gear", "shaft", "spring", "disc", "cone", "ring", "screw", "rivet", "screen", "dial", "label", "group"]));
    expect(style.assets?.[0]?.kind).toBe("parts");
    expect(style.soundRecipe?.tempo.bpm).toBe(120);
    // The general recipe drives the chiptune generator exactly as the hand-tuned parameters did.
    expect(chiptuneFromRecipe(style.soundRecipe)).toEqual(PIXEL_MACHINE_RECIPE);
  });

  it("documents every field it takes", () => {
    for (const b of style.blocks) for (const f of b.fields) expect(f.description, `${b.type}.${f.name}`).toBeTruthy();
  });

  it.each(["9:16", "16:9", "1:1"] as const)("the example is valid in %s", (size) => {
    const r = validateSpec(inSize(pixelMachineExample, size), { size });
    expect(errors(r.issues)).toEqual([]);
    expect(r.issues.filter((i) => i.code !== "length.off_target")).toEqual([]);
  });

  it("the example is a whole number of bars, so music and picture loop together", () => {
    const t = buildTimeline(parsed(pixelMachineExample));
    expect((t.totalFrames / t.fps) % 2).toBeCloseTo(0, 5);
  });

  it("the example's object passes and every part the example names exists", () => {
    expect(validatePartsObject(PADLOCK).issues).toEqual([]);
    expect(checkObjectRefs(parsed(pixelMachineExample), PADLOCK)).toEqual([]);
  });
});

describe("parts kit", () => {
  const tiny = (): PartsObject => ({
    kit: "pixel-machine",
    name: "Test drill",
    parts: [
      { id: "body", kind: "box", role: "body", size: [2, 1, 1], radius: 0.1, shell: true },
      { id: "chuck", kind: "group", position: [1.2, 0, 0] },
      { id: "nose", kind: "cone", role: "trim", radius: 0.3, height: 0.6, axis: "x", parent: "chuck" },
      { id: "gear", kind: "gear", role: "metal", teeth: 20, module: 0.05, thickness: 0.1, internal: true },
    ],
    explode: { parts: [{ part: "chuck", offset: [1, 0, 0] }] },
  });

  it("accepts a small object and summarises it", () => {
    const r = validatePartsObject(tiny());
    expect(r.ok).toBe(true);
    const s = summarizeParts(r.object!);
    expect(s).toMatchObject({ parts: 4, shells: ["body"], internals: ["gear"], explodes: ["chuck"] });
    expect(s.byKind).toMatchObject({ box: 1, group: 1, cone: 1, gear: 1 });
  });

  it("the RSA padlock is one parts-kit object inside the limits", () => {
    const s = summarizeParts(PADLOCK);
    expect(s.parts).toBeLessThanOrEqual(PARTS_LIMITS.maxParts);
    expect(s.triangles).toBeLessThan(PARTS_LIMITS.warnTriangles);
    expect(JSON.stringify(PADLOCK).length).toBeLessThan(PARTS_LIMITS.maxBytes);
    expect(s.ids).toEqual(expect.arrayContaining(["body", "shackle", "gear-p", "gear-q", "lcd-screen", "dial", "key-d", "envelope"]));
    // Hidden props (keys out of the lock, the envelope) do not count in the framing bounds.
    const b = restPose(PADLOCK).bounds;
    expect(b.max[2]).toBeLessThan(1);
    expect(b.max[1]).toBeCloseTo(0.655 + 1.245 + 0.7 + 0.13, 2);
  });

  it("refuses colours, code and unknown kinds through the schema", () => {
    const withColour = clone(tiny()) as unknown as { parts: Record<string, unknown>[] };
    withColour.parts[0]!.color = "#ff0000";
    expect(validatePartsObject(withColour).ok).toBe(false);
    const badRole = clone(tiny()) as unknown as { parts: Record<string, unknown>[] };
    badRole.parts[0]!.role = "hotpink";
    expect(validatePartsObject(badRole).issues[0]?.code).toMatch(/^parts\.schema\./);
    const script = clone(tiny()) as unknown as { parts: Record<string, unknown>[] };
    script.parts[0]!.kind = "script";
    expect(validatePartsObject(script).ok).toBe(false);
    expect(validatePartsObject("{not json").issues[0]?.code).toBe("parts.json");
  });

  it("reports broken structure", () => {
    const o = tiny();
    o.parts.push({ id: "body", kind: "sphere", role: "metal", radius: 0.1 });
    o.parts.push({ id: "orphan", kind: "sphere", role: "metal", radius: 0.1, parent: "nobody" });
    o.parts.unshift({ id: "early", kind: "sphere", role: "metal", radius: 0.1, parent: "chuck" });
    o.explode!.parts.push({ part: "ghost", offset: [0, 1, 0] });
    o.parts.push({ id: "fat", kind: "box", role: "metal", size: [1, 1, 1], radius: 0.8 });
    expect(codes(errors(validatePartsObject(o).issues)).sort()).toEqual(["parts.duplicate_id", "parts.explode_unknown", "parts.parent_order", "parts.radius", "parts.unknown_parent"].sort());
  });

  it("warns about what restyling cannot fix and refuses what is too heavy", () => {
    const o = tiny();
    o.parts.push({ id: "hair", kind: "shaft", role: "metal", radius: 0.005, length: 1 });
    o.parts.push({ id: "lcd", kind: "screen", size: [1, 0.3], text: "ÄBC123" });
    const w = codes(validatePartsObject(o).issues);
    expect(w).toEqual(expect.arrayContaining(["parts.too_thin", "parts.screen_chars", "parts.screen_overflow"]));
    const heavy = tiny();
    for (let i = 0; i < 60; i++) heavy.parts.push({ id: `g${i}`, kind: "gear", role: "metal", teeth: 120, module: 0.01, thickness: 0.1 });
    expect(codes(errors(validatePartsObject(heavy).issues))).toContain("parts.too_complex");
  });
});

describe("beats", () => {
  const scene: Pick<SceneTiming, "startFrame" | "endFrame" | "lines"> = {
    startFrame: 100,
    endFrame: 250,
    lines: [
      { lineId: "a", sceneId: "s", text: "x", startFrame: 106, endFrame: 150, fromAudio: false, words: [], wordsFromAudio: false },
      { lineId: "b", sceneId: "s", text: "y", startFrame: 156, endFrame: 200, fromAudio: false, words: [], wordsFromAudio: false },
    ],
  };
  it("resolves start, end, lines, offsets and seconds, clamped to the scene", () => {
    expect(beatFrame("start", scene, 30)).toBe(100);
    expect(beatFrame("line2+0.5", scene, 30)).toBe(171);
    expect(beatFrame("end-1", scene, 30)).toBe(220);
    expect(beatFrame(2, scene, 30)).toBe(160);
    expect(beatFrame("line9", scene, 30)).toBe(156); // past the last line: the last line
    expect(beatFrame("start-3", scene, 30)).toBe(100);
    expect(beatFrame(undefined, scene, 30, "line1")).toBe(106);
    expect(beatMissingLine("line3+0.2", 2)).toBe(3);
    expect(beatMissingLine("line2", 2)).toBeNull();
  });
});

describe("camera", () => {
  const t = (startFrame: number, endFrame: number) => ({ startFrame, endFrame, lines: [] });

  it("covers every frame with one continuous path; moves start where the camera is", () => {
    const segs = cameraSegments(
      [
        { camera: { move: "push" }, timing: t(0, 60) },
        { timing: t(60, 120) },
        { camera: [{ move: "orbit", degrees: 40, seconds: 1 }, { move: "dive", at: 2.5 }], timing: t(120, 240) },
        { camera: { move: "return" }, timing: t(240, 300) },
      ],
      30,
      300,
      { yaw: -10, zoom: 1.2 },
    );
    expect(segs[0]!.start).toBe(0);
    expect(segs[segs.length - 1]!.end).toBe(300);
    for (let i = 1; i < segs.length; i++) {
      expect(segs[i]!.start).toBe(segs[i - 1]!.end);
      expect(segs[i]!.from).toEqual(segs[i - 1]!.to);
    }
    const push = segs[0]!;
    expect(push.to.zoom).toBeCloseTo(1.2 * 1.8);
    const orbit = segs.find((s) => s.move === "orbit")!;
    expect(orbit.to.yaw - orbit.from.yaw).toBe(40);
    expect(orbit.end - orbit.start).toBe(30);
    const dive = segs.find((s) => s.move === "dive")!;
    expect(dive.start).toBe(195);
    expect(dive.easing).toBe("in");
    // The loop: return ends on the opening pose.
    expect(segs[segs.length - 1]!.to).toEqual({ ...DEFAULT_POSE, yaw: -10, zoom: 1.2 });
  });

  it("samples eased progress and blends zoom evenly", () => {
    const segs = cameraSegments([{ camera: { move: "pull", easing: "linear" }, timing: t(0, 100) }], 30, 100);
    expect(poseAt(segs, 50).u).toBeCloseTo(0.5);
    const mid = blendPose({ ...DEFAULT_POSE, zoom: 1 }, { ...DEFAULT_POSE, zoom: 4 }, 0.5);
    expect(mid.zoom).toBeCloseTo(2);
  });
});

describe("schedule", () => {
  const s = scheduleOf(pixelMachineExample);

  it("the hook card and ribbon are already up on frame 0 and come back for the loop", () => {
    expect(s.scenes[0]!.card!.at).toBeLessThan(0);
    expect(s.scenes[0]!.ribbons[0]!.at).toBeLessThan(0);
    expect(s.loop).not.toBeNull();
    expect(s.loop!.at).toBe(s.total - 30);
    expect(s.loop!.card.title).toBe(s.scenes[0]!.card!.title);
    expect(s.camera[s.camera.length - 1]!.move).toBe("return");
  });

  it("chapters open with a ring wipe, the HUD flash, the ×2 sprite and a power-up", () => {
    const ch = s.scenes.find((x) => x.type === "chapter")!;
    expect(ch.wipe).toBe(ch.start);
    expect(ch.card!.number).toBe(1);
    expect(s.x2).toContain(ch.start);
    expect(hudAt(s.hud, ch.start).flash).toBe("×2 ZOOM!");
    expect(hudAt(s.hud, ch.start + 12).flash).toBeNull();
    expect(s.sfx.filter((x) => x.frame === ch.start).map((x) => x.kind)).toContain("powerup");
    expect(s.sfx.some((x) => x.kind === "whoosh" && x.frame === ch.start - 3)).toBe(true);
  });

  it("the first ribbon follows the card by half a second; labels type on 0.3 s apart", () => {
    const ch = s.scenes.find((x) => x.type === "chapter")!;
    expect(ch.ribbons[0]!.at).toBeGreaterThanOrEqual(ch.card!.at + 15);
    expect(ch.ribbons[0]!.until).toBe(ch.ribbons[1]!.at);
    expect(ch.labels[1]!.at - ch.labels[0]!.at).toBe(9);
  });

  it("the HUD steps through the dive and rolls back up with flashes", () => {
    const dive = s.scenes.find((x) => x.id === "dive")!;
    expect(hudAt(s.hud, dive.start - 1)).toMatchObject({ tag: "2048-BIT", counter: 617, gauge: 12 });
    const last = hudAt(s.hud, dive.end - 1);
    expect(last).toMatchObject({ tag: "TOY 12-BIT", counter: 4, gauge: 4 });
    expect(s.quiet.some(([a, b]) => a >= dive.start && b <= dive.end)).toBe(true);
    const rec = s.scenes.find((x) => x.type === "stat")!;
    expect(hudAt(s.hud, rec.end - 1)).toMatchObject({ tag: "2048-BIT", counter: 617 });
    expect(rec.stamp?.words).toEqual(["REAL", "KEY"]);
  });

  it("explode carries per part: only the gears slide out in chapter 1, all return in chapter 2", () => {
    const ch1 = s.scenes.find((x) => x.id === "primes")!;
    const ch2 = s.scenes.find((x) => x.id === "lock")!;
    expect(explodeStateAt(s, ch1.end - 1, "gears")).toMatchObject({ from: 0, to: 1 });
    expect(explodeStateAt(s, ch1.end - 1, "cap")).toMatchObject({ to: 0 });
    expect(explodeStateAt(s, ch2.end - 1, "gears")).toMatchObject({ from: 1, to: 0 });
  });

  it("every effect cue is inside the video and in order", () => {
    expect(s.sfx.every((x, i) => x.frame >= 0 && x.frame < s.total && (i === 0 || s.sfx[i - 1]!.frame <= x.frame))).toBe(true);
    const kinds = new Set(s.sfx.map((x) => x.kind));
    for (const k of ["card", "ribbon", "label", "powerup", "whoosh", "slide", "tick", "ding", "ratchet", "keyin", "slam", "zap"]) expect(kinds, k).toContain(k);
  });
});

describe("checks", () => {
  it("text must fit its box in the size it is drawn in", () => {
    const s = clone(pixelMachineExample);
    const ch = s.scenes.find((x) => x.type === "chapter")! as { question: string; lines: { text: string }[] };
    ch.question = "WHAT IS THE VERY LONG QUESTION HERE?";
    ch.lines[0]!.text = "A RIBBON THAT IS FAR TOO LONG FOR ANY SHORT VIDEO";
    const narrow = validateSpec(s).issues.map((i) => i.code);
    expect(narrow).toEqual(expect.arrayContaining(["pixel.title_too_wide", "pixel.ribbon_too_wide"]));
    // The same boxes the renderer draws: 9:16 cards are at most 1000 px.
    expect(cardBox(ch.question, LAYOUTS["9:16"]).width).toBeGreaterThan(LAYOUTS["9:16"].card.maxWidth);
    expect(ribbonBox(ch.lines[0]!.text, LAYOUTS["16:9"]).width).toBeLessThan(LAYOUTS["16:9"].ribbon.maxWidth);
    const wide = validateSpec(inSize(s as PixelMachineSpec, "16:9"), { size: "16:9" }).issues.map((i) => i.code);
    expect(wide).not.toContain("pixel.ribbon_too_wide");
  });

  it("structure: hook first, follow last, chapters numbered in order", () => {
    const s = clone(pixelMachineExample) as unknown as { scenes: { type: string; number?: number }[] };
    const hook = s.scenes.shift()!;
    s.scenes.push(hook);
    const c = validateSpec(s).issues.map((i) => i.code);
    expect(c).toEqual(expect.arrayContaining(["pixel.hook_first", "pixel.follow_last"]));
    const n = clone(pixelMachineExample) as unknown as { scenes: { type: string; number?: number }[] };
    n.scenes.find((x) => x.type === "chapter")!.number = 4;
    expect(validateSpec(n).issues.map((i) => i.code)).toContain("pixel.chapter_number");
  });

  it("HUD text fits the pill; beats naming missing lines warn", () => {
    const s = clone(pixelMachineExample);
    s.meta.hud.tag = "10240X SLOWERS";
    (s.scenes[2] as { labels: { at?: string }[] }).labels[0]!.at = "line5";
    const c = validateSpec(s).issues.map((i) => i.code);
    expect(c).toEqual(expect.arrayContaining(["pixel.hud_tag_too_wide", "pixel.beat_line"]));
  });

  it("names parts the object does not have", () => {
    const s = parsed(clone(pixelMachineExample));
    (s.scenes[2] as { labels: { part: string }[] }).labels[0]!.part = "gear-x";
    (s.scenes[3] as { motions: { part: string }[] }).motions[2]!.part = "body";
    expect(checkObjectRefs(s, PADLOCK).map((i) => i.code)).toEqual(["pixel.unknown_part", "pixel.not_a_screen"]);
  });

  it("warns when the length is not a whole number of bars", () => {
    const s = clone(pixelMachineExample);
    s.scenes[s.scenes.length - 1]!.holdSeconds = 1;
    expect(validateSpec(s).issues.map((i) => i.code)).toContain("pixel.loop_bars");
  });
});

describe("type", () => {
  it("measures the faces the renderer draws", () => {
    expect(measure5("A")).toBe(5);
    expect(measure5("AB")).toBe(11);
    expect(measure5("65^17")).toBe(measure5("65") + 1 + 7);
    expect(slabWidth("RSA", 14)).toBeGreaterThan(slabWidth("RS", 14));
    expect(slabWidth("", 14)).toBe(0);
  });
});

describe("counter, plaques, glints, fades and ribbon beats", () => {
  const withScene = (patch: Record<string, unknown>, index = 2) => {
    const s = clone(pixelMachineExample) as unknown as { scenes: Record<string, unknown>[] };
    Object.assign(s.scenes[index]!, patch);
    return s as unknown as PixelMachineSpec;
  };

  it("a counter part is a bank of wheels running left from its origin; hidden until shown", () => {
    const c = PADLOCK.parts.find((p) => p.kind === "counter")!;
    expect(c).toMatchObject({ id: "factor-counter", hidden: true, wheels: 40 });
    const o: PartsObject = { kit: "pixel-machine", name: "Odometer", parts: [{ id: "odo", kind: "counter", wheels: 10, rest: 6, radius: 0.5, width: 0.4 }] };
    const b = restPose(o).bounds;
    expect(b.max[0]).toBeCloseTo(0.1, 5); // a quarter wheel of end cap right of the origin
    expect(b.min[0]).toBeCloseTo(-6 * 0.4 - 0.1, 5);
    o.parts[0] = { id: "odo", kind: "counter", wheels: 4, rest: 6, radius: 0.5, width: 0.4 };
    expect(codes(validatePartsObject(o).issues)).toContain("parts.counter_rest");
  });

  it("digits grow the counter step by step; only a counter takes them", () => {
    const spec = parsed(withScene({ motions: [{ type: "digits", part: "factor-counter", values: [2, 3, 5], at: "start", every: 0.5 }], show: ["factor-counter"] }));
    const sc = scheduleOf(spec).scenes[2]!;
    const m = sc.motions[0] as Extract<(typeof sc.motions)[number], { type: "digits" }>;
    expect(digitsAt(m, m.start, 30)).toMatchObject({ now: 2, prev: 2 });
    expect(digitsAt(m, m.start + 15, 30)).toMatchObject({ now: 3, prev: 2, grow: 0 });
    expect(digitsAt(m, m.start + 15 + 14, 30).grow).toBeCloseTo(1, 5);
    expect(digitsAt(m, m.start + 300, 30)).toMatchObject({ now: 5, prev: 3 });
    const bad = parsed(withScene({ motions: [{ type: "digits", part: "dial", values: [3] }] }));
    expect(codes(checkObjectRefs(bad, PADLOCK))).toContain("pixel.not_a_counter");
  });

  it("a spin with travel turns exactly that far: marked teeth of 61 and 53 meet again after 3233 teeth", () => {
    const spec = parsed(
      withScene({
        motions: [
          { type: "spin", part: "gear-p", travel: 3233, unit: "teeth", at: "start+1", until: "start+3" },
          { type: "spin", part: "gear-q", travel: -3233, unit: "teeth", at: "start+1", until: "start+3" },
        ],
      }),
    );
    const [p, q] = scheduleOf(spec).scenes[2]!.motions as Extract<ReturnType<typeof scheduleOf>["scenes"][number]["motions"][number], { type: "spin" }>[];
    expect(spinTurns(p!, p!.end, 30, 61)).toBeCloseTo(53, 6);
    expect(spinTurns(q!, q!.end, 30, 53)).toBeCloseTo(-61, 6);
    expect(spinTurns(p!, p!.start, 30, 61)).toBe(0);
    const half = spinTurns(p!, (p!.start + p!.end) / 2, 30, 61);
    expect(half).toBeGreaterThan(20);
    expect(half).toBeLessThan(33);
    const none = withScene({ motions: [{ type: "spin", part: "gear-p" }] });
    expect(codes(validateSpec(none).issues)).toContain("pixel.spin_rate");
  });

  it("plaques step with the HUD and carry their sub line; glints and fades are scheduled", () => {
    const spec = parsed(
      withScene({
        plaques: [{ part: "factor-counter", head: "FACTOR", at: "start+0.5", every: 0.5, steps: [{ value: "2^6 TRIES", sub: "BRUTE FORCE" }, { value: "2^8 TRIES" }, { value: "2^1024 TRIES", sub: "≈10^308, BRUTE FORCE" }] }],
        motions: [
          { type: "glint", part: "gear-mesh", at: "start+1" },
          { type: "glint", part: "shackle", at: "start", every: 2, sound: "blip" },
          { type: "fade", part: "lock", to: 0.1, at: "start", seconds: 0.5, back: "end-0.5" },
        ],
      }),
    );
    const sc = scheduleOf(spec).scenes[2]!;
    const pq = sc.plaques[0]!;
    expect(pq.steps.map((x) => x.frame - pq.at)).toEqual([0, 15, 30]);
    expect(pq.steps.map((x) => x.sub)).toEqual(["BRUTE FORCE", "BRUTE FORCE", "≈10^308, BRUTE FORCE"]);
    const [once, every, fade] = sc.motions;
    expect(once!.end - once!.start).toBe(Math.round(0.45 * 30));
    expect(every!.end).toBe(sc.end);
    expect(fade).toMatchObject({ type: "fade", backAt: sc.end - 15 });
    expect(checkObjectRefs(spec, PADLOCK)).toEqual([]);
    const wide = withScene({ plaques: [{ part: "gears", head: "FACTOR", steps: [{ value: "2^1024 TRIES", sub: "A SUB LINE THAT IS FAR TOO LONG" }] }] });
    expect(validateSpec(inSize(wide, "1:1"), { size: "1:1" }).issues.map((i) => i.code)).not.toContain("pixel.plaque_too_wide");
    // The schema's lengths keep every plaque inside the narrowest size's box.
    for (const L of Object.values(LAYOUTS)) expect(plaqueBox("W".repeat(14), [{ value: "W".repeat(14), sub: "W".repeat(24) }], L).width).toBeLessThanOrEqual(L.plaqueMaxWidth);
  });

  it("ribbonAt holds the answers until the action lands; lineN beats move with them", () => {
    const base = parsed(pixelMachineExample);
    const t = buildTimeline(base);
    const one = parsed(withScene({ ribbonAt: "start+3", holdSeconds: 3 }));
    const t1 = sceneTimings(one, buildTimeline(one))[2]!;
    expect(t1.lines[0]!.startFrame - t1.startFrame).toBe(90);
    const gap = t.scenes[2]!.lines[1]!.startFrame - t.scenes[2]!.lines[0]!.startFrame;
    expect(t1.lines[1]!.startFrame - t1.lines[0]!.startFrame).toBe(gap);
    const sched = scheduleOf(one).scenes[2]!;
    expect(sched.ribbons[0]!.at).toBe(t1.lines[0]!.startFrame);
    expect(beatFrame("line2", t1, 30)).toBe(t1.lines[1]!.startFrame);
    const each = parsed(withScene({ ribbonAt: ["start+3", "start+4.3"], holdSeconds: 3 }));
    const t2 = sceneTimings(each, buildTimeline(each))[2]!;
    expect(t2.lines.map((l) => l.startFrame - t2.startFrame)).toEqual([90, 129]);
    const late = withScene({ ribbonAt: ["start+1", "end-0.3"] });
    expect(validateSpec(late).issues.map((i) => i.code)).toContain("pixel.ribbon_short");
  });
});
