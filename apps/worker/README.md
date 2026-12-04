# Shorts Studio worker

The worker is the program that runs on the GPU PC. It signs in to the app with an API key and runs the voice, stills and render jobs the app queues. Results go back through signed upload links. The app itself never renders anything.

```
app (Cloudflare)  <-- HTTPS: heartbeat, claim, progress, complete -->  worker (this program)
R2 (signed URLs)  <-- download inputs / upload results ------------->       |
                                                                     voice: Kokoro (a Python child process),
                                                                       or tts-server (Python, 127.0.0.1:8765)
                                                                     Remotion + headless Chrome
```

- **Heartbeat** every 20 s. It reports what this PC can do: protocol version, job types, the styles each renderer draws, the asset kinds it previews per style, voices, and the GPU name. Settings shows the worker online from it. The app hands jobs only to a worker on its own `PROTOCOL_VERSION` (6 since milestone 4, part A: word timings), so update the worker together with the app.
- **Claim** every 5 s while idle, one job at a time.
- **Progress** while a job runs, at least every 30 s. Each progress post also renews the job's 2-minute lease. If the PC dies, the job goes back to the queue.
- **Cancel:** a job cancelled in the app stops within one progress or heartbeat interval.
- **Ctrl+C or a service stop:** the current job gets `SHUTDOWN_GRACE_SECONDS` (default 60) to finish. After that it is handed back to the queue as a retryable failure. A second Ctrl+C stops it at once.

## Jobs

| Job | What the worker does |
| --- | --- |
| `tts` | For each line: synthesize with the voice provider, then transcribe the clip and score it against the line (1 − word error rate, numbers compared both as figures and as years and money are said). Below `minTranscriptScore` the line is regenerated, up to 2 more times, and the best attempt is kept. Then it normalises loudness (EBU R128, −16 LUFS, −1.5 dBTP; 48 kHz mono AAC `.m4a`), measures the length with ffprobe, and uploads the clip. The clip's result carries the score and **one timing per spoken word** (`words`: `{word, startMs, endMs}`), the provider's matched to the line's words (`alignWordTimings`), or estimated at the clip's pace when the provider has none. |
| `stills` | Downloads the images and clips, renders the requested frames (or one per scene) as PNG, and uploads them. |
| `render` | Same inputs, then renders the draft or final MP4 and uploads it. A style without narration (Pixel Machine) gets its soundtrack generated from the style's sound recipe and mixed in by the renderer (ffmpeg). The reported duration, size, fps and audio come from ffprobe on the file. |
| `asset_still` | `preview_asset`: downloads one asset (a parts-kit object), draws it alone in the video's style and size, assembled and exploded, and uploads the two PNGs as `preview` files. |

Downloads go into a cache keyed by the URL without its signature, so a re-render never downloads the same image twice. The renderer's headless browser loads them from a small file server on `127.0.0.1` (random port).

## Install on the GPU PC

You need:

- **Node 22** and this repository. From the root, run `npm install`.
- **ffmpeg and ffprobe**, on `PATH` or set with `FFMPEG_PATH` / `FFPROBE_PATH`.
- **Chrome's system libraries** for Remotion's headless browser. Remotion downloads its own Chrome Headless Shell on the first render.
- **A voice**: Kokoro through a local Python (`TTS_PROVIDER=kokoro`, below; CPU is enough), or the voice server `apps/tts-server` (`TTS_PROVIDER=http`; its README covers the GPU and CUDA setup).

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

### WebGL for the 3D format (`CHROMIUM_GL`)

The 3D explainer format (`explainer3d`) draws its scenes with WebGL in Remotion's headless Chrome. `CHROMIUM_GL` picks Chrome's OpenGL backend:

| Value | Use it on |
| --- | --- |
| empty / `angle` (default) | A Linux or Windows PC with a GPU and working drivers: WebGL runs on the GPU through ANGLE. |
| `swangle` | A machine without a GPU (VM, server, CI): SwiftShader, Chrome's software WebGL, through ANGLE. Works everywhere; 3D scenes render several times slower. |
| `egl`, `angle-egl`, `vulkan` | Linux GPU machines where `angle` fails (try `angle-egl`, then `egl`). |
| `swiftshader` | Older software path; prefer `swangle`. |

The worker hands the value to the renderer as `STUDIO_CHROMIUM_GL`. The other formats are 2D and render with any backend. To check a backend, render the example's stills: `npx tsx packages/renderer-remotion/scripts/render-example.ts explainer3d --gl angle --frames 40` and look at the PNG in `packages/renderer-remotion/out/explainer3d/`. If WebGL cannot start, the render fails with `THREE.WebGLRenderer: Error creating WebGL context` (that is what `angle` does on a machine without a GPU).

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

It prints the config with the key redacted, the ffmpeg version, the voice server's status, the loaded renderer and its styles, and the voices. It ends with `OK` or a list of problems.

## Run

```bash
npm run worker                  # from the repo root; same as: npx tsx apps/worker/src/main.ts
npx tsx apps/worker/src/main.ts --once           # take one job, then exit
npx tsx apps/worker/src/main.ts --env-file other.env
```

**For tests:** set `TTS_PROVIDER=fake`. Voice jobs then make a quiet tone as long as the line takes to read, with evenly paced word timings and a "transcript" equal to the text. The whole pipeline (claim, loudness, upload, timing, render) can then be tested on any machine. To run only the voice part, set `WORKER_JOB_TYPES=tts`.

## Voice with Kokoro (`TTS_PROVIDER=kokoro`)

Kokoro-82M (Apache-2.0) runs on a CPU at about real time on 2 threads, so no GPU and no server are needed. The worker starts `apps/worker/kokoro/kokoro_stdio.py` with a Python that has Kokoro installed, sends it one line at a time over stdin/stdout, and stops it after a minute without work (an idle worker holds no model). The script:

- runs at `nice` `KOKORO_NICE` (19) with `KOKORO_THREADS` (2) threads;
- writes a mono 24 kHz WAV per line, trimmed of leading and trailing silence, with 5 ms fades, peak-normalised to −1 dBFS;
- reports each word's start and end from Kokoro's own token timestamps, grouped into whitespace-separated words and snapped to the silences in the audio (within about 0.1 s of the real onsets);
- transcribes the clip with faster-whisper `KOKORO_STT_MODEL` (`base.en`, int8 on CPU) for the transcription check; `off`, or no faster-whisper installed, accepts clips without a score.

It reports Kokoro's English voices in the heartbeat: `am_michael` (the calm default narrator), `bm_george`, `af_heart`, and the other `a*`/`b*` voices. A voice's `speed` setting (0.5–2.0) is passed on.

Install on any machine (Linux, macOS or Windows; [uv](https://docs.astral.sh/uv/) and Python 3.12, which Kokoro needs):

```bash
mkdir -p ~/.local/share/kokoro-tts && cd ~/.local/share/kokoro-tts
uv venv --python 3.12 .venv
# Without an NVIDIA GPU, install CPU-only torch first (a much smaller download); with one, skip this line.
uv pip install --python .venv torch --index-url https://download.pytorch.org/whl/cpu
uv pip install --python .venv kokoro==0.9.4 soundfile numpy faster-whisper==1.2.1 \
  "en_core_web_sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl"
```

(The development machine's setup has kokoro 0.9.4, torch 2.15 CPU, spaCy 3.8 with `en_core_web_sm` 3.8.0, faster-whisper 1.2.1. The bridge reads audio for Whisper with soundfile, so faster-whisper's own PyAV decoder does not need to match.)

Then in `apps/worker/.env`:

```bash
TTS_PROVIDER=kokoro
KOKORO_HOME=~/.local/share/kokoro-tts   # .venv/bin/python and hf-cache/ inside it
# KOKORO_PYTHON=/path/to/python          # or point at any Python with kokoro installed
# KOKORO_HF_HOME=/path/to/model-cache    # default: KOKORO_HOME/hf-cache if it exists, else ~/.cache/huggingface
KOKORO_THREADS=2
KOKORO_NICE=19
KOKORO_STT_MODEL=base.en
```

The first line voiced downloads the model (about 330 MB) and each voice file into the cache; `base.en` (about 140 MB) downloads on the first transcription. `npm run check -w worker` shows the provider and its voices. On the development machine, Kokoro is already installed at `~/.local/share/kokoro-tts` (the same setup as its `say` command); a line of 3–4 s takes about 5 s to voice, the first line of a job about 15 s more while the model loads.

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

## Tweak a video in Remotion Studio

Any machine with this repository and `npm install` done can open one video from the app in Remotion Studio, play it with its real images and voice clips, change the script there and send the change back. No worker key and no GPU are needed.

```bash
# In apps/worker/.env or the environment:
#   STUDIO_URL=https://studio.example.com
#   STUDIO_MCP_KEY=ss_...      # personal key: Settings → Connect Claude → Personal key → Create personal key
npm run studio -- 8           # the video's number (or "#8", or its vid_ id); same as npm run studio -w worker -- 8
```

1. **Pull.** It reads the video through the MCP tool `get_preview_props` (the spec, plus signed links to every image of the video and each line's up-to-date clip), downloads the files into the worker's cache (`CACHE_DIR`, default `~/.cache/shorts-studio`) and writes a small Remotion project in `apps/worker/.studio-sessions/<number>/` (git-ignored).
2. **Studio.** It starts Remotion Studio on that project (port 3100 or the next free one) and opens the browser. The first start bundles the compositions, which takes a minute.
3. **Edit.** Select the composition and use the **Default Props** panel on the right. It is a form generated from the format's schema: scene and line text, titles, details, facts, `image.src` (any `asset:` id the command lists when it starts), focus, zoom, theme colours. Studio saves a field when it loses focus. Lines without an up-to-date clip play silent, timed by reading pace; new images and new voice clips still come from the app.
4. **Push.** Each save is sent to the app with `save_script`, so it is validated against the format and shows in the activity log under your name. The terminal shows what changed, or why the app refused it.

```
10:36:21 PM ✓ Saved → pushed to the app as #8 (1 change)
    scenes[1].title: "Three *modules*" → "Three *big* modules"
    Saved the script on #8 (0 error(s), 0 warning(s)). …
```

- **Refused by the app** (for example a title over its length limit): the edit stays in Studio and nothing is saved. Fix the field and save again. `--allow-errors` saves a draft that breaks the format's rules, as the app's editor can; schema errors are always refused.
- **Changed in the app meanwhile** (someone else saved the script after you pulled): the push is refused and the terminal lists what changed there. Type `force` and Enter to overwrite it with your version, or press Ctrl+C and start again from the app's version. `--force` overwrites without asking for the whole session.
- **Ctrl+C** pushes the last saved edit, then stops Studio. An edit that could not be pushed is written to `unpushed-<time>.json` in the session folder; `npm run studio -- 8 --resume` reopens it (add `--force` to overwrite a newer app version). Nothing you saved in Studio is dropped silently.
- Other options: `--port <n>`, `--no-open`, `--verbose` (Studio's own log), `--env-file <path>`. `npm run studio -- --help` lists them.

Remotion is free for individuals and for companies of up to three people; larger teams need a company licence (see [remotion.dev/license](https://www.remotion.dev/license)).

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `studio unreachable; will keep retrying` | Wrong `STUDIO_URL`, the PC is offline, or the app is down. The worker retries with backoff (up to 60 s) and logs `connected to studio` when it gets through. |
| `HTTP 401 ... (check STUDIO_API_KEY ...)` | The key is wrong or was revoked. Create a new one in Settings. 4xx errors are never retried. |
| `response does not match the worker protocol` | The app and the worker are on different versions of `@studio/contracts`. Pull and run `npm install` on the PC. |
| `tts-server not reachable; reporting no voices` | Start `apps/tts-server`, or check `TTS_URL`. Run `curl localhost:8765/health`. |
| `kokoro is not installed here; reporting no voices` | `KOKORO_HOME` has no `.venv` (or `KOKORO_PYTHON` is wrong). See "Voice with Kokoro". |
| `kokoro: ModuleNotFoundError ...` in a failed job | That Python lacks a package: install `kokoro`, `soundfile` and `numpy` into it. Run with `LOG_LEVEL=debug` to see the script's own log lines. |
| `transcription check unavailable` | The voice server has no transcriber (faster-whisper not installed, `STT_ENABLED=0`, or CUDA/cuDNN missing; see `transcriber_error` in `/health`). Clips are accepted without a score. |
| `voice provider "chatterbox" is not available on this worker` | The app asked for a different engine than the server runs. Change `TTS_ENGINE`, or the voice in the app. |
| `renderer failed to load` | Remotion is missing or broken. Run `npm install` at the root. The worker keeps doing `tts` only. |
| Render fails with `error while loading shared libraries` | Chrome's system libraries are missing. Install them (see above) or set `CHROMIUM_LIB_PATH`. |
| `explainer3d` render fails with `Error creating WebGL context` | WebGL did not start in headless Chrome. On a PC without a GPU set `CHROMIUM_GL=swangle`; with a GPU try `angle-egl` or `egl` (see above). |
| Renders still look like the old style code | The renderer bundles the compositions once per worker process (the first render or still). After changing style or renderer code, restart the worker; make sure the old process is gone (`pgrep -af src/main.ts`), or it keeps claiming jobs with the old bundle. |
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
