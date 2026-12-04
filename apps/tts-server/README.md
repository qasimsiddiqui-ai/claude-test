# tts-server

A small local HTTP server that runs on the GPU PC next to the worker (`apps/worker`). It loads one voice model once, and a speech-to-text model for the worker's clip check. Both share the GPU, so it runs one GPU job at a time.

It listens on `127.0.0.1:8765` only. Do not expose it to the network: it has no authentication.

| Endpoint | Does |
| --- | --- |
| `GET /health` | Engine, device, GPU name, whether the models loaded, and the load error if not |
| `GET /voices` | `{engine, voices: [{id, name, language}]}` |
| `POST /synthesize` | `{text, voiceId, settings}` → `audio/wav` (mono, 16-bit, 24 kHz for both engines) |
| `POST /transcribe` | Request body is the WAV bytes (`Content-Type: audio/wav`) → `{text, language, durationSec}`. Returns 501 when transcription is off |

The worker normalises loudness and converts to AAC itself, so the server only returns raw WAV.

The server does not report word timings, so the worker estimates them at each clip's pace. For Kokoro without a GPU, the worker's own `TTS_PROVIDER=kokoro` is simpler and reports Kokoro's measured word timings (see "Voice with Kokoro" in `apps/worker/README.md`); this server is for a GPU PC or Chatterbox.

## Engines

Pick one with `TTS_ENGINE`.

| Engine | Package | Voices | Settings (all optional) |
| --- | --- | --- | --- |
| `kokoro` (default) | `kokoro==0.9.4`, Kokoro-82M, Apache-2.0 | Built-in ids: `af_heart`, `af_bella`, `am_michael`, `bf_emma`, `bm_george`, … (English only unless `KOKORO_ALL_VOICES=1`) | `speed` 0.5–2.0 |
| `chatterbox` | `chatterbox-tts==0.1.7`, Resemble AI, MIT | `default`, plus one cloned voice per clip in `voices/` | `exaggeration` 0–2 (0.5), `cfg_weight` 0–1 (0.5; about 0.3 for fast speakers), `temperature` (0.8), `seed`, `language` (multilingual variant) |
| `fake` | none | `tone`, `tone-high`, `silence` | `wordsPerSecond` |

Chatterbox has three variants, chosen with `CHATTERBOX_VARIANT`: `standard` (ChatterboxTTS, 500M, the default), `turbo` (ChatterboxTurboTTS, 350M; ignores exaggeration and cfg, and needs reference clips longer than 5 s) and `multilingual` (23 languages; set the `language` setting).

Two things to know about Chatterbox:

- The upstream repository was archived in 2026 and marked "retired research, no longer maintained". The 0.1.7 package still installs and works, but it will get no fixes.
- Every clip it makes carries Resemble's Perth audio watermark.

**Licences:** check each model's licence on its model card before commercial use. Reports for open voice models conflict between sources, and model weights can be licensed differently from the code. At the time of writing, Kokoro-82M is listed as Apache-2.0, Chatterbox as MIT, and faster-whisper and the Whisper models as MIT.

## Install (GPU PC)

You need an NVIDIA GPU with a recent driver, and [uv](https://docs.astral.sh/uv/). Use **Python 3.12**: Kokoro supports 3.10–3.12 only.

```bash
cd apps/tts-server
uv python install 3.12

# Pick ONE engine. The extras conflict because they pin different torch versions.
uv sync --python 3.12 --extra kokoro        # small and fast (82M parameters)
uv sync --python 3.12 --extra chatterbox    # voice cloning, heavier (pulls gradio, transformers, diffusers)

TTS_ENGINE=kokoro uv run shorts-tts-server
```

The first start downloads the model weights from Hugging Face into `~/.cache/huggingface` (Kokoro about 330 MB, Chatterbox a few GB, `small.en` about 500 MB). Then check it:

```bash
curl -s localhost:8765/health
curl -s localhost:8765/voices
curl -s localhost:8765/synthesize -H 'content-type: application/json' \
  -d '{"text":"Hello from the GPU.","voiceId":"af_heart"}' -o hello.wav
curl -s localhost:8765/transcribe -H 'content-type: audio/wav' --data-binary @hello.wav
```

### CUDA notes

- **torch** comes from the PyTorch `cu126` index, which is set in `pyproject.toml`. That is the newest index with torch 2.6.0, the version Chatterbox pins. On Linux, the PyPI wheels already bundle CUDA as well. On Windows, PyPI torch is CPU-only, which is why the index is set.
- **RTX 50-series (Blackwell) cards** need torch 2.7 or later from the `cu128` index. Torch 2.6.0 has no kernels for them.
  - Kokoro: change the index URL to `https://download.pytorch.org/whl/cu128`.
  - Chatterbox: you would also need to override its torch pin. That is untested.
- **faster-whisper** (CTranslate2 4.x) needs the CUDA 12 cuBLAS and cuDNN 9 libraries.
  - On Linux without a system CUDA, run `uv pip install nvidia-cublas-cu12 'nvidia-cudnn-cu12==9.*'`, then add their `lib` folders to `LD_LIBRARY_PATH`. See the faster-whisper README.
  - On Windows, put the cuBLAS and cuDNN DLLs on `PATH`. The faster-whisper README links a prepared archive.
  - If CUDA is the problem, `STT_DEVICE=cpu` works and is fast enough for single lines.
- **Kokoro** uses misaki for pronunciation. On first use it downloads the spaCy model `en_core_web_sm`. If that fails in a uv venv, which has no pip, run `uv pip install en_core_web_sm` from its GitHub release URL. espeak-ng is only needed for non-English voices.

## Cloning a voice (Chatterbox)

1. Record or pick 10–20 s of one speaker: clean, no music, no reverb.
2. Save it as `apps/tts-server/voices/<voice-id>.wav`. Set `TTS_VOICES_DIR` to use another folder.
3. It appears in `GET /voices` right away, with no restart. The worker reports it to the app with its next heartbeat, within a minute.
4. In the app, choose provider `chatterbox` and voice `<voice-id>` for the workspace or the ticket.

Only clone a voice with the speaker's permission.

## Settings

| Variable | Default | |
| --- | --- | --- |
| `TTS_ENGINE` | `kokoro` | `kokoro`, `chatterbox` or `fake` |
| `TTS_HOST` / `TTS_PORT` | `127.0.0.1` / `8765` | |
| `TTS_DEVICE` | `auto` | `cuda`, `cpu`, or `auto` (cuda if torch sees a GPU) |
| `TTS_VOICES_DIR` | `apps/tts-server/voices` | Reference clips for Chatterbox |
| `CHATTERBOX_VARIANT` | `standard` | `standard`, `turbo` or `multilingual` |
| `KOKORO_ALL_VOICES` | off | `1` lists non-English Kokoro voices too |
| `TTS_MAX_CHARS` | `1000` | Longest text accepted per request (one line) |
| `STT_ENABLED` | `1` | `0` turns off `/transcribe`; the worker then accepts clips without a score |
| `STT_MODEL` | `small.en` | Any faster-whisper model: `distil-small.en`, `distil-large-v3`, `large-v3-turbo`, … |
| `STT_DEVICE` / `STT_COMPUTE_TYPE` | `auto` / float16 on cuda, int8 on cpu | |
| `STT_LANGUAGE` | `en` | Empty to auto-detect |

## Run as a service

Run it beside the worker. On Linux, use a systemd user unit like the worker's (`apps/worker/deploy/`) with `ExecStart=%h/.local/bin/uv run --project %h/shorts-studio/apps/tts-server shorts-tts-server` and `Environment=TTS_ENGINE=kokoro`. On Windows, use NSSM or Task Scheduler, the same way as the worker (see `apps/worker/README.md`).

## Without a GPU

The `fake` engine needs only fastapi and uvicorn. Use it to smoke-test the server and the worker on any machine:

```bash
uv sync --extra dev
TTS_ENGINE=fake STT_ENABLED=0 uv run shorts-tts-server
uv run --extra dev pytest
```
