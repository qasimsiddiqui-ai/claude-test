import { describe, expect, it } from "vitest";
import { buildTimeline, lineWords, type TimelineOptions, type VideoSpec } from "@studio/video-spec";
import { getStyle, styleJsonSchema, validateSpec } from "../index";
import { checkPaper, hasFigure } from "./checks";
import { poseAt, type CameraTrack } from "./camera";
import { formatValue, niceTicks, resolveRows, xValue } from "./data";
import { paperExample } from "./example";
import { findCountry, findState } from "./geo";
import { fit, fitRules, LAYOUTS, textWidth, wrapText } from "./layout";
import { analyzeLineArt, describeLineArt, restyleSvg } from "./lineart";
import { between, buildSchedule, sceneBeats, spread } from "./schedule";
import type { PaperScene, PaperSpec } from "./schema";
import { ambientFromRecipe, PAPER_SOUND_RECIPE } from "./sound";

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const codes = (spec: unknown, opts: TimelineOptions = {}) => validateSpec(spec, opts).issues.map((i) => i.code);
const errors = (spec: unknown) => validateSpec(spec).issues.filter((i) => i.severity === "error");
const sceneOf = <T extends PaperScene["type"]>(spec: PaperSpec, type: T) => spec.scenes.find((s) => s.type === type) as Extract<PaperScene, { type: T }>;

describe("the Paper style", () => {
  const style = getStyle("paper")!;

  it("is a draft with three sizes, word anchors and Kokoro am_michael", () => {
    expect(style.status).toBe("draft");
    expect(style.legacy).toBe(false);
    expect(style.wordAnchors).toBe(true);
    expect(style.sizes.map((s) => s.size)).toEqual(["9:16", "16:9", "1:1"]);
    expect(style.sizes.find((s) => s.size === "16:9")!.lengthSeconds.max).toBeGreaterThan(style.sizes[0]!.lengthSeconds.max);
    expect(style.sound.narration).toEqual({ voice: { provider: "kokoro", voiceId: "am_michael" }, speed: 1.1 });
    expect(style.effectCues).toEqual(["whoosh", "tick", "thump", "shimmer"]);
    expect(style.cameraMoves.map((m) => m.id)).toEqual(["drift", "push", "pull", "pan", "rack", "orbit", "hold"]);
  });

  it("has every block, each with its fields and anchor fields", () => {
    expect(style.blocks.map((b) => b.type)).toEqual(["title", "headline", "quote", "stat", "line", "bars", "share", "timeline", "world", "usmap", "objects", "illustration", "photo", "ending"]);
    for (const b of style.blocks) {
      expect(b.fields.map((f) => f.name)).toEqual(expect.arrayContaining(["start", "paper", "camera", "swoosh"]));
      expect(style.guide).toContain(`### ${b.type}`);
    }
    expect(JSON.stringify(styleJsonSchema("paper"))).toContain('"offsetSeconds"');
  });

  it("lists the asset kinds it draws with restyle notes", () => {
    expect(style.assets!.map((a) => a.kind)).toEqual(["data", "svg", "image"]);
    for (const a of style.assets!) expect(a.restyle).toBeTruthy();
    const data = style.assets![0]!;
    expect(data.check(data.example!.value).ok).toBe(true);
    const notes = style.restyleNotes!("data", new TextEncoder().encode(JSON.stringify(data.example!.value)), "price")!;
    expect(notes.notes.join(" ")).toContain('"label": "period"');
  });

  it("the example validates in every size with no warnings, within the length range", () => {
    for (const size of ["9:16", "16:9", "1:1"] as const) {
      const r = validateSpec(paperExample(size), { size });
      expect(r.issues, size).toEqual([]);
      const t = buildTimeline(r.spec!);
      expect(t.fps).toBe(24);
      expect(t.totalFrames / t.fps).toBeGreaterThan(45);
      expect(t.totalFrames / t.fps).toBeLessThan(95);
    }
  });
});

describe("checks", () => {
  const base = () => clone(paperExample("9:16")) as PaperSpec;

  it("every number on screen needs a source line", () => {
    const s = base();
    delete (sceneOf(s, "usmap") as { source?: string }).source;
    expect(codes(s)).toContain("paper.number_unsourced");
    const t = base();
    sceneOf(t, "title").title = "Gold fell *7%*";
    expect(codes(t)).toContain("paper.number_unsourced");
    // Years and dates are not figures.
    expect(hasFigure("Rewind to 2022")).toBe(false);
    expect(hasFigure("Nov 30, 2026")).toBe(false);
    expect(hasFigure("~$300 bn frozen")).toBe(true);
  });

  it("charts need a source or the ILLUSTRATIVE tag", () => {
    const s = base();
    delete (sceneOf(s, "bars") as { source?: string }).source;
    expect(codes(s)).toContain("paper.chart_unsourced");
    (sceneOf(s, "bars") as { illustrative?: boolean }).illustrative = true;
    expect(codes(s)).not.toContain("paper.chart_unsourced");
  });

  it("highlights: at most 8 words, the exact words of the text", () => {
    const s = base();
    const h = sceneOf(s, "headline");
    h.highlight = "Gold's bullish outlook remains bright, but rebound likely to";
    expect(codes(s)).toContain("paper.highlight_long");
    h.highlight = "rebound is likely";
    expect(codes(s)).toContain("paper.highlight_missing");
  });

  it("article cards are neutral: outlet and date, no masthead", () => {
    const s = base();
    sceneOf(s, "headline").outlet = "Reuters logo";
    sceneOf(s, "headline").date = "recently";
    expect(codes(s)).toEqual(expect.arrayContaining(["paper.card_neutral", "paper.card_date"]));
    const noDate = base() as unknown as { scenes: Record<string, unknown>[] };
    delete noDate.scenes.find((x) => x.type === "headline")!.date;
    expect(errors(noDate).map((i) => i.code)).toContain("schema.invalid_type");
  });

  it("text must fit its box in the video's size", () => {
    const s = base();
    sceneOf(s, "title").kind = "term";
    sceneOf(s, "title").title = "Gold crashed in October and China kept buying it, month after month";
    expect(codes(s)).toContain("paper.text_fit");
    // A label that fits the wide frame's column can be too long for the square one.
    const label = "People's Bank of China and friends";
    const wide = clone(paperExample("16:9")) as PaperSpec;
    sceneOf(wide, "objects").stacks[0]!.label = label;
    const square = clone(paperExample("1:1")) as PaperSpec;
    sceneOf(square, "objects").stacks[0]!.label = label;
    expect(fit(label, fitRules(LAYOUTS["16:9"]).objects.label).size).toBeGreaterThan(fit(label, fitRules(LAYOUTS["1:1"]).objects.label).size);
  });

  it("places must be on the maps", () => {
    const s = base();
    sceneOf(s, "world").countries![0]!.country = "Atlantis";
    sceneOf(s, "usmap").states![0]!.state = "Ontario";
    const msgs = validateSpec(s).issues.filter((i) => i.code === "paper.place_unknown");
    expect(msgs).toHaveLength(2);
    expect(findCountry("Czech Republic")?.name).toBe("Czechia");
    expect(findCountry("USA")?.id).toBe("840");
    expect(findCountry("156")?.name).toBe("China");
    expect(findState("ND")?.name).toBe("North Dakota");
    expect(findState("north dakota")?.id).toBe("38");
  });

  it("the ending closes the video, and camera moves need their targets", () => {
    const s = base();
    s.scenes.push(s.scenes.shift()!);
    expect(codes(s)).toContain("paper.ending_last");
    const r = base();
    sceneOf(r, "usmap").camera = { move: "rack" };
    sceneOf(r, "line").camera = { move: "pan" };
    expect(codes(r).filter((c) => c === "paper.camera")).toHaveLength(2);
  });

  it("objects: one per unit, at most 400 in a stack", () => {
    const s = base();
    sceneOf(s, "objects").per = 0.05;
    expect(codes(s)).toContain("paper.objects_many");
  });

  it("warns when nothing new lands for too long, and when anchors fall outside their scene", () => {
    const s = base();
    const line = sceneOf(s, "line");
    delete line.marks;
    delete line.change;
    delete line.drawUntil;
    line.lines.push({ id: "extra1", text: "And it went on like this for a long while, with the price drifting sideways, month after month after month." });
    expect(codes(s)).toContain("paper.static");
    const t = base();
    sceneOf(t, "stat").countAt = { line: "s13l1" };
    expect(codes(t)).toContain("paper.beat_outside");
  });

  it("counts a data asset's row anchors as beats, though the table is not loaded at check time", () => {
    const s = clone(paperExample("9:16"));
    const bars = sceneOf(s, "bars");
    // A long scene whose only beats are the rows of a table chart, anchored on its words.
    bars.lines = [
      { id: "b1", text: "So central banks bought over a thousand tonnes a year, from twenty twenty-two to twenty twenty-four." },
      { id: "b2", text: "That is more than double their old pace, the World Gold Council says." },
    ];
    delete bars.reference;
    bars.data = {
      table: "asset:tbl",
      label: "year",
      columns: ["t"],
      rowStyle: [
        { label: "2022", at: { line: "b1", word: "thousand" } },
        { label: "2023", at: { line: "b1", word: "twenty-two" } },
        { label: "2024", at: { line: "b1", word: "twenty-four" } },
        { label: "2025", at: { line: "b2", word: "double" } },
        { label: "2026", at: { line: "b2", word: "Council" } },
      ],
    };
    const staticOn = (spec: PaperSpec) => validateSpec(spec).issues.filter((i) => i.code === "paper.static" && i.sceneId === bars.id);
    expect(staticOn(s)).toEqual([]);
    delete bars.data.rowStyle;
    expect(staticOn(s)).toHaveLength(1);
  });

  it("checks inline chart data", () => {
    const s = base();
    const bars = sceneOf(s, "bars");
    bars.data.rows![1]!.label = "2022";
    bars.series = [{ name: "A" }, { name: "B" }];
    expect(codes(s)).toEqual(expect.arrayContaining(["paper.data", "paper.series"]));
    const both = base() as unknown as { scenes: { type: string; data?: Record<string, unknown> }[] };
    both.scenes.find((x) => x.type === "bars")!.data!.table = "asset:t";
    expect(errors(both).map((i) => i.code)).toContain("schema.custom");
  });
});

describe("schedule", () => {
  const spec = () => validateSpec(paperExample("9:16")).spec as PaperSpec;

  it("resolves anchors to word frames at reading pace, and to measured word times with clips", () => {
    const s = spec();
    const est = buildSchedule(s, buildTimeline(s));
    const stat = est.scenes[0]!;
    const words = lineWords("In October, gold fell seven percent.");
    expect(words[2]).toBe("gold");
    // Estimated: "gold" is the 3rd of 6 words, so it lands into the line.
    expect(stat.beats.count!).toBeGreaterThan(stat.start + 10);

    // Measured: the clip says "gold" at 0.28 s.
    const ms = [0, 150, 280, 330, 500, 800];
    const opts: TimelineOptions = { lineDurationsMs: { s1l1: 3000 }, lineWords: { s1l1: words.map((w, i) => ({ word: w, startMs: ms[i]!, endMs: (ms[i + 1] ?? 1300) - 20 })) } };
    const t = buildTimeline(s, opts);
    const measured = buildSchedule(s, t);
    expect(measured.scenes[0]!.beats.count).toBe(Math.round(0.28 * 24));
  });

  it("keeps unanchored elements in order between anchored ones", () => {
    expect(between([null, null], 0, 100, [0, 50])).toEqual([0, 50]);
    expect(between([60, null, null], 0, 90, [0, 30, 60])).toEqual([60, 70, 80]);
    expect(between([null, 40, null], 0, 100, [0, 0, 0])).toEqual([0, 40, 70]);
    const s = spec();
    const bars = buildSchedule(s, buildTimeline(s)).scenes.find((x) => x.type === "bars")!;
    for (let i = 1; i < bars.rows.length; i++) expect(bars.rows[i]).toBeGreaterThanOrEqual(bars.rows[i - 1]!);
  });

  it("spreads unanchored elements over the scene's words, the first on the cut", () => {
    const words = [10, 20, 30, 40, 50, 60].map((f) => ({ startFrame: f }));
    expect(spread(words, 3, 5, 70, 4)).toEqual([5, 30, 50]);
    expect(spread([], 3, 0, 30, 2)).toEqual([0, 10, 20]);
    const s = spec();
    const sched = buildSchedule(s, buildTimeline(s));
    for (const sc of sched.scenes) expect(sceneBeats(sc)[0]).toBe(sc.start);
  });

  it("knows a table chart's rows only when given the table", () => {
    const s = spec();
    const t = buildTimeline(s);
    const table = { columns: [{ name: "year", type: "string" as const }, { name: "t", type: "number" as const }], rows: [["2022", 1], ["2023", 2], ["2024", 3]] as [string, number][] };
    const bars = sceneOf(s, "bars");
    bars.data = { table: "asset:tbl", rowStyle: [{ label: "2023", at: { line: "s6l1", word: "double" } }] };
    const without = buildSchedule(s, t).scenes.find((x) => x.type === "bars")!;
    const withT = buildSchedule(s, t, { tables: { tbl: table } }).scenes.find((x) => x.type === "bars")!;
    expect(without.rows).toEqual([]);
    expect(withT.rows).toHaveLength(3);
    expect(withT.rows[1]).toBeGreaterThan(withT.rows[0]!);
    expect(withT.rows[2]).toBeGreaterThanOrEqual(withT.rows[1]!);
  });

  it("gives the sound its cues, a swell at act changes and the closing fade", () => {
    const s = spec();
    const t = buildTimeline(s);
    const sched = buildSchedule(s, t);
    const kinds = new Set(sched.sfx.map((c) => c.kind));
    expect([...kinds].sort()).toEqual(["shimmer", "thump", "tick", "whoosh"]);
    expect(sched.swells).toEqual([sched.scenes.find((x) => x.type === "title")!.start]);
    expect(sched.fadeOut).toBe(t.totalFrames - 24);
    for (let i = 1; i < sched.sfx.length; i++) expect(sched.sfx[i]!.frame).toBeGreaterThanOrEqual(sched.sfx[i - 1]!.frame);
  });

  it("lands every count, bar and stack on its final value before the cut", () => {
    const s = spec();
    // Anchor everything on the scene's last word: the animations still finish 0.4 s before the cut.
    const stat = sceneOf(s, "stat");
    stat.ring = { share: 8, at: { line: "s1l1", word: "percent" } };
    const objects = sceneOf(s, "objects");
    objects.stacks[0]!.at = { line: "s2l1", word: "years" };
    const t = buildTimeline(s);
    const sched = buildSchedule(s, t);
    const st = sched.scenes[0]!;
    expect(st.beats.countEnd).toBeLessThanOrEqual(st.end - 12);
    expect(st.beats.ring! + 1.2 * 24).toBeLessThanOrEqual(st.end - 9);
    const ob = sched.scenes[1]!;
    expect(ob.beats["stackEnd:0"]).toBeLessThanOrEqual(ob.end - 9);
    for (const sc of sched.scenes.filter((x) => x.type === "bars" || x.type === "share")) for (const r of sc.rows) expect(r + 0.75 * 24).toBeLessThanOrEqual(sc.end - 9);
  });

  it("a timeline lands its events in order, each before the cut", () => {
    const s = spec();
    const tl: PaperScene = {
      id: "tl",
      type: "timeline",
      title: "How we got here",
      events: [
        { date: "Feb 2022", label: "Russia invades Ukraine" },
        { date: "2022-24", label: "Central banks buy", at: { line: "tll1", word: "buying" } },
        { date: "Jan 2026", label: "Gold peaks", sub: "$5,595 AN OUNCE" },
      ],
      source: "Reuters",
      lines: [{ id: "tll1", text: "First the invasion, then the buying, then the peak in January." }],
    };
    s.scenes.splice(3, 0, tl);
    const r = validateSpec(s);
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
    const sched = buildSchedule(r.spec as PaperSpec, buildTimeline(r.spec!));
    const sc = sched.scenes[3]!;
    const ev = [0, 1, 2].map((i) => sc.beats[`event:${i}`]!);
    expect(ev[0]).toBeGreaterThanOrEqual(sc.start);
    expect(ev[1]).toBeGreaterThan(ev[0]!);
    expect(ev[2]).toBeGreaterThan(ev[1]!);
    expect(ev[2]! + 0.6 * 24).toBeLessThanOrEqual(sc.end - 9);
    // A figure in a sub needs the source; in 16:9 a label too long for its column is a fit error.
    const bad = { ...clone(s), meta: { ...clone(s).meta, width: 1920, height: 1080 } };
    const bt = bad.scenes[3] as Extract<PaperScene, { type: "timeline" }>;
    delete bt.source;
    bt.events[0]!.label = "Russia invades Ukraine; the West freezes its reserves abroad";
    expect(codes(bad)).toEqual(expect.arrayContaining(["paper.number_unsourced", "paper.text_fit"]));
  });

  it("racks the camera to each stop as its word is spoken", () => {
    const s = spec();
    const sched = buildSchedule(s, buildTimeline(s));
    const us = sched.scenes.find((x) => x.type === "usmap")!;
    expect(us.camera.move).toBe("rack");
    const [a, b] = us.camera.stops;
    expect(poseAt(us.camera, a!.frame, 24).place?.place).toBe("Kentucky");
    expect(poseAt(us.camera, a!.frame, 24).blend).toBe(1);
    expect(poseAt(us.camera, b!.frame, 24).from?.place).toBe("Kentucky");
    const push: CameraTrack = { move: "push", amount: 0.1, degrees: 0, start: 0, end: 100, to: null, stops: [] };
    expect(poseAt(push, 0, 24).zoom).toBe(1);
    expect(poseAt(push, 100, 24).zoom).toBeCloseTo(1.1);
    expect(poseAt({ ...push, move: "hold" }, 50, 24).zoom).toBe(1);
  });
});

describe("layout and text fit", () => {
  it("measures with the bundled fonts' widths", () => {
    const g = { face: "grotesk" as const, weight: 700 };
    expect(textWidth("WWWW", g, 100)).toBeGreaterThan(textWidth("iiii", g, 100));
    expect(textWidth("*gold*", g, 100)).toBe(textWidth("gold", g, 100));
    expect(wrapText("one two three four", g, 100, textWidth("three four", g, 100) + 1)).toEqual(["one two", "three four"]);
    expect(wrapText("a b c", g, 100, 1)).toEqual(["a b", "c"]);
  });

  it("each size has its own boxes: 16:9 side by side, the others stacked, captions clear of the stage", () => {
    expect(LAYOUTS["16:9"].split).toBe(true);
    expect(LAYOUTS["9:16"].split).toBe(false);
    for (const L of Object.values(LAYOUTS)) {
      expect(L.stage.y + L.stage.h).toBeLessThan(L.captions.y - L.captions.size);
      expect(L.stage.x + L.stage.w).toBeLessThanOrEqual(L.width);
    }
    expect(LAYOUTS["9:16"].captions.y).toBeLessThan(1560);
  });

  it("fit picks the largest size that wraps into the allowed lines", () => {
    const rule = fitRules(LAYOUTS["9:16"]).title.title;
    const short = fit("Gold crashed.", rule);
    const long = fit("Gold crashed. China kept buying anyway, again and again.", rule);
    expect(short.ok && long.ok).toBe(true);
    expect(short.size).toBe(rule.max);
    expect(long.size).toBeLessThan(short.size);
    expect(long.lines.length).toBeLessThanOrEqual(rule.lines);
    expect(fit("x".repeat(400), rule).ok).toBe(false);
  });
});

describe("chart data", () => {
  const table = {
    columns: [
      { name: "period", type: "string" as const },
      { name: "usd", type: "number" as const },
      { name: "eur", type: "number" as const },
    ],
    rows: [
      ["2022", 1800, 1700],
      ["2023", 1941, 1800],
      ["2024", null, 2200],
    ] as (string | number | null)[][],
  };

  it("reads a data asset: the label column, number columns, a range and row styles", () => {
    const r = resolveRows({ table: "asset:t", rowStyle: [{ label: "2023", tone: "accent", estimate: true }] }, table);
    expect(r.issues).toEqual([]);
    expect(r.series).toEqual(["usd", "eur"]);
    expect(r.rows.map((x) => x.values)).toEqual([[1800, 1700], [1941, 1800], [null, 2200]]);
    expect(r.rows[1]).toMatchObject({ tone: "accent", estimate: true });
    expect(resolveRows({ table: "asset:t", columns: ["eur"], from: "2023" }, table).rows.map((x) => [x.label, x.values])).toEqual([["2023", [1800]], ["2024", [2200]]]);
    expect(resolveRows({ table: "asset:t", columns: ["gbp"] }, table).issues[0]).toContain('no column "gbp"');
    expect(resolveRows({ table: "asset:t", columns: ["period"] }, table).issues[0]).toContain("not numbers");
  });

  it("reads inline rows the same way", () => {
    const r = resolveRows({ rows: [{ label: "a", value: 1 }, { label: "b", values: [2, 3] }] }, null);
    expect(r.rows.map((x) => x.values)).toEqual([[1, null], [2, 3]]);
  });

  it("places labels on the x axis and writes values", () => {
    expect(xValue("2022")).toBe(2022);
    expect(xValue("2026-01")).toBe(2026);
    expect(xValue("2026 Q3")).toBeCloseTo(2026.625);
    expect(xValue("China")).toBeNull();
    expect(formatValue(-34.5, { suffix: "%" }, 1)).toBe("−34.5%");
    expect(formatValue(1082, { signed: true })).toBe("+1,082");
    expect(formatValue(5595, { prefix: "$" })).toBe("$5,595");
    expect(niceTicks(0, 5600, 4)).toEqual([0, 2000, 4000]);
  });
});

describe("SVG as Paper line art", () => {
  const lines = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0L100 100" stroke="#000000" stroke-width="0.5" fill="none"/><circle cx="50" cy="50" r="10" stroke="#FF0000" fill="none"/></svg>';
  const plates = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="0" y="0" width="100" height="50" fill="#ffffff" stroke="#111111"/><text x="1" y="9">Hi</text></svg>';

  it("lines become white on dark paper, red the accent, every stroke one weight", () => {
    const r = restyleSvg(lines, { mode: "dark", accent: "gold", renderWidth: 0 });
    expect(r.analysis.filled).toBe(false);
    expect(r.svg).toContain('stroke="#FFFFFF"');
    expect(r.svg).toContain('stroke="#F2C744"');
    expect(r.svg).toContain("stroke-width:3px");
    expect(r.svg).toContain("non-scaling-stroke");
    const light = restyleSvg(lines, { mode: "light", accent: "coral", renderWidth: 0 });
    expect(light.svg).toContain('stroke="#4A4A4A"');
    expect(light.svg).toContain('stroke="#E0464E"');
  });

  it("light fills become white plates with grey lines; text is flagged", () => {
    expect(analyzeLineArt(plates)).toMatchObject({ filled: true, texts: 1 });
    const r = restyleSvg(plates, { mode: "dark", accent: "coral", renderWidth: 0 });
    expect(r.svg).toContain('fill="#F4F4F4"');
    expect(r.svg).toContain('stroke="#5C5C5C"');
    const d = describeLineArt(plates);
    expect(d.notes.join(" ")).toContain("white shapes with grey lines");
    expect(d.warnings.join(" ")).toContain("text element");
    expect(describeLineArt(lines).notes.join(" ")).toContain("accent");
  });

  it("upload notes come from the style (restyleNotes)", () => {
    const notes = getStyle("paper")!.restyleNotes!("svg", new TextEncoder().encode(lines), "x")!;
    expect(notes.notes.length).toBe(3);
    expect(notes.issues).toEqual([]);
  });
});

describe("sound recipe", () => {
  it("the style's recipe gives the hand-made videos' bed", () => {
    const r = ambientFromRecipe(PAPER_SOUND_RECIPE);
    expect(r.bpm).toBe(92);
    expect(r.progression).toEqual([
      { root: 50, minor: true },
      { root: 46, minor: false },
      { root: 53, minor: false },
      { root: 48, minor: false },
    ]);
    expect(r.barsPerChord).toBe(2);
    expect(r.gains).toEqual({ sub: 0.5, pulse: 0.42, pad: 0.22, kick: 0.35, air: 0.012 });
    expect(r.loudness.lufs).toBe(-16);
    expect(r.musicDb).toBe(-18);
    expect(r.duckDb).toBe(-12);
  });
});

describe("newSpec", () => {
  it("is valid apart from length", () => {
    const r = validateSpec(getStyle("paper")!.newSpec("A video"));
    expect(r.issues.filter((i) => i.severity === "error" && !i.code.startsWith("length."))).toEqual([]);
    expect((r.spec as VideoSpec).meta.fps).toBe(24);
  });
});

void checkPaper;
