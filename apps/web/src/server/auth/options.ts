// Better Auth configuration. Built per request environment because Cloudflare
// bindings (D1) and secrets only exist at request time.
//
// Plugins:
//  - organization: workspaces, members, invitations (invite links shown in the UI; no email provider)
//  - apiKey: keys for the PC worker and for personal MCP access (Bearer header)
//  - jwt + mcp + cimd: OAuth 2.1 sign-in for MCP clients (Claude Code, claude.ai)
//  - nextCookies: lets server actions set auth cookies (must stay last)

import { betterAuth, type BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import { jwt, organization } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { apiKey } from "@better-auth/api-key";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import type { Database } from "@studio/db";
import { isEmailAllowedToSignIn, firstWorkspaceIdForUser } from "@studio/db";
import * as authSchema from "@studio/db/auth-schema";

export type AuthEnv = {
  APP_URL: string;
  BETTER_AUTH_SECRET: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  OWNER_EMAILS?: string;
  ENABLE_DEV_LOGIN?: string;
};

export function ownerEmails(env: Pick<AuthEnv, "OWNER_EMAILS">): string[] {
  return (env.OWNER_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export const API_KEY_PREFIX = "ss_";

export function isLocalUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost");
  } catch {
    return false;
  }
}

export function buildAuthOptions(env: AuthEnv, db: Database) {
  const appUrl = env.APP_URL.replace(/\/$/, "");
  const owners = ownerEmails(env);
  // Email+password sign-in skips proof of email ownership, so it only ever runs on a local address.
  const devLogin = env.ENABLE_DEV_LOGIN === "1" && isLocalUrl(appUrl);
  if (env.ENABLE_DEV_LOGIN === "1" && !devLogin) {
    console.error("ENABLE_DEV_LOGIN=1 is ignored: APP_URL is not a localhost address.");
  }

  return {
    appName: "Shorts Studio",
    baseURL: appUrl,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "sqlite", schema: authSchema }),
    trustedOrigins: [appUrl],
    emailAndPassword: { enabled: devLogin },
    socialProviders:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
              prompt: "select_account",
            },
          }
        : undefined,
    // OAuth tokens endpoint of the jwt plugin is replaced by the MCP provider's.
    disabledPaths: ["/token"],
    databaseHooks: {
      user: {
        create: {
          // Invite-only: owners, allowlisted emails, or someone with a pending invitation.
          before: async (user) => {
            const email = user.email.toLowerCase();
            const allowed = owners.includes(email) || (await isEmailAllowedToSignIn(db, email));
            if (!allowed) {
              throw new APIError("FORBIDDEN", {
                message: "This app is invite-only. Ask the owner for an invitation.",
              });
            }
            return { data: { ...user, email } };
          },
        },
      },
      session: {
        create: {
          // Open the user's first workspace by default.
          before: async (session) => {
            const workspaceId = await firstWorkspaceIdForUser(db, session.userId);
            return { data: { ...session, activeOrganizationId: workspaceId } };
          },
        },
      },
    },
    plugins: [
      organization({
        // Only owners create workspaces (their own, or one to offer to someone else).
        allowUserToCreateOrganization: async (user) => owners.includes(user.email.toLowerCase()),
        invitationExpiresIn: 60 * 60 * 24 * 7,
        // Accepting an invitation needs a verified email (Google accounts are), so an
        // unverified account cannot claim someone else's invitation.
        requireEmailVerificationOnInvitation: !devLogin,
        // No email provider: the UI shows the invitation link to copy and send.
        sendInvitationEmail: async () => {},
      }),
      apiKey({
        defaultPrefix: API_KEY_PREFIX,
        enableMetadata: true,
        // Worker and MCP keys make many requests; the default is 10 per day.
        rateLimit: { enabled: false },
        // Keys made from the browser expire after a year unless the server says otherwise (worker keys).
        keyExpiration: { defaultExpiresIn: 60 * 60 * 24 * 365 },
        apiKeyHeaders: ["x-api-key"],
        customAPIKeyGetter: (ctx) => {
          const header = ctx.headers?.get("authorization") ?? "";
          const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
          if (bearer.startsWith(API_KEY_PREFIX)) return bearer;
          return ctx.headers?.get("x-api-key") ?? null;
        },
      }),
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        loginPage: "/login",
        consentPage: "/oauth/consent",
        resource: `${appUrl}/mcp`,
        // Claude Code registers itself dynamically; claude.ai can also use its published identity (CIMD).
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        // Claude Code registers without application_type and an http://localhost:<port>/callback
        // redirect. "web" (the default) rejects that; "infer" treats loopback/custom-scheme
        // redirects as native clients without loosening the rules for web clients.
        clientRegistrationDefaultApplicationType: "infer",
      }),
      cimd({
        // Workers' fetch with `global_fetch_strictly_public` refuses private addresses.
        fetchClientMetadataResource: (input, init) => fetch(input, { ...init, redirect: "manual" }),
        metadataProfile: "mcp-2026-07-28",
      }),
      nextCookies(),
    ],
  } satisfies BetterAuthOptions;
}

export function createAuth(env: AuthEnv, db: Database) {
  return betterAuth(buildAuthOptions(env, db));
}

export type Auth = ReturnType<typeof createAuth>;
