// Talks to apps/tts-server (the Python voice server on the same PC).
//
//   GET  /health      -> { ok, engine, device, gpu, model_loaded, transcriber }
//   GET  /voices      -> { engine, voices: [{ id, name, language? }] }
//   POST /synthesize  { text, voiceId, settings } -> audio/wav
//   POST /transcribe  (body: audio/wav bytes) -> { text }   (501 when disabled)

import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import type { TtsRequest, TtsResult } from "@studio/video-spec";
import { errorMessage, type Logger } from "../log";
import { backoffDelay, sleep } from "../retry";
import { wavDurationMs, type WorkerTtsProvider } from "./types";

const HealthSchema = z.object({
  ok: z.boolean(),
  engine: z.string(),
  device: z.string().optional(),
  gpu: z.string().nullish(),
  model_loaded: z.boolean().optional(),
  transcriber: z.object({ model: z.string(), loaded: z.boolean() }).nullish(),
});
const VoicesSchema = z.object({
  engine: z.string(),
  voices: z.array(z.object({ id: z.string(), name: z.string(), language: z.string().nullish() })),
});
const TranscribeSchema = z.object({ text: z.string() });

type Voice = { id: string; name: string; language?: string };

export class TtsServerError extends Error {
  override name = "TtsServerError";
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export class HttpTtsProvider implements WorkerTtsProvider {
  private engine: string | undefined;
  private voiceCache: { at: number; voices: Voice[] } | undefined;
  private lastVoicesWarning = 0;
  private warnedNoTranscriber = false;

  constructor(
    private readonly baseUrl: string,
    private readonly log: Logger,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  /** The server's engine ("chatterbox", "kokoro", "fake"); "http" until the server has answered once. */
  get id(): string {
    return this.engine ?? "http";
  }

  async health(signal?: AbortSignal) {
    const res = await this.request("GET", "/health", undefined, signal, 10_000);
    const h = HealthSchema.parse(await res.json());
    this.engine = h.engine;
    return h;
  }

  async describe(): Promise<string> {
    try {
      const h = await this.health();
      const t = h.transcriber ? `, transcriber ${h.transcriber.model}${h.transcriber.loaded ? "" : " (not loaded)"}` : ", no transcriber";
      return `${h.engine} on ${h.device ?? "?"}${h.gpu ? ` (${h.gpu})` : ""}${h.model_loaded === false ? ", model NOT loaded" : ""}${t}`;
    } catch (err) {
      return `tts-server at ${this.baseUrl} unreachable: ${errorMessage(err)}`;
    }
  }

  /** Cached for a minute; returns the last known list (or []) when the server is down. */
  async voices(): Promise<Voice[]> {
    if (this.voiceCache && Date.now() - this.voiceCache.at < 60_000) return this.voiceCache.voices;
    try {
      const res = await this.request("GET", "/voices", undefined, undefined, 10_000);
      const v = VoicesSchema.parse(await res.json());
      this.engine = v.engine;
      const voices = v.voices.map((x) => ({ id: x.id, name: x.name, ...(x.language ? { language: x.language } : {}) }));
      this.voiceCache = { at: Date.now(), voices };
      return voices;
    } catch (err) {
      if (Date.now() - this.lastVoicesWarning > 5 * 60_000) {
        this.lastVoicesWarning = Date.now();
        this.log.warn("tts-server not reachable; reporting no voices", { url: this.baseUrl, error: errorMessage(err) });
      }
      return this.voiceCache?.voices ?? [];
    }
  }

  async synthesize(req: TtsRequest, outFile: string, signal?: AbortSignal): Promise<TtsResult> {
    const res = await this.request(
      "POST",
      "/synthesize",
      { body: JSON.stringify({ text: req.text, voiceId: req.voice.voiceId, settings: req.voice.settings ?? {} }), type: "application/json" },
      signal,
      5 * 60_000,
    );
    const bytes = new Uint8Array(await res.arrayBuffer());
    const durationMs = wavDurationMs(bytes);
    if (durationMs === null) throw new TtsServerError("tts-server returned something that is not a WAV file");
    if (durationMs < 50) throw new TtsServerError(`tts-server returned an empty clip (${durationMs} ms)`);
    await writeFile(outFile, bytes);
    return { file: outFile, durationMs, contentType: "audio/wav" };
  }

  async transcribe(file: string, _expectedText: string, signal?: AbortSignal): Promise<string | null> {
    try {
      const res = await this.request("POST", "/transcribe", { body: await readFile(file), type: "audio/wav" }, signal, 5 * 60_000);
      return TranscribeSchema.parse(await res.json()).text;
    } catch (err) {
      if (err instanceof TtsServerError && (err.status === 501 || err.status === 404)) {
        if (!this.warnedNoTranscriber) {
          this.warnedNoTranscriber = true;
          this.log.warn("transcription check unavailable; clips are accepted without a score", { reason: err.message });
        }
        return null;
      }
      throw err;
    }
  }

  /** Retries connection errors and 503 (server still loading the model); never 4xx. */
  private async request(
    method: string,
    path: string,
    body: { body: string | Uint8Array; type: string } | undefined,
    signal: AbortSignal | undefined,
    timeoutMs: number,
  ): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      try {
        const t = AbortSignal.timeout(timeoutMs);
        const res = await this.fetchImpl(this.baseUrl + path, {
          method,
          headers: body ? { "Content-Type": body.type } : undefined,
          body: body?.body as string | Uint8Array<ArrayBuffer> | undefined,
          signal: signal ? AbortSignal.any([signal, t]) : t,
        });
        if (res.ok) return res;
        const text = await res.text().catch(() => "");
        let detail = text.slice(0, 300);
        try {
          const j = JSON.parse(text) as { detail?: unknown };
          if (j.detail !== undefined) detail = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail);
        } catch {
          /* not JSON */
        }
        throw new TtsServerError(`tts-server ${method} ${path}: HTTP ${res.status} ${detail}`, res.status);
      } catch (err) {
        if (signal?.aborted) throw err;
        const status = err instanceof TtsServerError ? err.status : undefined;
        const retryable = status === undefined ? !(err instanceof TtsServerError) : status >= 500 && status !== 501;
        if (!retryable || attempt >= 3) {
          if (err instanceof TtsServerError) throw err;
          throw new TtsServerError(`tts-server ${method} ${path} (${this.baseUrl}): ${errorMessage(err)}`);
        }
        await sleep(backoffDelay(attempt, { baseMs: 1000, maxMs: 5000 }), signal);
      }
    }
  }
}
