"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { listFormats } from "@studio/formats";
import { requireManager, requirePageCtx } from "../context";
import { getAuth } from "../auth";
import { appUrl } from "../env";
import { SILENT_PROVIDER } from "../core/state";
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

// ------------------------------------------------------------------ formats & voice

export async function setEnabledFormatsAction(formatIds: string[]): Promise<ActionResult> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    requireManager(ctx);
    const known = new Set(listFormats().map((f) => f.id));
    const ids = z.array(z.string()).parse(formatIds).filter((id) => known.has(id));
    if (ids.length === 0) return { ok: false, error: "Keep at least one format switched on." };
    await ctx.repo.settings.upsert({ enabledFormats: ids });
    revalidatePath("/settings");
    revalidatePath("/board");
    return { ok: true };
  });
}

const VoiceInput = z.object({ provider: z.string().trim().min(1), voiceId: z.string().trim() });

export async function setDefaultVoiceAction(input: { provider: string; voiceId: string } | null): Promise<ActionResult> {
  const ctx = await requirePageCtx();
  return attempt(async () => {
    requireManager(ctx);
    if (input === null) {
      await ctx.repo.settings.upsert({ defaultVoice: null });
    } else {
      const v = VoiceInput.parse(input);
      if (v.provider === SILENT_PROVIDER) {
        await ctx.repo.settings.upsert({ defaultVoice: { provider: SILENT_PROVIDER, voiceId: "none" } });
      } else {
        if (!v.voiceId) return { ok: false, error: "Pick a voice." };
        await ctx.repo.settings.upsert({ defaultVoice: { provider: v.provider, voiceId: v.voiceId } });
      }
    }
    revalidatePath("/settings");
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
