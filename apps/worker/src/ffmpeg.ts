// ffmpeg / ffprobe helpers. Binaries come from FFMPEG_PATH / FFPROBE_PATH or PATH.

import { spawn } from "node:child_process";
import { abortReason } from "./retry";

export function ffmpegPath(env: NodeJS.ProcessEnv = process.env): string {
  return env.FFMPEG_PATH?.trim() || "ffmpeg";
}

export function ffprobePath(env: NodeJS.ProcessEnv = process.env): string {
  return env.FFPROBE_PATH?.trim() || "ffprobe";
}

export class ProcessError extends Error {
  override name = "ProcessError";
  constructor(
    message: string,
    readonly code: number | null,
    readonly stderr: string,
  ) {
    super(message);
  }
}

export function run(
  bin: string,
  args: string[],
  opts: { signal?: AbortSignal; input?: Uint8Array } = {},
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(abortReason(opts.signal));
    const child = spawn(bin, args, { stdio: [opts.input ? "pipe" : "ignore", "pipe", "pipe"], windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout!.setEncoding("utf8").on("data", (d: string) => (stdout += d));
    child.stderr!.setEncoding("utf8").on("data", (d: string) => {
      stderr += d;
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
    });
    const onAbort = () => child.kill("SIGKILL");
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (err: NodeJS.ErrnoException) => {
      opts.signal?.removeEventListener("abort", onAbort);
      const hint = err.code === "ENOENT" ? ` (not found; install it or set ${bin.includes("probe") ? "FFPROBE_PATH" : "FFMPEG_PATH"})` : "";
      reject(new ProcessError(`${bin}: ${err.message}${hint}`, null, ""));
    });
    child.on("close", (code) => {
      opts.signal?.removeEventListener("abort", onAbort);
      if (opts.signal?.aborted) return reject(abortReason(opts.signal));
      if (code === 0) return resolve({ stdout, stderr });
      const tail = stderr.trim().split("\n").slice(-5).join(" | ");
      reject(new ProcessError(`${bin} exited with ${code}: ${tail}`, code, stderr));
    });
    if (opts.input) child.stdin!.end(opts.input);
  });
}

export function ffmpeg(args: string[], signal?: AbortSignal) {
  return run(ffmpegPath(), ["-hide_banner", "-nostdin", "-y", ...args], { signal });
}

export type ProbeResult = {
  durationSec: number;
  sizeBytes: number;
  formatName: string;
  video?: { width: number; height: number; fps: number; codec: string };
  audio?: { codec: string; sampleRate: number; channels: number };
};

function parseRate(r: string | undefined): number {
  if (!r) return 0;
  const [n, d] = r.split("/").map(Number);
  if (!n || !Number.isFinite(n)) return 0;
  return d ? n / d : n;
}

export async function probe(file: string, signal?: AbortSignal): Promise<ProbeResult> {
  const { stdout } = await run(
    ffprobePath(),
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
    { signal },
  );
  const j = JSON.parse(stdout) as {
    format?: { duration?: string; size?: string; format_name?: string };
    streams?: {
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
      sample_rate?: string;
      channels?: number;
      duration?: string;
    }[];
  };
  const streams = j.streams ?? [];
  const v = streams.find((s) => s.codec_type === "video");
  const a = streams.find((s) => s.codec_type === "audio");
  let durationSec = Number(j.format?.duration);
  if (!Number.isFinite(durationSec)) durationSec = Number(a?.duration ?? v?.duration ?? 0) || 0;
  return {
    durationSec,
    sizeBytes: Number(j.format?.size ?? 0) || 0,
    formatName: j.format?.format_name ?? "",
    video: v
      ? {
          width: v.width ?? 0,
          height: v.height ?? 0,
          fps: Math.round((parseRate(v.avg_frame_rate) || parseRate(v.r_frame_rate)) * 1000) / 1000,
          codec: v.codec_name ?? "",
        }
      : undefined,
    audio: a ? { codec: a.codec_name ?? "", sampleRate: Number(a.sample_rate ?? 0), channels: a.channels ?? 0 } : undefined,
  };
}

export const LOUDNESS = { I: -16, TP: -1.5, LRA: 11 } as const;

/**
 * Two-pass EBU R128 loudness normalisation to 48 kHz mono AAC in an .m4a.
 * Falls back to one pass when the first pass cannot measure (silence, very short clip).
 */
export async function normaliseToM4a(input: string, output: string, signal?: AbortSignal): Promise<void> {
  const target = `I=${LOUDNESS.I}:TP=${LOUDNESS.TP}:LRA=${LOUDNESS.LRA}`;
  const { stderr } = await ffmpeg(["-i", input, "-af", `loudnorm=${target}:print_format=json`, "-f", "null", "-"], signal);
  const m = parseLoudnormJson(stderr);
  const filter =
    m && [m.input_i, m.input_tp, m.input_lra, m.input_thresh, m.target_offset].every((x) => Number.isFinite(Number(x)))
      ? `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`
      : `loudnorm=${target}`;
  await ffmpeg(
    ["-i", input, "-af", filter, "-ar", "48000", "-ac", "1", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", output],
    signal,
  );
}

export function parseLoudnormJson(stderr: string): Record<string, string> | null {
  const start = stderr.lastIndexOf("{");
  const end = stderr.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    return JSON.parse(stderr.slice(start, end + 1)) as Record<string, string>;
  } catch {
    return null;
  }
}

export async function ffmpegVersion(): Promise<string> {
  const { stdout } = await run(ffmpegPath(), ["-hide_banner", "-version"]);
  return stdout.split("\n")[0] ?? "";
}
