// OAuth discovery documents at the site root. Better Auth lives under
// /api/auth, so its issuer is `${APP_URL}/api/auth`; MCP clients look for
// metadata at the root, with and without the issuer or resource path:
//
//   /.well-known/oauth-protected-resource[/mcp]          RFC 9728 (resource → issuer)
//   /.well-known/oauth-authorization-server[/api/auth]   RFC 8414
//   /.well-known/openid-configuration[/api/auth]         OIDC discovery (path-insertion form)
//   /api/auth/.well-known/openid-configuration           served by Better Auth itself
//
// The documents come from Better Auth (mcp plugin and oauth-provider helpers),
// so they always match what the provider actually does.

import { oauthProviderAuthServerMetadata, oauthProviderOpenIdConfigMetadata } from "@better-auth/oauth-provider";
import { createAuth } from "../auth/options";
import { getDb, getEnv } from "../env";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS", "Access-Control-Allow-Headers": "*" };

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

function notFound() {
  return withCors(Response.json({ error: "not_found" }, { status: 404 }));
}

export function discoveryPreflight() {
  return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Max-Age": "86400" } });
}

function auth() {
  const env = getEnv();
  return createAuth(env, getDb(env));
}

/** Path after the well-known name, e.g. "" or "/mcp". */
function suffix(path: string[] | undefined) {
  return path?.length ? `/${path.join("/")}` : "";
}

/** RFC 9728 protected resource metadata for /mcp, served by the mcp plugin's own handler. */
export async function protectedResourceMetadata(request: Request, path: string[] | undefined) {
  const s = suffix(path);
  if (s !== "" && s !== "/mcp") return notFound();
  // The mcp plugin answers exactly these root paths in its onRequest hook.
  const url = new URL(request.url);
  const env = getEnv();
  const target = new URL(`/.well-known/oauth-protected-resource${s}`, env.APP_URL);
  target.search = url.search;
  const res = await auth().handler(new Request(target, { method: request.method === "HEAD" ? "HEAD" : "GET", headers: request.headers }));
  return withCors(res);
}

export async function authorizationServerMetadata(request: Request, path: string[] | undefined) {
  const s = suffix(path);
  if (s !== "" && s !== "/api/auth") return notFound();
  return withCors(await oauthProviderAuthServerMetadata(auth())(request));
}

export async function openIdConfiguration(request: Request, path: string[] | undefined) {
  const s = suffix(path);
  if (s !== "" && s !== "/api/auth") return notFound();
  return withCors(await oauthProviderOpenIdConfigMetadata(auth())(request));
}
