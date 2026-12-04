// Wiring test: the real McpServer with every tool, driven over an in-memory
// transport with a fake session (no database, no Next, no Cloudflare).

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: {}, ctx: { waitUntil() {} } }) }));

const { InMemoryTransport } = await import("@modelcontextprotocol/server");
const { createStudioServer, ALL_TOOLS } = await import("./server");
const { NotFoundError } = await import("../core/pipeline");
const { AccessError } = await import("../context");
type Session = import("./session").McpSession;

type Msg = { id?: number; result?: Record<string, unknown>; error?: { message: string } };

async function connect(session: Partial<Session>) {
  const server = createStudioServer(session as Session);
  const [client, serverSide] = InMemoryTransport.createLinkedPair();
  const pending = new Map<number, (m: Msg) => void>();
  client.onmessage = (m) => {
    const msg = m as Msg;
    if (msg.id !== undefined) pending.get(msg.id)?.(msg);
  };
  await server.connect(serverSide);
  await client.start();
  let id = 0;
  const request = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<Msg>((resolve) => {
      const n = ++id;
      pending.set(n, resolve);
      void client.send({ jsonrpc: "2.0", id: n, method, params });
    });
  const init = await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  return { request, init, close: () => server.close() };
}

const workspaces = [{ id: "ws_1", name: "My Studio", slug: "my-studio", role: "owner", logo: null }];

describe("MCP server wiring", () => {
  it("sends the workflow instructions and lists every tool with a schema", async () => {
    const { request, init, close } = await connect({ workspaces: async () => workspaces });
    expect(String(init.result?.instructions)).toMatch(/validate_script/);
    expect(String(init.result?.instructions)).toMatch(/Honesty rules/);
    const list = await request("tools/list");
    const tools = (list.result?.tools ?? []) as { name: string; description: string; inputSchema: { type: string; properties?: Record<string, unknown> } }[];
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual(
      [
        "add_comment",
        "add_image",
        "create_video",
        "get_job",
        "get_preview_props",
        "get_stills",
        "get_style",
        "get_video",
        "list_comments",
        "list_library",
        "list_step_notes",
        "list_styles",
        "list_videos",
        "list_voices",
        "list_workspaces",
        "move_video",
        "preview_asset",
        "promote_asset",
        "queue_job",
        "request_approval",
        "request_upload",
        "save_research",
        "save_script",
        "save_step_note",
        "update_final",
        "update_idea",
        "upload_asset",
        "use_library_item",
        "validate_script",
      ].sort(),
    );
    expect(new Set(names).size).toBe(ALL_TOOLS.length);
    // Claude can ask for approval at a stop but never give it (ADR-0006).
    expect(names.filter((n) => /approve/.test(n))).toEqual([]);
    expect(String(init.result?.instructions)).toMatch(/never approve/);
    for (const t of tools) {
      expect(t.description.length, t.name).toBeGreaterThan(40);
      expect(t.inputSchema.type).toBe("object");
      // Every tool that works in a workspace takes the optional workspace argument.
      if (t.name !== "get_style" && t.name !== "list_workspaces") expect(Object.keys(t.inputSchema.properties ?? {}), t.name).toContain("workspace");
    }
    await close();
  });

  it("returns results as text plus structuredContent", async () => {
    const { request, close } = await connect({ workspaces: async () => workspaces });
    const r = await request("tools/call", { name: "list_workspaces", arguments: {} });
    const result = r.result as { content: { type: string; text: string }[]; structuredContent: { workspaces: unknown[] } };
    expect(result.content[0]!.text).toContain("My Studio");
    expect(result.structuredContent.workspaces).toHaveLength(1);
    await close();
  });

  it("serves get_style without a database: guide, blocks, sizes, camera moves, sound", async () => {
    const { request, close } = await connect({});
    const r = await request("tools/call", { name: "get_style", arguments: { style: "pixel-machine", parts: ["guide", "blocks"] } });
    const result = r.result as { isError?: boolean; content: { text: string }[]; structuredContent: Record<string, unknown> };
    expect(result.isError).toBeFalsy();
    const text = result.content[0]!.text;
    expect(text).toContain("Style guide");
    expect(text).toContain("Sizes: 9:16 (20–60s");
    expect(text).toContain("`orbit` (Orbit");
    expect(text).toContain("no narration (the Voice step is skipped)");
    expect(text).toMatch(/- \*\*hook\*\*: .*\n  - `title`: /);
    expect(result.structuredContent.schema).toBeUndefined();
    expect(result.structuredContent.example).toBeUndefined();
    expect((result.structuredContent.blocks as unknown[]).length).toBe(5);
    expect(result.structuredContent.sizes).toMatchObject([{ size: "9:16", lengthSeconds: { min: 20, max: 60 } }, { size: "16:9" }, { size: "1:1" }]);
    // Without parts: everything but the large JSON Schema, which comes only when asked for.
    const all = (await request("tools/call", { name: "get_style", arguments: { style: "paper" } })).result as { content: { text: string }[]; structuredContent: Record<string, unknown> };
    expect(all.content[0]!.text.slice(0, 300)).toContain("Style `paper`");
    expect(all.structuredContent.schema).toBeUndefined();
    expect(all.structuredContent.example).toBeDefined();
    expect(all.content[0]!.text).toContain('parts: ["schema"]');
    expect(all.content[0]!.text.length).toBeLessThan(120_000);
    const withSchema = (await request("tools/call", { name: "get_style", arguments: { style: "paper", parts: ["schema"] } })).result as { structuredContent: Record<string, unknown> };
    expect(withSchema.structuredContent.schema).toBeDefined();
    const missing = await request("tools/call", { name: "get_style", arguments: { style: "nope" } });
    expect((missing.result as { isError: boolean }).isError).toBe(true);
    await close();
  });

  it("turns service errors into tool errors the model can act on", async () => {
    const { request, close } = await connect({
      workspaces: async () => workspaces,
      video: async () => {
        throw new NotFoundError("Video 99 not found in this workspace.");
      },
      ctx: async () => {
        throw new AccessError("You are not a member of this workspace.", 403);
      },
    });
    const nf = (await request("tools/call", { name: "get_video", arguments: { video: 99 } })).result as { isError: boolean; content: { text: string }[] };
    expect(nf.isError).toBe(true);
    expect(nf.content[0]!.text).toMatch(/not found.*list_videos/);
    const denied = (await request("tools/call", { name: "list_videos", arguments: {} })).result as { isError: boolean; content: { text: string }[] };
    expect(denied.isError).toBe(true);
    expect(denied.content[0]!.text).toContain("not a member");
    await close();
  });

  it("rejects arguments that do not match the schema", async () => {
    const { request, close } = await connect({ workspaces: async () => workspaces });
    const r = await request("tools/call", { name: "move_video", arguments: { video: 1, to: "somewhere" } });
    const failed = r.error ? true : Boolean((r.result as { isError?: boolean }).isError);
    expect(failed).toBe(true);
    await close();
  });
});
