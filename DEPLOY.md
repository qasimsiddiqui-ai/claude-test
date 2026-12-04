# Deploying Shorts Studio

The studio runs on Cloudflare (Workers, D1, R2) at its free `workers.dev` address first; a domain can come later. A worker on any machine makes the voice and renders. You need about 30 minutes.

`scripts/setup.sh` walks through steps 1 to 7 interactively. This page is the same list, for reading or doing by hand, plus the worker and Claude.

## What you need

- A Cloudflare account on the **Workers Paid** plan ($5 a month). The free plan allows 10 ms of CPU per request, which a Next.js app exceeds, and 3 MiB of compressed code; the studio is about 4.1 MiB compressed (`wrangler deploy --dry-run`, December 2026). Paid allows 10 MiB.
- A Google Cloud project, to create the sign-in client.
- Node 22 on the machine you deploy from.

What you create on the way (the rest of this page says how):

| What | Where | Used for |
| --- | --- | --- |
| D1 database `shorts-studio` | Cloudflare | Videos, steps, step notes, workspaces, sign-in |
| R2 bucket `shorts-studio-media` | Cloudflare | Images, voice clips, stills and renders (private; served through signed links) |
| Google OAuth client (Web application) | Google Cloud | Sign-in with Google |
| Secrets `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Cloudflare (`wrangler secret put`) | Sessions, signed file links, Google sign-in |
| `APP_URL`, `OWNER_EMAILS` | `apps/web/wrangler.jsonc` | The public address; who may sign in without an invitation |

## 1. Sign in to Cloudflare

```bash
npm install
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

- `APP_URL`: the public address, no trailing slash. Start with the free address, `https://shorts-studio.<your-subdomain>.workers.dev` (the worker's name is `shorts-studio`; the subdomain is the one `wrangler whoami` and the Workers overview show). A domain on Cloudflare can come later: add a `routes` entry (`{ "pattern": "studio.example.com", "custom_domain": true }`), change `APP_URL`, add the new address to the Google client (step 4) and redeploy.
- `OWNER_EMAILS`: your Google email (comma-separated for several). Owners sign in without an invitation and create workspaces. Everyone else needs an invitation.
- Leave `ENABLE_DEV_LOGIN` at `"0"`.

## 4. Create the Google sign-in client

In Google Cloud Console:

1. **Google Auth Platform → Branding / Audience / Data access** (the OAuth consent screen): app name "Shorts Studio", your email as support and developer contact, user type External, scopes `openid`, `email`, `profile`. While the app is in "Testing", add yourself and your teammates as test users, or publish it.
2. **Clients → Create client**, type **Web application**:
   - Authorized JavaScript origins: `APP_URL` and `http://localhost:3000`
   - Authorized redirect URIs: `APP_URL/api/auth/callback/google` and `http://localhost:3000/api/auth/callback/google`
3. Keep the client ID and secret for step 6.

## 5. Create the tables and deploy

From the repository root:

```bash
(cd apps/web && npx wrangler d1 migrations list DB --remote)   # what will be applied
npm run db:migrate:remote
npm run deploy
```

The migrations are in `packages/db/migrations`:

- `0000_init` and `0001_comment_stage`: the first schema.
- `0002_styles_steps` (milestone 1): renames format and stage to style and step, maps the old images/audio/video stages to Assets/Voice/Preview, adds size, language, pilot and the sound recommendation to videos, approvals to the steps, and the `step_notes` table; it drops the old review checklist and the workspace default voice. On a database that already holds videos, export it first (`npx wrangler d1 export shorts-studio --remote --output backup.sql` in `apps/web`).

`npm run deploy` builds with OpenNext for Cloudflare (`opennextjs-cloudflare build`) and uploads the worker. To check the build and its size without deploying: `npx opennextjs-cloudflare build && npx wrangler deploy --dry-run` in `apps/web`.

## 6. Set the secrets

The worker exists after the first deploy, so the secrets go on it now:

```bash
cd apps/web
openssl rand -base64 32 | tr -d '\n' | npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
```

`BETTER_AUTH_SECRET` also signs file links; changing it later signs everyone out and breaks links already issued.

## 7. Sign in

Open `APP_URL`, sign in with Google and create your workspace. The four first styles (News explainer, Versus, Top N countdown, 3D explainer) are on; **Styles** lists them, and each style's page switches it on or off for the workspace.

## 8. Run a worker

The worker claims voice, stills and render jobs and uploads the results. It runs on any machine that can reach `APP_URL` over HTTPS: a GPU PC, a cloud machine, or this development machine. It connects out only; nothing needs to be opened on your network.

1. In the studio: **Settings → Workers → Add worker**. Copy the key; it is shown once.
2. On the machine: install Node 22, ffmpeg and Chrome's libraries as `apps/worker/README.md` lists, then:

   ```bash
   cp apps/worker/.env.example apps/worker/.env   # STUDIO_URL=APP_URL, STUDIO_API_KEY=the key
   npm run check -w worker                        # prints the config, renderer, styles and voices; ends with OK
   npm run worker
   ```

3. Settings and the sidebar show the worker online within 20 seconds.

Choose the voice and the 3D backend in `apps/worker/.env` to match the machine:

| Machine | `.env` | Voices it reports |
| --- | --- | --- |
| Any machine, CPU is enough (this development machine) | `TTS_PROVIDER=kokoro` with `KOKORO_HOME` pointing at a Python 3.12 venv with Kokoro (install steps in "Voice with Kokoro", `apps/worker/README.md`); `KOKORO_THREADS=2`, `KOKORO_NICE=19`. `CHROMIUM_GL=swangle` without a GPU. | Kokoro's English voices (`kokoro/am_michael`, `bm_george`, `af_heart`, …), about real time per line, with word timings and the transcription check |
| GPU PC with a voice server | `TTS_PROVIDER=http`, and run `apps/tts-server` beside it (`TTS_ENGINE=kokoro`, or `chatterbox` for cloned voices; see its README). `CHROMIUM_GL` empty. | Kokoro or Chatterbox. Word timings are estimated at the clip's pace (the server does not report them) |
| Tests only | `TTS_PROVIDER=fake` | `fake/tone`, `fake/tone-high`, `fake/silence`, with evenly paced word timings |

- `CHROMIUM_GL=swangle` is Chrome's software WebGL: the 3D explainer renders on any machine, several times slower than on a GPU.
- New videos take their style's default voice, which is Kokoro (`kokoro/af_heart`); a `kokoro` worker speaks it. A worker with only `fake` voices cannot: choose a `fake` voice on the video's Script tab (Voice, music and effects) before it reaches Voice.
- The worker starts Kokoro only while it voices lines and stops it after a minute idle; the first line of a job also loads the model (about 10–15 s on a 4-core laptop).
- A machine without a GPU should take one heavy job at a time. The worker already claims one job at a time; on a machine that also runs other renders, start it with `nice -n 19`.
- To run it as a service, see "Run as a service" in `apps/worker/README.md`.

**Protocol version.** The app and the worker speak `PROTOCOL_VERSION` 7 (`packages/contracts`): eight steps, renderers that report the `styles` they draw and the asset kinds they preview, the `asset_still` job (data tables and images too, with an image's credit), the chosen sound in render payloads, and word timings with every voice clip. The app hands no jobs to a worker on another version, so update the worker whenever you deploy a change to `packages/contracts`, `packages/formats` or `packages/renderer-remotion`.

## 9. Connect Claude

Claude drives the steps through the studio's MCP endpoint, `APP_URL/mcp`. **Settings → Connect Claude** shows the address and the commands.

- **Claude Code:** `claude mcp add --transport http shorts-studio APP_URL/mcp`, then `/mcp` in Claude Code and sign in with Google in the browser it opens.
- **claude.ai:** Customize → Connectors → Add custom connector → paste `APP_URL/mcp` → keep "Use Claude's published identity" (automatic client registration is off) → Connect, and sign in with Google.
- **Clients without OAuth:** create a personal key in Settings → Connect Claude and pass `--header "Authorization: Bearer <key>"`.

Sign in from both Claude Code and claude.ai once after the first deploy: that is the check PLAN.md section 15 leaves for the deployed address. Then ask Claude to `list_styles`; it should name the styles (the four legacy ones and the Pixel Machine draft). Claude can ask for approval at the Script and Preview stops but never approves: an owner or admin does that on the video's page.

## Check the deployment

Create a personal key in **Settings → Connect Claude**, then from the repository root:

```bash
STUDIO_URL=https://your-app-url STUDIO_MCP_KEY=ss_... npx tsx scripts/smoke-mcp.ts --images
```

It creates a "Smoke test" video through the MCP endpoint, imports four Wikimedia images, saves a script and queues stills. With a worker running, the stills appear on the video's Preview tab a minute later. Archive the video afterwards.

## Inviting people

**Settings → Members → Invite** creates an invitation link; the studio sends no email, so send the link yourself. The invited person signs in with Google using the invited address. Owners and admins approve stops; members do everything else.

To offer the studio to someone in their own space: create a new workspace (workspace switcher → New workspace), invite them as owner, and attach your worker to it in that workspace's Settings so their jobs run on your machine.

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

Update the worker at the same time when `packages/contracts`, `packages/formats` or `packages/renderer-remotion` changed (see "Protocol version" above); the app warns when a queued render needs a style the online worker does not draw.
