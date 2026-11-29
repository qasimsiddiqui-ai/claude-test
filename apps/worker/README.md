# Shorts Studio worker

The worker is the program that runs on the GPU PC. It signs in to the app with an API key and runs the voice, stills and render jobs the app queues. Results go back through signed upload links. The app itself never renders anything.

```
app (Cloudflare)  <-- HTTPS: heartbeat, claim, progress, complete -->  worker (this program)
R2 (signed URLs)  <-- download inputs / upload results ------------->       |
                                                                     tts-server (Python, 127.0.0.1:8765)
                                                                     Remotion + headless Chrome
```

- **Heartbeat** every 20 s. It reports what this PC can do: job types, renderer formats, voices, and the GPU name. Settings shows "PC online" from it.
- **Claim** every 5 s while idle, one job at a time.
- **Progress** while a job runs, at least every 30 s. Each progress post also renews the job's 2-minute lease. If the PC dies, the job goes back to the queue.
- **Cancel:** a job cancelled in the app stops within one progress or heartbeat interval.
- **Ctrl+C or a service stop:** the current job gets `SHUTDOWN_GRACE_SECONDS` (default 60) to finish. After that it is handed back to the queue as a retryable failure. A second Ctrl+C stops it at once.

## Jobs

| Job | What the worker does |
| --- | --- |
| `tts` | For each line: synthesize with the voice server, then transcribe the clip and score it against the line (1 − word error rate). Below `minTranscriptScore` the line is regenerated, up to 2 more times, and the best attempt is kept. Then it normalises loudness (EBU R128, −16 LUFS, −1.5 dBTP; 48 kHz mono AAC `.m4a`), measures the length with ffprobe, and uploads the clip. The score is reported with the clip so the app can flag a bad one. |
| `stills` | Downloads the images and clips, renders the requested frames (or one per scene) as PNG, and uploads them. |
| `render` | Same inputs, then renders the draft or final MP4 and uploads it. The reported duration, size, fps and audio come from ffprobe on the file. |

Downloads go into a cache keyed by the URL without its signature, so a re-render never downloads the same image twice. The renderer's headless browser loads them from a small file server on `127.0.0.1` (random port).

## Install on the GPU PC

You need:

- **Node 22** and this repository. From the root, run `npm install`.
- **ffmpeg and ffprobe**, on `PATH` or set with `FFMPEG_PATH` / `FFPROBE_PATH`.
- **Chrome's system libraries** for Remotion's headless browser. Remotion downloads its own Chrome Headless Shell on the first render.
- **The voice server**, `apps/tts-server`. Its README covers the GPU and CUDA setup.

### Linux (Ubuntu/Debian)

```bash
# Node 22 (nvm, fnm or NodeSource), then ffmpeg, Chrome's libraries and an emoji font
# (package names for Ubuntu 24.04+; on older releases drop the t64 suffixes):
sudo apt-get install -y \
  libnss3 libdbus-1-3 libxrandr2 libxkbcommon0 libxfixes3 libpango-1.0-0 libcairo2 \
  libatk1.0-0t64 libatk-bridge2.0-0t64 libatspi2.0-0t64 \
  libxcomposite1 libxdamage1 libxres1 libgbm1 libasound2t64 libcups2t64 \
  ffmpeg fonts-noto-color-emoji
git clone <repo> ~/shorts-studio && cd ~/shorts-studio && npm install
```

Without `fonts-noto-color-emoji`, emoji in a script render as empty boxes.

If you cannot install the libraries system-wide (no sudo), unpack them into a folder and point `CHROMIUM_LIB_PATH` at it. The worker prepends it to `LD_LIBRARY_PATH` before it starts Chrome.

### Windows

1. Install Node 22 from nodejs.org.
2. Install ffmpeg: `winget install Gyan.FFmpeg`, then open a new terminal so it is on `PATH`.
3. Clone the repository and run `npm install`.

Chrome needs nothing extra on Windows. Set paths in `.env` with forward slashes or escaped backslashes, for example `CACHE_DIR=D:/shorts-cache`.

## Configure

1. In the app's **Settings**, create a worker API key. Pick the workspaces this PC may serve and copy the key; it is shown only once.
2. Run `cp apps/worker/.env.example apps/worker/.env` and fill in `STUDIO_URL` and `STUDIO_API_KEY`. Every setting is described in [.env.example](.env.example) and in `--help`.
3. Check the setup:

```bash
npm run check -w worker        # or: npx tsx apps/worker/src/main.ts --check
```

It prints the config with the key redacted, the ffmpeg version, the voice server's status, the loaded renderer and its formats, and the voices. It ends with `OK` or a list of problems.

## Run

```bash
npm run worker                  # from the repo root; same as: npx tsx apps/worker/src/main.ts
npx tsx apps/worker/src/main.ts --once           # take one job, then exit
npx tsx apps/worker/src/main.ts --env-file other.env
```

**Without a GPU:** set `TTS_PROVIDER=fake`. Voice jobs then make a quiet tone as long as the line takes to read, with a "transcript" equal to the text. The whole pipeline (claim, loudness, upload, timing, render) can then be tested on any machine. To run only the voice part, set `WORKER_JOB_TYPES=tts`.

If the renderer cannot load (Remotion not installed, or a broken package), the worker logs the error and keeps running for `tts` jobs only.

Logs are one line per event. Lines about a job carry its id, for example `[job job_123 line l4]`:

```
2026-11-27T23:41:31.647Z INFO  [job job_b96a794f] claimed type=tts attempt=1 workspace=ws_1 video=v1
2026-11-27T23:41:31.756Z INFO  [job job_b96a794f line l1] synthesized attempt=1 ms=94 score=1
2026-11-27T23:41:32.066Z INFO  [job job_b96a794f] done seconds=0.4 clips=1 minScore=1
```

## Run as a service

### Linux: systemd user units

```bash
mkdir -p ~/.config/systemd/user
cp apps/worker/deploy/shorts-worker.service apps/worker/deploy/shorts-tts-server.service ~/.config/systemd/user/
# Edit WorkingDirectory if the checkout is not ~/shorts-studio, and PATH if node comes from nvm.
systemctl --user daemon-reload
systemctl --user enable --now shorts-tts-server shorts-worker
loginctl enable-linger "$USER"            # start at boot, keep running after logout
journalctl --user -u shorts-worker -f
```

`systemctl --user stop shorts-worker` sends SIGTERM, so the current job gets its grace period. `TimeoutStopSec` in the unit is 90 s; keep it above `SHUTDOWN_GRACE_SECONDS`.

### Windows: NSSM (a real service)

```powershell
nssm install ShortsWorker "C:\Program Files\nodejs\npx.cmd" "tsx apps/worker/src/main.ts"
nssm set ShortsWorker AppDirectory C:\shorts-studio
nssm set ShortsWorker AppStdout C:\shorts-studio\worker.log
nssm set ShortsWorker AppStderr C:\shorts-studio\worker.log
nssm set ShortsWorker AppStopMethodConsole 70000   # Ctrl+C first, then wait (ms) for the grace period
nssm start ShortsWorker
```

Run the service as your own user (`nssm set ShortsWorker ObjectName .\you password`), not LocalSystem. This keeps the cache, the Hugging Face models and Remotion's Chrome download in your profile. Install the voice server the same way: point it at `uv.exe` with the arguments `run shorts-tts-server` and AppDirectory `apps\tts-server`.

### Windows: Task Scheduler (simpler, starts at login)

Create a task with the trigger **At log on**, action **Start a program**, program `C:\Program Files\nodejs\npx.cmd`, arguments `tsx apps/worker/src/main.ts`, and start in `C:\shorts-studio`. Tick **Run only when user is logged on** so it runs in your session with GPU access. Task Scheduler stops tasks hard, without Ctrl+C. A job cut off that way returns to the queue when its 2-minute lease runs out.

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `studio unreachable; will keep retrying` | Wrong `STUDIO_URL`, the PC is offline, or the app is down. The worker retries with backoff (up to 60 s) and logs `connected to studio` when it gets through. |
| `HTTP 401 ... (check STUDIO_API_KEY ...)` | The key is wrong or was revoked. Create a new one in Settings. 4xx errors are never retried. |
| `response does not match the worker protocol` | The app and the worker are on different versions of `@studio/contracts`. Pull and run `npm install` on the PC. |
| `tts-server not reachable; reporting no voices` | Start `apps/tts-server`, or check `TTS_URL`. Run `curl localhost:8765/health`. |
| `transcription check unavailable` | The voice server has no transcriber (faster-whisper not installed, `STT_ENABLED=0`, or CUDA/cuDNN missing; see `transcriber_error` in `/health`). Clips are accepted without a score. |
| `voice provider "chatterbox" is not available on this worker` | The app asked for a different engine than the server runs. Change `TTS_ENGINE`, or the voice in the app. |
| `renderer failed to load` | Remotion is missing or broken. Run `npm install` at the root. The worker keeps doing `tts` only. |
| Render fails with `error while loading shared libraries` | Chrome's system libraries are missing. Install them (see above) or set `CHROMIUM_LIB_PATH`. |
| `spawn ffmpeg ENOENT` | Install ffmpeg or set `FFMPEG_PATH` / `FFPROBE_PATH`. |
| Disk filling up | Downloads accumulate in `CACHE_DIR/files`. Deleting that folder is safe while the worker is stopped. |
| Need more detail | Set `LOG_LEVEL=debug`. |

## Development

```bash
npx tsc -p apps/worker            # typecheck
npx vitest run apps/worker        # tests: fake Studio API (node:http) + fake TTS + stub renderer
WORKER_TEST_LOGS=1 npx vitest run apps/worker   # also print the worker's log lines
```

The tests need ffmpeg. They use `FFMPEG_PATH` / `FFPROBE_PATH` if set, then `PATH`, and are skipped if none is found. `src/test/fake-studio.ts` implements the whole worker API from `@studio/contracts`. It validates every request with the contract schemas and can inject 5xx errors and cancellations, which makes it handy for trying out protocol changes.
