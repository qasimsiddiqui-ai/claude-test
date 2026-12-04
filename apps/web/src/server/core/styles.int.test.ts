// The Styles page and new-video form rules: which styles a person may start a
// video in, the per-style workspace switch, and what the views report, both
// now (every style a draft until the owner publishes it) and once one is
// published (the registry mocked with publishStyles).

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ctx } from "../context";
import { setupStudio } from "./test-kit";

const published = vi.hoisted(() => ({ ids: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("../env", async () => (await import("./test-kit")).envMock);
vi.mock("@studio/formats", async (orig) => (await import("./test-kit")).publishStyles(await orig(), published.ids));

const { newVideoOptions, setStyleEnabled, startRule, styleView, stylesView, stylesWaitingNote } = await import("./styles");
const { createVideo } = await import("./pipeline");
const { listStylesTool } = await import("../mcp/tools/styles");
const { createVideoTool } = await import("../mcp/tools/videos");

let ctx: Ctx;
let person: ReturnType<typeof setupStudio>["person"];

beforeEach(() => {
  ({ ctx, person } = setupStudio());
  published.ids.length = 0;
});

const publish = (...ids: string[]) => published.ids.push(...ids);
const session = (c: Ctx) => ({ ctx: async () => c, appUrl: () => "https://studio.test" }) as unknown as import("../mcp/session").McpSession;
const text = (r: { content: { type: string; text?: string }[] }) => r.content.map((c) => c.text ?? "").join("\n");

describe("startRule", () => {
  const draft = { id: "pixel", name: "Pixel Machine", status: "draft" as const };
  const paper = { id: "paper", name: "Paper", status: "published" as const };

  it("offers a draft style only to owners and admins, as a pilot", () => {
    expect(startRule(draft, null, "owner")).toEqual({ ok: true, pilot: true });
    expect(startRule(draft, ["paper"], "admin")).toEqual({ ok: true, pilot: true });
    expect(startRule(draft, null, "member")).toMatchObject({ ok: false, reason: expect.stringMatching(/draft style/) });
  });

  it("offers a published style to anyone while it is switched on", () => {
    expect(startRule(paper, null, "member")).toEqual({ ok: true, pilot: false });
    expect(startRule(paper, ["paper"], "member")).toEqual({ ok: true, pilot: false });
    expect(startRule(paper, ["other"], "owner")).toMatchObject({ ok: false, reason: expect.stringMatching(/switched off/) });
  });
});

describe("while no style is published", () => {
  it("the new-video form offers owners and admins pilots, and explains why", async () => {
    const owner = await newVideoOptions(ctx);
    expect(owner.styles.map((s) => [s.id, s.pilot])).toEqual([
      ["pixel-machine", true],
      ["paper", true],
    ]);
    expect(owner.notice).toMatch(/No style is published yet: Pixel Machine and Paper are drafts waiting for the owner .* You can make pilot videos/);

    const member = await newVideoOptions(person("mia", "member"));
    expect(member.styles).toEqual([]);
    expect(member.notice).toMatch(/only an owner or admin can make videos/);
  });

  it("the owner can start a pilot; a member is told why not", async () => {
    const v = await createVideo(ctx, { title: "Gold", styleId: "paper", size: "16:9" });
    expect(v).toMatchObject({ pilot: true, size: "16:9" });
    await expect(createVideo(person("mia", "member"), { title: "Gold", styleId: "paper" })).rejects.toThrow(/draft style: only an owner or admin/);
  });

  it("list_styles lists the drafts with the note, and create_video makes a pilot", async () => {
    const r = await listStylesTool.run({}, session(ctx));
    expect(text(r)).toMatch(/^No style is published yet/);
    expect(text(r)).toMatch(/`paper` v1: \*\*Paper\*\* \(draft: pilots only\)/);
    expect((r.structuredContent as { styles: unknown[]; waiting: string }).styles).toHaveLength(2);
    const created = await createVideoTool.run({ title: "Gold", style: "paper", size: "1:1" }, session(ctx));
    expect(created.structuredContent).toMatchObject({ style: "paper", size: "1:1" });

    // (The MCP handler turns the thrown error into the tool's error answer.)
    await expect(createVideoTool.run({ title: "Gold", style: "paper" }, session(person("mia", "member")))).rejects.toThrow(/draft style/);
  });

  it("the Styles page shows every style as a draft that cannot be switched", async () => {
    const view = await stylesView(ctx);
    expect(view.map((s) => [s.id, s.status, s.enabled, s.canStart])).toEqual([
      ["pixel-machine", "draft", false, true],
      ["paper", "draft", false, true],
    ]);
    expect(stylesWaitingNote("owner")).toBeTruthy();
    await expect(setStyleEnabled(ctx, "paper", true)).rejects.toThrow(/draft style/);
  });
});

describe("once a style is published", () => {
  beforeEach(() => publish("paper"));

  it("says nothing about waiting, and offers it to members", async () => {
    expect(stylesWaitingNote("member")).toBeNull();
    const opts = await newVideoOptions(person("mia", "member"));
    expect(opts.notice).toBeNull();
    expect(opts.languages).toEqual(["en"]);
    expect(opts.styles).toEqual([expect.objectContaining({ id: "paper", pilot: false, status: "published" })]);
    expect(opts.styles[0]!.sizes.map((z) => z.size)).toEqual(["9:16", "16:9", "1:1"]);
    expect(await createVideo(person("mia", "member"), { title: "Gold", styleId: "paper" })).toMatchObject({ pilot: false });
  });

  it("switches it off and on for the workspace; a switched-off style is refused with the reason", async () => {
    publish("pixel-machine");
    await setStyleEnabled(ctx, "paper", false);
    let view = await stylesView(ctx);
    expect(view.find((s) => s.id === "paper")).toMatchObject({ enabled: false, canStart: false });
    expect(view.find((s) => s.id === "pixel-machine")).toMatchObject({ enabled: true });
    await expect(createVideo(ctx, { title: "T", styleId: "paper" })).rejects.toThrow(/switched off/);
    expect((await newVideoOptions(person("mia", "member"))).styles.map((s) => s.id)).toEqual(["pixel-machine"]);

    await setStyleEnabled(ctx, "paper", true);
    view = await stylesView(ctx);
    expect(view.every((s) => s.enabled)).toBe(true);
  });

  it("keeps at least one style on", async () => {
    await expect(setStyleEnabled(ctx, "paper", false)).rejects.toThrow(/at least one/);
  });

  it("is switched by owners and admins only, and unknown styles are refused", async () => {
    publish("pixel-machine");
    await expect(setStyleEnabled(person("mia", "member"), "paper", false)).rejects.toThrow();
    await expect(setStyleEnabled(person("ada", "admin"), "paper", false)).resolves.toBeTruthy();
    await expect(setStyleEnabled(ctx, "nope", true)).rejects.toThrow(/no style/);
  });

  it("lists every video made in it on its page, with who may switch it", async () => {
    const v = await createVideo(ctx, { title: "Gold crashed", styleId: "paper" });
    const owner = (await styleView(ctx, "paper"))!;
    expect(owner).toMatchObject({ canStart: true, canSwitch: true, startBlocked: null });
    expect(owner.videos).toEqual([expect.objectContaining({ id: v.id, title: "Gold crashed", size: "9:16", step: "idea", pilot: false })]);
    expect((await stylesView(ctx)).find((s) => s.id === "paper")!.videoCount).toBe(1);

    const member = (await styleView(person("mia", "member"), "paper"))!;
    expect(member).toMatchObject({ canStart: true, canSwitch: false });
    expect(await styleView(ctx, "nope")).toBeNull();
  });
});
