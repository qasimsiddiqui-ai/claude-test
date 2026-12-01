# Shorts Studio: plan

A web app that runs the production of each short video as a ticket on a kanban board, from idea to final MP4. The app runs on Cloudflare and holds the state. Research and scripting are done by Claude (Claude Code or claude.ai) through an MCP server that the app exposes. A worker on your GPU PC makes the voice and renders the video whenever the PC is on.

Status: steps 1 to 5 of the build order are implemented on this branch; nothing is deployed yet (see DEPLOY.md). Revision 2, 2026-11-27: moved from Supabase to Cloudflare, Better Auth, an MCP server, workspaces and many formats. Revision 3, 2026-11-28: Kokoro is the default voice (Chatterbox was archived); files are served through signed links on the app instead of R2 presigned URLs, so no R2 API token is needed.

## 1. What you get

- Sign in with Google. Invite-only.
- **Workspaces.** You start with one. Two or three teammates can join it, or a person you offer the tool to gets a workspace of their own with a separate board and separate files.
- **Overview** (home): what is in the pipeline, what is waiting for the PC, what failed, what was finished this week.
- **Board**: one card per video, seven columns: Idea, Research, Script, Images, Audio, Video, Final.
- **MCP server**: Claude Code and claude.ai connect to the app, read a ticket, save research and a script into it, look at the rendered stills and move the card.
- **Worker on the GPU PC**: picks up queued voice and render jobs, uploads results to R2, reports progress to the board.
- **Many formats**: each video format is a self-contained folder. Adding one does not touch the pipeline.
- **Renderer behind one interface**: Remotion is the first renderer. Replacing it touches one package.

## 2. Decisions and why

| Topic | Choice | Why |
|---|---|---|
| Hosting | Cloudflare Workers, Next.js 16 through OpenNext (`@opennextjs/cloudflare`) | You asked for Cloudflare and Next. OpenNext supports every Next 16 release. Create with `npm create cloudflare@latest -- <name> --framework=next --platform=workers`. |
| Database | D1 (SQLite), with Drizzle for schema and migrations | One database, managed by Cloudflare, reached through a binding. |
| Files | R2, private bucket | 10 GB free, no download fees. Uploads and playback go through short-lived links signed by the app, which streams bytes through the R2 binding (95 MB per upload, Workers' request limit; renders are 4 to 13 MB). |
| Auth | Better Auth: Google login, `organization` plugin, `apiKey` plugin, `mcp` plugin (built on `oauth-provider`, with `jwt` and `cimd`) | Runs inside the app on D1. The plugins give us workspaces with invitations, keys for the PC worker and for personal MCP access, and the OAuth sign-in that MCP clients need (dynamic registration for Claude Code, client metadata documents for claude.ai). The API-key plugin's default limit of 10 requests a day per key is turned off; the worker makes thousands. |
| Claude connection | MCP endpoint at `/mcp` in the same app | One deploy, same data rules as the web UI. Claude Code and claude.ai both speak remote MCP over HTTPS. |
| Dashboard shell | shadcn block `dashboard-01` | Official block: sidebar, header, stat cards, chart, table. `npx shadcn add dashboard-01`. |
| Kanban | Dice UI kanban, `npx shadcn@latest add @diceui/kanban` | shadcn has no official kanban block. Dice UI's is free, built on dnd-kit, keyboard accessible. |
| Video | Remotion, run only by the PC worker | Your `shorts-remotion` code on `remotion-shorts-test` is the starting point. |
| Voice | A local model on the GPU PC, behind a provider interface | Free per clip, and the GPU is there. Kokoro by default; Chatterbox optional for cloned voices (section 9). |
| Jobs | A `jobs` table in D1, claimed by the worker over HTTPS | The board has to show the queue anyway, so the table is the queue. Cloudflare Queues would add a second place to look. |
| Live updates | Polling every few seconds to start | D1 has no change feed. For four people polling is enough. A Durable Object with WebSockets replaces it later without changing the data. |
| Repo | npm workspaces on this empty branch | npm is installed here; pnpm is not. |

## 3. How the pieces fit

```mermaid
flowchart LR
  subgraph CF[Cloudflare]
    WEB[Next.js app<br/>UI, API, MCP endpoint]
    DB[(D1<br/>tickets, jobs, users)]
    R2[(R2<br/>images, audio, renders)]
  end
  subgraph PC[GPU PC, when it is on]
    WK[Worker]
    TTS[Voice model]
    RN[Renderer: Remotion]
  end
  YOU((You and team)) -->|Google login| WEB
  CL[Claude Code<br/>claude.ai] -->|MCP, signed in as you| WEB
  WEB <--> DB
  WEB -->|R2 binding| R2
  WK -->|API key: claim job, report progress| WEB
  WK -->|signed links: download, upload| WEB
  WK --> TTS
  WK --> RN
```

Everything goes through the app. The PC worker and Claude hold no database or storage secret: the worker has an API key that can be revoked from Settings, and Claude has a login token tied to your user.

The app never renders or generates anything. It writes a job row and shows the result when it arrives. If the PC is off, the job waits and the card says "Waiting for PC".

### Repo layout

```
apps/web                    Next.js app: UI, API routes, /mcp
apps/worker                 Node program that runs on the GPU PC
apps/tts-server             Small Python server on the GPU PC that wraps the voice model
packages/video-spec         Common video description: schema, timing, subtitle checks
packages/formats            One folder per format: schema, writing guide, checks, example
packages/renderer-remotion  Remotion compositions per format, and the renderer adapter
packages/db                 Drizzle schema, migrations, and the only code allowed to query D1
```

## 4. Workspaces and access

- Every ticket, file, job and worker belongs to one workspace (a Better Auth organization).
- **Team use:** invite people into your workspace by email. They see the same board.
- **Offering it to someone:** create a workspace for them. They see only their own board and files. Your PC worker can be attached to their workspace so their jobs run on your GPU.
- **Invite-only:** a Google account can sign in only if its email is in `OWNER_EMAILS` (a Cloudflare variable; this is how the first owner gets in), in the `allowed_emails` table, or has a pending invitation. Everyone else is rejected when the account would be created. Only owners can create workspaces.
- **Roles:** owner, admin, member. Members can create and edit videos; only owners and admins manage people, workers and settings. Better Auth's default `member` role is read-only, so we define our own permission set for it.
- **Isolation is in our code, not the database.** D1 has no row-level security. All queries therefore live in `packages/db`, every function there takes the workspace id, and a test fails the build if a table is read without it.

## 5. The pipeline

A card's column is its current stage. Each stage also has a status: `todo`, `queued`, `running`, `needs_review`, `done`, `failed`.

| Stage | Done by | Produces | Check before the card can move on |
|---|---|---|---|
| Idea | You, in the app or through Claude | Title, angle, format | Title and format are set |
| Research | Claude through MCP, with its own web search | Brief: facts, each with a source | Every fact has a source; brief marked ready |
| Script | Claude through MCP | Scenes and lines in the video spec | Spec is valid for its format; subtitle rules pass (at most 2 lines of about 32 characters, one highlighted word, no emoji, from `shorts-briefs/PRODUCTION.md`); length is in the format's range |
| Images | Claude through MCP, or you by upload | Image pack | Every image the script uses is stored and has licence and author; credit line is generated |
| Audio | PC worker | One audio clip per script line | Every line has an up-to-date clip that passed the transcription check; you have listened |
| Video | PC worker | Stills, then a draft, then the final render | File checks pass (size, frame rate, length, audio present); stills reviewed |
| Final | You | Approved MP4, caption, hashtags | Review checklist ticked |

Rules that keep it from getting messy:

- **Moving a card forward** runs the check for the stage it leaves. A failed check keeps the card where it is and lists what is missing. The same check runs whether you drag the card or Claude moves it.
- **Dropping a card into Audio or Video** queues the job. Nothing else starts work on the PC.
- **Editing something upstream never deletes anything.** Every generated file records a hash of the input it was made from. Change one script line and only that line's clip and the render show as out of date. Files are removed only by cleanup after a newer one replaces them (section 11).
- **Silent preview early.** Before audio exists, line timing falls back to reading pace, so stills can be made at the Script stage.

## 6. MCP server

The app serves MCP at `https://<your-domain>/mcp` (Streamable HTTP). Sign-in is OAuth through Better Auth's `mcp` plugin, so Claude acts as the signed-in person and sees only that person's workspaces.

**Connecting**

- Claude Code: `claude mcp add --transport http shorts-studio https://<your-domain>/mcp`, then `/mcp` to sign in. Adding it with `--scope project` puts it in `.mcp.json` for the repo.
- claude.ai: Customize, Connectors, Add custom connector, paste the URL, keep "Use Claude's published identity". Free claude.ai accounts get one custom connector.

**Tools**

| Tool | What it does |
|---|---|
| `list_videos`, `get_video` | Read tickets: stage, brief, script, images, check results, job status |
| `create_video` | New ticket in Idea |
| `list_formats`, `get_format` | The formats, and for one format its schema, writing guide and an example. This is how Claude learns to write a valid script for any format |
| `save_research` | Brief and sources into the ticket |
| `validate_script`, `save_script` | Check a script without saving; save it. Both return the list of problems (invalid field, subtitle too long, length out of range) so Claude fixes them in the same turn |
| `add_image` | Store an image from a URL with licence, author and label. `request_upload` gives an upload link for a local file |
| `move_video` | Move a card; returns what is missing if the check fails |
| `queue_job`, `get_job` | Ask for stills, audio or a render; follow progress |
| `get_stills` | Returns the still images, so Claude can look at the frames and catch clipped text, empty areas or a wrong image before a full render |
| `add_comment`, `list_comments` | Note on the ticket (optionally tagged with a stage); read every note in full |

Every change made through MCP is written to the activity log with the person and "via Claude", and passes the same permission and validation code as the web UI.

A typical session: "Research ticket 14 and write the script." Claude reads the ticket and the format guide, searches the web, saves the brief with sources, writes the script, fixes what validation reports, asks for stills, looks at them, and leaves the card in Images or Audio for you.

## 7. Formats

A format is one kind of video: news explainer, versus, and whatever comes next (top-five list, quote, quiz, product promo).

**A format is one folder in `packages/formats/src/<id>/`:**

- `schema.ts`: its scene types and fields (Zod).
- `guide.ts`: how to write for it, as a markdown string (a TS module, because the Worker has no filesystem). Shown in the app and returned by `get_format`.
- `checks.ts`: its own rules (length range, required scenes, limits).
- `example.ts`: a complete valid script.

Its drawing code lives in `packages/renderer-remotion/src/remotion/formats/<id>/`. `packages/formats/README.md` has the steps.

**What is shared by every format** (`packages/video-spec`): the envelope (`specVersion`, format id and version, size, frame rate, theme, voice), scenes made of lines with stable ids, line timing, subtitles, audio, asset references. Voice, timing, subtitles, checks, the board and MCP therefore work for a new format without changes.

**What keeps formats cheap to add:**

- The script editor in the app is generic: a scene and line editor for the shared part, and a form generated from the format's schema for the rest. No hand-built editor per format.
- A format has a version. Old tickets keep rendering with the version they were written for.
- Each worker reports in its heartbeat which renderers, formats and versions and which voice providers it has. Jobs are always queued (the PC may be off); the app hands a job only to a worker whose last report says it can run it, and warns when queueing if no online worker can.
- Formats can be switched on per workspace, so a client sees only the ones meant for them.

News and versus are moved over first, from `shorts-remotion`.

## 8. Swapping the renderer

The pipeline knows a video spec and this interface, nothing else:

```ts
interface Renderer {
  id: string;                               // "remotion"
  version: string;
  formats(): { id: string; versions: number[] }[];
  check(spec: VideoSpec): Issue[];          // layout problems specific to this renderer
  stills(input: RenderInput, frames: number[]): Promise<string[]>;
  render(input: RenderInput, onProgress: (p: number) => void): Promise<RenderOutput>;
}

type RenderInput = {
  spec: VideoSpec;
  assets: Record<string, string>;           // asset id -> local URL, resolved by the worker
  outDir: string;
  quality: "draft" | "final";
};
```

1. `apps/web` never imports Remotion. Previews are the stills and the draft MP4 the worker made.
2. The database has no Remotion-specific column. A render job's payload names its renderer by id (`remotion` today; per workspace later through `workspace_settings.default_renderer`), the worker picks that renderer from what it has loaded, and the render file records the renderer id and version that made it.
3. Line timing is computed in `packages/video-spec`, so any renderer shows the same subtitles at the same moments.

A second renderer is a new package that implements the interface. Voice works the same way through a `TtsProvider` interface.

## 9. Audio on the GPU PC

- **One clip per script line.** The subtitle shows for exactly as long as its clip, so sync needs no word alignment. Changing one line regenerates one clip.
- **Voice model.** Kokoro (Apache-2.0, small and fast) is the default. Chatterbox remains available for cloned voices, but Resemble archived it in August 2026 ("retired research, no longer maintained"), its last release pins a torch version with no RTX 50-series build, and every clip carries Resemble's Perth watermark. Check each model card's licence before commercial use. The model runs in `apps/tts-server`, a small local Python server; the Node worker calls it.
- **Transcription check.** After a clip is made, a speech-to-text model on the same GPU transcribes it and the result is compared with the line. A clip with a dropped or garbled word is regenerated automatically and flagged if it fails twice.
- **Lengths and loudness.** The worker measures each clip, stores the length, and normalises loudness once so every video comes out at the same level. Remotion's `calculateMetadata` sets the video length from the clip lengths.
- **Voices per workspace.** A workspace picks its default voice; a ticket can override it.

## 10. PC worker

A Node program you start on the GPU PC (later a service that starts at login). This development machine has no GPU (Intel integrated graphics, 4 cores, 7 GB), so it is not that PC.

1. It signs in to the app with an API key created in Settings. The key is tied to the workspaces the worker may serve and can be revoked.
2. It sends a heartbeat every 20 seconds. The overview shows "PC online" from that.
3. It asks the app for the next job every 5 seconds. The app claims the job in one atomic statement, so a job is never handed out twice.
4. It downloads inputs through signed links into a local cache, runs the job, uploads the result through a signed link, and posts progress as it goes.
5. A running job with no heartbeat for two minutes goes back to the queue. A PC that shuts down mid-render loses only that attempt.
6. The Remotion bundle is built once at start and reused for every render.

Job types: `tts` (all out-of-date lines of one video), `stills`, `render`.

## 11. Data model and storage

Better Auth owns `user`, `session`, `account`, `organization`, `member`, `invitation`, the API key table and the OAuth tables.

Ours, each with a workspace id:

| Table | Holds |
|---|---|
| `videos` | The ticket: title, format and version, stage, position in column, assignee, the video spec (JSON), thumbnail |
| `video_stages` | Per video and stage: status, started, finished, notes, error |
| `sources` | Research facts and their source links |
| `assets` | Every file: kind (image, audio, still, render), R2 key, size, length, input hash; for images licence, author, source link, label |
| `jobs` | Type, payload, status, progress, attempts, worker, heartbeat, error, result |
| `workers` | Name, last seen, capabilities from the heartbeat (renderers with their formats and versions, voices), workspaces it serves |
| `events` | Activity log: who or what did what to which video |
| `comments` | Notes on a ticket |

R2: one private bucket, keys start with `ws/<workspace>/videos/<video>/`. After each finished job, cleanup keeps the newest stills, the newest draft, the current and approved finals and each line's current clip; files these replaced are deleted. Images are never deleted automatically.

## 12. Screens

- **/login**: Google button.
- **/** Overview, from `dashboard-01`: stat cards (in pipeline, waiting for PC, needs your review, finished this week), chart of videos finished per week, table of what needs attention, PC status, recent activity.
- **/board**: seven columns; cards show thumbnail, title, format, assignee, stage status with progress, days in stage. "New video" creates a card in Idea.
- **/videos/[id]**: tabs Idea, Research, Script, Images, Audio, Video, Final. Script has the generic editor with checks shown as you type. Audio plays each line and regenerates one line. Video has the stills grid, the draft player and the render log. Final has the checklist, approve, download, caption and hashtags.
- **/settings**: members and invitations, workers and their keys, voices, formats switched on, how to connect Claude.
- A workspace switcher in the sidebar.

## 13. Build order

Each step ends with something you can use.

1. **Scaffold and login.** Workspace, Next.js on Workers, D1 with Drizzle, Better Auth with Google and organizations, invite-only sign-in, `dashboard-01`, first deploy. The items in section 15 marked "check in step 1" are settled here. *You can sign in on the real URL and see an empty dashboard.*
2. **Board.** Kanban with drag, new video, video page shell, comments, activity log, polling, overview on real data. *Usable as a tracker.*
3. **Formats, spec and MCP.** `video-spec`, the format registry with news and versus, the `/mcp` endpoint with sign-in, the read, research, script and image tools, image storage in R2, the generic script editor. *Claude can take a ticket from idea to a checked script.*
4. **Worker and rendering.** API key, job API, worker with heartbeat, `shorts-remotion` moved in behind the renderer interface, stills and render jobs, playback in the app, `get_stills` for Claude. *Silent videos come out of the app, same quality as today.*
5. **Audio.** Voice server on the GPU PC, per-line clips, transcription check, audio-driven timing, loudness. *Videos have voice.*
6. **Final and polish.** Review checklist, caption fields, old-render cleanup, retry and error states, time-per-stage numbers, live updates through a Durable Object if polling feels slow.
7. **Opening it to others.** Create a workspace for someone, attach your worker to it, formats per workspace, usage limits per workspace.

Then: new formats one at a time. Not in this plan: billing, direct upload to YouTube or TikTok.

MCP comes before rendering because research and scripting are where the work starts, and they need nothing from the PC.

## 14. Running cost

- **Workers Paid: $5 a month.** Includes 10 million requests and 30 million CPU-milliseconds. A running worker makes about 650,000 a month (claims every 5 s, heartbeats every 20 s); each open board polls every 4 s, about 650,000 a month per person who keeps it open all day. Four people stay well inside the included amount. The free plan's 10 ms of CPU per request is too little for a Next.js app, and the app bundle (4 MiB compressed) is over the free plan's 3 MiB.
- **D1:** inside what Workers Paid includes (5 GB, 25 billion row reads a month). One database can grow to 10 GB.
- **R2:** 10 GB free, then $0.015 per GB a month, no download fees. Today's renders are 4 to 13 MB.
- **Voice and rendering:** your PC's electricity.

## 15. Risks and things to settle

- **App size on Workers (check in step 1).** OpenNext's page says the app must fit 3 MiB compressed on the free plan and 10 MiB on paid; Cloudflare's limits page gives different numbers. The first deploy tells us; it is one more reason to be on the paid plan.
- **Better Auth with Drizzle on D1 (check in step 1).** Better Auth documents D1 through its built-in adapter (`database: env.DB`) and Drizzle in SQLite mode, but not the two together. If the Drizzle route misbehaves, Better Auth keeps its built-in adapter for its own tables and Drizzle handles ours.
- **Auth checks per page.** OpenNext's support for the Next 16 `proxy.ts` file is experimental, and Better Auth advises checking the session in each page and route anyway. That is what we do.
- **claude.ai sign-in to the MCP server (check in step 3).** Better Auth leaves automatic client registration off because the MCP standard is moving away from it, and uses published client identities instead, which is also claude.ai's recommended setting. It needs a real test with both Claude Code and claude.ai.
- **Workspace isolation is code.** One missed filter leaks a client's tickets. Section 4's single query package and build-time test are there for this.
- **Remotion licence.** Free for individuals and for companies of up to three people. You plus three teammates is four, and offering rendering to other people is a commercial service: read the licence terms before step 7, and budget for the company licence ($25 a month per seat, or $0.01 per render with a $100 monthly minimum).
- **One PC.** If it is off, audio and video wait. A second worker on another machine needs no design change.
- **The GPU PC's setup is unknown.** Operating system, GPU memory and Chrome libraries decide which voice model fits and how the worker is installed.

## 16. Open questions for you

1. **The GPU PC:** which operating system, and which GPU (memory)?
2. **Domain:** a domain you own on Cloudflare, or the free `workers.dev` address to start?
3. **Voice:** one house voice for every video, or a cloned voice per workspace or per format?
4. **Next formats** after news and versus: which two or three do you want first?
5. **Language:** English only, or other languages too? This decides the voice model.

## Sources

- OpenNext for Cloudflare: https://opennext.js.org/cloudflare, https://opennext.js.org/cloudflare/get-started
- Workers limits and pricing: https://developers.cloudflare.com/workers/platform/limits/, https://developers.cloudflare.com/workers/platform/pricing/
- D1 limits and pricing: https://developers.cloudflare.com/d1/platform/limits/, https://developers.cloudflare.com/d1/platform/pricing/
- R2 pricing and presigned links: https://developers.cloudflare.com/r2/pricing/, https://developers.cloudflare.com/r2/api/s3/presigned-urls/
- Durable Object WebSockets: https://developers.cloudflare.com/durable-objects/best-practices/websockets/
- Remote MCP on Cloudflare: https://developers.cloudflare.com/agents/guides/remote-mcp-server/
- Better Auth: https://www.better-auth.com/docs/concepts/database, https://www.better-auth.com/docs/integrations/next, https://www.better-auth.com/docs/plugins/organization, https://www.better-auth.com/docs/plugins/mcp, https://www.better-auth.com/docs/plugins/oauth-provider, https://www.better-auth.com/docs/plugins/api-key, https://www.better-auth.com/docs/concepts/oauth
- Claude Code MCP: https://code.claude.com/docs/en/mcp
- claude.ai custom connectors: https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp
- MCP authorization: https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
- shadcn blocks: https://ui.shadcn.com/blocks
- Dice UI kanban: https://www.diceui.com/docs/components/kanban
- Remotion: https://www.remotion.dev/docs/ssr-node, https://www.remotion.dev/docs/dynamic-metadata, https://www.remotion.dev/docs/license
- Open voice models (secondary sources, licences to be confirmed on the model cards): https://localaimaster.com/blog/kokoro-vs-xtts-vs-chatterbox, https://bentoml.com/blog/exploring-the-world-of-open-source-text-to-speech-models
