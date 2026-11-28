// /.well-known/openid-configuration and its path-suffixed variants. See src/server/mcp/discovery.ts.

import { discoveryPreflight, openIdConfiguration } from "@/server/mcp/discovery";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path?: string[] }> };

export async function GET(request: Request, { params }: Ctx) {
  return openIdConfiguration(request, (await params).path);
}

export function OPTIONS() {
  return discoveryPreflight();
}
