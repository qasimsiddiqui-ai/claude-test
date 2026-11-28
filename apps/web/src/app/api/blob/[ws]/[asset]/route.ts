// Signed file access. GET streams from R2 (with Range for video seeking);
// PUT stores an upload and marks the asset ready. Links come from signBlobUrl.

import { workspaceRepo } from "@studio/db";
import { verifyBlobUrl } from "@/server/blob";
import { getDb, getEnv } from "@/server/env";
import { MAX_UPLOAD_BYTES } from "@/server/core/media";

type Params = { params: Promise<{ ws: string; asset: string }> };

async function load(request: Request, params: Params["params"], op: "get" | "put") {
  const { ws, asset } = await params;
  const env = getEnv();
  const url = new URL(request.url);
  if (!(await verifyBlobUrl(env.BETTER_AUTH_SECRET, op, ws, asset, url.searchParams))) return { error: new Response("Link expired or invalid", { status: 403 }) };
  const repo = workspaceRepo(getDb(env), ws);
  const row = await repo.assets.get(asset);
  if (!row) return { error: new Response("Not found", { status: 404 }) };
  return { env, repo, row, url };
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
  const dl = url.searchParams.get("dl");
  if (dl) headers.set("content-disposition", `attachment; filename="${dl.replace(/[^\w.\- ]/g, "_")}"`);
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
  const { env, repo, row } = r;
  if (row.status === "ready") return Response.json({ error: "Already uploaded" }, { status: 409 });
  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim() || row.contentType;
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BYTES) return Response.json({ error: "File too large" }, { status: 413 });
  if (!request.body) return Response.json({ error: "Empty body" }, { status: 400 });
  // R2 needs a stream of known length. On Workers, FixedLengthStream gives it one
  // without buffering; elsewhere (next dev on Node) buffer the body.
  const Fixed = (globalThis as { FixedLengthStream?: new (n: number) => TransformStream }).FixedLengthStream;
  const body = declared > 0 && Fixed ? request.body.pipeThrough(new Fixed(declared)) : await request.arrayBuffer();
  const stored = await env.MEDIA.put(row.r2Key, body, { httpMetadata: { contentType } });
  await repo.assets.update(row.id, { status: "ready", sizeBytes: stored?.size ?? declared, contentType });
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
