// Word timings, word anchors and captions: the narration layer every style shares.

import { describe, expect, it } from "vitest";
import {
  alignWordTimings,
  anchorFrame,
  buildTimeline,
  captionAt,
  captionPages,
  checkAnchors,
  checkSubtitles,
  clipTimelineOptions,
  EnvelopeSchema,
  estimateWordTimings,
  findWord,
  lineWords,
  resolveAnchor,
  timeDisplayWords,
  wordFrame,
  type VideoSpec,
  type WordTiming,
} from "./index";

type L = string | { text: string; display?: string; id?: string };
const spec = (scenes: { lines: L[]; start?: unknown; extra?: Record<string, unknown> }[]): VideoSpec =>
  EnvelopeSchema.parse({
    specVersion: 1,
    format: { id: "test", version: 1 },
    meta: { title: "T" },
    scenes: scenes.map((s, i) => ({
      id: `s${i}`,
      type: "x",
      ...(s.start ? { start: s.start } : {}),
      ...s.extra,
      lines: s.lines.map((l, j) => (typeof l === "string" ? { id: `s${i}l${j}`, text: l } : { id: l.id ?? `s${i}l${j}`, ...l })),
    })),
  });

describe("spoken words", () => {
  it("splits on spaces, trims punctuation, drops markup and lone dashes", () => {
    expect(lineWords("In *twenty twenty-one*, a magazine — The Land Report — said: “wasn't it?”")).toEqual([
      "In",
      "twenty",
      "twenty-one",
      "a",
      "magazine",
      "The",
      "Land",
      "Report",
      "said",
      "wasn't",
      "it",
    ]);
    expect(lineWords("It cost $1.76 trillion, 40% more.")).toEqual(["It", "cost", "$1.76", "trillion", "40%", "more"]);
  });

  it("estimates plausible, ordered timings that fill the clip, with pauses at punctuation", () => {
    const w = estimateWordTimings("Gold fell, then it rose again.", 3000);
    expect(w.map((x) => x.word)).toEqual(["Gold", "fell", "then", "it", "rose", "again"]);
    expect(w[0]!.startMs).toBe(0);
    expect(w.at(-1)!.endMs).toBe(3000);
    for (let i = 1; i < w.length; i++) expect(w[i]!.startMs).toBeGreaterThanOrEqual(w[i - 1]!.endMs);
    // the comma after "fell" leaves a gap
    expect(w[2]!.startMs - w[1]!.endMs).toBeGreaterThan(0);
    // longer words take longer
    expect(w[5]!.endMs - w[5]!.startMs).toBeGreaterThan(w[3]!.endMs - w[3]!.startMs);
  });

  it("aligns a model's words to the line's words, filling dropped and merged words", () => {
    const text = "In twenty twenty-one, Bill Gates bought farmland.";
    const model: WordTiming[] = [
      { word: "In", startMs: 20, endMs: 120 },
      { word: "twenty", startMs: 140, endMs: 400 },
      // "twenty-one" missing
      { word: "Bill", startMs: 900, endMs: 1100 },
      { word: "Gates", startMs: 1120, endMs: 1500 },
      { word: "bought", startMs: 1550, endMs: 1800 },
      { word: "farm", startMs: 1820, endMs: 2000 },
      { word: "land", startMs: 2000, endMs: 2300 },
    ];
    const a = alignWordTimings(text, model, 2400);
    expect(a.map((x) => x.word)).toEqual(["In", "twenty", "twenty-one", "Bill", "Gates", "bought", "farmland"]);
    expect(a[2]).toEqual({ word: "twenty-one", startMs: 400, endMs: 900 });
    // "farm" + "land" share their time with "farmland"
    expect(a[6]).toEqual({ word: "farmland", startMs: 1820, endMs: 2300 });
    // same count: taken in order
    expect(alignWordTimings("a b", [{ word: "A", startMs: 0, endMs: 10 }, { word: "Bee", startMs: 20, endMs: 30 }], 40)[1]).toEqual({ word: "b", startMs: 20, endMs: 30 });
    // nothing usable: estimated
    expect(alignWordTimings("one two", [], 1000)).toEqual(estimateWordTimings("one two", 1000));
  });
});

describe("timeline words", () => {
  const s = spec([{ lines: ["Gold fell seven percent in October.", "Then China bought more gold."] }, { lines: ["Why buy while it falls?"] }]);

  it("estimates word frames at reading pace without clips", () => {
    const t = buildTimeline(s);
    const l = t.scenes[0]!.lines[0]!;
    expect(l.wordsFromAudio).toBe(false);
    expect(l.words.map((w) => w.word)).toEqual(lineWords(l.text));
    expect(l.words[0]!.startFrame).toBe(l.startFrame);
    expect(l.words.at(-1)!.endFrame).toBe(l.endFrame);
  });

  it("uses the clip's word timings when there are some", () => {
    const words: WordTiming[] = [
      { word: "Gold", startMs: 0, endMs: 300 },
      { word: "fell", startMs: 300, endMs: 600 },
      { word: "seven", startMs: 1000, endMs: 1300 },
      { word: "percent", startMs: 1300, endMs: 1700 },
      { word: "in", startMs: 1700, endMs: 1800 },
      { word: "October", startMs: 1800, endMs: 2400 },
    ];
    const opts = clipTimelineOptions({ s0l0: { durationMs: 2500, words }, s0l1: { durationMs: 1500 } });
    const t = buildTimeline(s, opts);
    const [l0, l1] = t.scenes[0]!.lines;
    expect(l0!.wordsFromAudio).toBe(true);
    expect(l0!.words[2]).toEqual({ word: "seven", startFrame: 30, endFrame: 39 });
    // a clip without timings: estimated over the clip
    expect(l1!.fromAudio).toBe(true);
    expect(l1!.wordsFromAudio).toBe(false);
    expect(l1!.words.at(-1)!.endFrame).toBe(l1!.endFrame);
  });
});

describe("anchors", () => {
  const s = spec([
    { lines: ["Gold fell seven percent in October.", "That month, China bought gold again."] },
    { lines: ["Why buy gold while it falls?"], start: { line: "s0l1", word: "China" } },
    { lines: ["Rewind to twenty twenty-two."], start: { line: "s2l0", word: 3, offsetSeconds: -0.1 } },
  ]);

  it("finds words by number, text, prefix, phrase and nth match", () => {
    const words = lineWords("That month, China's bank bought gold, then gold again.");
    expect(findWord(words, 1)).toBe(0);
    expect(findWord(words, 99)).toBeNull();
    expect(findWord(words, "MONTH")).toBe(1);
    expect(findWord(words, "China")).toBe(2); // prefix of "China's"
    expect(findWord(words, "gold")).toBe(5);
    expect(findWord(words, "gold", 2)).toBe(7);
    expect(findWord(words, "gold", 3)).toBeNull();
    expect(findWord(words, "then gold")).toBe(6);
    expect(findWord(words, "silver")).toBeNull();
  });

  it("resolves anchors to frames, from reading pace or from the clip", () => {
    const t = buildTimeline(s);
    const l1 = t.scenes[0]!.lines[1]!;
    expect(resolveAnchor(t, { line: "s0l1" })).toEqual({ frame: l1.startFrame, lineId: "s0l1", wordIndex: null, exact: true });
    expect(resolveAnchor(t, { line: "s0l1", edge: "end" })!.frame).toBe(l1.endFrame);
    expect(resolveAnchor(t, { line: "s0l1", word: "gold" })!.frame).toBe(l1.words[4]!.startFrame);
    expect(resolveAnchor(t, { line: "s0l1", word: "gold", edge: "end", offsetSeconds: 0.5 })!.frame).toBe(l1.words[4]!.endFrame + 15);
    expect(wordFrame(t, "s0l1", 3)).toBe(l1.words[2]!.startFrame);
    // fallbacks
    expect(resolveAnchor(t, { line: "s0l1", word: "silver" })).toMatchObject({ frame: l1.startFrame, exact: false });
    expect(wordFrame(t, "s0l1", "silver")).toBeNull();
    expect(resolveAnchor(t, { line: "nope" })).toBeNull();
    expect(anchorFrame(t, { line: "nope" }, 42)).toBe(42);
    expect(anchorFrame(t, undefined, 7)).toBe(7);

    // With a clip, the same anchor lands on the measured word.
    const words = lineWords(l1.text).map((w, i) => ({ word: w, startMs: i * 400, endMs: i * 400 + 300 }));
    const t2 = buildTimeline(s, { lineDurationsMs: { s0l1: 2600 }, lineWords: { s0l1: words } });
    const l1b = t2.scenes[0]!.lines[1]!;
    expect(resolveAnchor(t2, { line: "s0l1", word: "gold" })!.frame).toBe(l1b.startFrame + 48); // 1.6 s
  });

  it("moves scene cuts to the anchored words, mid-line", () => {
    const plain = buildTimeline(spec([{ lines: s.scenes[0]!.lines.map((l) => l.text) }, { lines: [s.scenes[1]!.lines[0]!.text] }, { lines: [s.scenes[2]!.lines[0]!.text] }]));
    const t = buildTimeline(s);
    const china = t.scenes[0]!.lines[1]!.words[2]!.startFrame;
    expect(t.scenes[1]!.startFrame).toBe(china);
    expect(t.scenes[0]!.endFrame).toBe(china);
    // a late start inside the scene's own line: the previous scene holds until then
    const twenty = t.scenes[2]!.lines[0]!.words[2]!.startFrame - 3;
    expect(t.scenes[2]!.startFrame).toBe(twenty);
    expect(t.scenes[1]!.endFrame).toBe(twenty);
    // narration and length unchanged
    expect(t.totalFrames).toBe(plain.totalFrames);
    expect(t.scenes.flatMap((x) => x.lines.map((l) => l.startFrame))).toEqual(plain.scenes.flatMap((x) => x.lines.map((l) => l.startFrame)));
  });

  it("checks anchors at save: lines, words, nth, scene start range and order", () => {
    expect(checkAnchors(s)).toEqual([]);
    const bad = spec([
      { lines: ["Gold fell seven percent.", "China bought gold."], start: { line: "s0l0" }, extra: { beats: [{ at: { line: "s0l1", word: "silver" } }, { at: { line: "s0l1", word: 9 } }, { at: { line: "x" } }] } },
      { lines: ["Why buy gold?"], start: { line: "s0l0", word: "gold", nth: 2 } },
      { lines: ["Rewind."], start: { line: "s0l1" } },
      { lines: ["Then.", "Now."], start: { line: "s3l1" } },
      { lines: ["End."], start: { line: "s3l0" } },
    ]);
    const issues = checkAnchors(bad);
    const codes = issues.map((i) => `${i.code}@${i.path!.join(".")}`);
    expect(codes).toContain("anchor.word_unknown@scenes.0.beats.0.at");
    expect(codes).toContain("anchor.word_unknown@scenes.0.beats.1.at");
    expect(codes).toContain("anchor.line_unknown@scenes.0.beats.2.at");
    expect(codes).toContain("anchor.first_scene_start@scenes.0.start");
    expect(codes).toContain("anchor.word_unknown@scenes.1.start");
    expect(codes).toContain("anchor.scene_start_range@scenes.2.start");
    expect(codes).toContain("anchor.scene_start_order@scenes.4.start");
    expect(issues.find((i) => i.path!.join(".") === "scenes.0.beats.0.at")!.message).toMatch(/does not say "silver".*1 China, 2 bought, 3 gold/);
    expect(issues.find((i) => i.path!.join(".") === "scenes.0.beats.1.at")!.message).toMatch(/has 3 spoken words, so it has no word 9/);
    expect(issues.find((i) => i.path!.join(".") === "scenes.1.start")!.message).toMatch(/does not occur 2 times/);
  });
});

describe("captions", () => {
  const s = spec([
    {
      lines: [
        { text: "Why buy while it's *falling*? Rewind to twenty twenty-two.", display: "Why buy while it's *falling*? Rewind to 2022." },
        { text: "After Russia invaded, the West froze about three hundred billion dollars of Russian assets.", display: "The West froze about $300 billion of Russian assets." },
        "Gold fell seven percent.",
      ],
    },
  ]);
  const t = buildTimeline(s);
  const pages = captionPages(t);

  it("pages each line: at most two rows of 32 characters, never across lines, breaking at sentence ends", () => {
    expect(pages.map((p) => p.words.map((w) => w.text).join(" "))).toEqual([
      "Why buy while it's falling?",
      "Rewind to 2022.",
      "The West froze about $300 billion of Russian assets.",
      "Gold fell seven percent.",
    ]);
    for (const p of pages) {
      expect(p.rows.length).toBeLessThanOrEqual(2);
      for (const r of p.rows) expect(r.map((w) => w.text).join(" ").length).toBeLessThanOrEqual(32);
      expect(p.rows.flat()).toEqual(p.words);
    }
    expect(pages[2]!.rows.map((r) => r.map((w) => w.text).join(" "))).toEqual(["The West froze about", "$300 billion of Russian assets."]);
    // one key word, from the markup
    expect(pages[0]!.words.filter((w) => w.key).map((w) => w.text)).toEqual(["falling?"]);
    // pages follow each other with no gap inside a line, and one-row pages work too
    expect(pages[1]!.startFrame).toBe(pages[0]!.endFrame);
    const narrow = captionPages(t, { maxLines: 1, maxChars: 20 });
    for (const p of narrow) expect(p.rows.length).toBe(1);
    expect(narrow.length).toBeGreaterThan(pages.length);
  });

  it("times figures shown for spoken numbers across the spoken words", () => {
    const line = t.scenes[0]!.lines[0]!;
    const shown = timeDisplayWords(line);
    const y2022 = shown.find((w) => w.text === "2022.")!;
    const spoken = line.words;
    expect(y2022.startFrame).toBe(spoken.find((w) => w.word === "twenty")!.startFrame);
    expect(y2022.endFrame).toBe(spoken.find((w) => w.word === "twenty-two")!.endFrame);
    // "$300 billion" spans "three hundred billion dollars"; spoken words not shown stretch the word before
    const l2 = t.scenes[0]!.lines[1]!;
    const s2 = timeDisplayWords(l2);
    const money = s2.find((w) => w.text.startsWith("$300"))!;
    expect(money.startFrame).toBe(l2.words.find((w) => w.word === "three")!.startFrame);
    expect(money.endFrame).toBe(l2.words.find((w) => w.word === "dollars")!.endFrame);
    // words only spoken at the start ("After Russia invaded,") make the first shown word start early
    expect(s2[0]!.startFrame).toBe(l2.startFrame);
  });

  it("highlights the word being spoken", () => {
    const p = pages[3]!;
    expect(captionAt(pages, p.startFrame)).toMatchObject({ page: p, current: 0 });
    const third = p.words[2]!;
    expect(captionAt(pages, third.startFrame)!.current).toBe(2);
    expect(captionAt(pages, third.startFrame - 1)!.current).toBe(1);
    expect(captionAt(pages, t.totalFrames + 10)).toBeNull();
  });

  it("subtitle rules check the display text when a line has one", () => {
    const long = spec([{ lines: [{ text: "Short.", display: "This display text is far too long to fit on two subtitle lines of the video, really." }] }]);
    expect(checkSubtitles(long).map((i) => `${i.code}@${i.path!.at(-1)}`)).toContain("subtitle.too_long@display");
    expect(checkSubtitles(s).filter((i) => i.severity === "error")).toEqual([]);
  });
});
