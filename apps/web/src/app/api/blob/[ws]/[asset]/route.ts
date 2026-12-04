// Signed file access. GET streams from R2 (with Range for video seeking);
// PUT stores an upload and marks the asset ready. Links come from signBlobUrl.

import { workspaceRepo } from "@studio/db";
import { verifyBlobUrl } from "@/server/blob";
import { getDb, getEnv } from "@/server/env";
import { ALLOWED_TYPES, baseContentType, completeUpload, needsCheck, storeCheckedUpload } from "@/server/core/media";
import type { AssetKind } from "@studio/contracts";

// Files are served from the app origin. These headers make sure a file is only
// ever treated as the media it claims to be: no sniffing, and a sandbox that
// blocks scripts and same-origin access if one is opened directly (e.g. an SVG).
const SAFE_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'",
  "cross-origin-resource-policy": "cross-origin",
};
const INLINE = /^(image|audio|video)\//;

type Params = { params: Promise<{ ws: string; asset: string }> };

async function load(request: Request, params: Params["params"], op: "get" | "put") {
  const { ws, asset } = await params;
  const env = getEnv();
  const url = new URL(request.url);
  if (!(await verifyBlobUrl(env.BETTER_AUTH_SECRET, op, ws, asset, url.searchParams))) return { error: new Response("Link expired or invalid", { status: 403 }) };
  const repo = workspaceRepo(getDb(env), ws);
  const row = await repo.assets.get(asset);
  if (!row) return { error: new Response("Not found", { status: 404 }) };
  return { env, repo, row, url, ws };
}

export async function GET(request: Request, { params }: Params) {
  const r = await load(request, params, "get");
  if ("error" in r) return r.error;
  const { env, row, url } = r;
  const obj = await env.MEDIA.get(row.r2Key, { range: request.headers, onlyIf: request.headers });
  if (!obj) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  headers.set("accept-ranges", "bytes");
  headers.set("cache-control", "private, max-age=3600");
  headers.set("access-control-allow-origin", "*");
  // Always the type recorded when the asset was created, never anything stored with the bytes.
  headers.set("content-type", row.contentType);
  for (const [k, v] of Object.entries(SAFE_HEADERS)) headers.set(k, v);
  const dl = url.searchParams.get("dl");
  if (dl || !INLINE.test(row.contentType)) {
    const name = (dl ?? row.filename ?? "download").replace(/[^\w.\- ]/g, "_");
    headers.set("content-disposition", `attachment; filename="${name}"`);
  }
  if (!("body" in obj)) return new Response(null, { status: 304, headers });
  const range = obj.range as { offset?: number; length?: number; suffix?: number } | undefined;
  if (range && request.headers.has("range")) {
    const offset = range.offset ?? (range.suffix !== undefined ? obj.size - range.suffix : 0);
    const length = range.length ?? obj.size - offset;
    headers.set("content-range", `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    headers.set("content-length", String(length));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set("content-length", String(obj.size));
  return new Response(obj.body, { headers });
}

export async function PUT(request: Request, { params }: Params) {
  const r = await load(request, params, "put");
  if ("error" in r) return r.error;
  const { env, row, ws } = r;
  if (row.status === "ready") return Response.json({ error: "Already uploaded" }, { status: 409 });
  // The upload must be exactly the type declared (and checked) when the link was issued.
  const contentType = baseContentType(request.headers.get("content-type"));
  if (contentType !== baseContentType(row.contentType)) {
    return Response.json({ error: `Content-Type must be ${row.contentType}` }, { status: 415 });
  }
  const rule = ALLOWED_TYPES[row.kind as AssetKind];
  if (!rule || !rule.types.includes(contentType)) return Response.json({ error: "File type not allowed" }, { status: 415 });
  const declared = Number(request.headers.get("content-length") ?? "");
  if (!Number.isFinite(declared) || declared <= 0) return Response.json({ error: "Content-Length is required" }, { status: 411 });
  if (declared > rule.maxBytes || (row.sizeBytes && declared > row.sizeBytes)) {
    return Response.json({ error: "File larger than allowed for this upload" }, { status: 413 });
  }
  if (!request.body) return Response.json({ error: "Empty body" }, { status: 400 });
  // SVGs, models, tables, sounds and recipes are checked (an SVG sanitised)
  // before anything is stored: buffer them (they are small) and go through the core.
  if (needsCheck(row)) {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength !== declared) return Response.json({ error: "Body length does not match Content-Length" }, { status: 400 });
    const r = await storeCheckedUpload(env, ws, row, bytes);
    if (!r.ok) return Response.json({ error: "The file failed its checks and was not stored.", issues: r.issues }, { status: 422 });
    return Response.json({ ok: true, assetId: row.id, sizeBytes: r.row?.sizeBytes ?? bytes.byteLength, warnings: r.issues.filter((i) => i.severity === "warning") });
  }
  // R2 needs a stream of known length. On Workers, FixedLengthStream gives it one
  // without buffering (and fails if the body is not exactly that long); elsewhere
  // (next dev on Node) buffer the body.
  const Fixed = (globalThis as { FixedLengthStream?: new (n: number) => TransformStream }).FixedLengthStream;
  const body = Fixed ? request.body.pipeThrough(new Fixed(declared)) : await request.arrayBuffer();
  if (body instanceof ArrayBuffer && body.byteLength !== declared) return Response.json({ error: "Body length does not match Content-Length" }, { status: 400 });
  const stored = await env.MEDIA.put(row.r2Key, body, { httpMetadata: { contentType: row.contentType } });
  // Through the core, so the video's step status follows (an upload can finish the Assets step).
  await completeUpload(env, ws, row.id, stored?.size ?? declared);
  return Response.json({ ok: true, assetId: row.id, sizeBytes: stored?.size ?? declared });
}

export async function OPTIONS() {
  return new Response(null, {
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, PUT, OPTIONS",
      "access-control-allow-headers": "content-type, range",
    },
  });
}
