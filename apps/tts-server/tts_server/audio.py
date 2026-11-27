"""WAV encoding without hard numpy dependency (the fake engine runs on stdlib only)."""

from __future__ import annotations

import io
import math
import struct
import wave
from typing import Any, Iterable


def to_pcm16(samples: Any) -> bytes:
    """Float samples in [-1, 1] (numpy array, torch tensor or iterable) -> little-endian int16 bytes."""
    if hasattr(samples, "detach"):  # torch tensor
        samples = samples.detach().cpu().float().numpy()
    try:
        import numpy as np

        arr = np.asarray(samples, dtype=np.float32).reshape(-1)
        arr = np.nan_to_num(arr, nan=0.0, posinf=0.0, neginf=0.0)
        return (np.clip(arr, -1.0, 1.0) * 32767.0).astype("<i2").tobytes()
    except ImportError:
        vals: Iterable[float] = samples
        return b"".join(
            struct.pack("<h", int(max(-1.0, min(1.0, 0.0 if math.isnan(v) else v)) * 32767)) for v in vals
        )


def encode_wav(samples: Any, sample_rate: int) -> bytes:
    """Mono 16-bit PCM WAV."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(int(sample_rate))
        w.writeframes(to_pcm16(samples))
    return buf.getvalue()


def concat_with_pause(chunks: list[Any], sample_rate: int, pause_s: float = 0.08) -> Any:
    """Join numpy chunks with a short silence (engines that split long text into sentences)."""
    import numpy as np

    parts = []
    gap = np.zeros(int(sample_rate * pause_s), dtype=np.float32)
    for i, c in enumerate(chunks):
        if hasattr(c, "detach"):
            c = c.detach().cpu().float().numpy()
        parts.append(np.asarray(c, dtype=np.float32).reshape(-1))
        if i < len(chunks) - 1:
            parts.append(gap)
    return np.concatenate(parts) if parts else np.zeros(0, dtype=np.float32)
