# Shorts Studio: plan

A web app that runs the production of each short video as a ticket on a kanban board, from idea to final MP4. The web app holds the state. A worker on your PC does the heavy work (voice and rendering) whenever the PC is on.

Status: plan only. Nothing is built yet. Written 2026-11-27.

## 1. What you get

- Sign in with Google. Only email addresses on an allowlist get in.
- **Overview** (home): what is in the pipeline, what is waiting for the PC, what failed, what was finished this week.
- **Board**: one card per video, seven columns: Idea, Research, Script, Images, Audio, Video, Final.
- **Video page**: one tab per stage, with the editor or the result for that stage.
- **Worker on the PC**: picks up queued audio and render jobs when it is running, uploads results to Supabase Storage, reports progress live to the board.
- **Renderer behind one interface**: Remotion is the first renderer. Replacing it later touches one package and nothing else.

## 2. Decisions and why

| Topic | Choice | Why |
|---|---|---|
| Auth | Supabase Auth with Google | Storage, Realtime and row-level security all read the Supabase login. Better Auth would be a second user system beside it, and every file and row access would then have to go through server code with the secret key. Pick Better Auth only if you expect to leave Supabase. |
| Database, files, live updates | Supabase (Postgres, Storage, Realtime) | One service covers all three, and the worker can reach it from the PC without opening any port. |
| Web | Next.js 16 (App Router), shadcn/ui, Tailwind | You asked for it. Supabase's current guide for it uses `@supabase/ssr`, a `proxy.ts` file (the Next 16 name for middleware) and `getClaims()` on the server. |
| Dashboard shell | shadcn block `dashboard-01` | Official block: sidebar, header, stat cards, area chart, data table. Install: `npx shadcn add dashboard-01`. |
| Kanban | Dice UI kanban, `npx shadcn@latest add @diceui/kanban` | **shadcn has no official kanban block.** Dice UI's is free, built on dnd-kit, keyboard accessible, and made of small parts (board, column, item, overlay) that we style ourselves. |
| Video | Remotion, run only by the worker | Your `shorts-remotion` code on the `remotion-shorts-test` branch already does data-driven shorts. Remotion's bundler cannot run inside Next.js, so rendering belongs in the worker anyway. |
| Jobs | A `jobs` table in Postgres | Simple, visible in the UI, enough for one PC. No extra queue service. |
| Repo | npm workspaces on this empty branch | npm is already installed here; pnpm is not. |

Kanban alternatives looked at: ReUI has ten ready kanban board blocks (sales pipeline, release readiness and others) but they need a paid ReUI licence; its base kanban part is free and close to Dice UI's. Kibo UI has a free kanban with thinner documentation.

## 3. How the pieces fit

```mermaid
flowchart LR
  subgraph Cloud
    WEB[Next.js app<br/>overview, board, video page]
    DB[(Supabase Postgres<br/>videos, jobs, assets)]
    ST[(Supabase Storage<br/>images, audio, renders)]
  end
  subgraph PC[Your PC, when it is on]
    WK[Worker]
    TTS[Voice provider]
    RN[Renderer: Remotion]
  end
  YOU((You)) -->|Google login| WEB
  WEB <-->|rows + live updates| DB
  WEB -->|signed links| ST
  WK -->|claim job, report progress| DB
  WK -->|download inputs, upload results| ST
  WK --> TTS
  WK --> RN
```

The web app never renders or generates anything. It writes a job row and shows the result when it arrives. If the PC is off, the job waits and the card says "Waiting for PC".

### Repo layout

```
apps/web                    Next.js app
apps/worker                 Node program that runs on the PC
packages/video-spec         The video description format: schema, timing, checks. No React, no Remotion.
packages/renderer-remotion  Remotion compositions and the adapter that implements the renderer interface
packages/tts                Voice provider interface and providers
supabase/                   Migrations, policies, seed data
```

## 4. The pipeline

A card's column is its current stage. Each stage also has a status: `todo`, `queued`, `running`, `needs_review`, `done`, `failed`.

| Stage | Done by | Produces | Check before the card can move on |
|---|---|---|---|
| Idea | You | Title, angle, format (news or versus) | Title and format are set |
| Research | You, or an agent | Brief: facts, each with a source | Every fact has a source; brief marked ready |
| Script | You, or an agent | Scenes and lines in the video spec | Spec is valid; subtitle rules pass; estimated length is in range |
| Images | You, or an agent | Image pack | Every image the script uses is uploaded and has licence and author; credit line is generated |
| Audio | Worker | One audio clip per script line | Every line has an up-to-date clip; you have listened |
| Video | Worker | Stills, then a draft, then the final render | File checks pass (size, frame rate, length, audio present); stills reviewed |
| Final | You | Approved MP4, caption, hashtags | Review checklist ticked |

Rules that keep it from getting messy:

- **Moving a card forward** runs the check for the stage it leaves. A failed check keeps the card where it is and lists what is missing.
- **Dropping a card into Audio or Video** queues the job. Nothing else starts work on the PC.
- **Editing something upstream never deletes anything.** Every generated file records a hash of the input it was made from. If you change one script line, only that line's clip and the render show as out of date, and only they are redone.
- **Silent preview early.** Before audio exists, line timing falls back to reading pace (what the current pipeline does), so stills can be made at the Script stage.

The subtitle and image rules in `shorts-briefs/PRODUCTION.md` (32 characters per line, two lines, credits required, labels on archive images) become automatic checks in the Script and Images stages instead of things to remember.

## 5. Swapping the renderer without disturbing the pipeline

The pipeline knows two things only: a **video spec** (JSON) and a **renderer interface**.

**Video spec** (`packages/video-spec`): the current content file format from `shorts-remotion/src/types.ts`, moved into a Zod schema with three additions:

- a `specVersion` number, so old tickets stay readable after the format changes;
- a stable `id` on every scene and line, so audio clips and cues attach to a line and survive reordering;
- images and audio referenced by asset id, not by file path.

Line timing (when each line starts and ends) is also computed in this package, from clip lengths where clips exist. Any renderer therefore gets the same timing and the same subtitles.

**Renderer interface** (implemented in `packages/renderer-remotion`):

```ts
interface Renderer {
  id: string;                               // "remotion"
  version: string;
  supports(spec: VideoSpec): boolean;       // can it draw this format?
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

Three rules hold the line:

1. `apps/web` never imports Remotion. Previews are the stills and the draft MP4 that the worker made.
2. The database has no Remotion-specific column. A render job names its renderer by id; each render row records the renderer id and version that made it.
3. The worker picks the renderer from a registry by id.

Adding HyperFrames, or anything else, then means a new package that implements the interface plus one registry line. Voice works the same way through a `TtsProvider` interface.

## 6. Audio

- **One clip per script line.** The subtitle for a line shows for exactly as long as its clip, so sync needs no word alignment. Changing one line regenerates one clip.
- The worker measures each clip's length and stores it with the clip. The spec's timing uses those lengths; Remotion's `calculateMetadata` sets the video length from them.
- Clips are cached by a hash of text, voice and settings. Asking again for the same line costs nothing.
- Loudness is normalised once, when the clip is made, so every video comes out at the same level.
- Voice engine: **open** (see section 12). The provider interface means the choice can change later.

## 7. Worker

A small Node program you start on the PC (later: a service that starts at login).

1. On start it registers in a `workers` table and then updates `last_seen_at` every 20 seconds. The overview shows "PC online" from that.
2. It claims the oldest queued job with one SQL function that uses `for update skip locked`, so a job is never taken twice.
3. It downloads the inputs into a local cache, runs the job, uploads the result, writes progress to the job row as it goes.
4. A running job whose heartbeat is older than two minutes goes back to the queue. A PC that shuts down mid-render loses nothing but that attempt.
5. It listens for new jobs through Realtime and also polls every 30 seconds in case the connection dropped.
6. The Remotion bundle is built once at start and reused for every render, with the spec passed as input props.

Job types: `tts` (all out-of-date lines of one video), `stills`, `render`.

The worker uses the Supabase secret key from a local `.env` on the PC. That key bypasses row-level security, so it stays on the PC and never goes into the web app.

## 8. Data model

| Table | Holds |
|---|---|
| `videos` | The ticket: title, format, current stage, position in column, the video spec (JSON), thumbnail |
| `video_stages` | Per video and stage: status, started, finished, notes, error. Feeds the time-per-stage numbers |
| `sources` | Research facts and their source links |
| `assets` | Every file: kind (image, audio, still, render), storage path, size, length, input hash, and for images licence, author, source link, on-screen label |
| `jobs` | Type, payload, status, progress, attempts, worker, heartbeat, error, result |
| `workers` | Name, last seen, what it can do (voice providers, renderers) |
| `events` | Activity log: who or what did what to which video |
| `allowed_emails` | Who may use the app |

Row-level security on every table: a row is readable and writable only if the signed-in email is in `allowed_emails`. This matters because Google login by itself lets any Google account create a user.

Storage: private buckets `images`, `audio`, `renders`, with paths starting with the video id. The app shows files through short-lived signed links.

## 9. Screens

- **/login**: Google button.
- **/** Overview, from `dashboard-01`:
  - stat cards: in pipeline, waiting for PC, needs your review, finished this week;
  - chart: videos finished per week;
  - table: what needs attention (failed jobs, cards waiting on you);
  - PC status and recent activity.
- **/board**: seven columns; cards show thumbnail, title, format, stage status with live progress, days in stage. "New video" opens a short form and creates the card in Idea. Drag is optimistic and synced live.
- **/videos/[id]**: tabs Idea, Research, Script, Images, Audio, Video, Final.
  - Script: scene and line editor with the subtitle checks shown as you type and an estimated length.
  - Images: upload, with licence and author required.
  - Audio: play each line, regenerate one line, choose the voice.
  - Video: stills grid, draft player, render log, render again.
  - Final: checklist, approve, download, caption and hashtags.
- **/settings**: allowed emails, voices, default renderer, workers.

## 10. Build order

Each step ends with something you can use.

1. **Scaffold and login.** Workspace, Next.js, shadcn with `dashboard-01`, Supabase project, tables and policies, Google login, allowlist. *You can sign in and see an empty dashboard.*
2. **Board.** Kanban with drag, new video, video page shell, activity log, live sync, overview on real data. *You can run the pipeline by hand as a tracker.*
3. **Spec, script and images.** `video-spec` package, script editor with checks, image upload with credits, the stage checks. *A ticket can hold everything a video needs.*
4. **Worker and rendering.** Job queue, worker with heartbeat, `shorts-remotion` moved in behind the renderer interface, stills and render jobs, playback in the app. *Silent videos come out of the app, same quality as today.*
5. **Audio.** Voice provider, per-line clips, audio-driven timing, audio in the render, loudness. *Videos have voice.*
6. **Final and polish.** Review checklist, caption fields, old-render cleanup, retry and error states, time-per-stage numbers.

Later, not in this plan: AI-assist buttons for research and script, a second renderer, direct upload to YouTube or TikTok.

Rendering comes before audio because rendering already works; audio is the new, unknown part.

## 11. Risks and limits

- **Supabase Free plan.** 50 MB per file, 1 GB of files in total, and the project is paused after one week without activity. Today's renders are 4 to 13 MB, so single files fit, but 1 GB fills in the order of a hundred videos unless old drafts are deleted. Step 6 keeps only the latest draft and the approved final. Pro is $25 a month: 100 GB of files, no pausing.
- **Chrome libraries on this machine.** Headless Chrome here lacks system libraries; `shorts-remotion/render.sh` works around it with `LD_LIBRARY_PATH`. The worker needs the same setting on this machine, or the packages installed on whichever PC runs it.
- **Remotion licence.** Free for individuals and for companies of up to three people. A larger company needs a paid licence.
- **Open sign-up.** Covered by the allowlist and row-level security in section 8; it has to be in place from step 1.
- **Secret key on the PC.** Acceptable for a one-owner tool. If more people run workers, replace it with a narrower worker login.

## 12. Open questions for you

1. **Auth.** Supabase Auth as recommended, or do you still want Better Auth?
2. **Which PC, and which voice engine?** A local model on the PC (free, needs the PC, quality depends on its GPU) or a paid voice API called from the PC. Is the PC this Linux machine?
3. **Only you, or a team?** A team adds assignees on cards and more allowed emails; nothing else changes.
4. **Supabase plan.** Free to start (with the weekly pause) or Pro.
5. **Who writes research and script?** You in the app, an agent session writing into the ticket, or both.
6. **Formats.** Bring over both news and versus, or news only.

## Sources

- shadcn blocks: https://ui.shadcn.com/blocks
- Dice UI kanban: https://www.diceui.com/docs/components/kanban
- ReUI kanban and blocks: https://reui.io/docs/base/kanban, https://reui.io/blocks/application/kanban-board
- Kibo UI kanban: https://www.kibo-ui.com/components/kanban
- Supabase Next.js auth: https://supabase.com/docs/guides/auth/server-side/nextjs
- Supabase Google login: https://supabase.com/docs/guides/auth/social-login/auth-google
- Supabase file limits and pricing: https://supabase.com/docs/guides/storage/uploads/file-limits, https://supabase.com/pricing
- Remotion Node rendering: https://www.remotion.dev/docs/ssr-node, https://www.remotion.dev/docs/renderer/render-media
- Remotion dynamic length: https://www.remotion.dev/docs/dynamic-metadata
- Remotion Linux libraries: https://www.remotion.dev/docs/miscellaneous/linux-dependencies
- Remotion licence: https://www.remotion.dev/docs/license
