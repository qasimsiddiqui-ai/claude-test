// get_preview_props against the real services: SQLite with the real
// migrations and a video with images and one voice clip.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, seedWorkspace } from "../../../../../../packages/db/src/test-utils";
import { workspaceRepo } from "@studio/db";
import { getFormat, imageRefs } from "@studio/formats";
import type { Ctx } from "../../context";

const holder: { env?: Record<string, unknown> } = {};
vi.mock("server-only", () => ({}));
vi.mock("../../env", () => ({ getDb: () => undefined, getEnv: () => holder.env, appUrl: () => "https://studio.test", background: () => {} }));

const { createVideo, getVideoOrThrow, saveScript } = await import("../../core/pipeline");
const { loadVideoState } = await import("../../core/state");
const { InputError } = await import("../../core/media");
const { verifyBlobUrl } = await import("../../blob");
const { getPreviewPropsTool } = await import("./preview");
type Session = import("../session").McpSession;

const SECRET = "s".repeat(40);
let ctx: Ctx;

beforeEach(() => {
  const { db, sqlite } = createTestDatabase();
  seedWorkspace(sqlite, "ws1", "owner");
  holder.env = { APP_URL: "https://studio.test", BETTER_AUTH_SECRET: SECRET };
  ctx = { env: holder.env as never, db, repo: workspaceRepo(db, "ws1"), workspaceId: "ws1", userId: "owner", role: "owner", actor: { kind: "claude", userId: "owner" } };
});

const session = {
  video: async (_ws: unknown, ref: string | number) => ({ ctx, video: await getVideoOrThrow(ctx, ref) }),
  appUrl: () => "https://studio.test",
} as unknown as Session;

type Structured = {
  props: { spec: { scenes: unknown[] }; assets: Record<string, string>; audio: Record<string, { url: string; durationMs: number }> };
  images: { id: string; used: boolean }[];
  linesWithoutClip: string[];
  video: { number: number; link: string };
};

describe("get_preview_props", () => {
  it("returns the spec, signed links to every image and the up-to-date clips", async () => {
    const format = getFormat("listicle")!;
    const video = await createVideo(ctx, { title: "Top 3", formatId: "listicle" });
    expect((await saveScript(ctx, video.id, format.example)).saved).toBe(true);
    for (const id of [...imageRefs(format.example), "spare-photo"]) {
      await ctx.repo.assets.create({ id, videoId: video.id, kind: "image", contentType: "image/jpeg", filename: `${id}.jpg`, status: "ready", license: "CC0", author: "A" });
    }
    const state = await loadVideoState(ctx, (await ctx.repo.videos.get(video.id))!);
    const [first, ...rest] = state.lines;
    await ctx.repo.assets.create({ id: "clip1", videoId: video.id, kind: "audio", contentType: "audio/mp4", filename: "l.m4a", status: "ready", lineId: first!.lineId, inputHash: first!.inputHash, durationMs: 2100 });
    // A stale clip (made from older text) is left out.
    await ctx.repo.assets.create({ id: "stale", videoId: video.id, kind: "audio", contentType: "audio/mp4", filename: "s.m4a", status: "ready", lineId: rest[0]!.lineId, inputHash: "old", durationMs: 900 });

    const r = await getPreviewPropsTool.run({ video: `#${video.number}` }, session);
    expect(r.isError).toBeFalsy();
    const s = r.structuredContent as Structured;
    expect(s.props.spec).toEqual(state.spec);
    expect(Object.keys(s.props.assets).sort()).toEqual([...imageRefs(format.example), "spare-photo"].sort());
    expect(s.images.find((i) => i.id === "spare-photo")?.used).toBe(false);
    expect(Object.keys(s.props.audio)).toEqual([first!.lineId]);
    expect(s.props.audio[first!.lineId]!.durationMs).toBe(2100);
    expect(s.linesWithoutClip).toEqual(rest.map((l) => l.lineId));
    expect(s.video.link).toBe(`https://studio.test/videos/${video.number}`);

    // Links are signed GETs for this workspace and asset.
    const url = new URL(s.props.assets["spare-photo"]!);
    expect(url.pathname).toBe("/api/blob/ws1/spare-photo");
    expect(await verifyBlobUrl(SECRET, "get", "ws1", "spare-photo", url.searchParams)).toBe(true);
    expect(await verifyBlobUrl(SECRET, "get", "ws1", "clip1", url.searchParams)).toBe(false);
    expect((r.content[0] as { text: string }).text).toMatch(/5 image\(s\), 1 voice clip\(s\)/);
  });

  it("refuses a video without a valid script", async () => {
    const video = await createVideo(ctx, { title: "Empty", formatId: "listicle" });
    await expect(getPreviewPropsTool.run({ video: video.number }, session)).rejects.toBeInstanceOf(InputError);
  });
});
