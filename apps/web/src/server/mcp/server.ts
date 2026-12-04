// The Shorts Studio MCP server: one McpServer per request, bound to the
// signed-in person. Tools live in ./tools; every change goes through core
// services with actor kind "claude".

import { McpServer } from "@modelcontextprotocol/server";
import { SERVER_INSTRUCTIONS } from "./instructions";
import type { McpSession } from "./session";
import { registerTools, type ToolDef } from "./tools/common";
import { styleTools } from "./tools/styles";
import { mediaTools } from "./tools/media";
import { assetTools } from "./tools/assets";
import { libraryTools } from "./tools/library";
import { previewTools } from "./tools/preview";
import { scriptTools } from "./tools/script";
import { stepTools } from "./tools/steps";
import { videoTools } from "./tools/videos";

export const SERVER_INFO = { name: "shorts-studio", title: "Shorts Studio", version: "0.1.0" };

// Order matters only for how clients list them: read, learn, write, stops and notes, media.
export const ALL_TOOLS = [...videoTools, ...styleTools, ...scriptTools, ...stepTools, ...mediaTools, ...assetTools, ...libraryTools, ...previewTools] as ToolDef[];

export function createStudioServer(session: McpSession): McpServer {
  const server = new McpServer(SERVER_INFO, {
    instructions: SERVER_INSTRUCTIONS,
    capabilities: { tools: {} },
  });
  registerTools(server, session, ALL_TOOLS);
  return server;
}
