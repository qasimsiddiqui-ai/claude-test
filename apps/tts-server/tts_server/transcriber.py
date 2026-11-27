"""Speech-to-text for the worker's clip check, with faster-whisper (MIT)."""

from __future__ import annotations

import io
from typing import Any

from .config import Settings, resolve_device


class Transcriber:
    def __init__(self, settings: Settings) -> None:
        self.model_name = settings.stt_model
        self.device = resolve_device(settings.stt_device)
        if self.device == "auto":
            self.device = "cpu"
        self.compute_type = settings.stt_compute_type or ("float16" if self.device == "cuda" else "int8")
        self.language = settings.stt_language or None
        self._model: Any = None

    @property
    def loaded(self) -> bool:
        return self._model is not None

    def load(self) -> None:
        from faster_whisper import WhisperModel  # type: ignore[import-not-found]

        self._model = WhisperModel(self.model_name, device=self.device, compute_type=self.compute_type)

    def transcribe(self, audio: bytes) -> dict[str, Any]:
        # condition_on_previous_text=False is recommended for distil models and harmless for one line.
        segments, info = self._model.transcribe(
            io.BytesIO(audio),
            language=self.language,
            beam_size=5,
            vad_filter=False,
            condition_on_previous_text=False,
        )
        text = " ".join(s.text.strip() for s in segments).strip()  # the generator does the work
        return {"text": text, "language": info.language, "durationSec": round(float(info.duration), 3)}
