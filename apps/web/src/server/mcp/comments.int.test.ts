// Comments over MCP: the real McpServer and tools, a session backed by SQLite
// with the real migrations. What a person writes on the page Claude can read,
// and what Claude writes shows on the page "via Claude".

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, seedWorkspace } from "../../../../../packages/db/src/test-utils";
import { workspaceRepo, type Database } from "@studio/db";
import type { Ctx } from "../context";

const holder: { db?: Database } = {};

vi.mock("server-only", () => ({}));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: {}, ctx: { waitUntil() {} } }) }));
vi.mock("../env", () => ({
  getDb: () => holder.db,
  getEnv: () => ({}),
  appUrl: () => "https://studio.test",
  background: () => {},
}));

const { InMemoryTransport } = await import("@modelcontextprotocol/server");
const { createStudioServer } = await import("./server");
const { addComment, createVideo, getVideoOrThrow } = await import("../core/pipeline");
const { videoDetailView } = await import("../core/views");
const { parseVideoRef } = await import("./refs");
type Session = import("./session").McpSession;

type ToolResult = { isError?: boolean; content: { type: string; text: string }[]; structuredContent: Record<string, unknown> };

let person: Ctx;
let claude: Ctx;

beforeEach(() => {
  const { db, sqlite } = createTestDatabase();
  seedWorkspace(sqlite, "ws1", "owner");
  holder.db = db;
  person = {
    env: { APP_URL: "https://studio.test" } as never,
    db,
    repo: workspaceRepo(db, "ws1"),
    workspaceId: "ws1",
    userId: "owner",
    role: "owner",
    actor: { kind: "user", userId: "owner" },
  };
  claude = { ...person, actor: { kind: "claude", userId: "owner" } };
});

async function connect() {
  const session = {
    workspaces: async () => [{ id: "ws1", name: "Studio", slug: "studio", role: "owner", logo: null }],
    ctx: async () => claude,
    video: async (_ws: unknown, ref: string | number) => ({ ctx: claude, video: await getVideoOrThrow(claude, parseVideoRef(ref)) }),
    appUrl: () => "https://studio.test",
  } as unknown as Session;
  const server = createStudioServer(session);
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const pending = new Map<number, (m: { id?: number; result?: unknown }) => void>();
  client.onmessage = (m) => {
    const msg = m as { id?: number; result?: unknown };
    if (msg.id !== undefined) pending.get(msg.id)?.(msg);
  };
  await server.connect(serverSide);
  await client.start();
  let id = 0;
  const request = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<{ result?: unknown }>((resolve) => {
      const n = ++id;
      pending.set(n, resolve);
      void client.send({ jsonrpc: "2.0", id: n, method, params });
    });
  await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  const call = async (name: string, args: Record<string, unknown>) => (await request("tools/call", { name, arguments: args })).result as ToolResult;
  return { call, close: () => server.close() };
}

describe("comments over MCP", () => {
  it("lets Claude read what people wrote and write back, tagged with a stage", async () => {
    const video = await createVideo(person, { title: "Moon base", formatId: "news" });
    await addComment(person, video.id, "Please use the ESA source for the dates.", "research");
    const { call, close } = await connect();

    const read = await call("get_video", { video: video.number, includeScript: false });
    expect(read.isError).toBeFalsy();
    expect(read.content[0]!.text).toMatch(/Comments[\s\S]*\[Research\][\s\S]*ESA source/);
    expect(read.structuredContent.comments).toMatchObject([{ body: "Please use the ESA source for the dates.", stage: "research", viaClaude: false }]);

    const wrote = await call("add_comment", { video: video.number, body: "Switched to the ESA dates.", stage: "research" });
    expect(wrote.isError).toBeFalsy();

    // The page reads the same view: the reply is there, marked via Claude.
    const view = await videoDetailView(person, (await person.repo.videos.get(video.id))!);
    expect(view.comments.at(-1)).toMatchObject({ body: "Switched to the ESA dates.", viaClaude: true, stage: "research" });
    await close();
  });

  it("lists every comment in full when get_video only shows the newest", async () => {
    const video = await createVideo(person, { title: "Moon base", formatId: "news" });
    for (let i = 1; i <= 8; i++) await addComment(person, video.id, `Note ${i}: ${"x".repeat(400)}`);
    const { call, close } = await connect();

    const read = await call("get_video", { video: video.number, includeScript: false });
    expect(read.content[0]!.text).toMatch(/2 older.*list_comments/);

    const all = await call("list_comments", { video: video.number });
    expect(all.isError).toBeFalsy();
    const comments = all.structuredContent.comments as { body: string }[];
    expect(comments).toHaveLength(8);
    expect(comments[0]!.body).toBe(`Note 1: ${"x".repeat(400)}`);
    expect(all.content[0]!.text).toContain(`Note 1: ${"x".repeat(400)}`);
    await close();
  });
});
