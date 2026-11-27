# Shorts Studio

A kanban production pipeline for short vertical videos. Each video is a ticket that moves through **Idea → Research → Script → Images → Audio → Video → Final**. Claude does research and scripting through the app's MCP server; a worker on a GPU PC generates the voice and renders with Remotion; you review and approve.

- **Web app**: Next.js 16 on Cloudflare Workers, D1, R2, Better Auth (Google, invite-only, workspaces).
- **MCP server** at `/mcp` for Claude Code and claude.ai.
- **PC worker** that claims voice, stills and render jobs over HTTPS.
- **Formats** as self-contained folders: news explainer, versus, listicle.

| Read | For |
|---|---|
| [PLAN.md](PLAN.md) | Design, decisions and their reasons |
| [DEPLOY.md](DEPLOY.md) | Cloudflare, Google sign-in, deploy, worker, connecting Claude (or run `bash scripts/setup.sh`) |
| [apps/worker/README.md](apps/worker/README.md) | Installing the worker on the GPU PC |
| [apps/tts-server/README.md](apps/tts-server/README.md) | The local voice model server |
| [apps/web/src/server/mcp/README.md](apps/web/src/server/mcp/README.md) | MCP tools and auth |
| [packages/formats/README.md](packages/formats/README.md) | Adding a video format |

## Layout

```
apps/web                    Next.js app: UI, API, /mcp, worker API
apps/worker                 Runs on the GPU PC
apps/tts-server             Voice model server (Python) on the GPU PC
packages/contracts          Wire protocol between app and worker
packages/db                 D1 schema, migrations, workspace-scoped queries
packages/video-spec         Format-independent video description, timing, subtitles
packages/formats            One folder per format
packages/renderer-remotion  Remotion compositions and the renderer adapter
```

## Develop

```bash
npm install
cp apps/web/.dev.vars.example apps/web/.dev.vars
npm run db:migrate:local
npm run dev          # http://localhost:3000
npm test             # unit and integration tests
npm run typecheck
```
