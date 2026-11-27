"""Tone or silence at reading pace. No GPU, no model, stdlib only: for smoke tests."""

from __future__ import annotations

import math
from typing import Any

from .base import Engine, Voice, VoiceNotFound, num

SAMPLE_RATE = 24000
_VOICES = [Voice("tone", "Test tone (220 Hz)", "en"), Voice("tone-high", "Test tone (440 Hz)", "en"), Voice("silence", "Silence", "en")]


class FakeEngine(Engine):
    name = "fake"
    device = "cpu"

    def load(self) -> None:
        pass

    def voices(self) -> list[Voice]:
        return list(_VOICES)

    def synthesize(self, text: str, voice_id: str, settings: dict[str, Any]) -> tuple[Any, int]:
        if voice_id not in {v.id for v in _VOICES}:
            raise VoiceNotFound(voice_id)
        wps = num(settings, "wordsPerSecond", 2.8, 0.5, 8)
        words = len(text.split())
        n = int(max(0.8, words / wps + 0.2) * SAMPLE_RATE)
        if voice_id == "silence":
            return [0.0] * n, SAMPLE_RATE
        freq = 440.0 if voice_id == "tone-high" else 220.0
        fade = int(0.01 * SAMPLE_RATE)
        out = []
        for i in range(n):
            env = min(1.0, i / fade, (n - 1 - i) / fade)
            out.append(0.3 * env * math.sin(2 * math.pi * freq * i / SAMPLE_RATE))
        return out, SAMPLE_RATE
