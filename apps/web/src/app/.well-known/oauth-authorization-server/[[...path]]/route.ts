// /.well-known/oauth-authorization-server and its path-suffixed variants. See src/server/mcp/discovery.ts.

import { discoveryPreflight, authorizationServerMetadata } from "@/server/mcp/discovery";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path?: string[] }> };

export async function GET(request: Request, { params }: Ctx) {
  return authorizationServerMetadata(request, (await params).path);
}

export function OPTIONS() {
  return discoveryPreflight();
}
