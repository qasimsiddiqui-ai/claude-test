// Comments, step notes and stops over MCP: the real McpServer and tools, a
// session backed by SQLite with the real migrations. What a person writes on
// the page Claude can read, what Claude writes shows on the page "via Claude",
// and a new session can continue a video mid-way from get_video.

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
const { approveStop } = await import("../core/approvals");
const { getStyle } = await import("@studio/formats");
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
  it("lets Claude read what people wrote and write back, tagged with a step", async () => {
    const video = await createVideo(person, { title: "Moon base", styleId: "news" });
    await addComment(person, video.id, "Please use the ESA source for the dates.", "research");
    const { call, close } = await connect();

    const read = await call("get_video", { video: video.number, includeScript: false });
    expect(read.isError).toBeFalsy();
    expect(read.content[0]!.text).toMatch(/Comments[\s\S]*\[Research\][\s\S]*ESA source/);
    expect(read.structuredContent.comments).toMatchObject([{ body: "Please use the ESA source for the dates.", step: "research", viaClaude: false }]);

    const wrote = await call("add_comment", { video: video.number, body: "Switched to the ESA dates.", step: "research" });
    expect(wrote.isError).toBeFalsy();

    // The page reads the same view: the reply is there, marked via Claude.
    const view = await videoDetailView(person, (await person.repo.videos.get(video.id))!);
    expect(view.comments.at(-1)).toMatchObject({ body: "Switched to the ESA dates.", viaClaude: true, step: "research" });
    await close();
  });

  it("lists every comment in full when get_video only shows the newest", async () => {
    const video = await createVideo(person, { title: "Moon base", styleId: "news" });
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

describe("a session continues a video mid-way", () => {
  it("saves step notes and a sound recommendation, asks for approval, and reads the answer", async () => {
    const { call, close } = await connect();
    const created = await call("create_video", { title: "Pakistan's first astronaut", style: "news", size: "9:16" });
    expect(created.isError).toBeFalsy();
    const video = created.structuredContent.number as number;
    expect((await call("create_video", { title: "Wide", style: "news", size: "16:9" })).content[0]!.text).toMatch(/draws only 9:16/);

    const research = await call("save_research", {
      video,
      brief: "Brief.",
      sources: [{ fact: "Selected for Tiangong", url: "https://example.com/a" }],
      ready: true,
      note: { summary: "Two agencies confirm the selection.", leftOut: ["Launch date: one source only."], client: "claude.ai", model: "claude-test" },
    });
    expect(research.isError).toBeFalsy();
    expect((await call("move_video", { video, to: "script" })).structuredContent).toMatchObject({ moved: true, step: "script" });

    const saved = await call("save_script", {
      video,
      script: getStyle("news")!.example,
      sound: { music: { tags: ["pulse"], reason: "Keeps the pace." }, effects: [] },
      note: { nextStep: "Find a licensed portrait." },
    });
    expect(saved.isError).toBeFalsy();
    expect(saved.content[0]!.text).toContain("request_approval");

    const asked = await call("request_approval", { video, note: "Check the hook." });
    expect(asked.structuredContent).toMatchObject({ requested: true, stop: "script" });
    const moved = await call("move_video", { video, to: "assets" });
    expect(moved.isError).toBe(true);
    expect(moved.structuredContent).toMatchObject({ moved: false, waitingForApproval: true });

    // A new session reads where things stand.
    let got = await call("get_video", { video, includeScript: false });
    expect(got.content[0]!.text).toContain("Two agencies confirm the selection.");
    expect(got.content[0]!.text).toContain("Launch date: one source only.");
    expect(got.content[0]!.text).toContain("Music [pulse]: Keeps the pace.");
    expect(got.content[0]!.text).toMatch(/approval: requested by owner .*Check the hook/);
    const steps = got.structuredContent.steps as { step: string; approval: { requested: boolean; valid: boolean } | null; note: { client: string | null } | null }[];
    expect(steps.find((s) => s.step === "script")!.approval).toMatchObject({ requested: true, valid: false });
    expect(steps.find((s) => s.step === "research")!.note).toMatchObject({ client: "claude.ai" });

    // A person approves in the web app; Claude reads the answer.
    await approveStop(person, (await getVideoOrThrow(person, video)).id, { stop: "script", note: "Go." });
    got = await call("get_video", { video, includeScript: false });
    expect(got.content[0]!.text).toMatch(/approval: approved by owner .*"Go\."/);
    expect(got.structuredContent.video).toMatchObject({ step: "assets" });

    // Changing the script after the stop was approved reopens it, and save_script says so.
    const changed = JSON.parse(JSON.stringify(getStyle("news")!.example));
    changed.scenes[0].lines[0].text = `${changed.scenes[0].lines[0].text} Again.`;
    const resaved = await call("save_script", { video, script: changed });
    expect(resaved.structuredContent).toMatchObject({ saved: true, approvalsReopened: ["script"] });
    expect(resaved.content[0]!.text).toMatch(/Script stop was approved for the previous script/);
    await call("save_script", { video, script: getStyle("news")!.example });

    // Caption and hashtags for the Final step.
    const fin = await call("update_final", { video, caption: "Pakistan's first astronaut trains for Tiangong.", hashtags: "#space #pakistan" });
    expect(fin.structuredContent).toMatchObject({ caption: "Pakistan's first astronaut trains for Tiangong.", hashtags: "#space #pakistan" });
    expect((await call("update_final", { video })).isError).toBe(true);
    expect((await call("get_video", { video, includeScript: false })).structuredContent.video).toMatchObject({ hashtags: "#space #pakistan" });

    const note = await call("save_step_note", { video, step: "assets", summary: "Portrait from the agency press kit.", decisions: ["Duotone: the photo is low resolution."] });
    expect(note.isError).toBeFalsy();
    const listed = await call("list_step_notes", { video });
    expect((listed.structuredContent.notes as unknown[]).length).toBe(3);
    expect((await call("save_step_note", { video, step: "assets" })).isError).toBe(true);
    await close();
  });
});
