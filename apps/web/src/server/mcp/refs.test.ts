import { describe, expect, it } from "vitest";
import type { Issue } from "@studio/video-spec";
import {
  ToolInputError,
  clip,
  countIssues,
  issuesMarkdown,
  parseScriptArg,
  parseVideoRef,
  pathString,
  pickEvenly,
  pickWorkspace,
  seconds,
  shellQuote,
} from "./refs";

describe("parseVideoRef", () => {
  it("reads numbers in every form a person or model writes them", () => {
    expect(parseVideoRef(14)).toBe(14);
    expect(parseVideoRef("14")).toBe(14);
    expect(parseVideoRef("#14")).toBe(14);
    expect(parseVideoRef(" # 14 ")).toBe(14);
  });
  it("passes ids through", () => {
    expect(parseVideoRef("vid_abc123")).toBe("vid_abc123");
    expect(parseVideoRef("  vid_abc  ")).toBe("vid_abc");
  });
  it("rejects empty and non-positive refs", () => {
    expect(() => parseVideoRef("")).toThrow(ToolInputError);
    expect(() => parseVideoRef("  ")).toThrow(ToolInputError);
    expect(() => parseVideoRef(0)).toThrow(ToolInputError);
    expect(() => parseVideoRef(-3)).toThrow(ToolInputError);
    expect(() => parseVideoRef(1.5)).toThrow(ToolInputError);
    expect(() => parseVideoRef("#0")).toThrow(ToolInputError);
  });
});

describe("pickWorkspace", () => {
  const ws = [
    { id: "ws_1", name: "My Studio", slug: "my-studio", role: "owner" },
    { id: "ws_2", name: "Client Co", slug: "client-co", role: "member" },
  ];
  it("defaults to the first workspace", () => {
    expect(pickWorkspace(ws).id).toBe("ws_1");
    expect(pickWorkspace(ws, "").id).toBe("ws_1");
    expect(pickWorkspace(ws, null).id).toBe("ws_1");
  });
  it("finds by id, slug or name, ignoring case", () => {
    expect(pickWorkspace(ws, "ws_2").id).toBe("ws_2");
    expect(pickWorkspace(ws, "CLIENT-CO").id).toBe("ws_2");
    expect(pickWorkspace(ws, "client co").id).toBe("ws_2");
  });
  it("lists the options when nothing matches", () => {
    expect(() => pickWorkspace(ws, "nope")).toThrow(/My Studio \(my-studio\), Client Co \(client-co\)/);
  });
  it("explains when the user has no workspace", () => {
    expect(() => pickWorkspace([])).toThrow(/not a member of any workspace/);
  });
});

describe("pickEvenly", () => {
  const items = Array.from({ length: 13 }, (_, i) => i);
  it("returns everything when there are few items", () => {
    expect(pickEvenly([1, 2, 3], 6)).toEqual([1, 2, 3]);
  });
  it("spreads picks from first to last", () => {
    const p = pickEvenly(items, 6);
    expect(p).toHaveLength(6);
    expect(p[0]).toBe(0);
    expect(p.at(-1)).toBe(12);
    expect([...p].sort((a, b) => a - b)).toEqual(p);
    expect(new Set(p).size).toBe(6);
  });
  it("handles one and zero", () => {
    expect(pickEvenly(items, 1)).toEqual([6]);
    expect(pickEvenly(items, 0)).toEqual([]);
  });
});

describe("issues", () => {
  const issues: Issue[] = [
    { severity: "warning", code: "subtitle.word_count", message: "Long line.", path: ["scenes", 0, "lines", 1, "text"] },
    { severity: "error", code: "schema.invalid_union", message: "scenes.1.type: unknown scene type.", path: ["scenes", 1, "type"] },
    { severity: "error", code: "length.too_long", message: "Too long." },
  ];
  it("formats paths", () => {
    expect(pathString(["scenes", 2, "lines", 0, "text"])).toBe("scenes[2].lines[0].text");
    expect(pathString(["meta", "title"])).toBe("meta.title");
    expect(pathString([])).toBe("");
    expect(pathString(undefined)).toBe("");
  });
  it("lists errors first, with paths and codes, without repeating the path", () => {
    const md = issuesMarkdown(issues);
    const lines = md.split("\n");
    expect(lines[0]).toBe("- ERROR at `scenes[1].type`: unknown scene type. [schema.invalid_union]");
    expect(lines[1]).toBe("- ERROR: Too long. [length.too_long]");
    expect(lines[2]).toBe("- warning at `scenes[0].lines[1].text`: Long line. [subtitle.word_count]");
  });
  it("caps long lists", () => {
    const many: Issue[] = Array.from({ length: 5 }, (_, i) => ({ severity: "error", code: "x", message: `m${i}` }));
    expect(issuesMarkdown(many, { max: 2 })).toContain("… and 3 more.");
    expect(issuesMarkdown([])).toBe("No problems.");
  });
  it("counts", () => {
    expect(countIssues(issues)).toEqual({ errors: 2, warnings: 1 });
  });
});

describe("parseScriptArg", () => {
  it("accepts objects and JSON strings", () => {
    expect(parseScriptArg({ a: 1 })).toEqual({ a: 1 });
    expect(parseScriptArg(' {"a": 1} ')).toEqual({ a: 1 });
  });
  it("explains a broken JSON string", () => {
    expect(() => parseScriptArg("{nope")).toThrow(/not valid JSON/);
  });
});

describe("small formatters", () => {
  it("clips and collapses whitespace", () => {
    expect(clip("a  b\n c", 10)).toBe("a b c");
    expect(clip("abcdefghij", 5)).toBe("abcd…");
    expect(clip(null, 5)).toBe("");
  });
  it("quotes for the shell", () => {
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
  });
  it("rounds seconds", () => {
    expect(seconds(44.6)).toBe("45s");
    expect(seconds(null)).toBe("?");
  });
});
