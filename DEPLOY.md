# Deploying Shorts Studio

The app runs on Cloudflare (Workers, D1, R2). The worker and the voice server run on the GPU PC. You need about 30 minutes.

`scripts/setup.sh` walks through steps 1 to 6 interactively. This page is the same list, for reading or doing by hand.

## What you need

- A Cloudflare account on the **Workers Paid** plan ($5 a month). The free plan allows 10 ms of CPU per request, which a Next.js app exceeds.
- A Google Cloud project, to create the sign-in client.
- Node 22 on the machine you deploy from.

## 1. Sign in to Cloudflare

```bash
npx wrangler login
npx wrangler whoami        # note your account and workers.dev subdomain
```

## 2. Create the database and the bucket

```bash
cd apps/web
npx wrangler d1 create shorts-studio
npx wrangler r2 bucket create shorts-studio-media
```

Copy the `database_id` printed by the first command into `apps/web/wrangler.jsonc` (`d1_databases[0].database_id`).

## 3. Choose the address and the owners

In `apps/web/wrangler.jsonc`, under `vars`:

- `APP_URL`: the public address, no trailing slash. Without a domain it is `https://shorts-studio.<your-subdomain>.workers.dev`. With a domain on Cloudflare, add a `routes` entry (`{ "pattern": "studio.example.com", "custom_domain": true }`) and use `https://studio.example.com`.
- `OWNER_EMAILS`: your Google email (comma-separated for several). Owners can sign in without an invitation and create workspaces. Everyone else needs an invitation.
- Leave `ENABLE_DEV_LOGIN` at `"0"`.

## 4. Create the Google sign-in client

In Google Cloud Console:

1. **APIs & Services → OAuth consent screen**: user type External, app name "Shorts Studio", your email as support and developer contact. Scopes: `openid`, `email`, `profile`. While the app is in "Testing", add yourself and your teammates as test users, or publish it.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**:
   - Authorized JavaScript origins: `APP_URL` and `http://localhost:3000`
   - Authorized redirect URIs: `APP_URL/api/auth/callback/google` and `http://localhost:3000/api/auth/callback/google`
3. Keep the client ID and secret for the next step.

## 5. Set the secrets

```bash
cd apps/web
openssl rand -base64 32 | npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
```

`BETTER_AUTH_SECRET` also signs file links; changing it later signs everyone out and breaks links already issued.

## 6. Create the tables and deploy

From the repository root:

```bash
npm install
npm run db:migrate:remote
npm run deploy
```

Open `APP_URL`, sign in with Google, and create your workspace.

## 7. Set up the GPU PC

1. In the app: **Settings → Workers → Add worker**. Copy the key; it is shown once.
2. On the PC: follow `apps/worker/README.md` (Node 22, ffmpeg, Chrome libraries, then `STUDIO_URL` and `STUDIO_API_KEY`) and `apps/tts-server/README.md` (the voice model).
3. When the worker runs, the Overview shows "PC online".

## 8. Connect Claude

**Settings → Connect Claude** shows the address and commands. In short:

- Claude Code: `claude mcp add --transport http shorts-studio APP_URL/mcp`, then `/mcp` in Claude Code to sign in.
- claude.ai: Customize → Connectors → Add custom connector → paste `APP_URL/mcp` → keep "Use Claude's published identity".
- Fallback for clients without OAuth: create a personal key in Settings and pass `--header "Authorization: Bearer <key>"`.

## Check the deployment

Create a personal key in **Settings → Connect Claude**, then from the repository root:

```bash
STUDIO_URL=https://your-app-url STUDIO_MCP_KEY=ss_... npx tsx scripts/smoke-mcp.ts --images
```

It creates a "Smoke test" video through the MCP endpoint, imports four Wikimedia images, saves a script and queues stills. With the worker running, the stills appear on the video page a minute later. Archive the video afterwards.

## Inviting people

**Settings → Members → Invite** creates an invitation link; the app sends no email, so send the link yourself. The invited person signs in with Google using the invited address.

To offer the tool to someone in their own space: create a new workspace (workspace switcher → New workspace), invite them as owner, and attach your worker to it in that workspace's Settings so their jobs run on your PC.

## Local development

```bash
npm install
cp apps/web/.dev.vars.example apps/web/.dev.vars   # set OWNER_EMAILS; ENABLE_DEV_LOGIN=1 gives email+password sign-in
npm run db:migrate:local
npm run dev                                        # http://localhost:3000
```

Local D1 and R2 data live in `.wrangler/state/` at the repo root (outside `apps/web`, so database writes do not make the dev server reload pages). To try the production bundle locally: `npm run preview -w web`.

## Updating

```bash
git pull && npm install
npm run db:migrate:remote     # only when packages/db/migrations changed
npm run deploy
```

Update the worker on the PC at the same time when `packages/contracts`, `packages/formats` or `packages/renderer-remotion` changed; the app warns when a queued render needs a style the online worker does not have, and hands no jobs to a worker on another `PROTOCOL_VERSION`.
