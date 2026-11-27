"""HTTP API used by apps/worker (see apps/worker/src/tts/http.ts).

  GET  /health      -> {ok, engine, device, gpu, model_loaded, error, transcriber}
  GET  /voices      -> {engine, voices: [{id, name, language}]}
  POST /synthesize  {text, voiceId, settings} -> audio/wav (mono 16-bit)
  POST /transcribe  raw audio bytes (audio/wav) -> {text, language, durationSec}; 501 when disabled
"""

from __future__ import annotations

import logging
import threading
import time
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, Field

from . import __version__
from .audio import encode_wav
from .config import Settings, gpu_name
from .engines import BadSettings, Engine, VoiceNotFound, create_engine
from .transcriber import Transcriber

log = logging.getLogger("tts_server")

MAX_UPLOAD_BYTES = 50 * 1024 * 1024


class SynthesizeRequest(BaseModel):
    text: str = Field(min_length=1)
    voiceId: str = Field(min_length=1)
    settings: dict[str, str | float | int | bool] = Field(default_factory=dict)


class State:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.engine: Engine | None = None
        self.engine_error: str | None = None
        self.transcriber: Transcriber | None = None
        self.transcriber_error: str | None = None
        # One GPU job at a time: synthesis and transcription share the card.
        self.gpu_lock = threading.Lock()
        self.gpu: str | None = None


def load_models(state: State) -> None:
    s = state.settings
    t0 = time.monotonic()
    try:
        engine = create_engine(s)
        engine.load()
        state.engine = engine
        log.info("engine %s loaded on %s in %.1fs", engine.name, engine.device, time.monotonic() - t0)
    except Exception as e:  # noqa: BLE001 - keep serving /health so the worker can report why
        state.engine_error = f"{type(e).__name__}: {e}"
        log.exception("engine %s failed to load", s.engine)
    if s.stt_enabled:
        t1 = time.monotonic()
        try:
            tr = Transcriber(s)
            tr.load()
            state.transcriber = tr
            log.info("transcriber %s loaded on %s/%s in %.1fs", tr.model_name, tr.device, tr.compute_type, time.monotonic() - t1)
        except ImportError:
            state.transcriber_error = "faster-whisper is not installed (install the stt extra)"
            log.warning("transcription disabled: %s", state.transcriber_error)
        except Exception as e:  # noqa: BLE001
            state.transcriber_error = f"{type(e).__name__}: {e}"
            log.exception("transcriber failed to load")
    state.gpu = gpu_name()


def create_app(settings: Settings | None = None) -> FastAPI:
    state = State(settings or Settings())

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        load_models(state)
        yield

    app = FastAPI(title="Shorts Studio TTS server", version=__version__, lifespan=lifespan)
    app.state.tts = state

    def engine() -> Engine:
        if state.engine is None:
            raise HTTPException(503, f"engine {state.settings.engine!r} not loaded: {state.engine_error or 'starting'}")
        return state.engine

    @app.get("/health")
    def health() -> dict[str, Any]:
        e = state.engine
        tr = state.transcriber
        return {
            "ok": e is not None,
            "engine": state.settings.engine,
            "device": e.device if e else None,
            "gpu": state.gpu,
            "model_loaded": e is not None,
            "error": state.engine_error,
            "transcriber": (
                {"model": tr.model_name, "loaded": tr.loaded}
                if tr
                else ({"model": state.settings.stt_model, "loaded": False} if state.settings.stt_enabled else None)
            ),
            "transcriber_error": state.transcriber_error,
            "version": __version__,
        }

    @app.get("/voices")
    def voices() -> dict[str, Any]:
        e = engine()
        return {"engine": e.name, "voices": [{"id": v.id, "name": v.name, "language": v.language} for v in e.voices()]}

    @app.post("/synthesize")
    def synthesize(req: SynthesizeRequest) -> Response:
        e = engine()
        text = req.text.strip()
        if not text:
            raise HTTPException(400, "text is empty")
        if len(text) > state.settings.max_chars:
            raise HTTPException(400, f"text is longer than {state.settings.max_chars} characters; send one line at a time")
        t0 = time.monotonic()
        try:
            with state.gpu_lock:
                samples, sr = e.synthesize(text, req.voiceId, dict(req.settings))
        except VoiceNotFound:
            raise HTTPException(404, f"voice {req.voiceId!r} not found on {e.name}") from None
        except BadSettings as err:
            raise HTTPException(400, str(err)) from None
        wav = encode_wav(samples, sr)
        log.info("synthesized %d chars with %s in %.2fs", len(text), req.voiceId, time.monotonic() - t0)
        return Response(content=wav, media_type="audio/wav", headers={"X-Sample-Rate": str(sr)})

    @app.post("/transcribe")
    async def transcribe(request: Request) -> dict[str, Any]:
        tr = state.transcriber
        if tr is None:
            raise HTTPException(501, f"transcription disabled: {state.transcriber_error or 'STT_ENABLED=0'}")
        body = await request.body()
        if not body:
            raise HTTPException(400, "send the audio as the request body (Content-Type: audio/wav)")
        if len(body) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "audio too large")

        def run() -> dict[str, Any]:
            with state.gpu_lock:
                return tr.transcribe(body)

        from starlette.concurrency import run_in_threadpool

        return await run_in_threadpool(run)

    return app
