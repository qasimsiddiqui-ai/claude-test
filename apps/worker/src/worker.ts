// The worker loop: heartbeat every 20 s, claim every 5 s when idle, run one job
// at a time, keep its lease alive with progress, stop it when the app cancels.

import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { ZodError } from "zod";
import {
  CLAIM_POLL_SECONDS,
  HEARTBEAT_INTERVAL_SECONDS,
  JOB_LEASE_SECONDS,
  PROTOCOL_VERSION,
  type ClaimedJob,
  type JobResult,
  type JobType,
  type WorkerCapabilities,
} from "@studio/contracts";
import type { Renderer } from "@studio/video-spec";
import { ApiError, type StudioApi } from "./api";
import { DownloadCache } from "./cache";
import { JobError, uploadFile, type JobContext } from "./jobs/context";
import { runAssetStill, runRender, runStills } from "./jobs/render";
import { runTts } from "./jobs/tts";
import { errorMessage, type Logger } from "./log";
import { backoffDelay, sleep } from "./retry";
import { startStaticServer, type StaticServer } from "./static-server";
import type { WorkerTtsProvider } from "./tts/types";

export type WorkerTiming = {
  heartbeatMs: number;
  claimPollMs: number;
  /** Longest gap between progress posts while a job runs (it is the lease keepalive). */
  progressKeepaliveMs: number;
  /** Shortest gap between progress posts caused by progress changes. */
  progressThrottleMs: number;
  /** Cap for the backoff between failed claim attempts. */
  maxClaimBackoffMs: number;
};

export const DEFAULT_TIMING: WorkerTiming = {
  heartbeatMs: HEARTBEAT_INTERVAL_SECONDS * 1000,
  claimPollMs: CLAIM_POLL_SECONDS * 1000,
  // At most 30 s and well inside the lease, so two lost posts still keep the job.
  progressKeepaliveMs: Math.min(30_000, (JOB_LEASE_SECONDS * 1000) / 4),
  progressThrottleMs: 2_000,
  maxClaimBackoffMs: 60_000,
};

/** Cached downloads not used for this long are deleted at start. */
const CACHE_MAX_AGE_DAYS = 30;

export type WorkerDeps = {
  api: StudioApi;
  tts: WorkerTtsProvider;
  renderer: Renderer | null;
  log: Logger;
  jobTypes: JobType[];
  cacheDir: string;
  host?: string;
  timing?: Partial<WorkerTiming>;
  /** Used for downloads (tests inject one). */
  fetch?: typeof fetch;
};

class JobCancelled extends Error {
  override name = "JobCancelled";
}
class WorkerShutdown extends Error {
  override name = "WorkerShutdown";
}

type Running = {
  job: ClaimedJob;
  abort: AbortController;
  done: Promise<void>;
};

export class Worker {
  readonly timing: WorkerTiming;
  readonly jobTypes: JobType[];
  private readonly log: Logger;
  private readonly cache: DownloadCache;
  private staticServer: Promise<StaticServer> | undefined;
  private readonly stopController = new AbortController();
  private running: Running | undefined;
  private connected: boolean | undefined;
  private heartbeatLoop: Promise<void> | undefined;
  private claimLoop: Promise<void> | undefined;
  /** Jobs handled since start, for `--once` and tests. */
  jobsHandled = 0;

  constructor(private readonly d: WorkerDeps) {
    this.timing = { ...DEFAULT_TIMING, ...d.timing };
    this.log = d.log;
    this.cache = new DownloadCache(d.cacheDir, d.log.child("cache"), d.fetch);
    this.jobTypes = d.renderer ? d.jobTypes : d.jobTypes.filter((t) => t === "tts");
  }

  get stopping(): boolean {
    return this.stopController.signal.aborted;
  }

  get currentJobId(): string | undefined {
    return this.running?.job.id;
  }

  /** Starts the loops; resolves when both have ended after stop(). */
  async run(opts: { once?: boolean } = {}): Promise<void> {
    if (this.jobTypes.length === 0) {
      throw new Error("no job types left to claim (render/stills need a renderer, and tts was not enabled)");
    }
    this.log.info("worker starting", { jobTypes: this.jobTypes.join(","), tts: this.d.tts.id, renderer: this.d.renderer?.id ?? "none" });
    void this.cache
      .prune(CACHE_MAX_AGE_DAYS)
      .then((n) => n && this.log.info("pruned download cache", { files: n, olderThanDays: CACHE_MAX_AGE_DAYS }))
      .catch((e) => this.log.warn("cache prune failed", { error: errorMessage(e) }));
    this.heartbeatLoop = this.runHeartbeats();
    this.claimLoop = this.runClaims(opts.once ?? false);
    await this.claimLoop;
    await this.stop(0);
  }

  /**
   * Stop claiming. The current job gets `graceMs` to finish; after that it is
   * aborted and reported as failed (retryable) so another attempt picks it up.
   */
  async stop(graceMs: number): Promise<void> {
    if (!this.stopping) {
      this.log.info("stopping", { currentJob: this.running?.job.id, graceSeconds: Math.round(graceMs / 1000) });
      this.stopController.abort(new WorkerShutdown("worker shutting down"));
    }
    const running = this.running;
    if (running) {
      let timer: NodeJS.Timeout | undefined;
      const graceOver = new Promise<void>((r) => (timer = setTimeout(r, graceMs)));
      await Promise.race([running.done, graceOver]);
      clearTimeout(timer);
      if (this.running === running) {
        running.abort.abort(new WorkerShutdown("worker shutting down"));
        await running.done;
      }
    }
    await this.claimLoop?.catch(() => {});
    await this.heartbeatLoop?.catch(() => {});
    if (this.staticServer) await (await this.staticServer).close().catch(() => {});
    this.staticServer = undefined;
  }

  async capabilities(): Promise<WorkerCapabilities> {
    const voices = await this.d.tts.voices();
    const r = this.d.renderer;
    return {
      protocol: PROTOCOL_VERSION,
      jobTypes: this.jobTypes,
      renderers: r ? [{ id: r.id, version: r.version, styles: r.styles(), ...(r.assetPreviews ? { assets: r.assetPreviews() } : {}) }] : [],
      voices: voices.map((v) => ({ provider: this.d.tts.id, id: v.id, name: v.name, ...(v.language ? { language: v.language } : {}) })),
      ...(this.d.host ? { host: this.d.host } : {}),
    };
  }

  // -------------------------------------------------------------------------

  private async runHeartbeats(): Promise<void> {
    const signal = this.stopController.signal;
    while (!signal.aborted) {
      try {
        const res = await this.d.api.heartbeat(
          { capabilities: await this.capabilities(), runningJobIds: this.running ? [this.running.job.id] : [] },
          { signal, attempts: 1 },
        );
        this.setConnected(true, { workerId: res.workerId });
        for (const id of res.cancelJobIds) {
          if (this.running?.job.id === id) this.cancelRunning("cancelled by the app (heartbeat)");
        }
      } catch (err) {
        if (signal.aborted) break;
        this.setConnected(false, { error: errorMessage(err) });
      }
      await sleep(this.timing.heartbeatMs, signal).catch(() => {});
    }
  }

  private async runClaims(once: boolean): Promise<void> {
    const signal = this.stopController.signal;
    let failures = 0;
    while (!signal.aborted) {
      let delay = this.timing.claimPollMs;
      try {
        // No stop signal here: aborting a claim mid-flight could orphan a job the app already handed out.
        const res = await this.d.api.claim({ types: this.jobTypes }, { attempts: 1 });
        failures = 0;
        this.setConnected(true);
        if (signal.aborted && res.job) {
          this.log.info("claimed a job while stopping; handing it back", { job: res.job.id });
          await this.d.api
            .fail(res.job.id, { error: "worker shut down before starting the job", retryable: true })
            .catch((e) => this.log.error("could not hand back job", { error: errorMessage(e) }));
          break;
        }
        if (res.invalid) {
          this.log.error("claimed job has an invalid payload; failing it", { job: res.invalid.id, error: res.invalid.error });
          await this.d.api
            .fail(res.invalid.id, { error: `invalid job payload: ${res.invalid.error}`.slice(0, 4000), retryable: false })
            .catch((e) => this.log.error("could not report invalid job", { error: errorMessage(e) }));
          delay = 0;
        } else if (res.job) {
          await this.runJob(res.job);
          if (once) break;
          delay = 0; // there may be more work queued
        }
      } catch (err) {
        if (signal.aborted) break;
        failures++;
        delay = Math.max(this.timing.claimPollMs, backoffDelay(failures, { baseMs: this.timing.claimPollMs, maxMs: this.timing.maxClaimBackoffMs }));
        const fatal = err instanceof ApiError && err.status !== undefined && err.status >= 400 && err.status < 500;
        this.setConnected(false, { url: this.d.api.baseUrl });
        this.log[fatal || failures === 1 ? "error" : "warn"]("claim failed", {
          error: errorMessage(err),
          attempt: failures,
          retryInS: Math.round(delay / 1000),
        });
      }
      if (delay > 0) await sleep(delay, signal).catch(() => {});
    }
  }

  private setConnected(ok: boolean, fields?: Record<string, unknown>) {
    if (this.connected === ok) return;
    this.connected = ok;
    if (ok) this.log.info("connected to studio", fields);
    else this.log.error("studio unreachable; will keep retrying", fields);
  }

  private cancelRunning(reason: string) {
    if (!this.running || this.running.abort.signal.aborted) return;
    this.log.child(`job ${this.running.job.id}`).warn("stopping job", { reason });
    this.running.abort.abort(new JobCancelled(reason));
  }

  private files(): Promise<StaticServer> {
    this.staticServer ??= startStaticServer(this.cache.dir).then((s) => {
      this.log.debug("local file server", { url: s.baseUrl });
      return s;
    });
    return this.staticServer;
  }

  private async runJob(job: ClaimedJob): Promise<void> {
    const log = this.log.child(`job ${job.id}`);
    const abort = new AbortController();
    let resolveDone!: () => void;
    const done = new Promise<void>((r) => (resolveDone = r));
    this.running = { job, abort, done };
    const workDir = path.join(this.d.cacheDir, "jobs", job.id.replace(/[^\w.-]/g, "_"));
    const started = Date.now();
    const progress = new ProgressReporter(this.d.api, job.id, log, this.timing, (reason) => {
      if (!abort.signal.aborted) {
        log.warn("stopping job", { reason });
        abort.abort(new JobCancelled(reason));
      }
    });

    log.info("claimed", { type: job.payload.type, attempt: job.attempt, workspace: job.workspaceId, video: job.payload.videoId });
    try {
      await mkdir(workDir, { recursive: true });
      progress.start();
      const ctx: JobContext = {
        job,
        log,
        signal: abort.signal,
        workDir,
        cache: this.cache,
        files: () => this.files(),
        tts: this.d.tts,
        renderer: this.d.renderer,
        progress: (p, m) => progress.update(p, m),
        upload: (file, meta) => uploadFile(this.d.api, job.id, file, meta, abort.signal),
      };
      const result = await this.dispatch(ctx);
      abort.signal.throwIfAborted();
      await progress.stop();
      await this.d.api.complete(job.id, { result });
      log.info("done", { seconds: Math.round((Date.now() - started) / 100) / 10, ...summarise(result) });
    } catch (err) {
      await progress.stop();
      const reason: unknown = abort.signal.reason;
      if (reason instanceof JobCancelled) {
        log.info("job stopped; not reporting", { reason: reason.message });
      } else {
        const shutdown = reason instanceof WorkerShutdown;
        // Bad input (JobError(false), schema errors, 4xx from the app) will fail again; anything else may not.
        const retryable =
          shutdown ||
          (err instanceof JobError ? err.retryable : err instanceof ZodError ? false : err instanceof ApiError ? err.retryable : true);
        const message = shutdown ? "worker shut down during the job" : errorMessage(err);
        log.error("failed", { retryable, error: message, seconds: Math.round((Date.now() - started) / 1000) });
        await this.d.api
          .fail(job.id, { error: message.slice(0, 4000), retryable })
          .catch((e) => log.error("could not report failure", { error: errorMessage(e) }));
      }
    } finally {
      this.jobsHandled++;
      await rm(workDir, { recursive: true, force: true }).catch(() => {});
      this.running = undefined;
      resolveDone();
    }
  }

  private dispatch(ctx: JobContext): Promise<JobResult> {
    const p = ctx.job.payload;
    if (!this.jobTypes.includes(p.type)) throw new JobError(`this worker does not run ${p.type} jobs`, true);
    switch (p.type) {
      case "tts":
        return runTts(ctx, p);
      case "stills":
        return runStills(ctx, p);
      case "render":
        return runRender(ctx, p);
      case "asset_still":
        return runAssetStill(ctx, p);
    }
  }
}

function summarise(r: JobResult): Record<string, unknown> {
  switch (r.type) {
    case "tts":
      return { clips: r.clips.length, minScore: r.clips.reduce<number | undefined>((m, c) => (c.transcriptScore === undefined ? m : Math.min(m ?? 1, c.transcriptScore)), undefined) };
    case "stills":
      return { stills: r.stills.length };
    case "render":
      return { quality: r.quality, durationSec: r.durationSec, sizeMB: Math.round(r.sizeBytes / 1e5) / 10 };
    case "asset_still":
      return { asset: r.assetId, stills: r.stills.length };
  }
}

/**
 * Posts progress: immediately on start, then at most every `progressThrottleMs`
 * when it changes, and at least every `progressKeepaliveMs` regardless (the
 * lease). One post in flight at a time. Tells the worker when the app answers
 * `cancelled: true` or rejects the job (4xx: the job is no longer ours).
 */
class ProgressReporter {
  private value = 0;
  private message: string | undefined = "started";
  private dirty = true;
  private lastSent = 0;
  private inflight: Promise<void> | undefined;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly api: StudioApi,
    private readonly jobId: string,
    private readonly log: Logger,
    private readonly t: WorkerTiming,
    private readonly onStop: (reason: string) => void,
  ) {}

  start() {
    this.send();
    const tick = Math.max(10, Math.min(1000, this.t.progressThrottleMs / 2, this.t.progressKeepaliveMs / 4));
    this.timer = setInterval(() => {
      const since = Date.now() - this.lastSent;
      if ((this.dirty && since >= this.t.progressThrottleMs) || since >= this.t.progressKeepaliveMs) this.send();
    }, tick);
  }

  update(progress: number, message?: string) {
    const v = Math.min(1, Math.max(0, progress));
    if (v === this.value && message === this.message) return;
    const messageChanged = message !== undefined && message !== this.message;
    this.value = v;
    if (message !== undefined) this.message = message.slice(0, 500);
    this.dirty = true;
    if (messageChanged && Date.now() - this.lastSent >= this.t.progressThrottleMs) this.send();
  }

  async stop() {
    clearInterval(this.timer);
    this.timer = undefined;
    await this.inflight;
  }

  private send() {
    if (this.inflight) return;
    this.dirty = false;
    this.lastSent = Date.now();
    const body = { progress: Math.round(this.value * 1000) / 1000, ...(this.message ? { message: this.message } : {}) };
    this.inflight = this.api
      .progress(this.jobId, body, { attempts: 2 })
      .then((res) => {
        if (res.cancelled) this.onStop("cancelled by the app");
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status !== undefined && err.status >= 400 && err.status < 500) {
          this.onStop(`app rejected progress (${err.status}); job is no longer ours`);
        } else {
          this.log.warn("progress post failed", { error: errorMessage(err) });
        }
      })
      .finally(() => {
        this.inflight = undefined;
      });
  }
}
