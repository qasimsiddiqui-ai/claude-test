import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MailIcon } from "lucide-react";
import { systemRepo } from "@studio/db";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { AuthShell } from "@/components/auth/auth-shell";
import { OnboardingCreate, SignOutButton } from "@/components/auth/onboarding-form";
import { getAuth, getSession } from "@/server/auth";
import { ownerEmails } from "@/server/auth/options";
import { getDb, getEnv } from "@/server/env";

export const metadata: Metadata = { title: "Get started" };

export default async function OnboardingPage() {
  const session = await getSession();
  if (!session) redirect("/login?callbackURL=/onboarding");
  const env = getEnv();
  const workspaces = await systemRepo(getDb(env)).workspacesForUser(session.user.id);
  if (workspaces.length > 0) redirect("/");

  const isOwner = ownerEmails(env).includes(session.user.email.toLowerCase());
  const firstName = session.user.name?.split(" ")[0] || "there";

  if (isOwner) {
    return (
      <AuthShell footer={`Signed in as ${session.user.email}`}>
        <OnboardingCreate firstName={firstName} />
      </AuthShell>
    );
  }

  // Server-side form (no headers): trusted lookup by the signed-in user's own
  // email, so it also works for accounts whose email is not marked verified.
  const invitations = await getAuth()
    .api.listUserInvitations({ query: { email: session.user.email } })
    .then((list) => list.filter((i) => i.status === "pending" && new Date(i.expiresAt).getTime() > Date.now()))
    .catch(() => []);

  return (
    <AuthShell footer={`Signed in as ${session.user.email}`}>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{invitations.length ? "You have an invitation" : "Ask for an invitation"}</CardTitle>
          <CardDescription>
            {invitations.length
              ? "Accept it to open the workspace's board."
              : "You are signed in, but not a member of any workspace yet. Ask the studio owner to invite this email address, then open the link they send you."}
          </CardDescription>
        </CardHeader>
        {invitations.length ? (
          <CardContent className="flex flex-col gap-2">
            {invitations.map((inv) => (
              <div key={inv.id} className="flex items-center gap-3 rounded-lg border px-3 py-2">
                <MailIcon className="size-4 text-muted-foreground" />
                <span className="flex-1 truncate text-sm">
                  {"organizationName" in inv && typeof inv.organizationName === "string" ? inv.organizationName : "A workspace"}
                  <span className="text-muted-foreground"> · {inv.role}</span>
                </span>
                <Button size="sm" nativeButton={false} render={<Link href={`/invite/${inv.id}`} />}>
                  Open
                </Button>
              </div>
            ))}
          </CardContent>
        ) : null}
        <CardFooter className="justify-end">
          <SignOutButton variant="outline" />
        </CardFooter>
      </Card>
    </AuthShell>
  );
}
