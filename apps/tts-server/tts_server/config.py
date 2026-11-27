"""Settings from environment variables (all optional)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

PACKAGE_ROOT = Path(__file__).resolve().parent.parent


def _bool(name: str, default: bool) -> bool:
    v = os.environ.get(name)
    if v is None or v.strip() == "":
        return default
    return v.strip().lower() in ("1", "true", "yes", "on")


@dataclass(frozen=True)
class Settings:
    engine: str = field(default_factory=lambda: os.environ.get("TTS_ENGINE", "kokoro").strip().lower())
    host: str = field(default_factory=lambda: os.environ.get("TTS_HOST", "127.0.0.1"))
    port: int = field(default_factory=lambda: int(os.environ.get("TTS_PORT", "8765")))
    # "auto" picks cuda when torch sees a GPU, else cpu.
    device: str = field(default_factory=lambda: os.environ.get("TTS_DEVICE", "auto").strip().lower())
    voices_dir: Path = field(
        default_factory=lambda: Path(os.environ.get("TTS_VOICES_DIR", str(PACKAGE_ROOT / "voices"))).expanduser()
    )
    # chatterbox: "standard" (ChatterboxTTS), "turbo" (ChatterboxTurboTTS) or "multilingual".
    chatterbox_variant: str = field(
        default_factory=lambda: os.environ.get("CHATTERBOX_VARIANT", "standard").strip().lower()
    )
    max_chars: int = field(default_factory=lambda: int(os.environ.get("TTS_MAX_CHARS", "1000")))

    stt_enabled: bool = field(default_factory=lambda: _bool("STT_ENABLED", True))
    stt_model: str = field(default_factory=lambda: os.environ.get("STT_MODEL", "small.en"))
    stt_device: str = field(default_factory=lambda: os.environ.get("STT_DEVICE", "auto").strip().lower())
    # Empty means float16 on cuda, int8 on cpu.
    stt_compute_type: str = field(default_factory=lambda: os.environ.get("STT_COMPUTE_TYPE", "").strip())
    stt_language: str = field(default_factory=lambda: os.environ.get("STT_LANGUAGE", "en").strip())


def resolve_device(requested: str) -> str:
    """'auto' -> 'cuda' when torch is installed and sees a GPU, else 'cpu'."""
    if requested and requested != "auto":
        return requested
    try:
        import torch  # type: ignore[import-not-found]

        return "cuda" if torch.cuda.is_available() else "cpu"
    except ImportError:
        return "cpu"


def gpu_name() -> str | None:
    try:
        import torch  # type: ignore[import-not-found]

        if torch.cuda.is_available():
            props = torch.cuda.get_device_properties(0)
            return f"{props.name}, {round(props.total_memory / 1024**3)} GB"
    except Exception:  # noqa: BLE001 - torch missing or CUDA broken: no GPU to report
        pass
    return None
