"""Kokoro-82M voice for the Shorts Studio worker, over stdin/stdout.

The worker (apps/worker/src/tts/kokoro.ts) starts this with a Python that has
`kokoro` (0.9.4), `soundfile` and `numpy` installed, and optionally
`faster-whisper` for the transcription check. One JSON request per line on
stdin, one JSON answer per line on stdout:

  {"id": 1, "op": "synthesize", "text": "...", "voice": "am_michael", "speed": 1.0, "out": "/tmp/x.wav"}
    -> {"id": 1, "ok": true, "durationMs": 2410, "words": [{"word", "startMs", "endMs"}], "seconds": 2.6}
  {"id": 2, "op": "transcribe", "file": "/tmp/x.wav"}
    -> {"id": 2, "ok": true, "text": "..."}        (text null when no transcriber is installed)
  any failure -> {"id": n, "ok": false, "error": "..."}

The clip is mono 24 kHz 16-bit, trimmed (leading and trailing silence), with
5 ms fades, peak-normalised to -1 dBFS. Word timings come from Kokoro's own
token timestamps, grouped into whitespace-separated words and snapped to the
silences in the audio (the method of ~/.local/share/kokoro-tts/say.py on the
development machine). Words Kokoro gave no timestamp for are left out; the
worker fills them in between their neighbours.

Environment: KOKORO_THREADS (2), KOKORO_NICE (19), KOKORO_STT_MODEL (base.en;
"off" disables the transcription check), HF_HOME (model cache).
Everything else the libraries print goes to stderr.
"""

import json
import os
import re
import sys
import time
import warnings

warnings.filterwarnings("ignore")
THREADS = int(os.environ.get("KOKORO_THREADS", "2"))
for _v in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(_v, str(THREADS))
if hasattr(os, "nice"):
    try:
        os.nice(int(os.environ.get("KOKORO_NICE", "19")))
    except OSError:
        pass
STT_MODEL = os.environ.get("KOKORO_STT_MODEL", "base.en").strip()

# The protocol owns the real stdout; anything a library prints goes to stderr.
_proto = os.fdopen(os.dup(1), "w", encoding="utf-8", buffering=1)
os.dup2(2, 1)
sys.stdout = sys.stderr

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402

SR = 24000
REPO_ID = "hexgrad/Kokoro-82M"
PEAK_DBFS = -1.0
TRIM_DB = -50.0  # relative to the line's peak
LEAD_PAD_MS = 20
TAIL_PAD_MS = 60

_model = None
_pipelines = {}
_whisper = None
_whisper_error = None


def log(*a):
    print("[kokoro]", *a, file=sys.stderr, flush=True)


def pipeline_for(voice):
    global _model
    import torch
    from kokoro import KModel, KPipeline

    if _model is None:
        torch.set_num_threads(THREADS)
        torch.set_num_interop_threads(1)
        t = time.time()
        _model = KModel(repo_id=REPO_ID).eval()
        log(f"model loaded in {time.time() - t:.1f}s ({THREADS} threads)")
    lang = voice[0]  # 'a' = American English, 'b' = British English
    if lang not in _pipelines:
        _pipelines[lang] = KPipeline(lang_code=lang, repo_id=REPO_ID, model=_model)
    return _pipelines[lang]


EDGE_LEAD = re.compile(r"^[^\w$£€%']+")
EDGE_TRAIL = re.compile(r"[^\w%']+$")


def strip_word(w):
    return EDGE_TRAIL.sub("", EDGE_LEAD.sub("", w))


def synth(text, voice, speed):
    """(audio float32, words [[word, start_s, end_s]]) from Kokoro; untimed words are left out."""
    pipe = pipeline_for(voice)
    chunks, words, offset = [], [], 0.0
    for r in pipe(text, voice=voice, speed=speed):
        if r.audio is None:
            continue
        audio = r.audio.detach().cpu().numpy().astype(np.float32)
        group = []

        def flush():
            if not group:
                return
            word = strip_word("".join(t.text for t in group))
            timed = [t for t in group if re.search(r"\w", t.text) and t.start_ts is not None]
            if word and timed:
                words.append([word, offset + timed[0].start_ts, offset + (timed[-1].end_ts or timed[-1].start_ts)])
            group.clear()

        for t in r.tokens or []:
            group.append(t)
            if t.whitespace:
                flush()
        flush()
        chunks.append(audio)
        offset += len(audio) / SR
    if not chunks:
        raise RuntimeError("kokoro produced no audio")
    return np.concatenate(chunks), words


def trim_and_normalise(audio):
    """Trim leading/trailing silence, 5 ms fades, peak-normalise. Returns (audio, trim_start_s)."""
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    if peak <= 0:
        return audio, 0.0
    frame = int(SR * 0.005)
    n = len(audio) // frame
    rms = np.sqrt(np.mean(audio[: n * frame].reshape(n, frame) ** 2, axis=1) + 1e-12)
    loud = np.where(20 * np.log10(rms / peak) > TRIM_DB)[0]
    if loud.size == 0:
        return audio, 0.0
    start = max(loud[0] * frame - int(SR * LEAD_PAD_MS / 1000), 0)
    end = min((loud[-1] + 1) * frame + int(SR * TAIL_PAD_MS / 1000), len(audio))
    out = audio[start:end].astype(np.float64)
    f = min(int(SR * 0.005), len(out) // 2)
    if f > 0:
        ramp = np.linspace(0, 1, f)
        out[:f] *= ramp
        out[-f:] *= ramp[::-1]
    out *= (10 ** (PEAK_DBFS / 20)) / np.max(np.abs(out))
    return out.astype(np.float32), start / SR


def silent_gaps(audio, min_ms=50, db=-38.0):
    """(start_s, end_s) runs of silence in peak-normalised audio, 10 ms frames."""
    f = int(SR * 0.01)
    n = len(audio) // f
    if n == 0:
        return []
    lev = 20 * np.log10(np.sqrt(np.mean(audio[: n * f].reshape(n, f) ** 2, axis=1)) + 1e-9)
    gaps, i = [], 0
    while i < n:
        if lev[i] < db:
            j = i
            while j < n and lev[j] < db:
                j += 1
            if (j - i) * 10 >= min_ms:
                gaps.append((i * 0.01, j * 0.01))
            i = j
        else:
            i += 1
    return gaps


def tighten(words, audio):
    """Kokoro gives each pause to the end of the word before it and starts words a
    little before their onset: snap word edges to the silences in the audio."""
    gaps = silent_gaps(audio)
    for w in words:
        s, e = w[1], w[2]
        for gs, ge in gaps:
            if gs <= s + 0.03 and s < ge < e - 0.04:  # word starts inside a silence
                s = ge
            if s + 0.04 < gs < e and ge >= e - 0.03:  # silence runs to the word's end
                e = gs
        w[1], w[2] = s, max(e, s + 0.04)
    return words


def synthesize(req):
    text = str(req["text"]).strip()
    voice = str(req["voice"])
    speed = float(req.get("speed") or 1.0)
    if not text:
        raise ValueError("text is empty")
    if not re.fullmatch(r"[a-z]{2}_[a-z]+", voice):
        raise ValueError(f"not a Kokoro voice id: {voice!r}")
    if not 0.5 <= speed <= 2.0:
        raise ValueError(f"speed must be between 0.5 and 2.0, got {speed}")
    t0 = time.time()
    raw, words = synth(text, voice, speed)
    audio, trim = trim_and_normalise(raw)
    dur = len(audio) / SR
    words = tighten([[w, s - trim, e - trim] for w, s, e in words], audio)
    sf.write(req["out"], audio, SR, subtype="PCM_16")
    timed = []
    for w, s, e in words:
        s = min(max(s, 0.0), dur)
        e = min(max(e, s), dur)
        timed.append({"word": w, "startMs": round(s * 1000), "endMs": round(e * 1000)})
    el = time.time() - t0
    log(f"{voice} x{speed}: {dur:.2f}s of audio in {el:.2f}s, {len(timed)} words")
    return {"durationMs": round(dur * 1000), "words": timed, "seconds": round(el, 2)}


def load_16k(path):
    """Mono float32 at 16 kHz for Whisper, read with soundfile (faster-whisper's own
    decoder needs a PyAV version that may not match): windowed-sinc low-pass, then
    linear interpolation."""
    audio, sr = sf.read(path, dtype="float32", always_2d=True)
    audio = audio.mean(axis=1)
    if sr == 16000 or audio.size == 0:
        return audio
    if sr > 16000:
        cut = 7600 / sr
        n = np.arange(-32, 33)
        kernel = 2 * cut * np.sinc(2 * cut * n) * np.hamming(len(n))
        audio = np.convolve(audio, (kernel / kernel.sum()).astype(np.float32), mode="same")
    t = np.arange(0, len(audio) / sr, 1 / 16000)
    return np.interp(t, np.arange(len(audio)) / sr, audio).astype(np.float32)


def transcribe(req):
    global _whisper, _whisper_error
    if STT_MODEL in ("", "off", "0", "none"):
        return {"text": None}
    if _whisper is None and _whisper_error is None:
        try:
            from faster_whisper import WhisperModel

            t = time.time()
            _whisper = WhisperModel(STT_MODEL, device="cpu", compute_type="int8", cpu_threads=THREADS)
            log(f"transcriber {STT_MODEL} loaded in {time.time() - t:.1f}s")
        except Exception as e:  # noqa: BLE001 - no transcriber: clips are accepted without a score
            _whisper_error = f"{type(e).__name__}: {e}"
            log("transcription check unavailable:", _whisper_error)
    if _whisper is None:
        return {"text": None}
    segs, _ = _whisper.transcribe(load_16k(req["file"]), language="en", beam_size=5, vad_filter=False, condition_on_previous_text=False)
    return {"text": " ".join(s.text.strip() for s in segs).strip()}


OPS = {"synthesize": synthesize, "transcribe": transcribe, "ping": lambda _req: {"pong": True}}


def main():
    log(f"ready (pid {os.getpid()}, {THREADS} threads, transcriber {STT_MODEL or 'off'})")
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        rid = None
        try:
            req = json.loads(line)
            rid = req.get("id")
            op = OPS.get(req.get("op"))
            if op is None:
                raise ValueError(f"unknown op {req.get('op')!r}")
            out = {"id": rid, "ok": True, **op(req)}
        except Exception as e:  # noqa: BLE001 - report every failure to the worker
            out = {"id": rid, "ok": False, "error": f"{type(e).__name__}: {e}"}
        _proto.write(json.dumps(out, ensure_ascii=False) + "\n")
        _proto.flush()


if __name__ == "__main__":
    main()
