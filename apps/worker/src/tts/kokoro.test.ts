// The kokoro provider without Kokoro: config, voices, and the stdin/stdout
// protocol against a stub bridge script (any Python 3 runs it).

import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readConfig } from "../config";
import { silentLogger } from "../log";
import { tempDir } from "../test/helpers";
import { KOKORO_VOICES, KokoroError, KokoroTtsProvider, defaultKokoroScript, kokoroVoiceName } from "./kokoro";
import { wavDurationMs } from "./types";

const PYTHON = ["/usr/bin/python3", "/usr/local/bin/python3", "/opt/homebrew/bin/python3"].find((p) => existsSync(p));

// Speaks the bridge protocol: a 24 kHz silent WAV of 0.25 s per word, words a quarter-second apart.
const STUB = `
import json, os, sys, wave
for line in sys.stdin:
    req = json.loads(line)
    rid, op = req.get("id"), req.get("op")
    try:
        if op == "synthesize":
            if req["voice"] == "bad_voice":
                raise ValueError("no such voice")
            words = req["text"].split()
            n = int(24000 * 0.25 * len(words))
            with wave.open(req["out"], "wb") as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(b"\\0\\0" * n)
            out = {"durationMs": 250 * len(words), "words": [{"word": x.strip(".,"), "startMs": 250 * i, "endMs": 250 * i + 200} for i, x in enumerate(words)], "pid": os.getpid(), "speed": req["speed"], "threads": os.environ.get("KOKORO_THREADS")}
        elif op == "transcribe":
            out = {"text": "heard " + os.path.basename(req["file"])}
        elif op == "sleep":
            import time; time.sleep(30); out = {}
        else:
            raise ValueError("unknown op")
        print(json.dumps({"id": rid, "ok": True, **out}), flush=True)
    except Exception as e:
        print(json.dumps({"id": rid, "ok": False, "error": str(e)}), flush=True)
`;

describe("kokoro config", () => {
  it("reads TTS_PROVIDER=kokoro and its settings", () => {
    const base = { STUDIO_URL: "https://s.example.com", STUDIO_API_KEY: "k" };
    const c = readConfig({ ...base, TTS_PROVIDER: "kokoro", KOKORO_HOME: "/opt/kokoro" });
    expect(c.ttsProvider).toBe("kokoro");
    expect(c.kokoro).toMatchObject({ python: path.join("/opt/kokoro", ".venv", "bin", "python"), threads: 2, nice: 19, sttModel: "base.en" });
    const d = readConfig({ ...base, TTS_PROVIDER: "kokoro", KOKORO_PYTHON: "/usr/bin/python3", KOKORO_HF_HOME: "/cache", KOKORO_THREADS: "4", KOKORO_NICE: "5", KOKORO_STT_MODEL: "off" });
    expect(d.kokoro).toEqual({ python: "/usr/bin/python3", hfHome: "/cache", threads: 4, nice: 5, sttModel: "off" });
    expect(() => readConfig({ ...base, TTS_PROVIDER: "kokoro", KOKORO_NICE: "40" })).toThrow(/KOKORO_NICE/);
    expect(() => readConfig({ ...base, TTS_PROVIDER: "piper" })).toThrow(/"kokoro"/);
  });

  it("names Kokoro's voices and reports none when its Python is missing", async () => {
    expect(KOKORO_VOICES.slice(0, 3)).toEqual(["am_michael", "bm_george", "af_heart"]);
    expect(kokoroVoiceName("bm_george")).toMatch(/^George \(British English, male/);
    expect(kokoroVoiceName("af_bella")).toBe("Bella (American English, female)");
    const missing = new KokoroTtsProvider({ python: "/nonexistent/python", threads: 2, nice: 19, sttModel: "base.en" }, silentLogger);
    expect(await missing.voices()).toEqual([]);
    expect(await missing.describe()).toMatch(/KOKORO_PYTHON not found/);
    expect(existsSync(defaultKokoroScript())).toBe(true);
  });
});

describe.skipIf(!PYTHON)("kokoro bridge protocol (stub script)", { timeout: 20_000 }, () => {
  let dir: string;
  let provider: KokoroTtsProvider;
  beforeEach(async () => {
    dir = await tempDir();
    await writeFile(path.join(dir, "stub.py"), STUB);
    provider = new KokoroTtsProvider({ python: PYTHON!, threads: 3, nice: 19, sttModel: "base.en", script: path.join(dir, "stub.py"), idleMs: 200 }, silentLogger);
  });
  afterEach(async () => {
    await provider.close();
    await rm(dir, { recursive: true, force: true });
  });

  it("synthesizes with word timings, transcribes, and reports the voices", async () => {
    expect((await provider.voices()).map((v) => v.id)).toContain("af_heart");
    const out = path.join(dir, "l1.wav");
    const r = await provider.synthesize({ lineId: "l1", text: "Gold fell again.", voice: { provider: "kokoro", voiceId: "am_michael", settings: { speed: 0.95 } } }, out);
    expect(r).toMatchObject({ file: out, contentType: "audio/wav", durationMs: 750 });
    expect(wavDurationMs(await readFile(out))).toBe(750);
    expect(r.words).toEqual([
      { word: "Gold", startMs: 0, endMs: 200 },
      { word: "fell", startMs: 250, endMs: 450 },
      { word: "again", startMs: 500, endMs: 700 },
    ]);
    expect(await provider.transcribe(out, "Gold fell again.")).toBe("heard l1.wav");
  });

  it("turns an error reply into a KokoroError and keeps going", async () => {
    await expect(provider.synthesize({ lineId: "l1", text: "Hi there.", voice: { provider: "kokoro", voiceId: "bad_voice" } }, path.join(dir, "x.wav"))).rejects.toThrow(KokoroError);
    await expect(provider.synthesize({ lineId: "l1", text: "Hi there.", voice: { provider: "kokoro", voiceId: "am_michael" } }, path.join(dir, "y.wav"))).resolves.toMatchObject({ durationMs: 500 });
  });

  it("stops the process when idle and on cancel, and starts it again when needed", async () => {
    const pid = async () =>
      ((await (provider as unknown as { call: (r: object, s: undefined, t: number) => Promise<{ pid: number }> }).call({ op: "synthesize", text: "a", voice: "am_michael", speed: 1, out: path.join(dir, "p.wav") }, undefined, 5000)).pid);
    const first = await pid();
    expect(await pid()).toBe(first); // still warm
    await new Promise((r) => setTimeout(r, 500)); // idle > 200 ms
    const second = await pid();
    expect(second).not.toBe(first);

    const ac = new AbortController();
    const slow = (provider as unknown as { call: (r: object, s: AbortSignal, t: number) => Promise<unknown> }).call({ op: "sleep" }, ac.signal, 10_000);
    setTimeout(() => ac.abort(new Error("Cancelled")), 100);
    await expect(slow).rejects.toThrow(/Cancelled/);
    expect(await pid()).not.toBe(second);
  });

  it("transcription off: no check", async () => {
    const off = new KokoroTtsProvider({ python: PYTHON!, threads: 2, nice: 19, sttModel: "off", script: path.join(dir, "stub.py") }, silentLogger);
    expect(await off.transcribe(path.join(dir, "l1.wav"), "x")).toBeNull();
    await off.close();
  });
});
