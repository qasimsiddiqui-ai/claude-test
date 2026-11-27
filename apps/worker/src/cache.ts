// Content-addressed download cache. The key is a hash of the signed URL without
// its query string, so the same asset fetched with a fresh signature is a hit.

import { createHash, randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat, utimes } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { redactUrl } from "./api";
import { errorMessage, type Logger } from "./log";
import { backoffDelay, sleep } from "./retry";

const EXT_BY_TYPE: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/svg+xml": ".svg",
  "audio/mp4": ".m4a",
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/ogg": ".ogg",
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "font/woff2": ".woff2",
  "application/json": ".json",
};

export function cacheKey(url: string): string {
  const u = new URL(url);
  return createHash("sha256").update(`${u.host}${u.pathname}`).digest("hex").slice(0, 32);
}

function extFromPath(p: string): string {
  const ext = path.extname(decodeURIComponent(p)).toLowerCase();
  return /^\.[a-z0-9]{1,5}$/.test(ext) ? ext : "";
}

export class DownloadCache {
  readonly dir: string;
  private readonly inflight = new Map<string, Promise<string>>();

  constructor(
    cacheDir: string,
    private readonly log: Logger,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.dir = path.join(cacheDir, "files");
  }

  /** Delete cached files not used (mtime, refreshed on every hit) for `days`. Returns how many. */
  async prune(days: number): Promise<number> {
    const cutoff = Date.now() - days * 86_400_000;
    let removed = 0;
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch {
      return 0;
    }
    for (const name of names) {
      const f = path.join(this.dir, name);
      const st = await stat(f).catch(() => null);
      if (st?.isFile() && st.mtimeMs < cutoff) {
        await rm(f, { force: true });
        removed++;
      }
    }
    return removed;
  }

  /** Local file name (inside `dir`) for a URL; downloads on a miss. */
  async get(url: string, signal?: AbortSignal): Promise<string> {
    const key = cacheKey(url);
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const p = this.fetchToCache(url, key, signal).finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  private async fetchToCache(url: string, key: string, signal?: AbortSignal): Promise<string> {
    await mkdir(this.dir, { recursive: true });
    const ext = extFromPath(new URL(url).pathname);
    if (ext) {
      const name = key + ext;
      if (await exists(path.join(this.dir, name))) return touch(path.join(this.dir, name), name);
    } else {
      // Extension may have come from the Content-Type last time.
      for (const e of new Set(Object.values(EXT_BY_TYPE).concat(""))) {
        if (await exists(path.join(this.dir, key + e))) return touch(path.join(this.dir, key + e), key + e);
      }
    }

    for (let attempt = 1; ; attempt++) {
      try {
        const res = await this.fetchImpl(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10 * 60_000)]) : AbortSignal.timeout(10 * 60_000) });
        if (!res.ok || !res.body) {
          const err = new Error(`GET ${redactUrl(url)}: HTTP ${res.status}`);
          (err as Error & { retryable?: boolean }).retryable = res.status >= 500;
          await res.body?.cancel().catch(() => {});
          throw err;
        }
        const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
        const name = key + (ext || EXT_BY_TYPE[type] || "");
        const tmp = path.join(this.dir, `.${name}.${randomBytes(4).toString("hex")}.part`);
        try {
          await pipeline(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream), createWriteStream(tmp));
          await rename(tmp, path.join(this.dir, name));
        } catch (e) {
          await rm(tmp, { force: true });
          throw e;
        }
        this.log.debug("downloaded", { url: redactUrl(url), file: name });
        return name;
      } catch (err) {
        if (signal?.aborted) throw err;
        const retryable = (err as { retryable?: boolean }).retryable ?? true;
        if (!retryable || attempt >= 4) throw err;
        const delay = backoffDelay(attempt, { baseMs: 1000, maxMs: 15_000 });
        this.log.warn("download failed, retrying", { url: redactUrl(url), attempt, error: errorMessage(err) });
        await sleep(delay, signal);
      }
    }
  }
}

async function touch(file: string, name: string): Promise<string> {
  const now = new Date();
  await utimes(file, now, now).catch(() => {});
  return name;
}

async function exists(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
}
