# Shorts Studio: plan

A web app that holds every video's state and context, from idea to final MP4, on a kanban board. The app runs on Cloudflare. Claude (claude.ai, Claude Code or any MCP client) does the thinking: it takes each video through its steps with the studio's MCP tools. A worker on any machine makes the voice and renders. Every video is made in a **style**, so videos in one style look like the same channel. What the product is and why lives in `docs/PRODUCT.md`, the words in `docs/GLOSSARY.md`, the decisions in `docs/adr/`. This file is the technical plan.

Status: steps 1 to 5 of the old build order are done on this branch (section 13); nothing is deployed yet (see DEPLOY.md). Revision 2, 2026-11-27: moved from Supabase to Cloudflare, Better Auth, an MCP server, workspaces and many formats. Revision 3, 2026-11-28: Kokoro is the default voice (Chatterbox was archived); files are served through signed links on the app instead of R2 presigned URLs, so no R2 API token is needed. Revision 4, 2026-12-04: product redefined in docs/PRODUCT.md: styles replace formats, eight steps with two stops, step notes, per-video assets, worker on any machine. The old formats (news, versus, listicle, explainer3d) were removed in milestone 5; sections marked *planned* describe what is not built yet. Milestone 1, server side (2026-12-04): styles, sizes, the eight steps with the two stops, approvals, step notes, the per-video voice and the sound recommendation are built, with their MCP tools; the dashboard for them (Styles page, step tabs, approve button) and the deploy are next. Milestone 2, part A (2026-12-04): the Pixel Machine style (draft) with its parts kit, camera moves, three sizes and generated sound, and `upload_asset` / `preview_asset` for parts-kit objects (`PROTOCOL_VERSION` 3). Part B (2026-12-04): the three RSA pilots made through the studio, and the style fixed until they match the original; the owner's review and publishing are next. Milestone 3, part A (2026-12-04): asset kinds svg, model, data, sound and sound_recipe with their checks (`packages/assets`), the workspace Library (sounds and promoted assets) with its page and MCP tools (`PROTOCOL_VERSION` 4); restyling at render and mixing are part B. Milestones 3 part B and 4 (2026-12-04): restyling at render and mixing; narration with word timings; the Paper style and its pilots. Milestone 5 (2026-12-04): the four old formats removed (a stored video in one shows as "style no longer available"), `packages/formats` renamed `packages/styles`, the costs and limits reviewed (sections 14 and 15) and DEPLOY.md brought up to date. What remains is the owner's deploy and the owner's approval of the two draft styles.

## 1. What you get

- Sign in with Google. Invite-only.
- **Workspaces.** You start with one; two or three teammates can join it. Separate workspaces exist in the code and stay; opening the studio to clients is not planned work.
- **Overview** (home): what is in the pipeline, what is waiting for a worker, what waits at a stop for you, what failed, what was finished this week.
- **Board**: one card per video, eight columns, one per step: Idea, Research, Script, Assets, Voice, Preview, Render, Final.
- **Styles page**: every style with its guide, blocks, camera moves, sound, its slice of the Library and the videos made in it; a switch per workspace and a "make a video in this style" button.
- **Library** (per workspace): a Sounds tab (music and effects you upload, usable by any style) and an Assets tab (objects, SVGs, models and images promoted from videos, tagged with their style).
- **MCP server**: Claude drives the steps. It reads a video and its step notes, does the step, saves the output with a step note, and moves the video on.
- **Worker on any machine**: picks up queued voice and render jobs, uploads results to R2, reports progress to the board. Today it runs on the development machine.
- **Styles as code**: each style is a versioned package of guide, blocks, camera moves, parts kit, sound and checks. Videos fill it with data and need no code.
- **Renderer behind one interface**: Remotion is the first renderer. Replacing it touches one package.

## 2. Decisions and why

| Topic | Choice | Why |
|---|---|---|
| Hosting | Cloudflare Workers, Next.js 16 through OpenNext (`@opennextjs/cloudflare`) | You asked for Cloudflare and Next. OpenNext supports every Next 16 release. Create with `npm create cloudflare@latest -- <name> --framework=next --platform=workers`. |
| Database | D1 (SQLite), with Drizzle for schema and migrations | One database, managed by Cloudflare, reached through a binding. |
| Files | R2, private bucket | 10 GB free, no download fees. Uploads and playback go through short-lived links signed by the app, which streams bytes through the R2 binding (95 MiB per upload, under Workers' 100 MB request limit; final renders are 15 to 51 MB, and the renderer caps the bitrate so a file stays under 90 MiB). |
| Auth | Better Auth: Google login, `organization` plugin, `apiKey` plugin, `mcp` plugin (built on `oauth-provider`, with `jwt` and `cimd`) | Runs inside the app on D1. The plugins give us workspaces with invitations, keys for the worker and for personal MCP access, and the OAuth sign-in that MCP clients need (dynamic registration for Claude Code, client metadata documents for claude.ai). The API-key plugin's default limit of 10 requests a day per key is turned off; the worker makes thousands. |
| Claude connection | MCP endpoint at `/mcp` in the same app | One deploy, same data rules as the web UI. Claude Code and claude.ai both speak remote MCP over HTTPS. |
| Who thinks | Claude, through MCP. The studio never calls an AI model | The owner already works through Claude clients; no model costs or agent runtime in the app. A studio-run runner may follow the same steps later, so nothing assumes a person is in the chat (ADR-0003). |
| Styles | Versioned code packages; each video stores only data that fills them | Videos stay consistent and re-render the same way; making videos needs no code, so it works from claude.ai (ADR-0001). |
| Video assets | Description only (SVG, GLB, parts-kit JSON, image, data table), restyled at render | No code from a chat runs on the worker; the renderer keeps hand-made assets on-style (ADR-0002). |
| Dashboard shell | shadcn block `dashboard-01` | Official block: sidebar, header, stat cards, chart, table. `npx shadcn add dashboard-01`. |
| Kanban | Dice UI kanban, `npx shadcn@latest add @diceui/kanban` | shadcn has no official kanban block. Dice UI's is free, built on dnd-kit, keyboard accessible. |
| Video | Remotion, run only by the worker | `shorts-remotion` was the starting point for the old formats; the first styles come from `videos/rsa-engineered` and `videos/vox-kit`. |
| Voice | Kokoro on the worker machine, behind a provider interface | Free per clip, runs on CPU too, gives word timings (section 9). |
| Worker | Any machine, matched to jobs by the capabilities it reports | Today the development machine; a GPU PC or cloud machine later, with no design change (ADR-0004). |
| Jobs | A `jobs` table in D1, claimed by the worker over HTTPS | The board has to show the queue anyway, so the table is the queue. Cloudflare Queues would add a second place to look. |
| Live updates | Polling every few seconds to start | D1 has no change feed. For four people polling is enough. A Durable Object with WebSockets replaces it later without changing the data. |
| Repo | npm workspaces on this branch | npm is installed here; pnpm is not. |

## 3. How the pieces fit

```mermaid
flowchart LR
  subgraph CF[Cloudflare]
    WEB[Next.js app<br/>UI, API, MCP endpoint]
    DB[(D1<br/>videos, step notes, jobs, users)]
    R2[(R2<br/>assets, audio, renders)]
  end
  subgraph WM["Worker machine(s), when online"]
    WK[Worker]
    TTS[Voice model]
    RN[Renderer: Remotion]
  end
  YOU((You and team)) -->|Google login| WEB
  CL[Claude: claude.ai,<br/>Claude Code, any MCP client] -->|MCP, signed in as you:<br/>drives the steps| WEB
  WEB <--> DB
  WEB -->|R2 binding| R2
  WK -->|API key: claim job, report progress| WEB
  WK -->|signed links: download, upload| WEB
  WK --> TTS
  WK --> RN
```

Everything goes through the app. The worker and Claude hold no database or storage secret: the worker has an API key that can be revoked from Settings, and Claude has a login token tied to your user.

The app never renders, generates or calls a model. It holds state, files and step notes, runs the checks and writes job rows. If no capable worker is online, the job waits and the card says "Waiting for a worker".

### Repo layout

```
apps/web                    Next.js app: UI, API routes, /mcp
apps/worker                 Node program that runs on any worker machine
apps/tts-server             Small local Python server next to the worker that wraps the voice model
packages/contracts          Wire protocol between app and worker (PROTOCOL_VERSION)
packages/video-spec         Common video description: schema, timing, subtitle checks
packages/styles             Worker-safe part of each style (@studio/styles): guide, schema, checks, layout, schedule, metadata, example
packages/renderer-remotion  Renderer part of each style (blocks, camera moves, parts, restyling), and the renderer adapter
packages/db                 Drizzle schema, migrations, and the only code allowed to query D1
videos/                     One-off video projects the first styles are built from
```

## 4. Workspaces and access

- Every video, file, job, step note, Library item and worker belongs to one workspace (a Better Auth organization).
- **Team use:** invite people into your workspace by email. They see the same board.
- **Separate workspaces:** an owner can create one; it sees only its own board, files and Library. A worker can serve several workspaces.
- **Invite-only:** a Google account can sign in only if its email is in `OWNER_EMAILS` (a Cloudflare variable; this is how the first owner gets in), in the `allowed_emails` table, or has a pending invitation. Everyone else is rejected when the account would be created. Only owners can create workspaces.
- **Roles:** owner, admin, member. Members can create and edit videos; only owners and admins manage people, workers and settings. Only a person, an owner or admin, approves a stop, with the approve button in the web app; members cannot; MCP can ask for approval and read the result, never give it. Better Auth's default `member` role is read-only, so we define our own permission set for it.
- **Isolation is in our code, not the database.** D1 has no row-level security. All queries therefore live in `packages/db`, every function there takes the workspace id, and a test fails the build if a table is read without it.

## 5. The pipeline

*Built (milestone 1, server side).* A card's column is its current step. Each step also has a status: `todo`, `queued`, `running`, `needs_review` (at a stop: waiting for approval), `done`, `failed`, `skipped`. The rules live in `apps/web/src/server/core/steps.ts` (pure: checks, skips, status) and every change to a video goes through `changeVideo` in `core/change.ts`, which saves the derived status; an invariant test checks that the stored status always equals the one computed from fresh state.

| # | Step | Done by | Produces | Check before the video moves on |
|---|---|---|---|---|
| 1 | Idea | You or Claude | Topic, angle, style, size, language (English only for now) | Title, style, size and language set; the style draws the size; the style is switched on for the workspace (or the video is one of a draft style's pilots) |
| 2 | Research | Claude, with its own web search | Facts, each with a source, fact-checked | Every fact has a source; brief marked fact-checked |
| 3 | Script | Claude | Narration lines and a scene plan built from the style's blocks, camera paths from its camera moves; a recommended voice, music and effects, each with a one-line reason in the step note | Valid for the style version and the size (the frame matches the size); subtitle rules pass (at most 2 lines of about 32 characters, one highlighted word, no emoji); length in the style's range for the size; no block flagged as missing. No music recommended is a warning, not an error (the style's tags are the fallback). **Stop: an owner or admin approves, confirming or changing voice, music and effects** |
| 4 | Assets | Claude, or you by upload | The SVGs, models, parts-kit objects, images and data tables the scenes need | Every asset the script uses is stored and passed upload checks; images have licence and author, and the credit line is generated. Skipped when the script uses none |
| 5 | Voice | Worker | One clip per line, with word timings | Every line has an up-to-date clip that passed the transcription check. Skipped when the style has no narration |
| 6 | Preview | Worker, then Claude looks | Key stills and a low-resolution draft | Stills and draft up to date; the script has no errors. **Stop: an owner or admin approves**; the final render can be queued only after this approval |
| 7 | Render | Worker | The final MP4 (music and effects mixed in from milestone 3) | File checks pass: up to date, frame size of the video's size, the script's frame rate, length in the style's range for the size (±1.5 s), audio present when narrated |
| 8 | Final | Automatic | MP4, caption, hashtags, thumbnail, ready to download | None: the video arrives here when Render's file checks pass |

Rules that keep it from getting messy:

- **Moving a video forward** runs the check of the step it leaves. A failed check keeps it where it is and lists what is missing. The same check runs whether you drag the card or Claude moves it. At a stop the video also waits in `needs_review` until a person approves it with the button in the web app; MCP can request approval and read the result, never approve. Elsewhere it moves on as soon as the check passes. Approving moves the video on to the next step it needs. A move that stops only for approval asks for it when nobody has yet.
- **Approvals** are rows on `video_steps` (requested by, note; decision `approved` or `changes_requested`, by whom, note) with the hash of what was approved: at Script the script and the voice, music and effects; at Preview everything the draft was made from. An approval holds only while the video still matches that hash, so an upstream edit makes the video wait at the stop again; nothing is deleted. `approveStop` (core/approvals.ts) checks that the actor is a person (actor kind `user`) who is an owner or admin; only the web server action calls it. "Changes requested" puts the step back to `todo` until approval is asked again.
- **Skips.** Assets is skipped when the script uses no assets, Voice when the video has no narration (the style has none, or the video's voice is set to none). A forward move passes over skipped steps and records them as `skipped`.
- **Entering Voice, Preview or Render queues the job** (clips; stills and a draft; the final render). Claude can still queue stills and drafts at any step to look at the frames (`queue_job`). **Final is reached by itself** when the final render passes Render's file checks.
- **Back at any time.** Anyone can send a video back to an earlier step.
- **Editing something upstream never deletes anything.** Every generated file records a hash of the input it was made from. Change one script line and only that line's clip, the stills and the renders show as out of date. Change the voice and all the video's clips do. Files are removed only by cleanup after a newer one replaces them (section 11).
- **Silent preview early.** Before voice exists, line timing falls back to reading pace, so stills can be made at the Script step.
- **Step notes.** Every step saves its output and a step note: a summary, sources used, decisions taken, what was deliberately left out and why, who did it (person, "via Claude", client, model), and notes for the next step. Whoever does the next step (another Claude session, a later automatic runner) reads them first. Notes are kept, never overwritten (`step_notes`, core/notes.ts); `get_video` returns the latest per step, `list_step_notes` all of them. `save_research` and `save_script` take the note with the output.
- **The studio stops at Final.** Posting to YouTube, Instagram or TikTok is out of scope.

## 6. MCP server

The app serves MCP at `https://<your-domain>/mcp` (Streamable HTTP; the `workers.dev` address to start). Sign-in is OAuth through Better Auth's `mcp` plugin, so Claude acts as the signed-in person and sees only that person's workspaces.

**Connecting**

- Claude Code: `claude mcp add --transport http shorts-studio https://<your-domain>/mcp`, then `/mcp` to sign in. Adding it with `--scope project` puts it in `.mcp.json` for the repo.
- claude.ai: Customize, Connectors, Add custom connector, paste the URL, keep "Use Claude's published identity". Free claude.ai accounts get one custom connector.

**Tools** (*planned* ones are marked)

| Tool | What it does |
|---|---|
| `list_videos`, `get_video` | Read videos: step, style and version, size, language, brief, script, sound with reasons, assets, check results per step, approvals at the stops, job status, latest step note per step |
| `create_video` | New video in Idea, with style, size and language |
| `list_styles`, `get_style` | The styles, and for one style: guide, sizes and length ranges, blocks with their fields, camera moves, default voice, default music and effect tags, the JSON Schema and an example; for styles that draw objects (`parts: ["assets"]`) the palette roles, the parts kit (kinds, limits, the asset JSON Schema, an example object); for every style what `upload_asset` takes and the sound recipe schema with the style's recipe (`assets`), and this workspace's Library slice for it (`library`: its promoted assets and the sounds matching its music and effect tags). This is how Claude learns to make a video in any style |
| `save_research` | Brief and sources into the video, with the Research step note |
| `list_voices` | The voices installed on this workspace's workers (from their heartbeats) |
| `list_library` | The workspace Library: Sounds (kind, mood tags, tempo, length, optional licence and source) and Assets (kind, style, tags), filtered by section, sound kind, style, asset kind, tags and name. Each entry has a `library:<id>` ref (this replaces the planned `list_sounds`) |
| `use_library_item` | Give a video a Library entry as its own asset (`asset:<id>`), pointing at the Library file, without re-uploading; assets only for videos in their style. Idempotent per video and entry |
| `validate_script`, `save_script` | Check a script without saving; save it. Both return the list of problems (invalid field, subtitle too long, frame not the video's size, length out of range, block the style lacks) so Claude fixes them in the same turn. `save_script` also takes the sound recommendation (a voice from `list_voices` or none; music and effects as tags or a description, or by `ref`: a Library sound `library:<id>`, which becomes the video's own `sound` asset, or the video's own audio file or sound recipe `asset:<id>`; each with a one-line reason, which go into the Script step note) and the step note |
| `upload_asset` | Stores an asset after its checks; errors refuse it (nothing stored), warnings are returned and stored on the asset (`meta.warnings`, `meta.summary`). Kinds: `parts` (JSON checked by the video's style, `StyleAssetKind.check`: schema, ids and parents, explode, part count, triangles, size, thin parts, missing glyphs), and for every style, checked by `checkAssetFile` in `packages/assets`: `svg` (sanitised: allow-list parser and rebuilt output; scripts, event handlers, `foreignObject`, iframes/objects/embeds, animation, external `href`/`url()`, `javascript:`/`data:` values, comments and foreign namespaces removed, DOCTYPE refused; size, element count and depth limits), `model` (GLB, or glTF JSON with embedded buffers: header, JSON and every index and byte range checked, no external URIs or compression, limits on size, triangles, textures and their size, nodes; returns triangles, bounds, materials), `data` (CSV or JSON, stored as `{ columns, rows }` with column types), `sound` (WAV/MP3/Ogg, format must match the declared type, length from the headers), `sound_recipe` (the recipe schema). Text as `content`, binaries as `contentBase64`; larger files through `request_upload` with the kind, which runs the same checks when the bytes arrive. Images stay on `add_image` / `request_upload` with licence and author |
| `preview_asset` | *Built.* Returns up-to-date stills of one asset alone in the video's style and size (assembled and exploded), or queues an `asset_still` job for a worker that previews that kind and says to call again when `get_job` says done |
| `promote_asset` | Copy a good asset (parts, svg, model, image) into the workspace Library's Assets tab, tagged with the video's style, so later videos reuse it with `use_library_item`. Promoting again returns the same entry |
| `save_step_note`, `list_step_notes` | Save the note for a step; read every note of a video in full |
| `move_video` | Move a video; returns what is missing if the check fails, or that it waits at a stop |
| `request_approval` | Ask for approval at the stop the video is at (its check must pass). The result (approved or changes requested, by whom, with a note, and any change to voice, music or effects) is read with `get_video`. There is no tool that approves |
| `queue_job`, `get_job` | Ask for stills, voice or a render; follow progress |
| `get_stills` | Returns the still images, so Claude can look at the frames and catch clipped text, empty areas or a wrong asset before a full render |
| `add_comment`, `list_comments` | Note on the video (optionally tagged with a step); read every note in full |
| `add_image`, `request_upload` | Today's way to add an image asset (from a URL with licence and author, or a signed upload link); `upload_asset` replaces them |
| `get_preview_props` | The props to play a video locally in Remotion Studio (`npm run studio`) |

Every change made through MCP is written to the activity log with the person and "via Claude", and passes the same permission and check code as the web UI.

A typical session: "Make a Pixel Machine short about how RSA works." Claude reads the style with `get_style`, creates the video at 9:16, researches and saves the facts with sources and a step note, writes a scene plan from the style's blocks and camera moves, picks a chiptune track and effects from the Library with a one-line reason each, fixes what validation reports, and requests approval at the Script stop. After you approve in the web app, a later session reads the step notes, builds the padlock from the parts kit with `upload_asset`, checks it with `preview_asset`, passes Voice (skipped: Pixel Machine has no narration), looks at the Preview stills and draft, and requests approval at the Preview stop.

## 7. Styles

*Milestone 1 built the registry; Pixel Machine (milestone 2) and Paper (milestone 4) are its styles, both drafts until the owner publishes them; milestone 5 removed the four old formats and renamed the package `packages/styles`.* A style is the reusable visual and audio language of a video, defined once as code and used by many videos (ADR-0001). It replaces the old formats.

**Built so far.** Paper v1 (draft, milestone 4 part B): `packages/styles/src/paper/` (schema of 13 blocks with word anchors; chart data from data assets or rows; camera moves as data; one schedule for every beat, camera track and sound cue; per-size layout with text measured on the bundled fonts' widths; checks for sources, highlights, neutral article cards, ILLUSTRATIVE charts, places, text fit, length and pacing; the line-art restyling of SVGs; the ambient sound recipe; a gold example in every size) and `packages/renderer-remotion/src/remotion/styles/paper/` (HTML/SVG blocks over the paper, three.js maps and object stacks, bundled Inter Tight, Source Serif 4 and IBM Plex Mono, the asset stills); see "The first styles" below. Pixel Machine v1 (draft, milestone 2): `packages/styles/src/pixel-machine/` (schema with the blocks hook, machine, chapter, stat, follow; the parts kit; camera moves as data; the schedule; per-size layout and text-fit checks; the sound recipe; the RSA padlock as one parts-kit object) and `packages/renderer-remotion/src/remotion/styles/pixel-machine/` (low-res toon render with outlines, dither, glow and nearest-neighbour upscale; restyling by palette role; the HUD and cards laid out per size), plus the generated soundtrack in `packages/renderer-remotion/src/sound/`. Videos in it skip Voice; the worker mixes the chiptune from the recipe into renders. `packages/styles` (`@studio/styles`) is the style registry (`listStyles`, `getStyle`, `styleSize`, `validateSpec(spec, { size })`, `styleJsonSchema`). A style's `soundRecipe` is in the general recipe schema of `packages/assets` (`SoundRecipeSchema`: generator, tempo, key, chords, turnaround, sections, instruments by role, effect cues, timed cues, mix); Pixel Machine's generator reads it through `chiptuneFromRecipe`, which turns its own recipe into exactly the hand-tuned `PIXEL_MACHINE_RECIPE`. Each style has id, version, name, status (draft or published), sizes with length ranges, the style guide, camera moves, default sound (narrator voice and speed or none, music and effect tags) and an example; its blocks and their fields are read from its JSON Schema, so they cannot drift from validation. A spec names its style in `spec.format` (`{ id, version }`): a historical key, kept because it is in every stored spec and in the wire protocol (`StyleRefSchema` in `packages/video-spec` records why). A video whose style is no longer in the registry (the four old formats, removed in milestone 5) shows "style no longer available" on the board, its page and `get_video`; every step check fails (`style.gone`), jobs and asset previews are refused, and it can be read, sent back and archived. Stored rows naming a removed style needed no migration. Videos store `style_id`, `style_version`, `size`, `language` and `pilot`; a video made in a draft style is a pilot, and only owners and admins make them. Palette, parts kit, asset kinds and a sound recipe are optional fields of a style (Pixel Machine has them). The Library slice is built (milestone 3, part A): `styleLibrarySlice` in `core/library.ts`, shown on `/styles/[id]` and by `get_style`.

**What a style contains**

| Part | What | Where in code |
|---|---|---|
| Style guide | Look, pacing, camera, script formula; Claude follows it | Worker-safe |
| Blocks | The scene types it can draw, each with its fields | Fields: Worker-safe schema. Drawing: renderer |
| Visual settings | Palette, fonts, frame rate, length range for each size | Worker-safe metadata |
| Sound | Default voice and speed (or no narration), default music and effect tags, a sound recipe for when nothing in the Library fits | Worker-safe metadata; mixing and recipe sound at Render |
| Camera moves | Named moves a scene can use (push in, orbit, dive, pan…) and their parameters | Names and parameters: Worker-safe. Motion: renderer |
| Parts kit | Parts objects are assembled from, in a style that draws objects | Part list and JSON schema: Worker-safe. Meshes: renderer |
| Checks | Rules every video in the style must pass | Worker-safe |
| Example | A complete video that renders | Worker-safe data, rendered by the renderer |

**A style lives in code in two parts:**

- The Worker-safe part in `packages/styles/src/<id>/`: guide, schema, checks, layout, schedule, metadata, example. Web APIs only, no `node:` imports, no React. The app, the checks and `get_style` use it.
- The renderer part in `packages/renderer-remotion/src/remotion/styles/<id>/`: blocks, camera moves, parts meshes, restyling. The worker renders with it; the app's player loads it only through the browser-safe `./compositions` entry.

`packages/styles/README.md` has the steps for adding one.

**What the style fixes and what a video decides**

| The style fixes | Each video decides |
|---|---|
| Look, palette, fonts, rendering treatment, motion feel | Its size: 9:16, 16:9 or 1:1. Every style supports all three |
| The set of blocks, camera moves and parts | Which blocks, in what order, for how long, and what is in them: text, numbers, objects, data |
| Default sound and voice | The camera path of each scene: one of the style's camera moves, tuned with start and end positions and timing |
| Checks | Its voice, music and effects: recommended by Claude at Script, confirmed or changed by the owner at the stop |

**What is shared by every style** (`packages/video-spec`): the envelope (`specVersion`, style id and version, size, language, frame rate, voice, music and effects), scenes made of lines with stable ids, line and word timing, subtitles, audio, asset references. Voice, timing, subtitles, checks, the board and MCP therefore work for a new style without changes. The script editor in the app stays generic: a scene and line editor for the shared part, and a form generated from the block schemas for the rest.

**Draft, published, pilots**

- Making a style, or adding a block, camera move or kind of part, is a code change made in Claude Code and approved by the owner.
- A new style is a **draft**, usable only by its **pilot** videos. The owner watches the pilots and then publishes it.
- A **published** style is available to every workspace that switches it on (Styles page, Settings).

**Versions and pinning** (ADR-0005)

- Each video stores the style id and version it was made with and always renders with that version.
- Adding a block, camera move or part is a compatible change: old videos render the same.
- A change of look (palette, rendering treatment, fonts, motion) is a new version. Old videos move to it only when someone upgrades them.
- Each worker reports in its heartbeat its protocol version, which styles and versions each renderer draws (`renderers[].styles`), and its voices. Jobs are always queued; the app hands a job only to a worker on the same `PROTOCOL_VERSION` whose last report says it can run it, and warns when queueing if no online worker can. Old versions stay in the code until no video uses them.

**Restyling at render** (ADR-0002)

- The style makes every asset on-style when it renders: for 3D it replaces materials with its own shading and outlines and maps colours to its palette; for SVG it normalises strokes and colours.
- Checks warn about what restyling can't fix: too many polygons, text baked into an image, odd proportions, file size.
- *Built (milestone 3, part B), Pixel Machine:*
  - **3D models.** `meta.object` may be a GLB/glTF instead of a parts-kit object. `pm.modelObject` (Worker-safe, from `readModelStructure` in `packages/assets`) maps each material to a palette role: a role it names (material name or `extras.role`), emission (green-blue → `screen`, else `glow`), see-through blending (`glass`), metalness by hue (`metal`, `gold`, `copper`), else the role whose ramp is nearest its base colour in OKLab. Every node becomes a part (id from its name), anchored at the centre of what it draws; node extras `shell`, `internal`, `hidden` work like the kit's flags. It is centred and scaled to the padlock's size, and the renderer bakes that scale into every translation and the geometry, so motion offsets are in the style's units. It explodes by node: the first level with two or more nodes slides away from its biggest node. The renderer (`model3d.ts`, GLTFLoader) swaps every material for the role's toon material, so outlines, rim light, glow, x-ray and the low-res dither pass treat it exactly like a parts object. upload_asset answers with the part ids, the role of each material, the explode and the scale.
  - **SVGs.** A scene's `pictures` (up to 2) show an SVG asset as pixel art on a riveted cream plate with an optional gold head: normalised (`normalizeSvg`: crisp edges, strokes at least a pixel), rasterised at the style's pixel size, every pixel snapped to the palette and outlined in ink (`pm.pixelate`).
  - Loading is held by `delayRender` until the object and every picture are in; drawing stays a pure function of the frame.
  - **Generic SVG normalisation** for later styles: `normalizeSvg(svg, { colors, renderWidth, strokeWidth | minStrokeWidth | maxStrokeWidth, nonScalingStroke, lineCap, lineJoin, crisp })` in `packages/assets` (Worker- and browser-safe, works on the sanitiser's output): every colour (attributes, `style`, `<style>`, gradient stops) mapped to a palette or a function, alpha kept; stroke widths in pixels at the drawn size. Paper (milestone 4) uses it for uniform line art.

**Library** (per workspace, its own page with two tabs)

- **Sounds:** music tracks and effects the owner uploads, usable by any style. Each records kind (music or effect), mood tags, tempo (music), length, and an optional licence and source; the uploader having the rights is enough.
- **Assets:** objects, SVGs, models and images promoted from videos, tagged with their style. Later videos in that style reference them instead of redrawing them.
- `get_style` and the Styles page show each style's slice. Library items are never deleted automatically.
- *Built (milestone 3, part A):* `core/library.ts` holds the rules. **Promote** copies the video's file into a Library file of its own (`ws/<ws>/library/<kind>/`), so the video's asset and the entry never depend on each other. **Use** gives a later video an asset row of its own that points at the Library file (`sharesFileOf`): no re-upload, no copy, and the script names it as `asset:<id>`; assets only for videos in their style, sounds for any. **Remove** soft-deletes the entry; Library files are never deleted, so a video using it keeps working. Sounds are uploaded by a person on the Library page (several files at once, signed PUT links, checked and measured when the bytes arrive); a sound pick at Script that names `library:<id>` becomes the video's own asset the same way.

**The first styles**

- **Pixel Machine** (built, draft), from `videos/rsa-engineered`: pixel-art, cel-shaded exploded machines built from a parts kit, chiptune, no narration (Voice is skipped). 9:16 20-60 s, 16:9 30-240 s, 1:1 20-90 s. Its object is one parts-kit asset or 3D model (`meta.object`); restyling maps each part's palette role (a model's materials are mapped to roles) to the style's toon ramp, outlines and glow; SVG assets appear as pixel-art `pictures`.
- **Paper** (built, draft, milestone 4 part B), from `videos/vox-kit` (first seen in `videos/gates-farmland` and `videos/gold-rush`): narrated investigative explainer on charcoal or off-white paper. 9:16 30-120 s (best 45-95), 16:9 30-720 s (best 60-480), 1:1 30-120 s; 24 fps; default voice `kokoro/am_michael` at 1.1. Thirteen blocks (title/chapter/term/date cards, article cards with the highlighter wipe and a stack of earlier headlines, quote cards, a stat with count-up and share ring, line, bars and share charts on a data asset or inline rows, an extruded line-art world map and US map, stacks of 3D line-art objects built from the numbers, SVG line art with labels and a magnifier, framed photos with their credit, the ending with every source), every timed field a word anchor, captions from `captionPages`; camera moves drift, push, pull, pan, rack, orbit, hold. Restyling: SVGs become line art (`restyleSvg`: one stroke weight, colours by lightness, red to the accent), data tables are drawn in the chart's tones, images sit in a paper frame. Its sound is an `ambient` recipe (bed and whoosh, tick, thump, shimmer on the schedule's cues) mixed under the voice (`mixPaper`). `preview_asset` draws its data tables (a chart), SVGs (line art) and images (framed, with the credit).

The four old formats (news, versus, listicle, explainer3d) were removed in milestone 5. Until the owner publishes Pixel Machine or Paper, the studio makes only their pilots: owners and admins start them (`startRule`), and the Styles page, Settings, the new-video form and `list_styles` say that styles are waiting for approval (`stylesWaitingNote` in `core/styles.ts`).

## 8. Swapping the renderer

The pipeline knows a video spec and this interface, nothing else:

```ts
interface Renderer {
  id: string;                               // "remotion"
  version: string;
  styles(): { id: string; versions: number[] }[];   // style ids and versions it draws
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

1. `apps/web` never imports the render adapter. Previews are the stills and the draft MP4 the worker made; the in-app player uses only the browser-safe compositions, loaded client-side.
2. The database has no Remotion-specific column. A render job's payload names its renderer by id (`remotion` today; per workspace later through `workspace_settings.default_renderer`), the worker picks that renderer from what it has loaded, and the render file records the renderer id and version that made it.
3. Line and word timing are computed in `packages/video-spec`, so any renderer shows the same subtitles at the same moments.

A second renderer is a new package that implements the interface. Voice works the same way through a `TtsProvider` interface.

## 9. Audio

- **One clip per script line.** The subtitle shows for exactly as long as its clip. Changing one line regenerates one clip.
- **Word timings.** *Built (milestone 4, part A).* Each clip carries `{word, startMs, endMs}` for every spoken word of its line (the line's text split at spaces, punctuation trimmed: `lineWords`), so a block can land a visual on a spoken word and the caption can light the word as it is said. The provider's words are matched to the line's (`alignWordTimings`: a dropped or split word shares its neighbours' time); a provider without timings (the HTTP server) gets them estimated at the clip's pace, and the `fake` voice paces them evenly (`estimateWordTimings`). They travel in the `tts` result (`clips[].words`, `PROTOCOL_VERSION` 6), are stored on the clip (`assets.meta.words`), shown by `get_video` (each word's start), and passed with each clip in stills and render payloads (`audio[].words`) and preview props. `buildTimeline` puts every line's words in frames (`LineTiming.words`), from the clip or, before voice exists, at reading pace.
- **Word anchors.** *Built.* An anchor names a moment in the narration: `{ "line": "s3l2", "word": "froze" }` (by text; several words pick a place, `nth` a later match), `"word": 4` (by number, 1 = first), no `word` for the line itself, `"edge": "end"` for when it ends, `"offsetSeconds"` to shift. `resolveAnchor` (`packages/video-spec/src/anchors.ts`) turns it into a frame, falling back to the line's start for a word it cannot find and to reading pace without clips. A scene's `start` anchor moves the cut between it and the previous scene to that word, mid-line, without moving the narration; styles use `AnchorSchema` for every field that says when something happens (`wordAnchors: true` on the style). `validateSpec` runs `checkAnchors` on every script at save: unknown line, word number past the end, a word the line does not say (listing its words), a missing `nth`, a scene start outside its own or the previous scene's lines, or out of order. `get_style` explains anchors for such styles.
- **Spoken and shown text, captions.** *Built.* A line may have a `display`: what the subtitle shows when it differs from what is said (figures for numbers said as words, as the hand-made gold video did with its caption overrides); the subtitle rules check it, the voice reads `text`, and changing it does not touch the clip. `captionPages(timeline)` (`captions.ts`) cuts each line's shown text into pages of at most 2 lines of 32 characters (never across lines, breaking early at a sentence end or a long pause) with every shown word timed from the spoken words ("2022" lasts "twenty twenty-two"); `captionAt(pages, frame)` gives the page and the word being spoken. Paper is the first style to use captions.
- **Voice per video.** *Built.* The style gives a default (`sound.narration`). At Script, Claude recommends one from the voices the workers report (`list_voices`; `save_script` refuses a voice no worker has, and warns when no worker has reported any); it becomes the video's voice (`videos.voice`), and the owner confirms or changes it at the stop. A single video may change its voice, or choose none; there is no workspace house voice (the old workspace default was copied onto its videos by the migration and dropped). Changing it marks all the video's clips out of date; changing a line's text marks only that line's clip (the clip's hash is the plain spoken text and the voice, so markup and `display` edits keep it). A video without narration skips Voice. On the development machine the worker reports Kokoro's voices (`TTS_PROVIDER=kokoro`).
- **English only,** recorded on each video so other languages can come later.
- **Voice model.** Kokoro-82M (Apache-2.0) is the default. It runs on CPU too: on the development machine it is installed at `~/.local/share/kokoro-tts` with a `say` CLI (about real time at 2 threads) that writes trimmed per-line WAVs and `timings.json` from Kokoro's own token timestamps, snapped to the silences. The worker uses it there through `TTS_PROVIDER=kokoro` (*built*, milestone 4 part A): `apps/worker/src/tts/kokoro.ts` starts `apps/worker/kokoro/kokoro_stdio.py` (the `say` method: trim, peak −1 dBFS, Kokoro's token timestamps snapped to silences) in the Kokoro venv, at nice 19 on 2 threads, keeps it while lines are voiced and stops it after a minute idle; it reports Kokoro's English voices (`am_michael`, `bm_george`, `af_heart`, …) in the heartbeat. Any machine can run it (install steps in `apps/worker/README.md`). Chatterbox stays optional for cloned voices through `apps/tts-server` (`TTS_PROVIDER=http`), but it is archived, has no RTX 50-series torch build, and watermarks every clip. Check each model card's licence before commercial use.
- **Transcription check.** *Built.* After a clip is made, a speech-to-text model on the worker machine transcribes it and the result is compared with the line (1 − word error rate; numbers compared as figures and as years and money are said, so "2021" heard for "twenty twenty-one" matches). With `kokoro` this is faster-whisper `base.en` (int8, CPU) in the same Python process (`KOKORO_STT_MODEL`); with `http`, the server's `/transcribe`. A clip below 0.85 is regenerated automatically, up to twice; the best attempt is kept and the Voice step flags it.
- **Lengths and loudness.** The worker measures each clip, stores the length, and normalises loudness once so every video comes out at the same level. Remotion's `calculateMetadata` sets the video length from the clip lengths.
- **Music and effects.** At Script, Claude picks them from the Library's Sounds (starting from the style's default tags), or makes new music for the video when that serves it better: an audio file it made, or a sound recipe as JSON data, never code. Each choice gets a one-line reason in the step note. They are mixed in at Render; if nothing was chosen, the worker generates sound from the style's recipe. *Built:* the recommendation (tags or a description, and the reason) is stored on `videos.sound` and its reasons in the Script step note; the Library and recipes (milestone 3, part A); mixing (part B).
- **Mixing at render** (milestone 3, part B). The app resolves the picks (`resolveSoundPlan` in `core/sound.ts`) and the render payload carries them (`sound`, `PROTOCOL_VERSION` 5); a chosen sound is part of the render's identity, so changing it makes renders out of date. Music, in the order of what was picked: a Library sound or the video's own audio file is used as it is (with the Library's tempo); a sound recipe (the video's own) is generated; nothing usable, the style's recipe. Effects: an audio file plays at every style cue named by its pick's `cue` (or a tag naming one; `get_style` lists the cues), at the level of the generated effect it replaces; the other cues stay generated. For Pixel Machine a chosen track replaces the chiptune bed: trimmed or looped (on whole bars when the tempo is known, seams crossfaded), faded in and out, starting on frame 0 so it turns over with the loop, at the generated bed's loudness; the mix is normalised to −14 LUFS integrated (BS.1770 in JS) with a soft limit at −1.5 dBTP, as the pilots were. The worker reports what it mixed (`sounds` in the render result: music source, each effect cue file or generated, loudness), stored on the render and shown on the Render tab. Narrated styles: `mixNarration` (music fitted, 18 dB under the voice and ducked a further 12 dB while it speaks, −16 LUFS integrated) runs when a narrated video picked a music file. Paper always mixes its own (`mixPaper`, built in milestone 4 part B): the voice normalised to −16 LUFS, the bed (a chosen file, else a chosen recipe, else the style's `ambient` recipe, swelling at act changes) 18 dB under it and ducked 12 dB while it speaks, and its effects on the schedule's cues (a chosen effect file replaces its cue).

## 10. Worker

A Node program that runs on any machine (later a service that starts at login). Today that is the development machine: no GPU (Intel integrated graphics, 4 cores, 7 GB), so 3D renders through software WebGL (`CHROMIUM_GL=swangle`), and it runs one heavy job at a time (Remotion concurrency 1, niced) because it overheats. A GPU PC or a cloud machine can be added later without design changes.

1. It signs in to the app with an API key created in Settings. The key is tied to the workspaces the worker may serve and can be revoked.
2. It sends a heartbeat every 20 seconds, with its capabilities (protocol version, renderers and the styles and versions each draws, the asset kinds each previews per style (`assets`), installed voices; `list_voices` reads them). The overview shows "Worker online" from that. `PROTOCOL_VERSION` is 6 since milestone 4, part A (word timings: `words` on every clip of a `tts` result, and with each clip in stills and render payloads); 5 was milestone 3, part B (`asset_still` for models and SVGs, the chosen `sound` in render payloads, `sounds` in render results; 4 was part A's asset kinds `svg`, `model`, `data`, `sound`, `sound_recipe`; 3 was milestone 2's `asset_still` job, `assets` in capabilities and asset kinds `parts` and `preview`; 2 was milestone 1's eight steps); a worker on another version gets no jobs.
3. It asks the app for the next job every 5 seconds. The app claims the job in one atomic statement, so a job is never handed out twice.
4. It downloads inputs through signed links into a local cache, runs the job, uploads the result through a signed link, and posts progress as it goes.
5. A running job with no heartbeat for two minutes goes back to the queue. A machine that shuts down mid-render loses only that attempt.
6. The Remotion bundle is built once at start and reused for every render.

Voice providers (`TTS_PROVIDER`): `kokoro` (Kokoro-82M through a local Python child process, CPU is enough; word timings from Kokoro, transcription with faster-whisper `base.en`), `http` (`apps/tts-server` on a GPU PC: Kokoro or Chatterbox; word timings estimated) and `fake` (a tone with evenly paced timings, for tests). The development machine runs `kokoro`.

Job types: `tts` (all out-of-date lines of one video, each clip with its word timings), `stills`, `render` (draft or final; for a style without narration the renderer generates the soundtrack from the style's recipe, synced to the schedule, and mixes it in), `asset_still` (`preview_asset`: one asset alone in the video's style and size, uploaded as `preview` files: parts objects and models assembled and exploded, SVGs on their plate; the job records the asset's kind so only a worker that previews it claims it).

## 11. Data model and storage

Better Auth owns `user`, `session`, `account`, `organization`, `member`, `invitation`, the API key table and the OAuth tables.

Ours, each with a workspace id:

| Table | Holds |
|---|---|
| `videos` | The video: title, style id and version, size (9:16, 16:9, 1:1), language (`en`), pilot flag, step and its derived status, position in column, assignee, the video spec (JSON), its own voice (null: the style's default), the sound recommendation, thumbnail, caption and hashtags, when it reached Final |
| `video_steps` | Per video and step: status (incl. `skipped`), started, finished, error; at stops the approval request (by, when, note) and decision (approved or changes requested, by, when, note, hash of what was approved) |
| `step_notes` | Append-only: video, step, author, actor kind, client and model, summary, sources used, decisions, what was left out and why, notes for the next step, time |
| `sources` | Research facts and their source links |
| `assets` | Every file: kind (image, audio (a voice clip), still, render, file, parts, preview, svg, model, data, sound, sound_recipe), R2 key, size, length, width and height, input hash; licence, author, source link, label (required for images); `meta` holds an uploaded asset's name, style, content hash, summary and warnings, the Library entry it was taken from (`library`) or promoted to (`promotedFrom` on the Library copy), and which asset and view a preview shows. Library files are asset rows without a video |
| `library_sounds` | Per workspace: the file (`asset_id`), name, kind (music, effect), mood tags, tempo (music), optional licence and source, who uploaded it; soft-deleted |
| `library_assets` | Per workspace: the Library file (`asset_id`), name, kind (parts, svg, model, image), style id and version, tags, the video and asset it was promoted from, who promoted it; soft-deleted |
| `jobs` | Type, payload, status, progress, attempts, worker, heartbeat, error, result |
| `workers` | Name, last seen, capabilities from the heartbeat, workspaces it serves |
| `events` | Activity log: who or what did what to which video |
| `comments` | Notes on a video, optionally tagged with a step |
| `workspace_settings` | Styles switched on, default renderer |

Migration `0002_styles_steps` (milestone 1) renamed the format and stage columns, mapped the old stages (images → assets, audio → voice, video → preview, which now needs the Preview approval), turned the old final approval into `finished_at`, dropped the review checklist and the workspace default voice, and added `step_notes`. It is written by hand (renames keep the data); its snapshot is what drizzle-kit generates for the schema.

Migration `0003_library` (milestone 3, part A) adds `library_sounds` and `library_assets`; the new asset kinds needed no column (the kind list is in `packages/contracts`: `PROTOCOL_VERSION` 4). Part B needed no migration: a render's `meta.sounds` records what was mixed.

R2: one private bucket, keys start with `ws/<workspace>/videos/<video>/`; the Library under `ws/<workspace>/library/`. After each finished job, cleanup keeps the newest stills, the newest draft, the current and approved finals and each line's current clip; files these replaced are deleted. Uploaded assets and Library items are never deleted automatically. Every upload is checked against `ALLOWED_TYPES` in `server/core/media.ts`, and the blob route sends a sandboxing CSP; new asset kinds keep both. Kinds with checks (svg, model, data, sound, sound_recipe, and SVG images) are buffered by the blob PUT route and stored only after `storeCheckedUpload` (an SVG as its sanitised text); a refused upload removes its pending row.

## 12. Screens

Built in milestone 1 unless marked *later*.

- **/login**: Google button.
- **/** Overview, from `dashboard-01`: stat cards (in pipeline, waiting for a worker, waiting at a stop for you, finished this week), chart of videos finished per week, table of what needs attention, worker status, recent activity.
- **/board**: eight columns, one per step, the two stops marked; cards show thumbnail, title, style, size, assignee, step status with progress, days in step, and "waiting for approval" at a stop. Dragging runs `moveVideo`: a move into or past a stop without approval snaps back and asks for approval. "New video" creates a video in Idea.
- **/videos/[id]**: one tab per step: Idea, Research, Script, Assets, Voice, Preview, Render, Final, each with its output and its step notes (who, client, model, summary, sources, decisions, left out, notes for the next step). Skipped steps say why. Idea sets style (switched-on styles; drafts only for pilots, by owners and admins), size (the style's sizes) and language. Script has the generic editor with checks shown as you type and the recommended voice, music and effects with their reasons; the voice picker lists the voices the workers report. Assets shows each image, and every other asset kind (parts objects with their newest preview still, SVGs as the sanitised file in an `<img>`, 3D models and SVGs with their newest `preview_asset` still (the Library's Assets tab too), data tables and recipes with their summary, sounds with a play button), each with its warnings, its `asset:<id>` and "Promote to Library" (or "In Library"). Voice plays each line and regenerates one. Preview has the stills grid and the draft player; Render the final render and the render log; Final download, caption and hashtags (*later:* thumbnail). At Script and Preview the stop panel shows the approval state: owners and admins approve or send back with a reason; members and read-only views see who approves and can ask for approval. There is no approve control anywhere else.
- **/styles**: every style as a card with name, version, draft or published, sizes with length ranges, narration, blocks and how many videos use it, and whether it is on here (*later:* preview video).
- **/styles/[id]**: read-only: the style guide, sizes and length ranges, every block with its fields (*later:* a sample still), camera moves, default voice and sound tags, every video made in it, the workspace switch (owners and admins), and "Make a video in this style" (title, size and language; creates a video in Idea with the style set), and its slice of the Library (assets tagged with it, sounds matching its music and effect tags).
- **/library** (milestone 3, part A): in the sidebar. Sounds tab (upload several music tracks and effects at once with kind, mood tags, tempo and optional licence; filter by kind; play; edit name, kind, tags, tempo, licence and source; remove) and Assets tab (promoted assets as a grid with thumbnails, kind, style, tags and source video; filter by style; remove).
- **/settings**: members and invitations, workers and their keys (with the styles and voices each reports), styles switched on, how to connect Claude.
- A workspace switcher in the sidebar.

## 13. Build order

Each milestone ends in something you can use.

**Done** (old steps 1 to 5):

1. Scaffold and login: Next.js on Workers, D1 with Drizzle, Better Auth with Google, organizations and invite-only sign-in, `dashboard-01`.
2. Board: kanban, video page, comments, activity log, polling, overview on real data.
3. Formats, video spec and MCP: format registry, `/mcp` with sign-in, research, script and image tools, generic script editor.
4. Worker and rendering: API key, job API, worker with heartbeat, renderer interface, stills and render jobs, playback, `get_stills`.
5. Audio: voice server, per-line clips, transcription check, audio-driven timing, loudness.

**Next:**

1. **Style system and deploy.**
   - *Built (server, data, contracts, worker, MCP):* the style registry with the four legacy styles; style, size and language on videos with the size check; the eight steps with the two stops (approval in the web app only, `request_approval` for Claude), skips, Final reached by itself; step notes; `list_styles`, `get_style`, `list_voices`; the per-video voice and Claude's voice, music and effects recommendation with reasons in the Script step note; `PROTOCOL_VERSION` 2 (steps, `styles` in capabilities).
   - *Built (dashboard):* "style" and "step" everywhere users see them; the Styles list and style pages with the workspace switch and "Make a video in this style" (`startRule` in `core/styles.ts` decides who may start a video in which style); the board's eight columns with the stops and the waiting state; one tab per step with its step notes, Preview and Render apart; the stop panel (approve, send back with a reason, ask for approval); the voice picker and the sound recommendation at Script; style, size and language in the new-video form and the Idea tab. `DEPLOY.md` and `scripts/setup.sh` are up to date, and the OpenNext build passes at about 4.1 MiB compressed.
   - *Deferred:* word timings (done in milestone 4, part A); sample stills for blocks and a preview video per style; the thumbnail on Final.
   - *Next:* the owner deploys to the `workers.dev` address (`DEPLOY.md`). The items in section 15 marked "check at deploy" are settled there.

   *You can browse styles and drive a video's steps from claude.ai.*
2. **Pixel Machine (draft → published).**
   - *Built (part A):* `videos/rsa-engineered` turned into the `pixel-machine` v1 style (draft): blocks hook, machine, chapter, stat, follow (the HUD, answer ribbons and follow sign are part of them); a parts kit of 16 kinds (17 with the counter from part B) with palette roles and an explode description, the RSA padlock as one object; camera moves hold, push, pull, dive, orbit, truck, return as data; 9:16, 16:9 and 1:1 laid out per size; the chiptune and effects generated at render from the sound recipe and the schedule; `upload_asset` and `preview_asset` for parts-kit objects with the `asset_still` job (`PROTOCOL_VERSION` 3).
   - *Built (part B, 2026-12-04):* the pilots: the RSA video remade through the local studio over MCP only (videos #15 9:16, #16 16:9, #17 1:1: research with sources, the padlock uploaded and previewed with `upload_asset`/`preview_asset`, the scene plan with step notes and the sound recommendation, both stops approved in the web app as a local test by the agent, stills, draft and final render). Records in `videos/pilots/pixel-machine/` (specs, the object, research, step notes; MP4s in `out/`, not committed). Style fixes from comparing them frame by frame with the original: framing fits the object's box rather than its bounding sphere (zoom 1 fills the safe area; the 9:16 object area reaches 90 % of the height); 16:9 puts the card left-aligned and the object full-height right of centre; labels sit beside the object's screen box instead of at the frame edges; chapter 4 is back: the `counter` part (drum odometer) with the `digits` motion, `plaques` (MULTIPLY: 1 STEP vs FACTOR: 2^1024 TRIES), `fade` (dither a group out), `glint` (the marked teeth meeting), `spin.travel` (exact turns: 3233 teeth) and `move.scale`; `ribbonAt` holds a chapter's answers until the action lands. The style's example is now the pilot's script (`rsaExample(size)`). Studio fixes: `validate_script`/`save_script` no longer report an uploaded parts object as a missing image; `get_video` lists style objects and links the draft and the final MP4; `update_final` writes the caption and hashtags (Final had no MCP tool); `save_script` says when a change reopens a stop already passed; the asset-preview strip fits long names; the worker's `.env.example` lists `asset_still`.
   - *Next:* the owner watches the three pilots and publishes the style (or asks for changes). Open from the pilots: a script change after the Script stop only needs the Preview approval to move on (the Script approval shows as outdated but does not block); the hook lock does not hang on the rail's hasp as in the original; assets are per video until the Library (milestone 3), so each pilot uploaded its own copy of the padlock; the MCP client sees the draft only as a link (claude.ai cannot watch it; stills are what it judges by); the follow scene glides back to the opening pose in 1.8 s (the original took 2.6 s), so the last second is still mid-glide when the hook card pops back.
3. **Assets and Library.**
   - *Built (part A, 2026-12-04):* `packages/assets` (Worker-safe): the SVG sanitiser (allow-list tokenizer, output rebuilt from what it keeps, a hostile corpus in its tests), GLB/glTF checks with stats, CSV/JSON tables, WAV/MP3/Ogg lengths from headers, the general sound recipe schema (`SoundRecipeSchema`, `CHIPTUNE_EXAMPLE`) and `checkAssetFile`, one entry for every way a file arrives. Asset kinds svg, model, data, sound and sound_recipe through `upload_asset` and `request_upload` (`PROTOCOL_VERSION` 4); SVG images sanitised too. The Library: `library_sounds` and `library_assets`, `core/library.ts` (promote, use, remove, sound upload, the style slice), MCP `list_library`, `promote_asset`, `use_library_item`, sound picks by `ref`; the Library page, the style pages' slice, every asset kind on the video's Assets tab with "Promote to Library".
   - *Built (part B, 2026-12-04):* restyling at render in Pixel Machine: GLB/glTF models as the machine (materials to palette roles, normalised scale, every node a part, explode by node) and SVG `pictures` as pixel art (section 7); `normalizeSvg` for later styles; `preview_asset` for models and SVGs (Library and Assets tab thumbnails are those stills); mixing of the chosen music and effects with loudness normalisation and the narration hook (section 9); `PROTOCOL_VERSION` 5. Demo: #18 "How a pin tumbler lock works" (9:16, 26 s), made over MCP on the local studio as an agent test: a GLB lock designed in code (`videos/pilots/pixel-machine/demo-assets/make-lock-glb.ts`, plain arbitrary colours), a key-profile SVG, a 120 BPM test track uploaded on the Library page and looped by the render; both stops approved in the web app by the agent as the local dev owner (noted as test approvals). The MP4 is `videos/pilots/pixel-machine/out/demo-assets.mp4` (not committed).
   - *Open:* a model's hard-edged, untextured boxes shade flatter than kit parts (round them in the asset); textures and vertex colours are ignored (the role comes from the colour factor); text inside an SVG rasterises in its own font, not the pixel face; a sound recipe picked as an effect is not used (effects come from the style's cues); `restyleNotes` run for upload_asset, not for signed uploads.
   - *You upload a track and Claude uses it; Claude designs an object on claude.ai and it appears on-style.*
4. **Paper (draft → published).**
   - *Built (part A, 2026-12-04): narration.* A real voice on the development machine (`TTS_PROVIDER=kokoro`: Kokoro-82M on CPU through a Python child process, English voices in the heartbeat, transcription check with faster-whisper `base.en`); word timings on every clip (`PROTOCOL_VERSION` 6), stored with the clip, in `get_video`, stills and render payloads and the timeline; word anchors (`AnchorSchema`, `resolveAnchor`, scene `start` cuts mid-line, `checkAnchors` at save, explained by `get_style` for styles with `wordAnchors`); the line's `display` override and word-synced caption pages (`captionPages`, `captionAt`); transcript scoring that reads years and money as said. Checked end to end on #20 (versus, three lines, `kokoro/am_michael`): three clips of 3.2–3.5 s at about −16 LUFS, every transcript 100 %, word timings in `get_video` and the preview props.
   - *Built (part B, 2026-12-04): the Paper style (`paper` v1, draft).* Rebuilt from `videos/vox-kit` after contact sheets of the reference (a 6-minute explainer and its breakdown) and of the two hand-made videos; what made the reference feel finished and the hand-made videos less so: content filling the frame (the hand-made 9:16 videos used the top half and small mono labels), one idea per frame in big type, a camera that never sits still, labels that never collide, maps that re-frame on each place as it is named, a new element every couple of seconds, varied registers. Paper fixes them in the style: per-size layouts (16:9 its own compositions), type sized by `fit` on the real font widths with minimums, a default camera move per block plus named moves (push, pull, pan, rack, orbit), every element landing on its word (unanchored ones kept in order between anchored ones), a static-scene check, label collision avoidance with leader lines, a paper that morphs between scenes, clean word-synced captions without a pill. Blocks, data assets, line-art SVGs, framed images with credits, the ambient bed and effects (`mixPaper`), checks (sources under every figure and listed in the ending, ILLUSTRATIVE charts, highlights ≤ 8 words, neutral article cards, places, text fit, beats, length), `preview_asset` for data, SVG and image (`PROTOCOL_VERSION` 7: data and image previews, an image's `credit`). The example (a 67 s gold slice using every block) renders in all three sizes; stills, contact sheets and the voiced 9:16 render (Kokoro `am_michael`) are made by `videos/pilots/paper/stills.ts` and `render-voiced.ts` (outputs in `videos/pilots/paper/out/`, not committed).
   - *Open:* 3D frames cost about 0.3-0.6 s each on the CPU machine; the US map is small in 9:16 (rack in on states); photo scenes need licensed images (the example uses a procedural render); no acronym-build block (the reference's MCAS); the flight-replay idea became the `timeline` block in part C.
   - *Built (part C, 2026-12-04): the pilots.* The gold story made three times through the local studio over MCP only, as Claude would from claude.ai: #21 9:16 (102 s), #22 16:9 (193 s, four chapters) and #23 1:1 (71 s), each its own cut. One research pass (`videos/pilots/paper/research.md`, re-checked on 4 Dec with web search against WGC, SAFE, the World Bank, ECB, the Fed, CNBC and Reuters: price $3,707 and down 33.7 %, Poland's October buying 17 t not 27 t, WGC's 3 Dec monthly update), six data tables and a vault SVG per video, three public-domain 1941 archive photos in 16:9, scripts with every beat on its word, Kokoro `am_michael`, both stops approved in the web app as a local test by the agent (noted on each approval), final MP4s at about −16 LUFS (`videos/pilots/paper/out/gold-<size>.mp4`, not committed). Records in `videos/pilots/paper/` (research, `make-specs.ts` and the specs, data tables, SVG, sound recommendation, step notes). Style fixes from comparing them frame by frame with `gold-rush.mp4` and the reference: the new `timeline` block (dated events landing on their words, a travelling dot: the reference's replay, used for China's buying streak); 9:16 fills its stage (stat and hook title larger and centred, the stacked share a tall column, the line art and its lens filling the stage, several object stacks running back into the picture, bigger quote type); the US map frames the named states in 9:16, seen more from above; map labels drop below their point instead of crowding under the title, and big countries attach their label nearer the middle in tall frames; counts, bars, segments, stacks, rings and events land 0.4 s before the cut; line art draws on completely at any size (Chrome cut the `pathLength` draw-on of non-scaling strokes short on a drawing scaled up); a 2D rack no longer slides a chart's title off-frame; the stat's ring sits beside the figure in 1:1; earlier headlines fan readably above an article card; illustration labels on tabs; the ending's sources roll under their heading. Studio fixes: `save_research` failed with more than about ten sources (D1 binds at most 100 variables a statement: sources are inserted in chunks); `get_style` returned about 650 KB by default (it now leaves the script's JSON Schema out unless asked: about 70 KB); the transcription check flagged correct clips ("tonnes" heard as "tons", the "and" of "four hundred and thirty-five") and blocked the Voice step; queueing a second voice job silently cancelled the queued one's lines (now merged, and said); the static-scene check fired on every data-asset chart (its row anchors now count); `preview_asset` described data tables and images as "assembled and exploded".
   - *Open (from part C):* an acronym build (the reference's MCAS) was not added: the gold story has no acronym worth building; `get_stills` returns at most 10 stills a call (a 22-scene video pages with `frames`); a script edit after the Script stop needs only the Preview approval (as in milestone 2); Kokoro runs at about half real time here (about 9 minutes for the 16:9 narration) and a final 9:16 render of 102 s takes about 13 minutes; homophones ("too" heard as "two") still cost transcript points; this machine cannot resolve `commons.wikimedia.org` (licences were read through the Wikipedia API).
   - *Next:* the owner watches the three pilots and publishes the style (or asks for changes).
5. **Clean-up.** *Done (2026-12-04).*
   - *Removed:* the four old formats (news, versus, listicle, explainer3d) and everything only they used: their schemas, guides, checks, examples and compositions, `migrateLegacyContent` and its fixtures, the `legacy` flag and badges, image/cue/fact schema pieces, the closing, image-label and item-cue checks, the whole-line subtitles and scene-relative timeline, their display-text layout check, Studio compositions, fixture photos and generator scripts (about 9,400 lines). Tests run on Paper and Pixel Machine pilots; tests of published-style rules publish a style through a mocked registry (`publishStyles` in `core/test-kit.ts`).
   - *Videos in a removed style* (only in the local dev database, e.g. #20 in versus): "style no longer available" on the board, the video page, `get_video` and `list_videos`; every step check fails with `style.gone`, so they cannot move on, and voice, stills, renders and asset previews are refused; they can be read, sent back and archived. No D1 migration, and stored specs are untouched.
   - *No published style:* both styles are drafts, so the Styles page, Settings, the new-video form and `list_styles` say that styles are waiting for the owner's approval (`stylesWaitingNote`); owners and admins start pilots, members wait.
   - *Renamed:* `packages/formats` → `packages/styles` (`@studio/styles`), `renderer-remotion/src/remotion/formats/` → `.../styles/`, `FormatInfo` → `StyleInfo`, `SUPPORTED_FORMATS` → `SUPPORTED_STYLES`, `FormatRefSchema` → `StyleRefSchema`. `spec.format` stays: it is stored data and wire protocol (`StyleRefSchema` says why).
   - *Costs and limits:* the OpenNext bundle is 4.95 MiB compressed (22.0 MiB raw), with no renderer code, fonts or map shapes in it; sections 14 and 15 hold the numbers. Fixed: D1 statements that grew with a video's assets (`inChunks`), size caps on the brief, sources and script, and a bitrate cap that keeps every render under the upload limit. Also fixed: the Remotion Studio command read the wrong fields from `get_preview_props`.
   - *Leftovers:* the hand-made videos' `render.sh` take `RENDER_LOCK` (default `$XDG_RUNTIME_DIR/shorts-studio-render.lock`); the demo GLB is generated, not committed; DEPLOY.md and `scripts/setup.sh` cover a first deploy to `workers.dev` end to end.
   - *Next:* the owner deploys (DEPLOY.md) and settles the "check at deploy" items in section 15, then watches the pilots and publishes Pixel Machine and Paper (DEPLOY.md, "Publishing a style") or asks for changes.

Later, not scheduled: old-render cleanup, retry and error states, time-per-step numbers, live updates through a Durable Object if polling feels slow, a studio-run automatic runner. Not in this plan: billing, posting to YouTube, Instagram or TikTok, opening the studio to clients.

## 14. Running cost

- **Workers Paid: $5 a month.** The `workers.dev` address is free, but the plan is not: the free plan's 10 ms of CPU per request is too little for a Next.js app, and the app bundle (4.95 MiB compressed, 22.0 MiB raw after milestone 5; 4.1 MiB after milestone 1) is over the free plan's 3 MiB. Validating a script costs about 25 ms of CPU (100 ms on an isolate's first call), far inside the 30 s a request may use. Paid includes 10 million requests and 30 million CPU-milliseconds. A running worker makes about 650,000 a month (claims every 5 s, heartbeats every 20 s); each open board polls every 4 s, about 650,000 a month per person who keeps it open all day. Four people stay well inside the included amount.
- **D1:** inside what Workers Paid includes (5 GB, 25 billion row reads a month). One database can grow to 10 GB.
- **R2:** 10 GB free, then $0.015 per GB a month, no download fees. Final renders of the pilots (1080p, CRF 18, AAC):

  | Style | Size | Length | File | Bitrate |
  |---|---|---|---|---|
  | Pixel Machine | 9:16 | 42 s | 31 MiB | 6.2 Mbit/s |
  | Pixel Machine | 16:9 | 42 s | 22 MiB | 4.4 Mbit/s |
  | Pixel Machine | 1:1 | 42 s | 16 MiB | 3.2 Mbit/s |
  | Paper | 9:16 | 102 s | 32 MiB | 2.6 Mbit/s |
  | Paper | 16:9 | 193 s | 51 MiB | 2.2 Mbit/s |
  | Paper | 1:1 | 71 s | 15 MiB | 1.8 Mbit/s |

  So about 20-40 MB per short, and up to 90 MiB for the longest 16:9 videos (the renderer's cap). Cleanup keeps each video's newest draft, the current and approved finals, the newest stills and current clips, so a finished video holds about 1.5 times its final. A hundred finished shorts fit in the free 10 GB.
- **Voice and rendering:** the worker machine's electricity.

## 15. Risks and things to settle

- **App size on Workers (check at deploy).** `wrangler deploy --dry-run` after milestone 5 measures 4.95 MiB compressed, 22.0 MiB raw (4.1 MiB after milestone 1; the growth is the Library, the assets checks, MCP tools and the two styles' Worker-safe code). The server chunks hold no renderer code, fonts or map shapes: from the styles only schemas, checks, layouts (the font widths and Pixel Machine's 44 KB slab face that the text-fit checks need) and place names. Over the free plan's 3 MiB, inside paid's 10 MiB; Cloudflare's limits page now counts only the uncompressed size (64 MiB on paid). The first deploy confirms it.
- **claude.ai sign-in to the MCP server (check at deploy).** Better Auth leaves automatic client registration off and uses published client identities, which is also claude.ai's recommended setting. It needs a real test with both Claude Code and claude.ai on the deployed URL.
- **Better Auth with Drizzle on D1.** Works locally. If the Drizzle route misbehaves, Better Auth keeps its built-in adapter for its own tables and Drizzle handles ours.
- **Auth checks per page.** OpenNext's support for the Next 16 `proxy.ts` file is experimental, and Better Auth advises checking the session in each page and route anyway. That is what we do.
- **Workspace isolation is code.** One missed filter leaks another workspace's videos or Library. Section 4's single query package and build-time test are there for this.
- **Uploaded SVGs, models and audio.** Files are served from the app's own origin. SVG sanitising on upload, `ALLOWED_TYPES` and the sandboxing CSP must all hold; a GLB is parsed by the renderer on the worker, so size and polygon limits are checked before a job takes it.
- **A CPU-only worker is slow.** 3D through swangle, one heavy job at a time: Preview drafts and `preview_asset` stills will take minutes, and jobs wait while the machine is off. A second worker on another machine needs no design change.
- **Old style versions pile up.** The worker must render every version still in use, so old versions stay in the code until no video uses them.
- **Remotion licence.** Free for individuals and for companies of up to three people. You plus three teammates is four: read the licence terms before the team grows past that or anyone outside it uses the studio, and budget for the company licence ($25 a month per seat, or $0.01 per render with a $100 monthly minimum).

**Platform limits** (reviewed in milestone 5 against Cloudflare's limits pages; Workers Paid):

| Limit | What hit or could hit it | Status |
|---|---|---|
| D1: 100 bound variables a statement | `save_research` crashed at 19 sources (10 columns a row) | Fixed in milestone 4: inserts in chunks (`chunkRows`). Milestone 5: the asset lookups that grow with a video's assets (`assets.getMany` for a job's outputs, `library.assets.fromAssets` on the video page) run in chunks too (`inChunks`), with a test that counts every statement's variables. Other `inArray` lists are a worker's own jobs or workspaces: small |
| D1: 2 MB a row or value, 100 KB of SQL text | A huge script, brief or step note | Fixed: the brief is capped at 100,000 characters, 300 sources of 2,000 characters a field, the script at 1 MB (`script.too_large`); step notes were already capped (about 0.5 MB at most). Values are bound, so the 100 KB statement text is not reached. A 12-minute 16:9 Paper script is about 60 KB |
| D1: 1,000 queries a request | A video page or `get_video` makes a few dozen; finishing a voice job of many lines or a cleanup makes a few per file | Open, not measured; far from it for a short (14-40 lines) |
| Request body: 100 MB (`workers.dev` and Free/Pro zones) | Render uploads go through the app in one PUT (streamed to R2 with `FixedLengthStream`, so memory is not the issue); the app takes 95 MiB. A 16:9 Paper video of 12 minutes at CRF 18 would be about 200 MB, a 4-minute Pixel Machine 16:9 about 130 MB | Fixed: the renderer caps the bitrate from the length (`encodingCap`) so a render stays under 90 MiB; short videos are untouched. Open: R2 multipart uploads through the worker routes would keep full quality for the longest videos (a protocol change) |
| Memory: 128 MB an isolate | Checked uploads (SVG, model, table, sound, recipe) are buffered before their checks | Within: the largest checked kind is 25 MB (audio) |
| R2 objects | 5 GiB a single PUT | Not reached (90 MiB cap) |
| CPU: 30 s a request (configurable to 5 min) | `validateSpec` on save and on every video-page poll: about 25 ms warm, 100 ms on an isolate's first call (the JSON Schemas are built once); GLB checks on 15 MB models | Within. Open: measure on the deployed Worker |
| MCP response sizes | `get_style` returned about 650 KB | Fixed in milestone 4: the JSON Schema only when asked; `get_style("paper")` is 69 KB of text (145 KB with its structured copy). `get_stills` returns at most 10 images a call (`frames` pages through a long video). `get_video` with the script is about 20-70 KB for a Paper video. Open: whether claude.ai truncates large tool results; check at deploy |
| Subrequests: 10,000 a request | None near | Within |

## 16. Open questions for you

Resolved: the domain (`workers.dev` first), the GPU PC (the worker runs on any machine), the next formats (Pixel Machine and Paper), voice (chosen per video, no house voice), language (English only, recorded per video), approvals (owners and admins, in the web app only), and sound for styles without narration (Voice skipped; music and effects from the Library or the style's recipe).

None right now.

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
