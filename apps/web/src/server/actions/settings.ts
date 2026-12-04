"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { requireManager, requirePageCtx } from "../context";
import { getAuth } from "../auth";
import { appUrl } from "../env";
import { setEnabledStyles, setStyleEnabled } from "../core/styles";
import { attachWorker, createPersonalKey, createWorker, removeWorker } from "../core/workers";
import { attempt, type ActionResult } from "./result";

const Role = z.enum(["member", "admin", "owner"]);

// ------------------------------------------------------------------ members

export async function inviteMemberAction(input: { email: string; role: string }): Promise<ActionResult<{ invitationId: string; link: string }>> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    requireManager(ctx);
    const email = z.string().trim().toLowerCase().email("Enter a valid email address.").parse(input.email);
    const role = Role.exclude(["owner"]).parse(input.role);
    const inv = await getAuth().api.createInvitation({
      headers: await headers(),
      body: { email, role, organizationId: ctx.workspaceId, resend: true },
    });
    revalidatePath("/settings");
    return { ok: true, invitationId: inv.id, link: `${appUrl(ctx.env)}/invite/${inv.id}` };
  });
}

export async function cancelInvitationAction(invitationId: string): Promise<ActionResult> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    requireManager(ctx);
    await getAuth().api.cancelInvitation({ headers: await headers(), body: { invitationId } });
    revalidatePath("/settings");
    return { ok: true };
  });
}

export async function updateMemberRoleAction(input: { memberId: string; role: string }): Promise<ActionResult> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    requireManager(ctx);
    const role = Role.parse(input.role);
    await getAuth().api.updateMemberRole({
      headers: await headers(),
      body: { memberId: input.memberId, role, organizationId: ctx.workspaceId },
    });
    revalidatePath("/settings");
    return { ok: true };
  });
}

export async function removeMemberAction(memberId: string): Promise<ActionResult> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    requireManager(ctx);
    await getAuth().api.removeMember({
      headers: await headers(),
      body: { memberIdOrEmail: memberId, organizationId: ctx.workspaceId },
    });
    revalidatePath("/settings");
    return { ok: true };
  });
}

// ------------------------------------------------------------------ workers

export async function createWorkerAction(name: string): Promise<ActionResult<{ workerId: string; key: string }>> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    const res = await createWorker(ctx, z.string().trim().min(1, "Name the worker, e.g. \"Studio PC\".").max(80).parse(name));
    revalidatePath("/settings");
    return { ok: true, ...res };
  });
}

export async function attachWorkerAction(workerId: string): Promise<ActionResult> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    await attachWorker(ctx, workerId);
    revalidatePath("/settings");
    return { ok: true };
  });
}

export async function removeWorkerAction(workerId: string): Promise<ActionResult> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    await removeWorker(ctx, workerId);
    revalidatePath("/settings");
    return { ok: true };
  });
}

// ------------------------------------------------------------------ styles

export async function setEnabledStylesAction(styleIds: string[]): Promise<ActionResult> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    await setEnabledStyles(ctx, z.array(z.string()).parse(styleIds));
    revalidatePath("/settings");
    revalidatePath("/board");
    revalidatePath("/styles");
    return { ok: true };
  });
}

/** The switch on a style's page: one style on or off for this workspace (owners and admins). */
export async function setStyleEnabledAction(styleId: string, on: boolean): Promise<ActionResult> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    await setStyleEnabled(ctx, z.string().min(1).max(100).parse(styleId), z.boolean().parse(on));
    revalidatePath("/settings");
    revalidatePath("/styles", "layout");
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

// ------------------------------------------------------------------ Claude

export async function createPersonalKeyAction(name: string): Promise<ActionResult<{ key: string }>> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    const res = await createPersonalKey(ctx, z.string().max(60).parse(name ?? ""));
    return { ok: true, key: res.key };
  });
}
