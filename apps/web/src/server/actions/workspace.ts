"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { getAuth, getSession } from "../auth";
import { ownerEmails } from "../auth/options";
import { getEnv } from "../env";
import { attempt, type ActionResult } from "./result";

const CreateInput = z.object({
  name: z.string().trim().min(2, "Name needs at least 2 characters.").max(60),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Slug needs at least 2 characters.")
    .max(48)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes."),
});

/** Create a workspace and switch to it. Only owners (OWNER_EMAILS) may. */
export async function createWorkspaceAction(input: { name: string; slug: string }): Promise<ActionResult<{ id: string }>> {
  return attempt(async () => {
    const session = await getSession();
    if (!session) return { ok: false, error: "Sign in first." };
    if (!ownerEmails(getEnv()).includes(session.user.email.toLowerCase())) {
      return { ok: false, error: "Only the app owner can create workspaces. Ask for an invitation instead." };
    }
    const data = CreateInput.parse(input);
    const h = await headers();
    const auth = getAuth();
    const org = await auth.api.createOrganization({ headers: h, body: { name: data.name, slug: data.slug } });
    if (!org) return { ok: false, error: "Could not create the workspace." };
    await auth.api.setActiveOrganization({ headers: h, body: { organizationId: org.id } });
    return { ok: true, id: org.id };
  });
}
