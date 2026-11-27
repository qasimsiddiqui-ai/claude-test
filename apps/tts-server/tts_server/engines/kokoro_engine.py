"""Kokoro-82M (hexgrad, Apache-2.0). pip: kokoro==0.9.4 (Python 3.10-3.12). 24 kHz output.

Voice ids are Kokoro's built-in ids (af_heart, am_michael, bf_emma, ...). The first
letter is the language: a=American English, b=British English, e=es, f=fr, h=hi,
i=it, p=pt-br, j=ja, z=zh. Settings: speed (0.5-2.0, default 1.0).
"""

from __future__ import annotations

from typing import Any

from ..audio import concat_with_pause
from ..config import Settings, resolve_device
from .base import Engine, Voice, VoiceNotFound, num

REPO_ID = "hexgrad/Kokoro-82M"
SAMPLE_RATE = 24000

_LANG = {"a": "en-us", "b": "en-gb", "e": "es", "f": "fr", "h": "hi", "i": "it", "p": "pt-br", "j": "ja", "z": "zh"}

# From the model card's VOICES.md. Only English voices are listed by default; set
# KOKORO_ALL_VOICES=1 for the rest (they need the matching misaki extras).
_EN_VOICES = (
    "af_heart af_bella af_nicole af_aoede af_kore af_sarah af_alloy af_nova af_sky af_jessica af_river "
    "am_fenrir am_michael am_puck am_adam am_echo am_eric am_liam am_onyx am_santa "
    "bf_emma bf_isabella bf_alice bf_lily bm_george bm_fable bm_lewis bm_daniel"
).split()
_OTHER_VOICES = (
    "ef_dora em_alex em_santa ff_siwis hf_alpha hf_beta hm_omega hm_psi if_sara im_nicola pf_dora pm_alex pm_santa"
).split()


def _name(voice_id: str) -> str:
    prefix, _, who = voice_id.partition("_")
    gender = {"f": "female", "m": "male"}.get(prefix[1:2], "")
    return f"{who.capitalize()} ({_LANG.get(prefix[:1], prefix[:1])}{', ' + gender if gender else ''})"


class KokoroEngine(Engine):
    name = "kokoro"

    def __init__(self, settings: Settings) -> None:
        import os

        self.settings = settings
        self.device = resolve_device(settings.device)
        ids = _EN_VOICES + (_OTHER_VOICES if os.environ.get("KOKORO_ALL_VOICES") == "1" else [])
        self._voices = [Voice(v, _name(v), _LANG.get(v[0])) for v in ids]
        self._model: Any = None
        self._pipelines: dict[str, Any] = {}

    def load(self) -> None:
        from kokoro import KModel  # type: ignore[import-not-found]

        self._model = KModel(repo_id=REPO_ID).to(self.device).eval()
        self._pipeline("a")  # warm up American English (loads the G2P)

    def _pipeline(self, lang: str) -> Any:
        from kokoro import KPipeline  # type: ignore[import-not-found]

        p = self._pipelines.get(lang)
        if p is None:
            p = KPipeline(lang_code=lang, repo_id=REPO_ID, model=self._model)
            self._pipelines[lang] = p
        return p

    def voices(self) -> list[Voice]:
        return list(self._voices)

    def synthesize(self, text: str, voice_id: str, settings: dict[str, Any]) -> tuple[Any, int]:
        if voice_id not in {v.id for v in self._voices}:
            raise VoiceNotFound(voice_id)
        speed = num(settings, "speed", 1.0, 0.5, 2.0)
        pipeline = self._pipeline(voice_id[0])
        chunks = [r.audio for r in pipeline(text, voice=voice_id, speed=speed, split_pattern=r"\n+") if r.audio is not None]
        if not chunks:
            raise RuntimeError("kokoro produced no audio")
        return concat_with_pause(chunks, SAMPLE_RATE), SAMPLE_RATE
