from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class Voice:
    id: str
    name: str
    language: str | None = None


class VoiceNotFound(KeyError):
    pass


class BadSettings(ValueError):
    pass


class Engine(ABC):
    """A text-to-speech model. load() runs once at startup; calls are serialised by the server."""

    name: str = "base"
    device: str = "cpu"

    @abstractmethod
    def load(self) -> None: ...

    @abstractmethod
    def voices(self) -> list[Voice]: ...

    @abstractmethod
    def synthesize(self, text: str, voice_id: str, settings: dict[str, Any]) -> tuple[Any, int]:
        """Returns (mono float samples in [-1, 1], sample rate)."""


def num(settings: dict[str, Any], key: str, default: float, lo: float, hi: float) -> float:
    """Read a numeric setting, clamp-check it, and raise BadSettings with a clear message."""
    v = settings.get(key, default)
    if isinstance(v, bool) or not isinstance(v, (int, float, str)):
        raise BadSettings(f"setting {key!r} must be a number")
    try:
        f = float(v)
    except ValueError as e:
        raise BadSettings(f"setting {key!r} must be a number, got {v!r}") from e
    if not lo <= f <= hi:
        raise BadSettings(f"setting {key!r} must be between {lo} and {hi}, got {f}")
    return f
