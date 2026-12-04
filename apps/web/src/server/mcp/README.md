# Shorts Studio MCP server

Claude Code and claude.ai connect to `https://<your-domain>/mcp` and drive
videos through their steps as the signed-in person: read the board and the
styles, research, write and validate scripts with a sound recommendation, add
assets, move videos, ask for approval at the stops, save step notes, queue
stills and look at them. Every change goes through the same core services as
the web UI (`src/server/core/*`) with actor kind `claude`, so the activity log
shows "via Claude" and the same permission and step checks apply. No tool
approves a stop: `approveStop` refuses any actor but a person in the web app
(ADR-0006), and `server.test.ts` fails if a tool name contains "approve".

## Files

| Path | What |
|---|---|
| `src/app/mcp/route.ts` | The endpoint. POST carries JSON-RPC; GET/DELETE answer 405 after auth (stateless) |
| `src/server/mcp/http.ts` | Auth (personal key or OAuth token), then one stateless exchange via `createMcpHandler` |
| `src/server/mcp/server.ts` | `createStudioServer(session)`: `McpServer` with instructions and every tool |
| `src/server/mcp/instructions.ts` | Server instructions: the order of work and the honesty rules |
| `src/server/mcp/session.ts` | Signed-in principal, workspace choice, `ctxFor(user, ws, "claude")`, error mapping |
| `src/server/mcp/tools/*.ts` | Tools: `videos.ts`, `styles.ts`, `script.ts`, `steps.ts` (stops, step notes), `media.ts`, `preview.ts`; `common.ts` holds shared args |
| `src/server/mcp/refs.ts` | Pure helpers (video refs, workspace choice, issue formatting), unit-tested |
| `src/server/mcp/discovery.ts` + `src/app/.well-known/**` | OAuth discovery documents at the site root |
| `src/app/oauth/consent/**` | Consent page |
| `LOGIN_CONTRACT.md` | What `/login` must do to resume an OAuth authorization |

## Connecting

### Claude Code, OAuth (normal)

```sh
claude mcp add --transport http shorts-studio https://<your-domain>/mcp
# then in Claude Code: /mcp → shorts-studio → Authenticate
```

Claude Code finds the sign-in itself (401 challenge → metadata), registers as
a client, opens the browser at the app's login and consent pages, and keeps
the token. Add `--scope project` to share the entry through `.mcp.json`.

### Claude Code, personal key (no browser, CI, scripts)

Create a personal key in Settings (`createPersonalKey` in `core/workers.ts`;
keys start with `ss_` and have metadata `kind: "mcp"`), then:

```sh
claude mcp add --transport http shorts-studio https://<your-domain>/mcp \
  --header "Authorization: Bearer ss_…"
```

The key acts as the person who created it, in all their workspaces. Revoke it
in Settings.

### claude.ai

Settings → Connectors → Add custom connector → paste `https://<your-domain>/mcp`.
claude.ai signs in with OAuth like Claude Code. It can identify itself either
by dynamic registration or by a Client ID Metadata Document (CIMD, its
"published identity"); both are enabled. The app must be reachable from the
internet over HTTPS (claude.ai connects from Anthropic's servers, not from
your browser).

## Tools

Every tool takes an optional `workspace` (id or slug; default: the user's
first workspace). Videos are referenced by number (`14`, `"14"`, `"#14"`) or id.
Results are short markdown text plus `structuredContent` JSON; failures come
back as `isError` results with a message the model can act on, and validation
failures list every issue with its path (`scenes[2].lines[0].text`).

| Tool | Does |
|---|---|
| `list_workspaces` | Workspaces and roles; which one is the default |
| `list_videos` | Board: number, title, style, size, step, status, what blocks the next move (a check, or waiting at a stop), running job. Filters: step, status, search |
| `get_video` | Everything to continue mid-way: idea, style, size, language, brief and sources, script JSON with issues, voice/music/effects with reasons, assets with licence/author and style objects, clips, stills and renders (6-hour links to the draft and the final MP4), every step's check and skip, each stop's approval (requested, approved or changes requested, by whom, notes), the latest step note per step, jobs, comments |
| `create_video` | New video in Idea (title, style, size, language `en`, angle) |
| `update_idea` | Title, angle, style, size (style and size only before a script exists) |
| `update_final` | Caption and hashtags shown with the final MP4 |
| `list_styles` | Styles available here: draft or published, sizes with length ranges, narrated or not; says so while no style is published |
| `get_style` | Sizes and length ranges, camera moves, default voice and music/effect tags, style guide, blocks with their fields, JSON Schema and a complete example |
| `list_voices` | Voices this workspace's workers report, online first |
| `save_research` | Brief (markdown) + sources `[{fact, url, title?, publisher?, publishedAt?}]` + `ready` + optional `note` (the Research step note) |
| `validate_script` | Check a spec against the style and size without saving; issues with paths; lists assets not uploaded yet |
| `save_script` | Validate and save; nothing saved on errors unless `allowErrors` (never on schema errors). Optional `sound` (voice from `list_voices` or null, music, effects, each with a one-line reason; the reasons go into the Script step note) and `note` |
| `request_approval` | Ask an owner or admin to approve the stop the video is at (Script or Preview); the check must pass first. There is no tool that approves |
| `save_step_note`, `list_step_notes` | Append a step note (summary, sources used, decisions, left out, next step, client, model); read every note in full |
| `add_image` | Import an image from a URL with licence, author, label, source page → `asset:<id>` |
| `request_upload` | Signed PUT link and a ready curl command for a local file → `asset:<id>` |
| `upload_asset` | Store an asset after its checks (kinds `parts`, `svg`, `model`, `data`, `sound`, `sound_recipe`; text as `content`, binaries as `contentBase64`); errors refuse it, warnings come back → `asset:<id>` |
| `list_library` | The workspace Library: sounds (any style) and promoted assets (by style), each as `library:<id>` |
| `promote_asset` | Copy a video's parts/svg/model/image asset into the Library, tagged with its style |
| `use_library_item` | Give a video a Library entry as its own `asset:<id>`, without re-uploading |
| `preview_asset` | Up-to-date stills of one asset alone in the video's style and size, restyled (parts objects and models assembled and exploded, SVGs as the style shows them) as images, or queue an `asset_still` job and say to call again |
| `move_video` | Move a video; runs the step checks, skips Assets/Voice when not needed, waits at stops (asking for approval); queues worker jobs on entering Voice, Preview and Render |
| `queue_job` | `stills`, `tts` or `render` (draft; final only after the Preview stop is approved) |
| `get_job` | Job status, progress, error, whether a worker is online |
| `get_stills` | Latest stills as MCP image content (up to 10, evenly spread; ~3.5 MB per image cap), with frame, time and scene, and whether they match the current script |
| `get_preview_props` | Props to play a video locally in Remotion Studio (used by `npm run studio`) |
| `add_comment` | Note on the video, marked "via Claude"; optional `step` tag |
| `list_comments` | Every comment in full, oldest first, with author and step tag (`get_video` shows the newest six) |

The server instructions teach the order of work: `list_styles`/`get_style` →
`create_video` → research with sources → `save_research` with its note →
script from the style's blocks → `validate_script` until clean →
`save_script` with the sound recommendation and its note → stills → look → fix
→ `request_approval` at the Script stop and end the turn; a later session reads
`get_video` (step notes, approvals) and carries on through Assets, Voice and
the Preview stop. And the honesty rules: facts only from saved sources, licence
and author for every image, label archive images and illustrations, never pass
off an image as a photo of a real person, never claim a stop was approved.

`scripts/smoke-mcp.ts` drives a deployed endpoint through the same sequence
(`STUDIO_URL`, `STUDIO_MCP_KEY`); `comments.int.test.ts` covers it in-process.

## Auth flow

```
client                         app
  POST /mcp (no token)   ───▶  401  WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/mcp"
  GET  /.well-known/oauth-protected-resource/mcp
                         ◀───  { resource: "…/mcp", authorization_servers: ["…/api/auth"] }
  GET  /.well-known/oauth-authorization-server/api/auth   (also /.well-known/openid-configuration/api/auth,
                                                           /api/auth/.well-known/openid-configuration, and the bare root paths)
                         ◀───  authorize, token, registration endpoints; client_id_metadata_document_supported: true
  POST /api/auth/oauth2/register   (DCR)  — or a CIMD URL as client_id
  browser → /api/auth/oauth2/authorize?…&code_challenge=…&resource=…/mcp
         → /login?<signed query>   (signed out; LOGIN_CONTRACT.md)
         → /oauth/consent?<signed query>  → Allow → POST /api/auth/oauth2/consent
         → redirect_uri?code=…
  POST /api/auth/oauth2/token (PKCE, resource=…/mcp)
                         ◀───  JWT access token, aud includes …/mcp; refresh token with offline_access
  POST /mcp  Authorization: Bearer <jwt>  → requireMcpAuth verifies signature/issuer/audience → user = sub
```

A personal key (`Bearer ss_…`) skips all of that: `verifyKey(env, key, "mcp")`.

### Decisions

- **Protocol:** `createMcpHandler(factory, { legacy: "stateless" })`. It serves
  MCP 2026-07-28 (per-request envelope) and also the 2025 revisions
  (2025-06-18, 2025-11-25 initialize handshake) through the SDK's stateless
  fallback, from the same tool definitions. The Better Auth README suggests
  `legacy: "reject"`, but Claude Code and claude.ai may still speak 2025 revisions,
  and rejecting them would lock those clients out. No session store is needed
  in either mode; GET and DELETE (2025 session operations) answer 405.
- **One server per request,** bound to the authenticated user in the factory
  closure. Nothing is kept between requests (Workers).
- **Registration:** DCR is open (`allowUnauthenticatedClientRegistration`)
  because Claude Code registers itself; `clientRegistrationDefaultApplicationType:
  "infer"` lets it register its `http://localhost:<port>/callback` redirect
  (the default `web` type rejects non-HTTPS redirects). CIMD is on with the
  `mcp-2026-07-28` profile for claude.ai's published identity.
- **Scopes:** the provider's defaults (`openid profile email offline_access`).
  A token acts with the person's own role in each workspace; there is no
  narrower MCP scope yet.
- **Discovery at the root:** Better Auth lives under `/api/auth`, so its issuer
  is `…/api/auth`. The root `.well-known` routes serve the RFC 8414 / OIDC
  path-insertion variants and the RFC 9728 resource metadata (from the mcp
  plugin's own handler and the oauth-provider metadata helpers).

## Testing locally

```sh
npx vitest run apps/web/src/server/mcp          # unit + wiring tests (no DB)
curl -i -X POST http://localhost:3000/mcp -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'
# → 401 with the challenge; add -H "Authorization: Bearer ss_…" to get the initialize result
claude mcp add --transport http studio-local http://localhost:3000/mcp --header "Authorization: Bearer ss_…"
claude -p "list my videos" --allowedTools "mcp__studio-local__*"
claude mcp remove studio-local
```

Loopback `http://localhost` is accepted as the MCP resource for development
only; production must use HTTPS.
