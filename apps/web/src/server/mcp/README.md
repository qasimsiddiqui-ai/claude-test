# Shorts Studio MCP server

Claude Code and claude.ai connect to `https://<your-domain>/mcp` and work on
tickets as the signed-in person: read the board, research, write and validate
scripts, add images, move cards, queue stills and look at them. Every change
goes through the same core services as the web UI (`src/server/core/*`) with
actor kind `claude`, so the activity log shows "via Claude" and the same
permission and stage checks apply.

## Files

| Path | What |
|---|---|
| `src/app/mcp/route.ts` | The endpoint. POST carries JSON-RPC; GET/DELETE answer 405 after auth (stateless) |
| `src/server/mcp/http.ts` | Auth (personal key or OAuth token), then one stateless exchange via `createMcpHandler` |
| `src/server/mcp/server.ts` | `createStudioServer(session)`: `McpServer` with instructions and every tool |
| `src/server/mcp/instructions.ts` | Server instructions: the order of work and the honesty rules |
| `src/server/mcp/session.ts` | Signed-in principal, workspace choice, `ctxFor(user, ws, "claude")`, error mapping |
| `src/server/mcp/tools/*.ts` | Tools: `videos.ts`, `formats.ts`, `script.ts`, `media.ts`; `common.ts` holds shared args |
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
| `list_videos` | Board: number, title, format, stage, status, what blocks the next move, running job. Filters: stage, status, search |
| `get_video` | Full ticket: idea, brief and sources, script JSON with issues, images with licence/author, audio, renders, every stage check, jobs, comments |
| `create_video` | New ticket in Idea (title, format, angle) |
| `update_idea` | Title, angle, format (format only before a script exists) |
| `list_formats` | Formats switched on in the workspace |
| `get_format` | Writing guide, JSON Schema and a complete example for one format |
| `save_research` | Brief (markdown) + sources `[{fact, url, title?, publisher?, publishedAt?}]` + `ready` |
| `validate_script` | Check a spec without saving; issues with paths; lists images not uploaded yet |
| `save_script` | Validate and save; nothing saved on errors unless `allowErrors` (never on schema errors) |
| `add_image` | Import an image from a URL with licence, author, label, source page → `asset:<id>` |
| `request_upload` | Signed PUT link and a ready curl command for a local file → `asset:<id>` |
| `move_video` | Move a card; runs the stage checks; returns what is missing when blocked; queues PC work on entering Audio/Video |
| `queue_job` | `stills`, `tts` or `render` (draft/final) on the PC |
| `get_job` | Job status, progress, error, whether the PC is online |
| `get_stills` | Latest stills as MCP image content (up to 10, evenly spread; ~3.5 MB per image cap), with frame, time and scene, and whether they match the current script |
| `add_comment` | Note on the ticket, marked "via Claude"; optional `stage` tag |
| `list_comments` | Every comment in full, oldest first, with author and stage tag (`get_video` shows the newest six) |

The server instructions teach the order of work: read the ticket and the
format guide → research with sources → `save_research` → write the script →
`validate_script` until clean → `save_script` → images with licences → move to
Images → stills → look → fix → leave for human review. And the honesty rules:
facts only from saved sources, licence and author for every image, label
archive images and illustrations, never pass off an image as a photo of a real
person, never approve.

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
