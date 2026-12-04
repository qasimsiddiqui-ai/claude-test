// The Styles page and new-video form rules: which styles a person may start a
// video in, the per-style workspace switch, and what the views report.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { listStyles } from "@studio/formats";
import type { Ctx } from "../context";
import { setupStudio } from "./test-kit";

vi.mock("server-only", () => ({}));
vi.mock("../env", async () => (await import("./test-kit")).envMock);

const { newVideoOptions, setStyleEnabled, startRule, styleView, stylesView } = await import("./styles");
const { createVideo } = await import("./pipeline");

let ctx: Ctx;
let person: ReturnType<typeof setupStudio>["person"];

beforeEach(() => {
  ({ ctx, person } = setupStudio());
});

const published = listStyles().filter((s) => s.status === "published").map((s) => s.id);

describe("startRule", () => {
  const draft = { id: "pixel", name: "Pixel Machine", status: "draft" as const };
  const news = { id: "news", name: "News", status: "published" as const };

  it("offers a draft style only to owners and admins, as a pilot", () => {
    expect(startRule(draft, null, "owner")).toEqual({ ok: true, pilot: true });
    expect(startRule(draft, ["news"], "admin")).toEqual({ ok: true, pilot: true });
    expect(startRule(draft, null, "member")).toMatchObject({ ok: false, reason: expect.stringMatching(/draft style/) });
  });

  it("offers a published style to anyone while it is switched on", () => {
    expect(startRule(news, null, "member")).toEqual({ ok: true, pilot: false });
    expect(startRule(news, ["news"], "member")).toEqual({ ok: true, pilot: false });
    expect(startRule(news, ["versus"], "owner")).toMatchObject({ ok: false, reason: expect.stringMatching(/switched off/) });
  });
});

describe("the workspace switch", () => {
  it("switches one style off and on, keeping the others", async () => {
    await setStyleEnabled(ctx, "news", false);
    let view = await stylesView(ctx);
    expect(view.find((s) => s.id === "news")).toMatchObject({ enabled: false, canStart: false });
    expect(view.filter((s) => s.enabled).map((s) => s.id).sort()).toEqual(published.filter((id) => id !== "news").sort());

    await setStyleEnabled(ctx, "news", true);
    view = await stylesView(ctx);
    expect(view.every((s) => s.enabled || s.status === "draft")).toBe(true);
  });

  it("keeps at least one style on", async () => {
    for (const id of published.slice(1)) await setStyleEnabled(ctx, id, false);
    await expect(setStyleEnabled(ctx, published[0]!, false)).rejects.toThrow(/at least one/);
  });

  it("is for owners and admins only", async () => {
    await expect(setStyleEnabled(person("mia", "member"), "news", false)).rejects.toThrow();
    await expect(setStyleEnabled(person("ada", "admin"), "news", false)).resolves.toBeTruthy();
  });

  it("refuses unknown styles", async () => {
    await expect(setStyleEnabled(ctx, "nope", true)).rejects.toThrow(/no style/);
  });
});

describe("new videos", () => {
  it("offers only switched-on styles, each with its sizes, and the narration languages", async () => {
    await setStyleEnabled(ctx, "versus", false);
    const opts = await newVideoOptions(person("mia", "member"));
    expect(opts.languages).toEqual(["en"]);
    expect(opts.styles.map((s) => s.id)).not.toContain("versus");
    const news = opts.styles.find((s) => s.id === "news")!;
    expect(news).toMatchObject({ pilot: false, status: "published" });
    expect(news.sizes.map((z) => z.size)).toEqual(["9:16"]);
  });

  it("refuses a style that is switched off, with the reason", async () => {
    await setStyleEnabled(ctx, "versus", false);
    await expect(createVideo(ctx, { title: "T", styleId: "versus" })).rejects.toThrow(/switched off/);
    await expect(createVideo(ctx, { title: "T", styleId: "news", size: "16:9" })).rejects.toThrow(/draws only 9:16/);
  });

  it("lists every video made in a style on its page, with who may switch it", async () => {
    const v = await createVideo(ctx, { title: "Pakistan's first astronaut", styleId: "news" });
    const owner = (await styleView(ctx, "news"))!;
    expect(owner).toMatchObject({ canStart: true, canSwitch: true, startBlocked: null });
    expect(owner.videos).toEqual([expect.objectContaining({ id: v.id, title: "Pakistan's first astronaut", size: "9:16", step: "idea" })]);
    expect((await stylesView(ctx)).find((s) => s.id === "news")!.videoCount).toBe(1);

    const member = (await styleView(person("mia", "member"), "news"))!;
    expect(member).toMatchObject({ canStart: true, canSwitch: false });
    expect(await styleView(ctx, "nope")).toBeNull();
  });
});
