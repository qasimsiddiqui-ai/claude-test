"use client";

import { createAuthClient } from "better-auth/react";
import { organizationClient } from "better-auth/client/plugins";
import { apiKeyClient } from "@better-auth/api-key/client";
import { oauthProviderClient } from "@better-auth/oauth-provider/client";

export const authClient = createAuthClient({
  // oauthProviderClient: on the login page of an MCP OAuth flow (signed query in
  // the URL), sign-in requests carry that query so the server resumes the
  // authorize request after sign-in.
  plugins: [organizationClient(), apiKeyClient(), oauthProviderClient()],
});

export const { signIn, signOut, useSession } = authClient;
