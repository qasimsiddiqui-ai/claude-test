/** Resolves after `ms`, or rejects with the signal's reason when aborted. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortReason(signal));
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(abortReason(signal!));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function abortReason(signal: AbortSignal): Error {
  const r: unknown = signal.reason;
  return r instanceof Error ? r : new AbortError(typeof r === "string" ? r : "aborted");
}

export class AbortError extends Error {
  override name = "AbortError";
}

export function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError" || err instanceof AbortError);
}

export type BackoffOptions = {
  /** Total attempts including the first. */
  attempts: number;
  baseMs: number;
  maxMs: number;
};

/** Exponential backoff with +-25% jitter. attempt is 1-based (delay before attempt+1). */
export function backoffDelay(attempt: number, o: Pick<BackoffOptions, "baseMs" | "maxMs">): number {
  const raw = Math.min(o.maxMs, o.baseMs * 2 ** (attempt - 1));
  return Math.round(raw * (0.75 + Math.random() * 0.5));
}
