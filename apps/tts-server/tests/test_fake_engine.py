"""Runs without a GPU: TTS_ENGINE=fake, no transcriber. `uv run --extra dev pytest`."""

from __future__ import annotations

import io
import wave

import pytest
from fastapi.testclient import TestClient

from tts_server.app import create_app
from tts_server.audio import encode_wav
from tts_server.config import Settings


@pytest.fixture()
def client(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("TTS_ENGINE", "fake")
    monkeypatch.setenv("STT_ENABLED", "0")
    with TestClient(create_app(Settings())) as c:
        yield c


def test_health(client: TestClient) -> None:
    h = client.get("/health").json()
    assert h["ok"] is True
    assert h["engine"] == "fake"
    assert h["model_loaded"] is True
    assert h["transcriber"] is None


def test_voices(client: TestClient) -> None:
    v = client.get("/voices").json()
    assert v["engine"] == "fake"
    assert {x["id"] for x in v["voices"]} == {"tone", "tone-high", "silence"}


def test_synthesize_returns_wav_of_reading_length(client: TestClient) -> None:
    r = client.post("/synthesize", json={"text": "one two three four five six seven", "voiceId": "tone", "settings": {}})
    assert r.status_code == 200
    assert r.headers["content-type"] == "audio/wav"
    with wave.open(io.BytesIO(r.content)) as w:
        assert w.getnchannels() == 1
        assert w.getsampwidth() == 2
        assert w.getframerate() == 24000
        seconds = w.getnframes() / w.getframerate()
    assert seconds == pytest.approx(7 / 2.8 + 0.2, abs=0.01)


def test_errors(client: TestClient) -> None:
    assert client.post("/synthesize", json={"text": "hi", "voiceId": "nope"}).status_code == 404
    assert client.post("/synthesize", json={"text": "", "voiceId": "tone"}).status_code == 422
    assert client.post("/synthesize", json={"text": "   ", "voiceId": "tone"}).status_code == 400
    r = client.post("/synthesize", json={"text": "hi", "voiceId": "tone", "settings": {"wordsPerSecond": 100}})
    assert r.status_code == 400 and "wordsPerSecond" in r.json()["detail"]
    assert client.post("/synthesize", json={"text": "x" * 5000, "voiceId": "tone"}).status_code == 400


def test_transcribe_disabled_is_501(client: TestClient) -> None:
    r = client.post("/transcribe", content=encode_wav([0.0] * 2400, 24000), headers={"Content-Type": "audio/wav"})
    assert r.status_code == 501


def test_encode_wav_clips_and_handles_nan() -> None:
    data = encode_wav([2.0, -2.0, float("nan")], 8000)
    with wave.open(io.BytesIO(data)) as w:
        frames = w.readframes(3)
    assert frames == (32767).to_bytes(2, "little", signed=True) + (-32767).to_bytes(2, "little", signed=True) + b"\x00\x00"
