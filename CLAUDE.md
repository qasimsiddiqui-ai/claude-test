# Shorts Studio

Kanban pipeline for short videos. `docs/PRODUCT.md` says what the studio is (styles, steps, stops, assets, build order); `docs/GLOSSARY.md` fixes the words (style, block, step, stop, asset…), so use them in code, UI and docs; `docs/adr/` records decisions not to reopen. `PLAN.md` holds the technical design; `DEPLOY.md` the setup steps. Scripts live in the root and workspace `package.json` files.

## Where things go

- Every app-table query lives in `packages/db/src/repo.ts`, scoped by `workspaceRepo(db, workspaceId)`. `isolation.test.ts` fails when other code imports the schema or `drizzle-orm`. Cross-workspace work (worker queue, sign-in) goes through `systemRepo` with ids the caller has authorised.
- Pipeline rules live once, in `apps/web/src/server/core/*` (step checks, skips and status in `steps.ts`, moves in `pipeline.ts`, stops in `approvals.ts`, step notes in `notes.ts`, styles in `styles.ts`, job queue, media). Pages, server actions, `/mcp` tools and `/api/worker` routes all call these services; a rule added only in a UI component or a tool is a bug.
- Every change to a video goes through `changeVideo` (or ends in `syncStepStatus`) in `core/change.ts`, which saves the derived step status; never write `step_status` elsewhere. `change.int.test.ts` checks the stored status equals the computed one after every command.
- Only a person approves a stop (ADR-0006): `approveStop` and `requestChanges` are called from web server actions only; no MCP tool or API route may call them.
- `packages/contracts` is the wire protocol between app and PC worker. Changing a schema there is a protocol change: bump `PROTOCOL_VERSION` and update both sides.
- Narration timing lives once, in `packages/video-spec`: each clip's word timings (`words.ts`), word anchors resolved to frames (`anchors.ts`, checked at save by `validateSpec`) and word-synced caption pages (`captions.ts`). Styles call these; they never time words themselves.
- `packages/video-spec`, `packages/formats` and `packages/assets` run on Cloudflare Workers too: Web APIs only (`crypto.subtle`, no `node:` imports, no React, no DOM).
- Uploaded assets are checked in `packages/assets` (`checkAssetFile`: SVG sanitiser, GLB/glTF, data tables, audio, the sound recipe schema). Every way a file arrives (`upload_asset`, a signed upload through the blob route, the Library's sound upload) goes through it; a new kind gets its check there, its content types in `ALLOWED_TYPES`, and its name in `AssetKindSchema` (a protocol bump).
- Library rules live in `apps/web/src/server/core/library.ts`: promote copies the file, use points a video's own asset row at the Library file, remove only soft-deletes the entry. Never delete a Library file or an uploaded asset's R2 object (videos may share it).
- `packages/renderer-remotion` has two entries. `.` (the render adapter) is Node-only and imported by the worker alone. `./compositions` is browser-safe: the web app imports it, with `@remotion/player`, only in client components loaded through `next/dynamic` with `ssr: false`, so Remotion never enters the Cloudflare Worker bundle. Server code never imports either.
- A new style is a folder in `packages/formats/src/<id>/` (the style registry; the package keeps the name "formats" until milestone 5) plus its compositions in `packages/renderer-remotion/src/remotion/formats/<id>/`; `packages/formats/README.md` has the steps. Pixel Machine (`pixel-machine`) is the model: beats and cues come from one pure schedule function next to the schema (`schedule.ts`), the renderer and the text-fit checks share the per-size boxes in `layout.ts`, and `Short.tsx` draws a style by `id@version`.
- Assets are description, never code (ADR-0002): a style lists the kinds it takes in `assets` with their checks, `core/assets.ts` stores them (`upload_asset`) and queues `asset_still` jobs (`preview_asset`). Parts never carry colours: the style maps palette roles to its look at render.
- Generated sound (styles without narration) lives in `packages/renderer-remotion/src/sound/`, driven by the style's `soundRecipe` and the schedule's cues; the adapter mixes it in with ffmpeg.

## Gotchas

- Next.js 16 differs from older versions (async `params`, `proxy.ts`, caching). Read `node_modules/next/dist/docs/` before writing routes.
- shadcn components here use the `base-nova` style on `@base-ui/react`: composition uses a `render` prop. Read the file in `apps/web/src/components/ui/` before using a component.
- Cloudflare bindings exist only at request time, so Better Auth and the DB are built per request (`server/auth/index.ts`, `server/env.ts`).
- D1 has no interactive transactions. Make multi-row changes safe as single statements (see `systemRepo.jobs.claim`).
- After changing `packages/db/src/schema/*`, run `npm run db:generate` and `npm run db:migrate:local`. After changing Better Auth plugins, regenerate `packages/db/src/schema/auth.ts` with `npx auth@1.7.28 generate --config scripts/auth-cli.ts --output ../../packages/db/src/schema/auth.ts` from `apps/web`.
- The API-key plugin rate-limits keys to 10 requests a day by default; `options.ts` turns that off. Keep it off, or the worker stops after ten calls.
- Local dev: copy `apps/web/.dev.vars.example` to `.dev.vars`; `ENABLE_DEV_LOGIN=1` adds email+password sign-in for the emails in `OWNER_EMAILS` (ignored unless `APP_URL` is localhost).
- Local D1/R2 data lives in `.wrangler/state` at the repo root, because writes inside `apps/web` make the dev server reload every page. Wrangler commands run from `apps/web` need `--persist-to ../../.wrangler/state` to see it.
- Files are served from the app's own origin: every upload is checked against `ALLOWED_TYPES` in `server/core/media.ts`, every SVG is sanitised before it is stored, and the blob route sends a sandboxing CSP. Keep all three when adding a file kind.
- Chrome's system libraries and ffmpeg are installed from apt on this machine (list in `apps/worker/README.md`); no `LD_LIBRARY_PATH` is needed. The machine has no GPU: voice runs through the worker's `kokoro` provider on CPU (`TTS_PROVIDER=kokoro`, the setup in `~/.local/share/kokoro-tts`, about real time; `fake` is for tests), and every WebGL render (explainer3d, Pixel Machine) needs `--gl swangle` (`CHROMIUM_GL=swangle` for the worker).
- To check pages in a browser, use `agent-browser` (`open`, `snapshot -i`, `click @e1`, `fill`, `screenshot`, `close`). `~/.bashrc` points it at Chrome for Testing's headless shell in `~/.local/share/chrome-for-testing/current/` through `AGENT_BROWSER_EXECUTABLE_PATH`.
