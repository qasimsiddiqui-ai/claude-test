import { existsSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Renderer, RenderInput, RenderOutput, StillOutput, VideoSpec } from "@studio/video-spec";
import { StudioApi } from "../api";
import { ffmpeg, probe } from "../ffmpeg";
import { createLogger, type Logger } from "../log";
import { abortReason } from "../retry";
import type { FakeStudio } from "./fake-studio";

/** Point FFMPEG_PATH/FFPROBE_PATH at a usable ffmpeg on PATH. Returns false if none. */
export function ensureFfmpeg(): boolean {
  if (process.env.FFMPEG_PATH && process.env.FFPROBE_PATH) return true;
  const dirs = (process.env.PATH ?? "").split(path.delimiter);
  for (const d of dirs) {
    const f = path.join(d, process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
    const p = path.join(d, process.platform === "win32" ? "ffprobe.exe" : "ffprobe");
    if (existsSync(f) && existsSync(p)) {
      process.env.FFMPEG_PATH ??= f;
      process.env.FFPROBE_PATH ??= p;
      return true;
    }
  }
  return false;
}

export const tempDir = (prefix = "worker-test-") => mkdtemp(path.join(tmpdir(), prefix));

/** Collects log lines; set WORKER_TEST_LOGS=1 to also print them. */
export function testLogger(): Logger & { lines: string[] } {
  const lines: string[] = [];
  const log = createLogger({
    level: "debug",
    sink: (l) => {
      lines.push(l);
      if (process.env.WORKER_TEST_LOGS) process.stdout.write(l + "\n");
    },
  });
  return Object.assign(log, { lines });
}

export function testApi(studio: FakeStudio, log: Logger): StudioApi {
  return new StudioApi({
    baseUrl: studio.url,
    apiKey: studio.apiKey,
    workerName: "test-pc",
    log,
    retry: { baseMs: 10, maxMs: 50 },
  });
}

export const FAST_TIMING = {
  heartbeatMs: 100,
  claimPollMs: 30,
  progressKeepaliveMs: 100,
  progressThrottleMs: 20,
  maxClaimBackoffMs: 100,
};

export function testSpec(): VideoSpec {
  return {
    specVersion: 1,
    format: { id: "stacked", version: 1 },
    meta: {
      title: "Test",
      fps: 30,
      width: 320,
      height: 320,
      timing: { wordsPerSecond: 2.8, minLineSeconds: 1.2, linePauseSeconds: 0.15, endHoldSeconds: 1.5 },
    },
    scenes: [{ id: "s1", type: "title", lines: [{ id: "l1", text: "Hello world" }] }],
  };
}

export type StubRendererOptions = {
  /** Called inside render() before the file is written (inspect input, wait on signal...). */
  beforeRender?: (input: RenderInput, onProgress: (p: number) => void) => Promise<void>;
};

/** Implements Renderer with ffmpeg test patterns instead of Remotion. */
export function stubRenderer(o: StubRendererOptions = {}): Renderer & { inputs: RenderInput[] } {
  const inputs: RenderInput[] = [];
  return {
    id: "remotion",
    version: "0.0.0-stub",
    inputs,
    styles: () => [{ id: "stacked", versions: [1] }],
    assetPreviews: () => [{ id: "stacked", versions: [1], kinds: ["parts"] }],
    async assetStills(input) {
      const res = await fetch(input.url);
      if (!res.ok) throw new Error(`asset fetch ${res.status}`);
      await mkdir(input.outDir, { recursive: true });
      const out = [];
      for (const view of ["assembled", "exploded"]) {
        const file = path.join(input.outDir, `${view}.png`);
        await ffmpeg(["-f", "lavfi", "-i", "testsrc=size=64x64:rate=1", "-frames:v", "1", file], input.signal);
        out.push({ view, file });
      }
      return out;
    },
    check: () => [],
    async stills(input, frames): Promise<StillOutput[]> {
      inputs.push(input);
      await mkdir(input.outDir, { recursive: true });
      const list = frames ?? [0];
      const out: StillOutput[] = [];
      for (const frame of list) {
        const file = path.join(input.outDir, `frame-${frame}.png`);
        await ffmpeg(["-f", "lavfi", "-i", "testsrc=size=64x64:rate=1", "-frames:v", "1", file], input.signal);
        out.push({ frame, file });
      }
      return out;
    },
    async render(input, onProgress): Promise<RenderOutput> {
      inputs.push(input);
      await o.beforeRender?.(input, onProgress);
      if (input.signal?.aborted) throw abortReason(input.signal);
      await mkdir(input.outDir, { recursive: true });
      const file = path.join(input.outDir, "out.mp4");
      await ffmpeg(
        [
          "-f", "lavfi", "-i", "testsrc=size=64x64:rate=30:duration=1",
          "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
          "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file,
        ],
        input.signal,
      );
      onProgress(1);
      const p = await probe(file);
      return { file, durationSec: p.durationSec, width: 64, height: 64, fps: 30, sizeBytes: p.sizeBytes, hasAudio: true };
    },
  };
}

export async function writeBytes(dir: string, name: string, bytes: Uint8Array): Promise<string> {
  const f = path.join(dir, name);
  await writeFile(f, bytes);
  return f;
}
