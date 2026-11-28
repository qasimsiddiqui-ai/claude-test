// The signed-in person behind one MCP request, and the workspace context each
// tool call runs in. Every change goes through core services with actor kind
// "claude", so the activity log shows "via Claude".

import { z } from "zod";
import { systemRepo } from "@studio/db";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { AccessError, ctxFor, type Ctx } from "../context";
import { getDb, type AppEnv } from "../env";
import { ConflictError, InputError } from "../core/media";
import { NotFoundError, getVideoOrThrow } from "../core/pipeline";
import { ToolInputError, parseVideoRef, pickWorkspace } from "./refs";
import { fail } from "./results";

export type McpPrincipal = {
  userId: string;
  /** How the client signed in: OAuth access token or a personal API key. */
  via: "oauth" | "api_key";
  clientId?: string | null;
};

export class McpSession {
  private workspacesPromise: ReturnType<ReturnType<typeof systemRepo>["workspacesForUser"]> | null = null;

  constructor(
    readonly principal: McpPrincipal,
    readonly env: AppEnv,
  ) {}

  get userId() {
    return this.principal.userId;
  }

  workspaces() {
    this.workspacesPromise ??= systemRepo(getDb(this.env)).workspacesForUser(this.userId);
    return this.workspacesPromise;
  }

  /** Context for a tool call in the named workspace (default: the only or first one). */
  async ctx(workspace?: string | null): Promise<Ctx> {
    const ws = pickWorkspace(await this.workspaces(), workspace);
    return ctxFor(this.userId, ws.id, "claude", this.env);
  }

  /** Context plus the referenced video. */
  async video(workspace: string | null | undefined, ref: string | number) {
    const ctx = await this.ctx(workspace);
    const video = await getVideoOrThrow(ctx, parseVideoRef(ref));
    return { ctx, video };
  }

  appUrl() {
    return this.env.APP_URL.replace(/\/$/, "");
  }
}

/** Turn a thrown service error into a tool error the model can act on. */
export function toolError(e: unknown): CallToolResult {
  if (e instanceof ToolInputError || e instanceof InputError) return fail(e.message);
  if (e instanceof NotFoundError) return fail(`${e.message} Use list_videos to see the numbers.`);
  if (e instanceof AccessError || e instanceof ConflictError) return fail(e.message);
  if (e instanceof z.ZodError) {
    const lines = e.issues.map((i) => `- ${i.path.join(".") || "(input)"}: ${i.message}`);
    return fail(`Invalid arguments:\n${lines.join("\n")}`);
  }
  console.error("MCP tool failed", e);
  // Unexpected errors may carry SQL or internals: keep them in the server log only.
  return fail("Something went wrong on the server. Try again; if it keeps failing, tell the user.");
}
