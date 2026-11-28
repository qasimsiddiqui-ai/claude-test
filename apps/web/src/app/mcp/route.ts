// MCP endpoint (Streamable HTTP). See src/server/mcp/README.md.
// POST carries every JSON-RPC message. GET and DELETE are 2025-era session
// operations; the server is stateless, so after authentication the SDK answers
// them with 405 (unauthenticated requests get the 401 OAuth challenge first).

import { corsPreflight, handleMcpRequest } from "@/server/mcp/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleMcpRequest(request);
}

export async function GET(request: Request) {
  return handleMcpRequest(request);
}

export async function DELETE(request: Request) {
  return handleMcpRequest(request);
}

export function OPTIONS() {
  return corsPreflight();
}
