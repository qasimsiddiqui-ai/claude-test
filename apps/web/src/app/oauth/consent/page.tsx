// OAuth consent for MCP clients (Claude Code, claude.ai). Better Auth's
// /oauth2/authorize redirects here with a signed copy of the authorization
// request; Allow/Deny posts it back to /api/auth/oauth2/consent.

import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { systemRepo } from "@studio/db";
import { AppWindowIcon, CheckIcon, ClapperboardIcon, KeyRoundIcon, LayersIcon, TriangleAlertIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { getAuth, getSession } from "@/server/auth";
import { getDb, getEnv } from "@/server/env";
import { ConsentActions } from "./consent-actions";

export const metadata: Metadata = { title: "Connect an app" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const SCOPE_TEXT: Record<string, string> = {
  openid: "Know which Shorts Studio account you are",
  profile: "See your name and profile picture",
  email: "See your email address",
  offline_access: "Stay connected without asking you again each time",
};

function toQuery(sp: Record<string, string | string[] | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (Array.isArray(v)) for (const x of v) q.append(k, x);
    else if (v !== undefined) q.append(k, v);
  }
  return q;
}

function hostOf(url: string | null | undefined) {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/40 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2 text-sm font-medium text-muted-foreground">
          <ClapperboardIcon className="size-4" />
          Shorts Studio
        </div>
        {children}
      </div>
    </main>
  );
}

function Problem({ title, body }: { title: string; body: string }) {
  return (
    <Shell>
      <Card>
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <TriangleAlertIcon className="size-5" />
          </div>
          <CardTitle className="text-lg">{title}</CardTitle>
          <CardDescription>{body}</CardDescription>
        </CardHeader>
      </Card>
    </Shell>
  );
}

export default async function ConsentPage({ searchParams }: Props) {
  const query = toQuery(await searchParams);
  const oauthQuery = query.toString();
  const clientId = query.get("client_id");
  if (!clientId || !query.get("sig")) {
    return <Problem title="Nothing to approve" body="Open this page from the app you are connecting (Claude Code or claude.ai), not directly." />;
  }

  const session = await getSession();
  // Signed out (session expired between login and consent): sign in again; the login page resumes this request.
  if (!session) redirect(`/login?${oauthQuery}`);

  const env = getEnv();
  if (!(await verifyOAuthQueryParams(oauthQuery, env.BETTER_AUTH_SECRET))) {
    return <Problem title="This request has expired" body="Go back to the app you were connecting and start the connection again." />;
  }

  const auth = getAuth();
  const client = await auth.api
    .getOAuthClientPublic({ query: { client_id: clientId }, headers: await headers() })
    .catch(() => null);
  const clientName = client?.client_name?.trim() || "An app";
  const clientHost = hostOf(client?.client_uri) ?? hostOf(clientId.startsWith("https://") ? clientId : null);
  const redirectHost = hostOf(query.get("redirect_uri"));
  const scopes = (query.get("scope") ?? "").split(" ").filter(Boolean);
  const workspaces = await systemRepo(getDb(env)).workspacesForUser(session.user.id);
  const user = session.user;
  const initials = (user.name || user.email).split(/\s+/).map((p) => p[0]?.toUpperCase()).slice(0, 2).join("");

  return (
    <Shell>
      <Card>
        <CardHeader className="gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/10">
              {client?.logo_uri ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={client.logo_uri} alt="" className="size-full object-cover" />
              ) : (
                <AppWindowIcon className="size-5 text-muted-foreground" />
              )}
            </div>
            <div className="min-w-0">
              <CardTitle className="text-lg leading-tight">
                {clientName} wants to access your Shorts Studio workspaces
              </CardTitle>
              {clientHost && <CardDescription className="truncate">{clientHost}</CardDescription>}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="flex items-center gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
            <Avatar size="sm">
              {user.image && <AvatarImage src={user.image} alt="" />}
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 text-sm">
              <div className="truncate font-medium">{user.name}</div>
              <div className="truncate text-muted-foreground">{user.email}</div>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-sm font-medium">It will be able to</p>
            <ul className="space-y-2 text-sm">
              <li className="flex gap-2.5">
                <ClapperboardIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span>
                  Read and edit videos as you: research, scripts, images, comments, moving cards and queueing work on the
                  PC. Changes show as <span className="font-medium">via Claude</span> in the activity log.
                </span>
              </li>
              {scopes.map((s) => (
                <li key={s} className="flex gap-2.5">
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span>{SCOPE_TEXT[s] ?? s}</span>
                </li>
              ))}
            </ul>
          </div>

          <Separator />

          <div className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-medium">
              <LayersIcon className="size-4 text-muted-foreground" />
              Workspaces it can reach
            </p>
            {workspaces.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {workspaces.map((w) => (
                  <li key={w.id} className="rounded-md border bg-background px-2 py-0.5 text-xs">
                    {w.name}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">You are not in any workspace yet.</p>
            )}
            <p className="text-xs text-muted-foreground">
              Only the workspaces you belong to, with your role. It cannot manage members, workers or settings beyond what you can.
            </p>
          </div>

          {redirectHost && (
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <KeyRoundIcon className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Allowing sends a sign-in code to <span className="font-medium text-foreground">{redirectHost}</span>. You can
                disconnect it at any time by signing out of the connector there.
              </span>
            </p>
          )}
        </CardContent>

        <CardFooter>
          <ConsentActions oauthQuery={oauthQuery} clientName={clientName} />
        </CardFooter>
      </Card>
      <p className="mt-4 text-center text-xs text-muted-foreground">
        Not {user.email}?{" "}
        <a className="underline underline-offset-4 hover:text-foreground" href={`/login?${oauthQuery}`}>
          Use another account
        </a>
      </p>
    </Shell>
  );
}
