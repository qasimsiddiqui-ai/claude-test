// Shared pieces of tool definitions: argument schemas and the registration
// wrapper that turns thrown errors into readable tool errors.

import { z } from "zod";
import type { CallToolResult, McpServer, ToolAnnotations } from "@modelcontextprotocol/server";
import { toolError, type McpSession } from "../session";

export const workspaceArg = z
  .string()
  .optional()
  .describe("Workspace id or slug. Leave it out to use your only (or first) workspace; list_workspaces shows them.");

export const videoArg = z
  .union([z.number().int(), z.string()])
  .describe('The video: its number as shown on the card (14, "14" or "#14") or its id ("vid_…").');

export type ToolDef<S extends z.ZodObject = z.ZodObject> = {
  name: string;
  title: string;
  description: string;
  input: S;
  annotations?: ToolAnnotations;
  run: (args: z.infer<S>, session: McpSession) => Promise<CallToolResult>;
};

export function defineTool<S extends z.ZodObject>(def: ToolDef<S>): ToolDef<S> {
  return def;
}

export const READ_ONLY: ToolAnnotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
export const WRITE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
export const WRITE_IDEMPOTENT: ToolAnnotations = { ...WRITE, idempotentHint: true };

export function registerTools(server: McpServer, session: McpSession, tools: ToolDef<z.ZodObject>[]) {
  for (const t of tools) {
    server.registerTool(
      t.name,
      { title: t.title, description: t.description, inputSchema: t.input, annotations: { title: t.title, ...t.annotations } },
      async (args: unknown) => {
        try {
          return await t.run(args as z.infer<typeof t.input>, session);
        } catch (e) {
          return toolError(e);
        }
      },
    );
  }
}
