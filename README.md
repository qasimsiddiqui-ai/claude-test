# Shorts Studio

A kanban production pipeline for short videos. Each video is made in a **style** and a **size** and moves through eight steps: **Idea → Research → Script → Assets → Voice → Preview → Render → Final**. Claude does research and scripting through the app's MCP server, leaving a step note at each step; a worker on any machine generates the voice and renders with Remotion; an owner or admin approves at the two stops, Script and Preview.

- **Web app**: Next.js 16 on Cloudflare Workers, D1, R2, Better Auth (Google, invite-only, workspaces).
- **MCP server** at `/mcp` for Claude Code and claude.ai.
- **Worker** that claims voice, stills and render jobs over HTTPS.
- **Styles** as self-contained folders: Pixel Machine and Paper, drafts until the owner publishes them. See `docs/PRODUCT.md`.

| Read | For |
|---|---|
| [PLAN.md](PLAN.md) | Design, decisions and their reasons |
| [DEPLOY.md](DEPLOY.md) | Cloudflare, Google sign-in, deploy, worker, connecting Claude (or run `bash scripts/setup.sh`) |
| [apps/worker/README.md](apps/worker/README.md) | Installing the worker on any machine (voice with Kokoro, rendering) |
| [apps/tts-server/README.md](apps/tts-server/README.md) | The local voice model server |
| [apps/web/src/server/mcp/README.md](apps/web/src/server/mcp/README.md) | MCP tools and auth |
| [packages/styles/README.md](packages/styles/README.md) | The style registry, and adding a style |

## Layout

```
apps/web                    Next.js app: UI, API, /mcp, worker API
apps/worker                 Runs on any machine: voice and rendering
apps/tts-server             Optional voice model server (Python) for a GPU PC
packages/contracts          Wire protocol between app and worker
packages/db                 D1 schema, migrations, workspace-scoped queries
packages/video-spec         Style-independent video description, sizes, timing, subtitles
packages/styles             The style registry: one folder per style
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

## Tweak a video in Remotion Studio

```bash
STUDIO_URL=https://studio.example.com STUDIO_MCP_KEY=ss_... npm run studio -- 8
```

Opens video #8 in Remotion Studio with its images and voice clips; edits saved in Studio's props panel go back to the app as a new script, under your name. The key is a personal key from Settings → Connect Claude. Details: [apps/worker/README.md](apps/worker/README.md#tweak-a-video-in-remotion-studio).
