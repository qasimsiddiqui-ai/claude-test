// Who is acting, in which workspace, with which permissions. Every service in
// core/ takes a Ctx, built here from a browser session, an MCP token, an API key
// or a worker key.

import "server-only";
import { redirect } from "next/navigation";
import { systemRepo, workspaceRepo, type Actor, type Database, type WorkspaceRepo } from "@studio/db";
import { getDb, getEnv, type AppEnv } from "./env";
import { getSession } from "./auth";

export type Role = "owner" | "admin" | "member";

export type Ctx = {
  env: AppEnv;
  db: Database;
  repo: WorkspaceRepo;
  workspaceId: string;
  userId: string;
  role: Role;
  actor: Actor & { userId: string };
};

export class AccessError extends Error {
  constructor(
    message: string,
    public status: 401 | 403 | 404 = 403,
  ) {
    super(message);
  }
}

export function normaliseRole(role: string | null | undefined): Role | null {
  if (!role) return null;
  const roles = role.split(",").map((r) => r.trim());
  if (roles.includes("owner")) return "owner";
  if (roles.includes("admin")) return "admin";
  if (roles.includes("member")) return "member";
  return null;
}

/** Build a context for a user in a workspace, checking membership. */
export async function ctxFor(
  userId: string,
  workspaceId: string,
  actorKind: Actor["kind"] = "user",
  env: AppEnv = getEnv(),
): Promise<Ctx> {
  const db = getDb(env);
  const repo = workspaceRepo(db, workspaceId);
  const role = normaliseRole(await repo.members.roleOf(userId));
  if (!role) throw new AccessError("You are not a member of this workspace.", 403);
  return { env, db, repo, workspaceId, userId, role, actor: { kind: actorKind, userId } };
}

export function requireManager(ctx: Ctx) {
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    throw new AccessError("Only workspace owners and admins can do this.", 403);
  }
}

/**
 * For pages and server actions: the signed-in user's context in their active
 * workspace. Redirects to /login when signed out and /onboarding when the user
 * has no workspace yet.
 */
export async function requirePageCtx(): Promise<Ctx & { user: { id: string; name: string; email: string; image?: string | null } }> {
  const session = await getSession();
  if (!session) redirect("/login");
  const env = getEnv();
  const db = getDb(env);
  let workspaceId = (session.session as { activeOrganizationId?: string | null }).activeOrganizationId ?? null;
  const workspaces = await systemRepo(db).workspacesForUser(session.user.id);
  if (!workspaceId || !workspaces.some((w) => w.id === workspaceId)) workspaceId = workspaces[0]?.id ?? null;
  if (!workspaceId) redirect("/onboarding");
  const ctx = await ctxFor(session.user.id, workspaceId, "user", env);
  return { ...ctx, user: session.user };
}

/** For route handlers: like requirePageCtx but throws AccessError instead of redirecting. */
export async function requireApiCtx(): Promise<Ctx> {
  const session = await getSession();
  if (!session) throw new AccessError("Sign in required.", 401);
  const db = getDb();
  let workspaceId = (session.session as { activeOrganizationId?: string | null }).activeOrganizationId ?? null;
  const workspaces = await systemRepo(db).workspacesForUser(session.user.id);
  // Same fallback as pages: a session pointing at a workspace the user left uses their first one.
  if (!workspaceId || !workspaces.some((w) => w.id === workspaceId)) workspaceId = workspaces[0]?.id ?? null;
  if (!workspaceId) throw new AccessError("No workspace.", 403);
  return ctxFor(session.user.id, workspaceId);
}
