// The session's Root.tsx round trip, with the exact codemod Remotion Studio
// runs when someone saves props in its panel (POST /api/update-default-props).

import { setCompositionDefaultProps } from "@remotion/codemods";
import { getStyle } from "@studio/formats";
import { describe, expect, it } from "vitest";
import { compositionIdFor, readSpecFromRoot, renderRoot, sessionMedia } from "./session-files";

const example = () => structuredClone(getStyle("paper")!.example) as unknown as {
  meta: { title: string };
  scenes: { type: string; title?: string; camera?: { move: string }; lines: { id: string; text: string }[] }[];
};

const root = (spec: unknown) =>
  renderRoot({ videoNumber: 8, title: 'Gold "crashed"\nsecond line', styleId: "paper", styleVersion: 1, sessionModule: "../../src/session", spec });

/** What Studio's server does with a save from the props panel. */
function studioSave(content: string, defaultProps: Record<string, unknown>, enumPaths: (string | number)[][] = []) {
  const file = "/project/Root.tsx";
  const r = setCompositionDefaultProps({
    project: { files: { [file]: content }, rootDir: "/project" },
    compositionFile: file,
    compositionId: compositionIdFor(8),
    defaultProps: defaultProps as never,
    enumPaths,
  });
  return r.changes[0]?.nextContents ?? content;
}

// Parsing and reprinting with recast is CPU-heavy; allow for a busy machine.
describe("session Root.tsx", { timeout: 30_000 }, () => {
  it("reads back the spec it was written with", () => {
    const spec = example();
    const content = root(spec);
    expect(content).toContain('id="video-8"');
    expect(content).toContain('from "../../src/session"');
    expect(content.split("\n")[0]).not.toContain("second line\n");
    expect(readSpecFromRoot(content, 8)).toEqual(spec);
  });

  it("reads the spec after Studio saved an edit from its props panel", () => {
    const spec = example();
    const edited = example();
    const title = edited.scenes.findIndex((s) => s.type === "title");
    edited.scenes[title]!.title = "Gold — *China's* buying";
    edited.scenes[title]!.lines[0]!.text = 'Line with "quotes", a non-breaking space and a \\ backslash';
    const moving = edited.scenes.findIndex((s) => s.camera);
    edited.scenes[moving]!.camera!.move = "pull";
    const saved = studioSave(root(spec), { spec: edited }, [["spec", "scenes", "[]", "camera", "move"]]);
    expect(saved).not.toBe(root(spec));
    expect(saved).toContain("as const");
    expect(readSpecFromRoot(saved, 8)).toEqual(edited);
    // A second save on Studio's own output still round-trips.
    edited.meta.title = "Renamed";
    expect(readSpecFromRoot(studioSave(saved, { spec: edited }), 8)).toEqual(edited);
  });

  it("refuses a file without a readable literal", () => {
    expect(() => readSpecFromRoot(root(example()).replace(/defaultProps=\{/, "defaultProps={makeProps() ?? "), 8)).toThrow();
    expect(() => readSpecFromRoot(root(example()), 9)).toThrow();
  });
});

describe("sessionMedia", () => {
  it("maps asset and line URLs to the downloaded files", () => {
    const files: Record<string, string> = { "https://a/1?sig=x": "aa.jpg", "https://a/2?sig=y": "bb.m4a" };
    expect(sessionMedia({ assets: { img1: "https://a/1?sig=x" }, audio: { l1: { url: "https://a/2?sig=y", durationMs: 1234 } } }, (u) => files[u]!)).toEqual({
      assets: { img1: "aa.jpg" },
      audio: { l1: { file: "bb.m4a", durationMs: 1234 } },
    });
  });
});
