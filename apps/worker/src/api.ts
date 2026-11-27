// HTTP client for the app's worker API (see the header of @studio/contracts).
// Every response is validated with the contract schemas. Network errors and
// 5xx are retried with backoff; 4xx never are.

import { z } from "zod";
import {
  ClaimResponseSchema,
  CreateAssetResponseSchema,
  HeartbeatResponseSchema,
  ProgressResponseSchema,
  type ClaimRequest,
  type ClaimResponse,
  type CompleteRequest,
  type CreateAssetRequest,
  type CreateAssetResponse,
  type FailRequest,
  type HeartbeatRequest,
  type HeartbeatResponse,
  type ProgressRequest,
  type ProgressResponse,
} from "@studio/contracts";
import { errorMessage, type Logger } from "./log";
import { backoffDelay, isAbortError, sleep, type BackoffOptions } from "./retry";

const OkSchema = z.object({ ok: z.literal(true) });
const LooseClaimResponseSchema = z.object({ job: z.object({ id: z.string() }).loose().nullable() });

export class ApiError extends Error {
  override name = "ApiError";
  constructor(
    message: string,
    readonly status: number | undefined,
    readonly retryable: boolean,
    readonly body?: string,
  ) {
    super(message);
  }
}

export type ApiClientOptions = {
  baseUrl: string;
  apiKey: string;
  workerName: string;
  log: Logger;
  retry?: Partial<BackoffOptions>;
  /** Per-request timeout for JSON calls. */
  timeoutMs?: number;
  /** Per-request timeout for uploads. */
  uploadTimeoutMs?: number;
  fetch?: typeof fetch;
};

type CallOptions = { signal?: AbortSignal; attempts?: number };

export class StudioApi {
  private readonly retry: BackoffOptions;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly o: ApiClientOptions) {
    this.retry = { attempts: 5, baseMs: 1000, maxMs: 30_000, ...o.retry };
    this.fetchImpl = o.fetch ?? fetch;
  }

  get baseUrl(): string {
    return this.o.baseUrl;
  }

  heartbeat(body: HeartbeatRequest, opts?: CallOptions): Promise<HeartbeatResponse> {
    return this.post("/api/worker/heartbeat", body, HeartbeatResponseSchema, opts);
  }

  /**
   * The job is validated separately from the envelope: a claimed job whose
   * payload does not parse is returned as `invalid` so the worker can fail it
   * (otherwise it would sit claimed until its lease runs out, then loop).
   */
  async claim(body: ClaimRequest, opts?: CallOptions): Promise<ClaimResponse & { invalid?: { id: string; error: string } }> {
    const res = await this.post("/api/worker/jobs/claim", body, LooseClaimResponseSchema, opts);
    if (res.job === null) return { job: null };
    const parsed = ClaimResponseSchema.shape.job.safeParse(res.job);
    if (parsed.success) return { job: parsed.data };
    return { job: null, invalid: { id: res.job.id, error: z.prettifyError(parsed.error).replace(/\n/g, "; ") } };
  }

  progress(jobId: string, body: ProgressRequest, opts?: CallOptions): Promise<ProgressResponse> {
    return this.post(`/api/worker/jobs/${enc(jobId)}/progress`, body, ProgressResponseSchema, opts);
  }

  createAsset(jobId: string, body: CreateAssetRequest, opts?: CallOptions): Promise<CreateAssetResponse> {
    return this.post(`/api/worker/jobs/${enc(jobId)}/assets`, body, CreateAssetResponseSchema, opts);
  }

  async complete(jobId: string, body: CompleteRequest, opts?: CallOptions): Promise<void> {
    await this.post(`/api/worker/jobs/${enc(jobId)}/complete`, body, OkSchema, { attempts: 8, ...opts });
  }

  async fail(jobId: string, body: FailRequest, opts?: CallOptions): Promise<void> {
    await this.post(`/api/worker/jobs/${enc(jobId)}/fail`, body, OkSchema, { attempts: 8, ...opts });
  }

  /** PUT bytes to a signed upload URL. No auth header: the URL carries the signature. */
  async upload(url: string, bytes: Uint8Array, contentType: string, opts?: CallOptions): Promise<void> {
    await this.withRetry(`PUT ${redactUrl(url)}`, opts, async (signal) => {
      const res = await this.fetchImpl(url, {
        method: "PUT",
        headers: { "Content-Type": contentType, "Content-Length": String(bytes.byteLength) },
        body: bytes as Uint8Array<ArrayBuffer>,
        signal: withTimeout(signal, this.o.uploadTimeoutMs ?? 15 * 60_000),
      });
      if (!res.ok) throw await httpError(res, `PUT ${redactUrl(url)}`);
      await res.body?.cancel().catch(() => {});
    });
  }

  private post<T>(path: string, body: unknown, schema: z.ZodType<T>, opts?: CallOptions): Promise<T> {
    const url = this.o.baseUrl + path;
    return this.withRetry(`POST ${path}`, opts, async (signal) => {
      const res = await this.fetchImpl(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.o.apiKey}`,
          "X-Worker-Name": this.o.workerName,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
        signal: withTimeout(signal, this.o.timeoutMs ?? 30_000),
      });
      if (!res.ok) throw await httpError(res, `POST ${path}`);
      const text = await res.text();
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new ApiError(`POST ${path}: response is not JSON: ${text.slice(0, 200)}`, res.status, false, text);
      }
      const parsed = schema.safeParse(json);
      if (!parsed.success) {
        throw new ApiError(
          `POST ${path}: response does not match the worker protocol: ${z.prettifyError(parsed.error).replace(/\n/g, "; ")}`,
          res.status,
          false,
          text,
        );
      }
      return parsed.data;
    });
  }

  private async withRetry<T>(what: string, opts: CallOptions | undefined, fn: (signal?: AbortSignal) => Promise<T>): Promise<T> {
    const attempts = opts?.attempts ?? this.retry.attempts;
    for (let attempt = 1; ; attempt++) {
      try {
        return await fn(opts?.signal);
      } catch (err) {
        if (opts?.signal?.aborted) throw err;
        const retryable = err instanceof ApiError ? err.retryable : true; // network error / timeout
        if (!retryable || attempt >= attempts) {
          if (err instanceof ApiError) throw err;
          throw new ApiError(`${what}: ${errorMessage(err)}`, undefined, true);
        }
        const delay = backoffDelay(attempt, this.retry);
        this.o.log.warn("request failed, retrying", {
          request: what,
          attempt: `${attempt}/${attempts}`,
          retryInMs: delay,
          error: isAbortError(err) ? "timeout" : errorMessage(err),
        });
        await sleep(delay, opts?.signal);
      }
    }
  }
}

function enc(s: string): string {
  return encodeURIComponent(s);
}

function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
  const t = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, t]) : t;
}

async function httpError(res: Response, what: string): Promise<ApiError> {
  const body = await res.text().catch(() => "");
  let detail = body.slice(0, 500);
  try {
    const j = JSON.parse(body) as { error?: unknown; message?: unknown };
    if (typeof j.error === "string") detail = j.error;
    else if (typeof j.message === "string") detail = j.message;
  } catch {
    /* not JSON */
  }
  // Only 5xx: a 4xx (auth, validation, job no longer ours) will not get better by repeating it.
  // 5xx and 429 (rate limited) are worth retrying; other 4xx are final.
  const retryable = res.status >= 500 || res.status === 429;
  const hint =
    res.status === 401 || res.status === 403 ? " (check STUDIO_API_KEY; it may have been revoked in Settings)" : "";
  return new ApiError(`${what}: HTTP ${res.status}${detail ? ` ${detail}` : ""}${hint}`, res.status, retryable, body);
}

/** Drop the query string (signatures) from URLs before logging them. */
export function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}${u.search ? "?…" : ""}`;
  } catch {
    return url.replace(/\?.*$/, "?…");
  }
}
