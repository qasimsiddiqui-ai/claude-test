// The app's MCP endpoint as the studio command uses it: plain JSON-RPC over
// fetch with a personal key (the same requests scripts/smoke-mcp.ts makes), so
// every change is attributed to the person who created the key.

import { errorMessage } from "../log";
import type { PreviewProps } from "./session-files";
import type { AppSide, SaveIssue } from "./sync";

export class AppError extends Error {}

export type ToolResult<T> = { text: string; data: T | undefined; isError: boolean };

export class StudioMcp {
  private rpcId = 0;
  private ready: Promise<unknown> | null = null;

  constructor(
    readonly baseUrl: string,
    private readonly key: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async rpc(method: string, params: unknown): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/mcp`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.key}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-11-25",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++this.rpcId, method, params }),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (err) {
      throw new AppError(`Cannot reach the app at ${this.baseUrl}: ${errorMessage(err)}. Check STUDIO_URL.`);
    }
    const text = await res.text();
    if (res.status === 401) throw new AppError("The app refused STUDIO_MCP_KEY (wrong, expired or revoked). Create a personal key in the app under Settings → Connect Claude.");
    if (!res.ok) throw new AppError(`${method}: HTTP ${res.status} ${text.slice(0, 300)}`);
    const line = text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:"))?.slice(5);
    let json: { result?: Record<string, unknown>; error?: { message?: string } };
    try {
      json = JSON.parse(line ?? "");
    } catch {
      throw new AppError(`${method}: the app answered something that is not MCP (${text.slice(0, 120)}). Is STUDIO_URL the app's address?`);
    }
    if (json.error) throw new AppError(`${method}: ${json.error.message ?? JSON.stringify(json.error)}`);
    return json.result ?? {};
  }

  /** Call a tool. Tool errors (validation, not found) come back with isError, not as exceptions. */
  async tool<T = Record<string, unknown>>(name: string, args: Record<string, unknown>): Promise<ToolResult<T>> {
    this.ready ??= this.rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "shorts-studio-remotion-studio", version: "1" } }).catch((e) => {
      this.ready = null;
      throw e;
    });
    await this.ready;
    const r = (await this.rpc("tools/call", { name, arguments: args })) as { content?: { type: string; text?: string }[]; structuredContent?: T; isError?: boolean };
    const text = (r.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
    return { text, data: r.structuredContent, isError: Boolean(r.isError) };
  }
}

/** What get_preview_props returns (apps/web/src/server/mcp/tools/preview.ts). */
export type PreviewData = {
  video: { id: string; number: number; title: string; style: string; styleVersion: number; size: string; link: string };
  props: PreviewProps;
  images: { id: string; ref: string; label: string | null; filename: string | null; used: boolean }[];
  missingImages: string[];
  silent: boolean;
  linesWithoutClip: string[];
  expiresAt: string;
};

/** Links valid for `ttlHours`: long for the pull (files are downloaded at once), short when only the spec is needed. */
export async function getPreview(mcp: StudioMcp, video: string | number, ttlHours = 24): Promise<PreviewData> {
  const r = await mcp.tool<PreviewData>("get_preview_props", { video, ttlHours });
  if (r.isError || !r.data?.props) throw new AppError(r.text || "get_preview_props returned nothing. Is the app up to date?");
  return r.data;
}

/** The app as the sync engine sees it: the video's spec, and save_script. */
export function appSide(mcp: StudioMcp, videoId: string): AppSide {
  return {
    fetchSpec: async () => (await getPreview(mcp, videoId, 0.25)).props.spec,
    async saveSpec(spec, { allowErrors }) {
      const r = await mcp.tool<{ issues?: SaveIssue[] }>("save_script", { video: videoId, script: spec, ...(allowErrors ? { allowErrors: true } : {}) });
      return { saved: !r.isError, summary: r.text.split("\n")[0] ?? "", issues: r.data?.issues ?? [] };
    },
  };
}
