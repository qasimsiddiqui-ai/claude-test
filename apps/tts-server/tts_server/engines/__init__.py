from __future__ import annotations

from ..config import Settings
from .base import BadSettings, Engine, Voice, VoiceNotFound

__all__ = ["BadSettings", "Engine", "Voice", "VoiceNotFound", "create_engine"]


def create_engine(settings: Settings) -> Engine:
    """Imports only the chosen engine, so other engines' packages need not be installed."""
    if settings.engine == "fake":
        from .fake import FakeEngine

        return FakeEngine()
    if settings.engine == "kokoro":
        from .kokoro_engine import KokoroEngine

        return KokoroEngine(settings)
    if settings.engine == "chatterbox":
        from .chatterbox_engine import ChatterboxEngine

        return ChatterboxEngine(settings)
    raise ValueError(f"TTS_ENGINE must be chatterbox, kokoro or fake, got {settings.engine!r}")
