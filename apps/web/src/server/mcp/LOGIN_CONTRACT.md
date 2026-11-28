# What the MCP OAuth flow needs from `/login`

Owner of `/login`: the UI agent. Owner of this contract: the MCP server (`src/server/mcp`).

## How the flow reaches `/login`

An MCP client (Claude Code, claude.ai) sends the user to
`/api/auth/oauth2/authorize?...`. When there is no session, Better Auth's
oauth-provider redirects to:

```
/login?response_type=code&client_id=…&redirect_uri=…&scope=…&state=…&code_challenge=…&resource=…&exp=…&ba_iat=…&ba_param=…&sig=…
```

All those parameters together are the **signed OAuth query** (`sig` is an HMAC
over them). The login page does not need to parse them. It must hand them back
when the user signs in.

## Requirements

1. **Send the signed query with every sign-in request.** Add Better Auth's client
   plugin to the auth client, and it does this for you on every POST (email,
   social, anything):

   ```ts
   // src/lib/auth-client.ts
   import { oauthProviderClient } from "@better-auth/oauth-provider/client";
   export const authClient = createAuthClient({
     plugins: [organizationClient(), apiKeyClient(), oauthProviderClient()],
   });
   ```

   The plugin reads `window.location.search`, keeps only the signed parameters,
   and adds `oauth_query` to the request body. Without the plugin, send it by hand:
   `oauth_query: window.location.search.slice(1)` in the JSON body.

2. **Follow the redirect that sign-in returns.** With an `oauth_query`, a
   successful email sign-in answers `{ "redirect": true, "url": "/oauth/consent?…" }`
   (or the client's `redirect_uri` with `?code=…` once consent has been given).
   The page must navigate to `url` (`window.location.href = data.url`) **instead
   of** its normal post-login navigation (dashboard, `callbackURL`). Example:

   ```ts
   const { data, error } = await authClient.signIn.email({ email, password });
   if (data && "url" in data && data.url) { window.location.href = data.url; return; }
   router.push("/");
   ```

3. **Google sign-in** (`authClient.signIn.social({ provider: "google", callbackURL })`):
   with the plugin, `oauth_query` is sent with the request; Better Auth stores it
   in the OAuth state and, after Google's callback, continues the authorization
   on the server and redirects straight to the consent page. Nothing else is
   needed, but **do not drop the page's query string** before calling
   `signIn.social` (e.g. no `router.replace("/login")` that strips it).

4. **Already signed in?** If `/login` is opened with a `sig` parameter while a
   session exists (e.g. `prompt=login`, or the "Use another account" link on the
   consent page), it must still show the sign-in form, not bounce to the
   dashboard. A cheap rule: when `sig` is present in the URL, never auto-redirect
   away from `/login`.

5. **Keep the query on any in-page navigation** (switching between "sign in"
   and an invitation/sign-up view, error retries): carry `location.search` along.

6. **Invite-only errors** should show as usual; the OAuth request simply ends
   there.

## What is already done on the MCP side

- `/oauth/consent` (this agent): shows the client, scopes, the signed-in user
  and their workspaces, and posts Allow/Deny to `/api/auth/oauth2/consent`.
  When the session has expired it redirects to `/login?<same signed query>`, so
  requirement 1 resumes the flow after sign-in.
- Verified with curl: `POST /api/auth/sign-in/email` with `oauth_query` returns
  `{"redirect":true,"url":"/oauth/consent?…"}`, and the rest of the flow
  completes (consent → code → token → `/mcp`).
