import { readFile } from "node:fs/promises";
import type { ClaimedJob, CreateAssetRequest, JobResult } from "@studio/contracts";
import type { Renderer } from "@studio/video-spec";
import type { StudioApi } from "../api";
import type { DownloadCache } from "../cache";
import type { Logger } from "../log";
import type { StaticServer } from "../static-server";
import type { WorkerTtsProvider } from "../tts/types";

/** An error with an explicit retry decision for the server. */
export class JobError extends Error {
  override name = "JobError";
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export type JobContext = {
  job: ClaimedJob;
  log: Logger;
  /** Aborted when the server cancels the job or the worker shuts down. */
  signal: AbortSignal;
  /** Scratch directory for this job, removed when the job ends. */
  workDir: string;
  cache: DownloadCache;
  /** Local HTTP server over the cache dir, for the renderer's browser. */
  files: () => Promise<StaticServer>;
  tts: WorkerTtsProvider;
  renderer: Renderer | null;
  /** Throttled and fire-and-forget; the worker also re-sends it as the lease keepalive. */
  progress(progress: number, message?: string): void;
  /** Register an asset with the app and upload the file. Returns the asset id. */
  upload(file: string, meta: Omit<CreateAssetRequest, "sizeBytes">): Promise<string>;
};

export type JobHandler = (ctx: JobContext) => Promise<JobResult>;

export async function uploadFile(
  api: StudioApi,
  jobId: string,
  file: string,
  meta: Omit<CreateAssetRequest, "sizeBytes">,
  signal: AbortSignal,
): Promise<string> {
  const bytes = await readFile(file);
  if (bytes.byteLength === 0) throw new JobError(`refusing to upload empty file ${meta.filename}`, true);
  const { assetId, uploadUrl } = await api.createAsset(jobId, { ...meta, sizeBytes: bytes.byteLength }, { signal });
  await api.upload(uploadUrl, bytes, meta.contentType, { signal });
  return assetId;
}

/** Map with at most `limit` promises in flight. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}
