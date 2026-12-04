# Deploying Shorts Studio

The studio runs on Cloudflare (Workers, D1, R2) at its free `workers.dev` address first; a domain can come later. A worker on any machine makes the voice and renders. Claude connects to the studio's MCP endpoint from claude.ai or Claude Code. You need about 45 minutes, plus the worker machine's setup.

`scripts/setup.sh` walks through steps 1 to 7 interactively (`bash scripts/setup.sh`). This page is the same list, for reading or doing by hand, plus the worker, Claude and publishing a style.

## What you need

- A Cloudflare account on the **Workers Paid** plan ($5 a month). The free plan allows 10 ms of CPU per request, which a Next.js app exceeds, and 3 MiB of compressed code; the studio is 4.95 MiB compressed, 22.0 MiB raw (`wrangler deploy --dry-run`, 4 December 2026, milestone 5). Paid allows 10 MiB compressed (Cloudflare's limits page now counts only the uncompressed size, 64 MiB).
- A Google Cloud project, to create the sign-in client.
- Node 22 and git on the machine you deploy from.
- A machine for the worker (any OS; a GPU is optional): Node 22, ffmpeg, Chrome's system libraries, and for the voice Python 3.12 with [uv](https://docs.astral.sh/uv/).

What you create on the way (the rest of this page says how):

| What | Where | Used for |
| --- | --- | --- |
| D1 database `shorts-studio` | Cloudflare | Videos, steps, step notes, the Library, workspaces, sign-in |
| R2 bucket `shorts-studio-media` | Cloudflare | Assets, voice clips, stills and renders (private; served through signed links on the app, so no R2 API token is needed) |
| Google OAuth client (Web application) | Google Cloud | Sign-in with Google |
| Secrets `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Cloudflare (`wrangler secret put`) | Sessions, signed file links, Google sign-in |
| `APP_URL`, `OWNER_EMAILS` | `apps/web/wrangler.jsonc` | The public address; who may sign in without an invitation |
| A worker key | The studio, Settings → Workers | The worker's sign-in |
| A personal key (optional) | The studio, Settings → Connect Claude | MCP clients without OAuth, and the smoke test |

## 1. Sign in to Cloudflare

```bash
git clone <this repository> && cd <it> && git checkout shorts-studio
npm install
npx wrangler login
npx wrangler whoami        # note your account and workers.dev subdomain
```

## 2. Switch on Workers Paid

Cloudflare dashboard → **Workers & Pages → Plans** → Workers Paid. On the Workers overview page, note your `workers.dev` subdomain.

## 3. Create the database and the bucket

```bash
cd apps/web
npx wrangler d1 create shorts-studio
npx wrangler r2 bucket create shorts-studio-media
```

Copy the `database_id` printed by the first command into `apps/web/wrangler.jsonc` (`d1_databases[0].database_id`). The bucket stays private: the app reads and writes it through its `MEDIA` binding and hands out short-lived signed links (`/api/blob/...`) for uploads and playback.

## 4. Choose the address and the owners

In `apps/web/wrangler.jsonc`, under `vars`:

- `APP_URL`: the public address, no trailing slash. Start with the free address, `https://shorts-studio.<your-subdomain>.workers.dev` (the worker's name is `shorts-studio`). A domain on Cloudflare can come later: add a `routes` entry (`{ "pattern": "studio.example.com", "custom_domain": true }`), change `APP_URL`, add the new address to the Google client (step 5) and redeploy.
- `OWNER_EMAILS`: your Google email (comma-separated for several). Owners sign in without an invitation, create workspaces, approve stops and make pilot videos in draft styles. Everyone else needs an invitation.
- Leave `ENABLE_DEV_LOGIN` at `"0"`.

## 5. Create the Google sign-in client

In Google Cloud Console:

1. **Google Auth Platform → Branding / Audience / Data access** (the OAuth consent screen): app name "Shorts Studio", your email as support and developer contact, user type External, scopes `openid`, `email`, `profile`. While the app is in "Testing", add yourself and your teammates as test users, or publish it.
2. **Clients → Create client**, type **Web application**:
   - Authorized JavaScript origins: `APP_URL` and `http://localhost:3000`
   - Authorized redirect URIs: `APP_URL/api/auth/callback/google` and `http://localhost:3000/api/auth/callback/google`
3. Keep the client ID and secret for step 7.

## 6. Create the tables and deploy

From the repository root:

```bash
(cd apps/web && npx wrangler d1 migrations list DB --remote)   # what will be applied
npm run db:migrate:remote
npm run deploy
```

The migrations are in `packages/db/migrations`; a new database gets all four:

- `0000_init`, `0001_comment_stage`: the first schema (Better Auth's tables, videos, assets, jobs, workers, events, comments).
- `0002_styles_steps` (milestone 1): styles and the eight steps with their stops, size, language and pilot flag, the sound recommendation, approvals, `step_notes`.
- `0003_library` (milestone 3): the Library's `library_sounds` and `library_assets`.

Milestones 4 and 5 needed no migration. On a database that already holds videos, export it before migrating (`npx wrangler d1 export shorts-studio --remote --output backup.sql` in `apps/web`).

`npm run deploy` builds with OpenNext for Cloudflare (`opennextjs-cloudflare build`, about 3 minutes) and uploads the worker. To check the build and its size without deploying: `npx opennextjs-cloudflare build && npx wrangler deploy --dry-run` in `apps/web`.

## 7. Set the secrets

The worker exists after the first deploy, so the secrets go on it now:

```bash
cd apps/web
openssl rand -base64 32 | tr -d '\n' | npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
```

`BETTER_AUTH_SECRET` also signs file links; changing it later signs everyone out and breaks links already issued.

Open `APP_URL`, sign in with Google and create your workspace.

**Styles at first sign-in.** The studio has two styles, Pixel Machine and Paper, and both are **drafts**: their pilot videos were made on the development machine, and they wait for you to watch them and publish (see "Publishing a style" below). Until one is published, the Styles page, the new-video form and Claude's `list_styles` say so; owners and admins can make videos in a draft (each one is a pilot), members cannot start a video yet.

## 8. Run a worker

The worker claims voice, stills, render and asset-preview jobs and uploads the results. It runs on any machine that can reach `APP_URL` over HTTPS: a GPU PC, a cloud machine, or a laptop. It connects out only; nothing needs to be opened on your network.

### The key

In the studio: **Settings → Workers → Add worker**, name it and pick the workspaces it serves. Copy the key; it is shown once. It can be revoked from the same page.

### The machine

1. Node 22, ffmpeg, and Chrome's system libraries: the commands per OS are in `apps/worker/README.md` ("Install on the GPU PC"). Then, in a checkout of this repository: `npm install`.
2. The voice, Kokoro-82M (Apache-2.0; CPU is enough, about real time on 2 threads). With [uv](https://docs.astral.sh/uv/):

   ```bash
   mkdir -p ~/.local/share/kokoro-tts && cd ~/.local/share/kokoro-tts
   uv venv --python 3.12 .venv
   # Without an NVIDIA GPU, install CPU-only torch first (a much smaller download); with one, skip this line.
   uv pip install --python .venv torch --index-url https://download.pytorch.org/whl/cpu
   uv pip install --python .venv kokoro==0.9.4 soundfile numpy faster-whisper==1.2.1 \
     "en_core_web_sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl"
   ```

   The first line voiced downloads the model (about 330 MB) and each voice; the transcription model `base.en` (about 140 MB) downloads on the first check.
3. The configuration:

   ```bash
   cp apps/worker/.env.example apps/worker/.env
   ```

   | Variable | Value |
   | --- | --- |
   | `STUDIO_URL` | `APP_URL` |
   | `STUDIO_API_KEY` | the worker key |
   | `WORKER_NAME` | how Settings shows it |
   | `TTS_PROVIDER` | `kokoro` (`http` for `apps/tts-server` on a GPU PC, `fake` for tests) |
   | `KOKORO_HOME` | the folder above (`~/.local/share/kokoro-tts`: its `.venv/bin/python` and `hf-cache/`) |
   | `KOKORO_PYTHON`, `KOKORO_HF_HOME` | only to point at another Python with Kokoro, or another model cache |
   | `KOKORO_THREADS`, `KOKORO_NICE` | `2` and `19`: gentle on a laptop |
   | `KOKORO_STT_MODEL` | `base.en` (the transcription check); `off` skips it |
   | `CHROMIUM_GL` | empty on a machine with a GPU; `swangle` without one (software WebGL: Pixel Machine and Paper's maps and objects need WebGL) |
   | `RENDER_CONCURRENCY` | empty, or `1` on a machine that overheats |

4. Check and start:

   ```bash
   npm run check -w worker    # prints the config, renderer, styles and voices; ends with OK
   npm run worker
   ```

Settings and the sidebar show the worker online within 20 seconds, with the styles it draws and Kokoro's voices (`kokoro/am_michael`, `bm_george`, `af_heart`, …). To run it as a service, see "Run as a service" in `apps/worker/README.md`.

- A machine without a GPU renders slowly: about 13 minutes for a final 102 s Paper video in 9:16 on a 4-core laptop. It takes one job at a time; on a machine that also does other work, start it with `nice -n 19`.
- Renders are uploaded in one request, so the renderer keeps each file under 90 MiB (the app takes 95 MiB): long 16:9 videos get a lower bitrate rather than failing.
- **Protocol version.** The app and the worker speak `PROTOCOL_VERSION` 7 (`packages/contracts`). The app hands no jobs to a worker on another version, so update the worker whenever you deploy a change to `packages/contracts`, `packages/styles` or `packages/renderer-remotion`.

## 9. Connect Claude

Claude drives the steps through the studio's MCP endpoint, `APP_URL/mcp`. **Settings → Connect Claude** shows the address and the commands.

- **claude.ai:** Settings (or Customize) → **Connectors → Add custom connector** → name "Shorts Studio", URL `APP_URL/mcp` → keep "Use Claude's published identity" (automatic client registration is off) → **Connect**, and sign in with Google in the window that opens. In a chat, switch the connector on from the tools menu. Free claude.ai accounts get one custom connector.
- **Claude Code:** `claude mcp add --transport http shorts-studio APP_URL/mcp`, then `/mcp` in Claude Code and sign in with Google in the browser it opens. `--scope project` puts it in `.mcp.json` for the repository.
- **Clients without OAuth:** create a personal key in Settings → Connect Claude and pass `--header "Authorization: Bearer <key>"`.

Sign in from both claude.ai and Claude Code once after the first deploy: that is the check PLAN.md section 15 leaves for the deployed address. Then ask Claude to `list_styles`: it names Pixel Machine and Paper as drafts and says that no style is published yet. Claude can ask for approval at the Script and Preview stops but never approves: an owner or admin does that on the video's page.

## Check the deployment

Create a personal key in **Settings → Connect Claude** (as an owner: Paper is still a draft, so the test video is a pilot), then from the repository root:

```bash
STUDIO_URL=https://your-app-url STUDIO_MCP_KEY=ss_... npx tsx scripts/smoke-mcp.ts --assets
```

It creates a "Smoke test" Paper video through the MCP endpoint, uploads the example's data table, SVG and photo, saves research and the example script, asks for approval at the Script stop and queues stills. With a worker running, the stills appear on the video's Preview tab a few minutes later. Archive the video afterwards (its menu → Archive).

## Publishing a style

A style is published in code (ADR-0001, ADR-0005), after you have watched its pilots:

1. Watch the pilots. Pixel Machine: #15 (9:16), #16 (16:9) and #17 (1:1), the RSA video, and #18, the pin-tumbler lock demo. Paper: #21 (9:16), #22 (16:9) and #23 (1:1), the gold video. They were made on the development machine; the MP4s are in `videos/pilots/*/out/` there (not committed), and the records (specs, step notes, research) in `videos/pilots/`.
2. If something is wrong, say what, and a code change in Claude Code fixes the style (a change of look is a new version; old videos keep theirs).
3. When it is right, change `status: "draft"` to `status: "published"` in the style's `packages/styles/src/<id>/index.ts`, commit, and deploy (`npm run deploy`; the worker does not need updating for this).

A published style is offered to every member, in every workspace that has it switched on (each style's page, or Settings → Styles; a workspace with no list has every published style on). Videos already made in it, the pilots included, keep working as they are.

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

Videos in the four old formats (news, versus, listicle, explainer3d), removed in milestone 5, exist only in local databases: they show as "style no longer available" and can be read and archived.

## Updating

```bash
git pull && npm install
npm run db:migrate:remote     # only when packages/db/migrations changed
npm run deploy
```

Update the worker at the same time when `packages/contracts`, `packages/styles` or `packages/renderer-remotion` changed (see "Protocol version" above); the app warns when a queued render needs a style the online worker does not draw.
