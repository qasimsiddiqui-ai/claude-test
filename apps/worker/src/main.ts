#!/usr/bin/env -S npx tsx
// Shorts Studio PC worker. Run `npx tsx apps/worker/src/main.ts --help`.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { StudioApi } from "./api";
import { applyChromiumGl, applyChromiumLibPath, ConfigError, loadDotenv, readConfig, redactedConfig } from "./config";
import { ffmpegPath, ffmpegVersion, ffprobePath, run } from "./ffmpeg";
import { describeHost } from "./host";
import { createLogger, errorMessage } from "./log";
import { loadRenderer } from "./renderer";
import { createTtsProvider } from "./tts";
import { Worker } from "./worker";

const HELP = `Shorts Studio worker: claims voice, stills and render jobs from the app and runs them on this PC.

Usage: npx tsx apps/worker/src/main.ts [options]      (or: npm run worker)

Options:
  --env-file <path>   Read settings from this file (default: apps/worker/.env)
  --check             Print the configuration, check ffmpeg, the voice server and the renderer, then exit
  --once              Run a single job, then exit
  -h, --help          Show this help

Settings (environment variables or the .env file; see apps/worker/.env.example):
  STUDIO_URL            App URL, e.g. https://studio.example.com            (required)
  STUDIO_API_KEY        Worker API key from the app's Settings              (required)
  WORKER_NAME           Shown in Settings (default: this computer's hostname)
  WORKER_JOB_TYPES      Comma list of tts,stills,render,asset_still (default: all four)
  CACHE_DIR             Downloads and scratch files (default: ~/.cache/shorts-studio)
  TTS_PROVIDER          kokoro (Kokoro-82M through a local Python), http (apps/tts-server)
                        or fake (tone with estimated word timings, for tests) (default: http)
  TTS_URL               Voice server URL for http (default: http://127.0.0.1:8765)
  KOKORO_HOME           Folder with .venv (Python with kokoro) and hf-cache (default: ~/.local/share/kokoro-tts)
  KOKORO_PYTHON, KOKORO_HF_HOME   Override the Python or the model cache of KOKORO_HOME
  KOKORO_THREADS        CPU threads for synthesis (default: 2); KOKORO_NICE priority (default: 19)
  KOKORO_STT_MODEL      faster-whisper model for the transcription check (default: base.en; off)
  RENDER_CONCURRENCY    Frames rendered in parallel (default: renderer decides)
  CHROMIUM_LIB_PATH     Extra library dir for headless Chrome (prepended to LD_LIBRARY_PATH)
  CHROMIUM_GL           WebGL backend for 3D styles: angle (GPU, default) or swangle (no GPU, software)
  FFMPEG_PATH, FFPROBE_PATH   ffmpeg binaries if not on PATH
  SHUTDOWN_GRACE_SECONDS      Time a running job gets to finish on Ctrl+C (default: 60)
  LOG_LEVEL             debug, info, warn or error (default: info)
`;

async function main(): Promise<number> {
  let args;
  try {
    args = parseArgs({
      options: {
        help: { type: "boolean", short: "h" },
        check: { type: "boolean" },
        once: { type: "boolean" },
        "env-file": { type: "string" },
      },
      strict: true,
    });
  } catch (err) {
    process.stderr.write(`${errorMessage(err)}\n\n${HELP}`);
    return 2;
  }
  if (args.values.help) {
    process.stdout.write(HELP);
    return 0;
  }

  const here = path.dirname(fileURLToPath(import.meta.url));
  const envFile = args.values["env-file"] ?? path.join(here, "..", ".env");
  const loaded = loadDotenv(envFile);
  if (args.values["env-file"] && !loaded) {
    process.stderr.write(`env file not found: ${envFile}\n`);
    return 2;
  }

  let config;
  try {
    config = readConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      process.stderr.write(`config error: ${err.message}\n(see --help; settings come from the environment${loaded ? ` and ${envFile}` : ""})\n`);
      return 2;
    }
    throw err;
  }
  const log = createLogger({ level: config.logLevel });
  applyChromiumLibPath(config.chromiumLibPath);
  applyChromiumGl(config.chromiumGl);

  const tts = createTtsProvider(config, log);
  const wantsRenderer = config.jobTypes.some((t) => t !== "tts");
  const renderer = wantsRenderer
    ? await loadRenderer({ concurrency: config.renderConcurrency, chromiumLibPath: config.chromiumLibPath }, log.child("renderer"))
    : null;
  const host = await describeHost();
  const api = new StudioApi({ baseUrl: config.studioUrl, apiKey: config.apiKey, workerName: config.workerName, log: log.child("api") });
  const worker = new Worker({ api, tts, renderer, log, jobTypes: config.jobTypes, cacheDir: config.cacheDir, host });

  if (args.values.check) {
    return check({ config: redactedConfig(config), envFile: loaded ? envFile : null, host, tts: await tts.describe(), worker, wanted: config.jobTypes });
  }

  log.info("config", { studio: config.studioUrl, name: config.workerName, cache: config.cacheDir, tts: config.ttsProvider === "http" ? config.ttsUrl : config.ttsProvider, host, env: loaded ? envFile : "none" });
  log.info("voice", { provider: await tts.describe() });

  let signals = 0;
  const onSignal = (sig: string) => {
    signals++;
    if (signals === 1) {
      log.info(`${sig} received; finishing the current job (press Ctrl+C again to stop now)`, { graceSeconds: config.shutdownGraceSeconds });
      void worker.stop(config.shutdownGraceSeconds * 1000);
    } else {
      log.warn(`${sig} received again; stopping the current job now`);
      void worker.stop(0);
    }
  };
  process.on("SIGINT", () => onSignal("SIGINT"));
  process.on("SIGTERM", () => onSignal("SIGTERM"));

  try {
    await worker.run({ once: args.values.once });
  } finally {
    await renderer?.close?.().catch(() => {});
    await tts.close?.().catch(() => {});
  }
  log.info("worker stopped", { jobs: worker.jobsHandled });
  return 0;
}

async function check(o: {
  config: Record<string, unknown>;
  envFile: string | null;
  host: string;
  tts: string;
  worker: Worker;
  wanted: string[];
}): Promise<number> {
  const out = (k: string, v: unknown) => process.stdout.write(`${k.padEnd(14)} ${typeof v === "string" ? v : JSON.stringify(v)}\n`);
  let ok = true;
  out("env file", o.envFile ?? "(none)");
  out("config", o.config);
  out("host", o.host);
  try {
    out("ffmpeg", `${await ffmpegVersion()} (${ffmpegPath()})`);
  } catch (err) {
    ok = false;
    out("ffmpeg", `MISSING: ${errorMessage(err)}`);
  }
  try {
    const { stdout } = await run(ffprobePath(), ["-hide_banner", "-version"]);
    out("ffprobe", `${stdout.split("\n")[0]} (${ffprobePath()})`);
  } catch (err) {
    ok = false;
    out("ffprobe", `MISSING: ${errorMessage(err)}`);
  }
  out("voice", o.tts);
  out("job types", o.worker.jobTypes.join(", ") || "(none)");
  const caps = await o.worker.capabilities();
  out("renderers", caps.renderers.map((r) => `${r.id} ${r.version}: ${r.styles.map((f) => `${f.id}@${f.versions.join("/")}`).join(", ")}`).join("; ") || "(none)");
  out("voices", `${caps.voices.length}${caps.voices.length ? ` (${caps.voices.slice(0, 8).map((v) => v.id).join(", ")}${caps.voices.length > 8 ? ", …" : ""})` : ""}`);
  const problems: string[] = [];
  if (!ok) problems.push("ffmpeg/ffprobe missing");
  if (o.wanted.includes("tts") && caps.voices.length === 0) problems.push("no voices (TTS_PROVIDER=http: is the tts-server running? TTS_URL; kokoro: is KOKORO_HOME/KOKORO_PYTHON right?)");
  const dropped = o.wanted.filter((t) => !o.worker.jobTypes.includes(t as never));
  if (dropped.length) problems.push(`${dropped.join(", ")} disabled: the renderer did not load (see the error above)`);
  out("result", problems.length ? `PROBLEMS: ${problems.join("; ")}` : "OK");
  return problems.length ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`fatal: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
    process.exit(1);
  },
);
