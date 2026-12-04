// Kokoro-82M on this machine's CPU (or GPU, if its torch has one): no server.
// The provider starts apps/worker/kokoro/kokoro_stdio.py with a Python that has
// `kokoro` installed, keeps it while lines are being voiced (the model loads
// once, in about 10 s) and stops it after a minute without work, so an idle
// worker holds no model in memory. The script runs at low priority (nice 19)
// on KOKORO_THREADS threads, writes trimmed, peak-normalised WAVs and reports
// every word's time from Kokoro's own timestamps; it also transcribes clips
// with faster-whisper for the transcription check when that is installed.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { WordTimingSchema, type TtsRequest, type TtsResult } from "@studio/video-spec";
import { errorMessage, type Logger } from "../log";
import { wavDurationMs, type WorkerTtsProvider } from "./types";

export type KokoroOptions = {
  /** Python with kokoro, soundfile and numpy (and faster-whisper for the check). */
  python: string;
  /** Model cache (HF_HOME); undefined: the Hugging Face default. */
  hfHome?: string;
  threads: number;
  nice: number;
  /** faster-whisper model for the transcription check; "off" disables it. */
  sttModel: string;
  /** Stop the Python process after this long without a request. */
  idleMs?: number;
  /** The bridge script; default apps/worker/kokoro/kokoro_stdio.py. */
  script?: string;
};

/** Kokoro's English voices (model card VOICES.md): a = American, b = British; f/m = female/male. The three first were compared on this setup. */
export const KOKORO_VOICES = [
  "am_michael",
  "bm_george",
  "af_heart",
  "af_bella",
  "af_nicole",
  "af_aoede",
  "af_kore",
  "af_sarah",
  "af_alloy",
  "af_nova",
  "af_sky",
  "af_jessica",
  "af_river",
  "am_fenrir",
  "am_puck",
  "am_adam",
  "am_echo",
  "am_eric",
  "am_liam",
  "am_onyx",
  "am_santa",
  "bf_emma",
  "bf_isabella",
  "bf_alice",
  "bf_lily",
  "bm_fable",
  "bm_lewis",
  "bm_daniel",
] as const;

const NOTES: Record<string, string> = {
  am_michael: "calm, 159 wpm; the default narrator",
  bm_george: "clean, a little quicker",
  af_heart: "Kokoro's best-graded voice; 0.95 speed for a calm read",
};

export const kokoroVoiceName = (id: string) => {
  const [prefix = "", who = id] = id.split("_");
  const accent = prefix[0] === "b" ? "British" : "American";
  const gender = prefix[1] === "f" ? "female" : "male";
  const note = NOTES[id];
  return `${who.charAt(0).toUpperCase()}${who.slice(1)} (${accent} English, ${gender}${note ? `; ${note}` : ""})`;
};

const VOICES = KOKORO_VOICES.map((id) => ({ id, name: kokoroVoiceName(id), language: id[0] === "b" ? "en-GB" : "en-US" }));

const ReplySchema = z.union([
  z.object({ id: z.number(), ok: z.literal(true) }).loose(),
  z.object({ id: z.number().nullable(), ok: z.literal(false), error: z.string() }),
]);
const SynthReplySchema = z.object({ durationMs: z.number(), words: z.array(WordTimingSchema) });
const TranscribeReplySchema = z.object({ text: z.string().nullable() });

export class KokoroError extends Error {
  override name = "KokoroError";
}

type Pending = { proc: ChildProcess; resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void };

export const defaultKokoroScript = () => path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../kokoro/kokoro_stdio.py");

export class KokoroTtsProvider implements WorkerTtsProvider {
  readonly id = "kokoro";
  private proc: ChildProcess | undefined;
  private pending = new Map<number, Pending>();
  private nextId = 1;
  private idleTimer: NodeJS.Timeout | undefined;
  private warnedMissing = false;

  constructor(
    private readonly o: KokoroOptions,
    private readonly log: Logger,
  ) {}

  private get script() {
    return this.o.script ?? defaultKokoroScript();
  }

  private installed(): string | null {
    if (!existsSync(this.o.python)) return `KOKORO_PYTHON not found: ${this.o.python}`;
    if (!existsSync(this.script)) return `bridge script not found: ${this.script}`;
    return null;
  }

  async describe(): Promise<string> {
    const missing = this.installed();
    if (missing) return `kokoro: ${missing}`;
    const stt = ["", "off", "0", "none"].includes(this.o.sttModel) ? "no transcription check" : `transcription check faster-whisper ${this.o.sttModel}`;
    return `kokoro-82M via ${this.o.python} (${this.o.threads} threads, nice ${this.o.nice}; ${stt})`;
  }

  /** Kokoro's English voices; none when the Python is missing, so the app sends this worker no voice jobs. */
  async voices() {
    const missing = this.installed();
    if (missing) {
      if (!this.warnedMissing) {
        this.warnedMissing = true;
        this.log.warn("kokoro is not installed here; reporting no voices", { reason: missing });
      }
      return [];
    }
    return VOICES;
  }

  async synthesize(req: TtsRequest, outFile: string, signal?: AbortSignal): Promise<TtsResult> {
    const speed = Number(req.voice.settings?.speed ?? 1);
    const reply = SynthReplySchema.parse(await this.call({ op: "synthesize", text: req.text, voice: req.voice.voiceId, speed, out: outFile }, signal, 5 * 60_000));
    const durationMs = wavDurationMs(await readFile(outFile)) ?? reply.durationMs;
    if (durationMs < 50) throw new KokoroError(`kokoro returned an empty clip (${durationMs} ms)`);
    return { file: outFile, durationMs, contentType: "audio/wav", words: reply.words };
  }

  async transcribe(file: string, _expectedText: string, signal?: AbortSignal): Promise<string | null> {
    if (["", "off", "0", "none"].includes(this.o.sttModel)) return null;
    return TranscribeReplySchema.parse(await this.call({ op: "transcribe", file }, signal, 5 * 60_000)).text;
  }

  /** Stop the Python process (worker shutdown). */
  async close(): Promise<void> {
    this.stop("closed");
  }

  private start(): ChildProcess {
    if (this.proc) return this.proc;
    const missing = this.installed();
    if (missing) throw new KokoroError(missing);
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      KOKORO_THREADS: String(this.o.threads),
      KOKORO_NICE: String(this.o.nice),
      KOKORO_STT_MODEL: this.o.sttModel,
      OMP_NUM_THREADS: String(this.o.threads),
      MKL_NUM_THREADS: String(this.o.threads),
      PYTHONWARNINGS: "ignore",
      PYTHONUNBUFFERED: "1",
      HF_HUB_DISABLE_TELEMETRY: "1",
      ...(this.o.hfHome ? { HF_HOME: this.o.hfHome } : {}),
    };
    const proc = spawn(this.o.python, ["-I", this.script], { env, stdio: ["pipe", "pipe", "pipe"] });
    this.proc = proc;
    this.log.info("kokoro starting", { python: this.o.python, threads: this.o.threads, pid: proc.pid });
    createInterface({ input: proc.stdout! }).on("line", (line) => {
      let msg: z.infer<typeof ReplySchema>;
      try {
        msg = ReplySchema.parse(JSON.parse(line));
      } catch {
        this.log.warn("kokoro: unexpected output", { line: line.slice(0, 200) });
        return;
      }
      const p = msg.id === null ? undefined : this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id!);
      if (msg.ok) p.resolve(msg as Record<string, unknown>);
      else p.reject(new KokoroError(`kokoro: ${(msg as { error: string }).error}`));
    });
    createInterface({ input: proc.stderr! }).on("line", (line) => {
      if (line.trim()) this.log.debug(line.slice(0, 500));
    });
    proc.stdin!.on("error", () => {}); // a dead process: its exit fails the requests
    proc.on("error", (err) => this.failAll(new KokoroError(`kokoro could not start: ${errorMessage(err)}`), proc));
    proc.on("exit", (code, sig) => {
      this.failAll(new KokoroError(`kokoro exited (${sig ?? `code ${code}`})`), proc);
      this.log.info("kokoro stopped", { code, signal: sig });
    });
    return proc;
  }

  /** The process `proc` is gone: fail the requests it was answering (not those of a newer process). */
  private failAll(err: Error, proc: ChildProcess) {
    if (this.proc === proc) this.proc = undefined;
    for (const [id, p] of this.pending) {
      if (p.proc !== proc) continue;
      this.pending.delete(id);
      p.reject(err);
    }
  }

  private stop(reason: string) {
    clearTimeout(this.idleTimer);
    const proc = this.proc;
    if (!proc) return;
    this.proc = undefined;
    this.log.debug("stopping kokoro", { reason });
    proc.stdin?.end();
    proc.kill("SIGTERM");
  }

  private async call(req: Record<string, unknown>, signal: AbortSignal | undefined, timeoutMs: number): Promise<Record<string, unknown>> {
    signal?.throwIfAborted();
    clearTimeout(this.idleTimer);
    const proc = this.start();
    const id = this.nextId++;
    try {
      return await new Promise<Record<string, unknown>>((resolve, reject) => {
        const timer = setTimeout(() => {
          // A stuck synthesis cannot be interrupted: restart the process.
          this.stop("timeout");
          reject(new KokoroError(`kokoro did not answer within ${Math.round(timeoutMs / 1000)} s`));
        }, timeoutMs);
        const onAbort = () => {
          this.stop("job cancelled");
          reject(signal!.reason instanceof Error ? signal!.reason : new Error("Cancelled"));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        const done = () => {
          clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
        };
        this.pending.set(id, {
          proc,
          resolve: (v) => (done(), resolve(v)),
          reject: (e) => (done(), reject(e)),
        });
        proc.stdin!.write(JSON.stringify({ id, ...req }) + "\n");
      });
    } finally {
      this.pending.delete(id);
      if (this.proc && this.pending.size === 0) {
        this.idleTimer = setTimeout(() => this.stop("idle"), this.o.idleMs ?? 60_000);
        this.idleTimer.unref();
      }
    }
  }
}
