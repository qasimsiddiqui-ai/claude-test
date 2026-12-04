import { describe, expect, it } from "vitest";
import { editDistance, normaliseWords, numberToWords, transcriptScore } from "./similarity";

describe("normaliseWords", () => {
  it("lowercases and strips punctuation, quotes and markup", () => {
    expect(normaliseWords("Hello, *World*! It’s “fine”.")).toEqual(["hello", "world", "its", "fine"]);
  });
  it("spells out numbers so 5 and five match", () => {
    expect(normaliseWords("5 cats")).toEqual(["five", "cats"]);
    expect(normaliseWords("in 1984")).toEqual(["in", "one", "thousand", "nine", "hundred", "eighty", "four"]);
    expect(normaliseWords("1,000 people")).toEqual(["one", "thousand", "people"]);
    expect(normaliseWords("3.5%")).toEqual(["three", "point", "five", "percent"]);
  });
  it("handles accents, ampersands and non-breaking spaces", () => {
    expect(normaliseWords("Café & Co")).toEqual(["cafe", "and", "co"]);
  });
});

describe("numberToWords", () => {
  it.each([
    [0, "zero"],
    [13, "thirteen"],
    [40, "forty"],
    [99, "ninety nine"],
    [101, "one hundred one"],
    [2_000_005, "two million five"],
  ])("%i -> %s", (n, w) => expect(numberToWords(n)).toBe(w));
});

describe("editDistance", () => {
  it("counts word insertions, deletions and substitutions", () => {
    expect(editDistance(["a", "b", "c"], ["a", "b", "c"])).toBe(0);
    expect(editDistance(["a", "b", "c"], ["a", "c"])).toBe(1);
    expect(editDistance(["a", "b", "c"], ["a", "x", "c", "d"])).toBe(2);
    expect(editDistance([], ["a"])).toBe(1);
  });
});

describe("transcriptScore", () => {
  it("is 1 for an exact match modulo case, punctuation and number style", () => {
    expect(transcriptScore("We sold 5 boats in 2023.", "we sold five boats in two thousand twenty three")).toBe(1);
    // British "tonnes" is heard as "tons"; "hundred and thirty-five" is heard as 435.
    expect(transcriptScore("Officially, it holds two thousand four hundred and thirty-five tonnes.", "Officially, it holds 2,435 tons.")).toBe(1);
    expect(normaliseWords("bread and butter, a hundred and ten")).toEqual(["bread", "and", "butter", "a", "hundred", "ten"]);
  });
  it("drops with a missing word (the case it exists to catch)", () => {
    const s = transcriptScore("The quick brown fox jumps over the lazy dog", "The quick fox jumps over the lazy dog");
    expect(s).toBeCloseTo(1 - 1 / 9, 3);
    expect(s).toBeLessThan(0.9);
  });
  it("matches what Whisper writes for numbers said as words: years, money", () => {
    expect(transcriptScore("In twenty twenty-one, Bill Gates was the largest private owner of farmland.", "In 2021, Bill Gates was the largest private owner of farmland.")).toBe(1);
    expect(transcriptScore("Back in nineteen oh five.", "Back in 1905.")).toBe(1);
    expect(transcriptScore("The West froze about three hundred billion dollars.", "The West froze about $300 billion.")).toBe(1);
    expect(transcriptScore("It cost two thousand four hundred dollars.", "It cost $2,400.")).toBe(1);
    expect(normaliseWords("£5 and €2.5 million")).toEqual(["five", "pounds", "and", "two", "point", "five", "million", "euros"]);
  });
  it("is low for garbled speech and clamps at 0", () => {
    expect(transcriptScore("hello there friend", "completely different words entirely here now")).toBe(0);
  });
  it("handles empty input", () => {
    expect(transcriptScore("", "")).toBe(1);
    expect(transcriptScore("...", "hello")).toBe(0);
    expect(transcriptScore("hello", "")).toBe(0);
  });
});
