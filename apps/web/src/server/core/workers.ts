// PC workers and personal access keys. Both are Better Auth API keys owned by
// a user; the key's metadata says what it is for.

import { systemRepo, workspaceRepo } from "@studio/db";
import { AccessError, normaliseRole, requireManager, type Ctx } from "../context";
import { getDb, getEnv, type AppEnv } from "../env";
import { createAuth } from "../auth/options";
import { InputError } from "./media";
import { isOnline, type WorkerAuth } from "./jobs";

type KeyKind = "worker" | "mcp";

function bearer(request: Request): string | null {
  const h = request.headers.get("authorization") ?? "";
  if (h.startsWith("Bearer ")) return h.slice(7).trim();
  return request.headers.get("x-api-key");
}

/** Verify a Bearer API key; returns its owner and metadata. */
export async function verifyKey(env: AppEnv, key: string, kind: KeyKind) {
  const auth = createAuth(env, getDb(env));
  const res = await auth.api.verifyApiKey({ body: { key } });
  if (!res.valid || !res.key) return null;
  const meta = (typeof res.key.metadata === "string" ? JSON.parse(res.key.metadata) : res.key.metadata) as { kind?: string } | null;
  if (meta?.kind !== kind) return null;
  return { keyId: res.key.id, userId: res.key.referenceId, name: res.key.name };
}

/** Authenticate a request from the PC worker. */
export async function authenticateWorker(request: Request): Promise<WorkerAuth> {
  const env = getEnv();
  const key = bearer(request);
  if (!key) throw new AccessError("Missing API key.", 401);
  const verified = await verifyKey(env, key, "worker");
  if (!verified) throw new AccessError("Invalid or revoked worker key.", 401);
  const db = getDb(env);
  const sys = systemRepo(db);
  const worker = await sys.workers.byApiKey(verified.keyId);
  if (!worker) throw new AccessError("This key is not registered as a worker.", 401);
  // A worker serves a workspace only while its owner is still a member there.
  const all = await sys.workers.workspaceIds(worker.id);
  const workspaceIds: string[] = [];
  for (const ws of all) {
    if (normaliseRole(await workspaceRepo(db, ws).members.roleOf(worker.ownerUserId))) workspaceIds.push(ws);
  }
  const name = request.headers.get("x-worker-name");
  if (name && name !== worker.name) await sys.workers.touch(worker.id, { name: name.slice(0, 80) });
  return { worker, ownerUserId: worker.ownerUserId, workspaceIds, env };
}

/** Create a worker and its key. The key is returned once and never stored in clear. */
export async function createWorker(ctx: Ctx, name: string) {
  requireManager(ctx);
  if (!name.trim()) throw new InputError("Name the worker, e.g. \"Studio PC\".");
  const auth = createAuth(ctx.env, ctx.db);
  const key = await auth.api.createApiKey({
    body: { userId: ctx.userId, name: `Worker: ${name.trim()}`, metadata: { kind: "worker" }, expiresIn: null },
  });
  const workerId = await systemRepo(ctx.db).workers.create({
    apiKeyId: key.id,
    ownerUserId: ctx.userId,
    name: name.trim(),
    workspaceIds: [ctx.workspaceId],
  });
  await ctx.repo.events.add(ctx.actor, "worker.created", { workerId, name: name.trim() });
  return { workerId, key: key.key };
}

export async function listWorkers(ctx: Ctx) {
  const rows = await ctx.repo.workers.list();
  return rows.map((w) => ({ ...w, online: isOnline(w) }));
}

/** Attach one of your workers to this workspace (e.g. to render for a client's workspace). */
export async function attachWorker(ctx: Ctx, workerId: string) {
  requireManager(ctx);
  const worker = await systemRepo(ctx.db).workers.get(workerId);
  if (!worker || worker.ownerUserId !== ctx.userId) throw new AccessError("You can only attach workers you own.", 403);
  await ctx.repo.workers.attach(workerId);
  await ctx.repo.events.add(ctx.actor, "worker.attached", { workerId });
}

/** Workers the current user owns, across workspaces, for the attach picker. */
export async function myWorkers(ctx: Ctx) {
  const sys = systemRepo(ctx.db);
  const workspaces = await sys.workspacesForUser(ctx.userId);
  const seen = new Map<string, { id: string; name: string }>();
  for (const ws of workspaces) {
    for (const w of await workspaceRepo(ctx.db, ws.id).workers.list()) {
      if (w.ownerUserId === ctx.userId) seen.set(w.id, { id: w.id, name: w.name });
    }
  }
  return [...seen.values()];
}

export async function removeWorker(ctx: Ctx, workerId: string) {
  requireManager(ctx);
  const sys = systemRepo(ctx.db);
  const worker = await sys.workers.get(workerId);
  if (!worker) throw new InputError("Worker not found.");
  if (worker.ownerUserId === ctx.userId) {
    // Owner removes it everywhere; this also revokes its key.
    await sys.workers.remove(workerId);
  } else {
    await ctx.repo.workers.detach(workerId);
  }
  await ctx.repo.events.add(ctx.actor, "worker.removed", { workerId });
}

/** Personal key for MCP clients that cannot do OAuth (sent as a Bearer header). */
export async function createPersonalKey(ctx: Ctx, name: string) {
  const auth = createAuth(ctx.env, ctx.db);
  const key = await auth.api.createApiKey({
    body: { userId: ctx.userId, name: `MCP: ${name.trim() || "personal"}`, metadata: { kind: "mcp" }, expiresIn: 60 * 60 * 24 * 365 },
  });
  return { id: key.id, key: key.key };
}
