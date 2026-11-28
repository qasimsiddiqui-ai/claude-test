// Signed links to files in R2. The app streams bytes through the Worker with the
// R2 binding, so no R2 S3 credentials are needed. A link names the workspace,
// the asset, the operation and an expiry, signed with HMAC-SHA256.

import type { AppEnv } from "./env";

export type BlobOp = "get" | "put";

async function hmacKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`blob:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function b64url(buf: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function message(op: BlobOp, workspaceId: string, assetId: string, exp: number) {
  return new TextEncoder().encode(`${op}\n${workspaceId}\n${assetId}\n${exp}`);
}

export async function signBlobUrl(
  env: Pick<AppEnv, "APP_URL" | "BETTER_AUTH_SECRET">,
  op: BlobOp,
  workspaceId: string,
  assetId: string,
  ttlSeconds: number,
  opts: { download?: string } = {},
): Promise<string> {
  // Round the expiry up to a bucket so the same file gets the same link for a
  // while: pages that poll keep stable <img>/<video> URLs and the browser cache works.
  const bucket = ttlSeconds >= 30 * 60 ? 15 * 60 : 1;
  const exp = Math.ceil((Math.floor(Date.now() / 1000) + ttlSeconds) / bucket) * bucket;
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env.BETTER_AUTH_SECRET), message(op, workspaceId, assetId, exp));
  const url = new URL(`${env.APP_URL.replace(/\/$/, "")}/api/blob/${workspaceId}/${assetId}`);
  url.searchParams.set("op", op);
  url.searchParams.set("exp", String(exp));
  url.searchParams.set("sig", b64url(sig));
  if (opts.download) url.searchParams.set("dl", opts.download);
  return url.toString();
}

export async function verifyBlobUrl(
  secret: string,
  op: BlobOp,
  workspaceId: string,
  assetId: string,
  params: URLSearchParams,
): Promise<boolean> {
  const exp = Number(params.get("exp"));
  const sig = params.get("sig");
  if (!sig || !Number.isFinite(exp) || exp < Date.now() / 1000 || params.get("op") !== op) return false;
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = Uint8Array.from(atob(sig.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((sig.length + 3) % 4)), (c) => c.charCodeAt(0));
  } catch {
    return false; // not base64url
  }
  return crypto.subtle.verify("HMAC", await hmacKey(secret), raw, message(op, workspaceId, assetId, exp));
}
