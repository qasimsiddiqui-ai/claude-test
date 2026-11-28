// HTTP face of the MCP endpoint: authenticate, then serve one JSON-RPC
// exchange with a fresh server instance (stateless, fits Workers).
//
// Auth: a personal API key (`Authorization: Bearer ss_…`, kind "mcp") or a
// Better Auth MCP OAuth access token (JWT bound to the /mcp resource).
// Unauthenticated requests get 401 with the RFC 9728 challenge pointing at the
// protected-resource metadata, which starts the OAuth flow in MCP clients.
//
// Protocol: createMcpHandler serves MCP 2026-07-28 and, with legacy
// "stateless", also 2025-era clients (2025-06-18 / 2025-11-25 initialize
// handshake) through a per-request stateless fallback.

import { createMcpHandler, type AuthInfo } from "@modelcontextprotocol/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { API_KEY_PREFIX, createAuth } from "../auth/options";
import { verifyKey } from "../core/workers";
import { getDb, getEnv, type AppEnv } from "../env";
import { createStudioServer } from "./server";
import { McpSession, type McpPrincipal } from "./session";

export function mcpResource(env: Pick<AppEnv, "APP_URL">) {
  return `${env.APP_URL.replace(/\/$/, "")}/mcp`;
}

export function resourceMetadataUrl(env: Pick<AppEnv, "APP_URL">) {
  return `${env.APP_URL.replace(/\/$/, "")}/.well-known/oauth-protected-resource/mcp`;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Mcp-Method, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version",
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export function corsPreflight(): Response {
  return new Response(null, { status: 204, headers: { ...CORS_HEADERS, "Access-Control-Max-Age": "86400" } });
}

function invalidKeyChallenge(env: AppEnv, description: string): Response {
  const challenge = `Bearer error="invalid_token", error_description="${description.replace(/"/g, "'")}", resource_metadata="${resourceMetadataUrl(env)}"`;
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: description }, id: null },
    { status: 401, headers: { "WWW-Authenticate": challenge } },
  );
}

async function serve(request: Request, env: AppEnv, principal: McpPrincipal, authInfo: AuthInfo): Promise<Response> {
  const session = new McpSession(principal, env);
  const handler = createMcpHandler(() => createStudioServer(session), {
    legacy: "stateless",
    onerror: (e) => console.error("MCP:", e.message),
  });
  return handler.fetch(request, { authInfo });
}

export async function handleMcpRequest(request: Request): Promise<Response> {
  const env = getEnv();
  const resource = mcpResource(env);
  const header = request.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+/i.test(header) ? header.replace(/^Bearer\s+/i, "").trim() : "";

  if (bearer.startsWith(API_KEY_PREFIX)) {
    const key = await verifyKey(env, bearer, "mcp");
    if (!key) return withCors(invalidKeyChallenge(env, "Invalid, expired or revoked personal key. Create a new one in Settings, or remove the header to sign in with OAuth."));
    return withCors(
      await serve(request, env, { userId: key.userId, via: "api_key", clientId: `api-key:${key.keyId}` }, {
        token: bearer,
        clientId: `api-key:${key.keyId}`,
        scopes: [],
        resource: new URL(resource),
      }),
    );
  }

  const auth = createAuth(env, getDb(env));
  const protectedHandler = requireMcpAuth(
    auth,
    async (req, claims) => {
      if (!claims.sub) return invalidKeyChallenge(env, "The access token names no user.");
      const scopes = typeof claims.scope === "string" ? claims.scope.split(" ").filter(Boolean) : [];
      const clientId = typeof claims.azp === "string" ? claims.azp : "unknown";
      return serve(req, env, { userId: claims.sub, via: "oauth", clientId }, {
        token: bearer,
        clientId,
        scopes,
        expiresAt: typeof claims.exp === "number" ? claims.exp : undefined,
        resource: new URL(resource),
      });
    },
    { resource },
  );
  return withCors(await protectedHandler(request));
}
