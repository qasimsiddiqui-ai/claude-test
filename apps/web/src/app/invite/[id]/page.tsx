import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { AuthShell } from "@/components/auth/auth-shell";
import { AcceptInvitation } from "@/components/auth/accept-invitation";
import { LoginForm } from "@/components/auth/login-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAuth, getSession } from "@/server/auth";
import { getEnv } from "@/server/env";

export const metadata: Metadata = { title: "Invitation" };

export default async function InvitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const env = getEnv();
  const session = await getSession();

  if (!session) {
    return (
      <AuthShell footer="You'll come back here after signing in.">
        <LoginForm
          title="You're invited"
          description="Sign in with the Google account this invitation was sent to."
          callbackURL={`/invite/${encodeURIComponent(id)}`}
          devLogin={env.ENABLE_DEV_LOGIN === "1"}
          googleEnabled={Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)}
          initialError={null}
          oauthFlow={false}
        />
      </AuthShell>
    );
  }

  const invitation = await getAuth()
    .api.getInvitation({ headers: await headers(), query: { id } })
    .catch((e: unknown) => ({ error: e instanceof Error ? e.message : "not found" }) as const);

  if ("error" in invitation || !invitation) {
    return (
      <AuthShell footer={`Signed in as ${session.user.email}`}>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Invitation not available</CardTitle>
            <CardDescription>
              It may have expired, been cancelled or already been used, or it was sent to a different email address than{" "}
              <span className="font-medium text-foreground">{session.user.email}</span>. Ask the person who invited you for a new link.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AcceptFallback />
          </CardContent>
        </Card>
      </AuthShell>
    );
  }

  return (
    <AuthShell footer={`Signed in as ${session.user.email}`}>
      <Card>
        <CardHeader className="text-center">
          <CardTitle className="text-lg">Join {invitation.organizationName}</CardTitle>
          <CardDescription>
            {invitation.inviterEmail} invited you as {invitation.role === "admin" ? "an admin" : `a ${invitation.role}`}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AcceptInvitation invitationId={invitation.id} organizationId={invitation.organizationId} />
        </CardContent>
      </Card>
    </AuthShell>
  );
}

function AcceptFallback() {
  return (
    <Link href="/" className="text-sm font-medium underline underline-offset-4">
      Go to the app
    </Link>
  );
}
