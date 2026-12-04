import { existsSync, readFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import path from "node:path";
import { JobTypeSchema, type JobType } from "@studio/contracts";
import type { LogLevel } from "./log";

export type TtsProviderKind = "http" | "kokoro" | "fake";

/** TTS_PROVIDER=kokoro: Kokoro-82M through a local Python (see apps/worker/README.md). */
export type KokoroConfig = { python: string; hfHome?: string; threads: number; nice: number; sttModel: string };

export type WorkerConfig = {
  studioUrl: string;
  apiKey: string;
  workerName: string;
  jobTypes: JobType[];
  cacheDir: string;
  ttsUrl: string;
  ttsProvider: TtsProviderKind;
  kokoro: KokoroConfig;
  /** Passed to the renderer; undefined lets it pick. */
  renderConcurrency?: number;
  chromiumLibPath?: string;
  /** Chromium's OpenGL backend for WebGL (3D formats); undefined lets the renderer pick ("angle"). */
  chromiumGl?: ChromiumGl;
  logLevel: LogLevel;
  /** Seconds to let the current job finish after SIGINT/SIGTERM before failing it as retryable. */
  shutdownGraceSeconds: number;
};

/**
 * Chromium GL backends the renderer accepts (Remotion's chromiumOptions.gl).
 * Mirrors CHROMIUM_GL_BACKENDS of @studio/renderer-remotion, which the worker
 * loads lazily and so cannot import here; checked early for a clear config error.
 */
export const CHROMIUM_GL_BACKENDS = ["angle", "swangle", "egl", "swiftshader", "vulkan", "angle-egl"] as const;
export type ChromiumGl = (typeof CHROMIUM_GL_BACKENDS)[number];

export class ConfigError extends Error {}

/**
 * Minimal .env parser: KEY=VALUE, optional quotes, `#` comments, `export ` prefix.
 * Variables already set in the environment win over the file.
 */
export function parseDotenv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2] ?? "";
    const q = value[0];
    if ((q === '"' || q === "'") && value.endsWith(q) && value.length >= 2) {
      value = value.slice(1, -1);
      if (q === '"') value = value.replace(/\\n/g, "\n");
    } else {
      value = value.replace(/\s+#.*$/, "");
    }
    out[m[1]!] = value;
  }
  return out;
}

export function loadDotenv(file: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!existsSync(file)) return false;
  for (const [k, v] of Object.entries(parseDotenv(readFileSync(file, "utf8")))) {
    if (env[k] === undefined) env[k] = v;
  }
  return true;
}

function expandHome(p: string): string {
  return p === "~" || p.startsWith("~/") || p.startsWith("~\\") ? path.join(homedir(), p.slice(1)) : p;
}

function positiveInt(name: string, v: string | undefined): number | undefined {
  if (v === undefined || v.trim() === "") return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new ConfigError(`${name} must be a positive integer, got "${v}"`);
  return n;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const studioUrl = (env.STUDIO_URL ?? "").trim().replace(/\/+$/, "");
  if (!studioUrl) throw new ConfigError("STUDIO_URL is not set (e.g. https://studio.example.com)");
  let parsed: URL;
  try {
    parsed = new URL(studioUrl);
  } catch {
    throw new ConfigError(`STUDIO_URL is not a valid URL: "${studioUrl}"`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new ConfigError(`STUDIO_URL must be http(s), got "${parsed.protocol}"`);
  }
  const apiKey = (env.STUDIO_API_KEY ?? "").trim();
  if (!apiKey) throw new ConfigError("STUDIO_API_KEY is not set (create a worker API key in the app's Settings)");

  const jobTypes: JobType[] = [];
  for (const t of (env.WORKER_JOB_TYPES ?? "tts,stills,render,asset_still").split(",").map((s) => s.trim()).filter(Boolean)) {
    const r = JobTypeSchema.safeParse(t);
    if (!r.success) throw new ConfigError(`WORKER_JOB_TYPES: unknown job type "${t}" (allowed: ${JobTypeSchema.options.join(", ")})`);
    if (!jobTypes.includes(r.data)) jobTypes.push(r.data);
  }
  if (jobTypes.length === 0) throw new ConfigError("WORKER_JOB_TYPES is empty");

  const ttsProvider = (env.TTS_PROVIDER ?? "http").trim() as TtsProviderKind;
  if (ttsProvider !== "http" && ttsProvider !== "kokoro" && ttsProvider !== "fake") {
    throw new ConfigError(`TTS_PROVIDER must be "http", "kokoro" or "fake", got "${ttsProvider}"`);
  }
  const kokoro = readKokoroConfig(env);
  const logLevel = (env.LOG_LEVEL ?? "info").trim() as LogLevel;
  if (!["debug", "info", "warn", "error", "silent"].includes(logLevel)) {
    throw new ConfigError(`LOG_LEVEL must be debug, info, warn or error, got "${logLevel}"`);
  }

  const chromiumGl = (env.CHROMIUM_GL ?? "").trim() || undefined;
  if (chromiumGl && !(CHROMIUM_GL_BACKENDS as readonly string[]).includes(chromiumGl)) {
    throw new ConfigError(`CHROMIUM_GL must be one of ${CHROMIUM_GL_BACKENDS.join(", ")}, got "${chromiumGl}"`);
  }

  return {
    studioUrl,
    apiKey,
    workerName: (env.WORKER_NAME ?? "").trim() || hostname(),
    jobTypes,
    cacheDir: path.resolve(expandHome((env.CACHE_DIR ?? "").trim() || "~/.cache/shorts-studio")),
    ttsUrl: ((env.TTS_URL ?? "").trim() || "http://127.0.0.1:8765").replace(/\/+$/, ""),
    ttsProvider,
    kokoro,
    renderConcurrency: positiveInt("RENDER_CONCURRENCY", env.RENDER_CONCURRENCY),
    chromiumLibPath: (env.CHROMIUM_LIB_PATH ?? "").trim() || undefined,
    chromiumGl: chromiumGl as ChromiumGl | undefined,
    logLevel,
    shutdownGraceSeconds: positiveInt("SHUTDOWN_GRACE_SECONDS", env.SHUTDOWN_GRACE_SECONDS) ?? 60,
  };
}

/**
 * Kokoro settings. KOKORO_HOME is a folder with a `.venv` (Python with kokoro)
 * and an `hf-cache` (models), like ~/.local/share/kokoro-tts on the
 * development machine; KOKORO_PYTHON and KOKORO_HF_HOME override either part.
 */
function readKokoroConfig(env: NodeJS.ProcessEnv): KokoroConfig {
  const home = path.resolve(expandHome((env.KOKORO_HOME ?? "").trim() || "~/.local/share/kokoro-tts"));
  const venvPython = process.platform === "win32" ? path.join(home, ".venv", "Scripts", "python.exe") : path.join(home, ".venv", "bin", "python");
  const python = expandHome((env.KOKORO_PYTHON ?? "").trim()) || venvPython;
  const hfHome = expandHome((env.KOKORO_HF_HOME ?? "").trim()) || (existsSync(path.join(home, "hf-cache")) ? path.join(home, "hf-cache") : undefined);
  const nice = (env.KOKORO_NICE ?? "").trim() === "" ? 19 : Number(env.KOKORO_NICE);
  if (!Number.isInteger(nice) || nice < 0 || nice > 19) throw new ConfigError(`KOKORO_NICE must be 0-19, got "${env.KOKORO_NICE}"`);
  return {
    python,
    ...(hfHome ? { hfHome } : {}),
    threads: positiveInt("KOKORO_THREADS", env.KOKORO_THREADS) ?? 2,
    nice,
    sttModel: (env.KOKORO_STT_MODEL ?? "").trim() || "base.en",
  };
}

/** Prepend CHROMIUM_LIB_PATH so the headless browser the renderer spawns finds its libraries. */
export function applyChromiumLibPath(libPath: string | undefined, env: NodeJS.ProcessEnv = process.env): void {
  if (!libPath) return;
  const sep = process.platform === "win32" ? ";" : ":";
  const key = process.platform === "win32" ? "PATH" : "LD_LIBRARY_PATH";
  const current = env[key];
  if (current?.split(sep).includes(libPath)) return;
  env[key] = current ? `${libPath}${sep}${current}` : libPath;
}

/** Hand CHROMIUM_GL to the renderer, which reads STUDIO_CHROMIUM_GL when it starts Chrome. */
export function applyChromiumGl(gl: ChromiumGl | undefined, env: NodeJS.ProcessEnv = process.env): void {
  if (gl) env.STUDIO_CHROMIUM_GL = gl;
}

export function redactedConfig(c: WorkerConfig): Record<string, unknown> {
  return { ...c, apiKey: c.apiKey.length > 8 ? `${c.apiKey.slice(0, 4)}…${c.apiKey.slice(-2)}` : "***" };
}
