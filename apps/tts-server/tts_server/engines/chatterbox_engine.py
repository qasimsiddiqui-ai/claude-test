"""Resemble AI Chatterbox (MIT). pip: chatterbox-tts==0.1.7. 24 kHz output, watermarked (Perth).

Note: the upstream repo was archived in 2026 ("retired research, no longer
maintained"); it still works but gets no fixes.

Voices: "default" (the model's built-in conditioning) plus one cloned voice per
reference clip in TTS_VOICES_DIR (voices/<id>.wav, 10-20 s of clean speech; the
turbo variant needs more than 5 s). Settings: exaggeration (0-2, default 0.5),
cfg_weight (0-1, default 0.5; ~0.3 for fast speakers), temperature (0.05-2,
default 0.8), seed (int), language (multilingual only, default "en").
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from ..config import Settings, resolve_device
from .base import BadSettings, Engine, Voice, VoiceNotFound, num

AUDIO_EXTS = {".wav", ".flac", ".mp3", ".ogg", ".m4a"}
LANGUAGES = "ar da de el en es fi fr he hi it ja ko ms nl no pl pt ru sv sw tr zh".split()


class ChatterboxEngine(Engine):
    name = "chatterbox"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.device = resolve_device(settings.device)
        self.variant = settings.chatterbox_variant
        if self.variant not in ("standard", "turbo", "multilingual"):
            raise ValueError(f"CHATTERBOX_VARIANT must be standard, turbo or multilingual, got {self.variant!r}")
        self._model: Any = None

    def load(self) -> None:
        if self.variant == "turbo":
            from chatterbox.tts_turbo import ChatterboxTurboTTS  # type: ignore[import-not-found]

            self._model = ChatterboxTurboTTS.from_pretrained(device=self.device)
        elif self.variant == "multilingual":
            from chatterbox.mtl_tts import ChatterboxMultilingualTTS  # type: ignore[import-not-found]

            self._model = ChatterboxMultilingualTTS.from_pretrained(device=self.device)
        else:
            from chatterbox.tts import ChatterboxTTS  # type: ignore[import-not-found]

            self._model = ChatterboxTTS.from_pretrained(device=self.device)

    def _clones(self) -> dict[str, Path]:
        d = self.settings.voices_dir
        if not d.is_dir():
            return {}
        return {p.stem: p for p in sorted(d.iterdir()) if p.is_file() and p.suffix.lower() in AUDIO_EXTS}

    def voices(self) -> list[Voice]:
        # Re-read the folder each time so a dropped-in clip shows up without a restart.
        out = [Voice("default", "Chatterbox default", "en")]
        out += [Voice(vid, f"{vid} (cloned)", None) for vid in self._clones() if vid != "default"]
        return out

    def synthesize(self, text: str, voice_id: str, settings: dict[str, Any]) -> tuple[Any, int]:
        import torch  # type: ignore[import-not-found]

        prompt: str | None = None
        if voice_id != "default":
            path = self._clones().get(voice_id)
            if path is None:
                raise VoiceNotFound(voice_id)
            prompt = str(path)

        if "seed" in settings:
            torch.manual_seed(int(num(settings, "seed", 0, 0, 2**31 - 1)))
        kwargs: dict[str, Any] = {
            "audio_prompt_path": prompt,
            "temperature": num(settings, "temperature", 0.8, 0.05, 2.0),
        }
        if self.variant != "turbo":  # turbo ignores (and warns about) these
            kwargs["exaggeration"] = num(settings, "exaggeration", 0.5, 0.0, 2.0)
            kwargs["cfg_weight"] = num(settings, "cfg_weight", num(settings, "cfg", 0.5, 0.0, 1.0), 0.0, 1.0)
        if self.variant == "multilingual":
            lang = str(settings.get("language", "en"))
            if lang not in LANGUAGES:
                raise BadSettings(f"language must be one of {', '.join(LANGUAGES)}")
            kwargs["language_id"] = lang

        with torch.inference_mode():
            wav = self._model.generate(text, **kwargs)
        return wav.squeeze(0).detach().cpu().float().numpy(), int(self._model.sr)
