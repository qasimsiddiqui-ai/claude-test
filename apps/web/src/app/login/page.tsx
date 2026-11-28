import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm, friendlyError } from "@/components/auth/login-form";
import { getSession } from "@/server/auth";
import { getEnv } from "@/server/env";

export const metadata: Metadata = { title: "Sign in" };

/**
 * Only same-site paths, so the login page cannot be used as an open redirect.
 * Browsers drop tabs and newlines when parsing URLs ("/\t/evil" becomes
 * "//evil"), so the value is resolved against a placeholder origin and only its
 * path and query are kept.
 */
function safePath(value: string | string[] | undefined): string {
  const v = Array.isArray(value) ? value[0] : value;
  if (!v || !v.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(v)) return "/";
  try {
    const u = new URL(v, "https://studio.invalid");
    if (u.origin !== "https://studio.invalid") return "/";
    return `${u.pathname}${u.search}${u.hash}` || "/";
  } catch {
    return "/";
  }
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const env = getEnv();
  // A signed authorize request from the MCP OAuth flow (client_id, …, sig): the
  // client sends it with the sign-in so the server resumes the flow afterwards.
  const oauthFlow = typeof params.sig === "string" && typeof params.client_id === "string";
  const callbackURL = safePath(params.callbackURL ?? params.callbackUrl ?? params.next);
  const session = await getSession();
  if (session && !oauthFlow) redirect(callbackURL);

  const error = typeof params.error === "string" ? friendlyError(params.error_description ? String(params.error_description) : params.error) : null;

  return (
    <AuthShell footer="Invite-only. Access is managed by the studio owner.">
      <LoginForm
        callbackURL={callbackURL}
        devLogin={env.ENABLE_DEV_LOGIN === "1"}
        googleEnabled={Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)}
        initialError={error}
        oauthFlow={oauthFlow}
      />
    </AuthShell>
  );
}
