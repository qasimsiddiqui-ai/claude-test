// In-process stand-in for the app's worker API (node:http). Validates request
// bodies with the contract schemas, hands out queued jobs, accepts uploads,
// serves "signed" downloads, and can inject failures and cancellations.

import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { z } from "zod";
import {
  ClaimRequestSchema,
  CompleteRequestSchema,
  CreateAssetRequestSchema,
  FailRequestSchema,
  HeartbeatRequestSchema,
  ProgressRequestSchema,
  type CreateAssetRequest,
  type FailRequest,
  type JobResult,
} from "@studio/contracts";

export type RecordedCall = { method: string; path: string; body: unknown; at: number; status: number };

export type FakeJob = {
  id: string;
  workspaceId: string;
  attempt: number;
  /** Raw payload as the app would send it (not parsed, so invalid ones can be tested). */
  payload: unknown;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  progress: { progress: number; message?: string; at: number }[];
  result?: JobResult;
  failure?: FailRequest;
};

export type FakeAsset = CreateAssetRequest & { assetId: string; jobId: string; bytes?: Buffer; putContentType?: string };

type Injected = { match: RegExp; count: number; status: number };

export class FakeStudio {
  readonly apiKey = "test-key";
  url = "";
  readonly calls: RecordedCall[] = [];
  readonly jobs: FakeJob[] = [];
  readonly assets = new Map<string, FakeAsset>();
  readonly heartbeats: z.infer<typeof HeartbeatRequestSchema>[] = [];
  /** path -> bytes served at GET /files/<path> */
  readonly files = new Map<string, { bytes: Buffer; type: string }>();
  readonly downloads = new Map<string, number>();
  private injected: Injected[] = [];
  private server: http.Server | undefined;

  async start(port = 0): Promise<this> {
    this.server = http.createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((r) => this.server!.listen(port, "127.0.0.1", r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  async close(): Promise<void> {
    this.server?.closeAllConnections();
    await new Promise<void>((r) => this.server?.close(() => r()));
  }

  enqueue(payload: unknown, opts: { id?: string; attempt?: number } = {}): FakeJob {
    const job: FakeJob = {
      id: opts.id ?? `job_${randomUUID().slice(0, 8)}`,
      workspaceId: "ws_1",
      attempt: opts.attempt ?? 1,
      payload,
      status: "queued",
      progress: [],
    };
    this.jobs.push(job);
    return job;
  }

  addFile(p: string, bytes: Buffer, type: string): string {
    this.files.set(p, { bytes, type });
    return `${this.url}/files/${p}?sig=${randomUUID()}`;
  }

  /** The next `count` requests whose "METHOD /path" matches get HTTP `status`. */
  failNext(match: RegExp, count: number, status = 500) {
    this.injected.push({ match, count, status });
  }

  cancel(jobId: string) {
    const j = this.jobs.find((x) => x.id === jobId);
    if (j && (j.status === "running" || j.status === "queued")) j.status = "cancelled";
  }

  callsTo(re: RegExp): RecordedCall[] {
    return this.calls.filter((c) => re.test(`${c.method} ${c.path}`));
  }

  async waitFor<T>(fn: () => T | undefined | false, timeoutMs = 10_000, what = "condition"): Promise<T> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url ?? "/", this.url);
    const method = req.method ?? "GET";
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks);
    let body: unknown = undefined;
    const isJson = (req.headers["content-type"] ?? "").startsWith("application/json");
    if (isJson && raw.length) {
      try {
        body = JSON.parse(raw.toString("utf8"));
      } catch {
        body = raw.toString("utf8");
      }
    }
    const call: RecordedCall = { method, path: url.pathname, body, at: Date.now(), status: 0 };
    this.calls.push(call);
    const send = (status: number, json?: unknown) => {
      call.status = status;
      res.writeHead(status, json === undefined ? {} : { "Content-Type": "application/json" });
      res.end(json === undefined ? undefined : JSON.stringify(json));
    };

    const key = `${method} ${url.pathname}`;
    const inj = this.injected.find((i) => i.count > 0 && i.match.test(key));
    if (inj) {
      inj.count--;
      return send(inj.status, { error: "injected failure" });
    }

    // Downloads and uploads use the signed URL, not the API key.
    if (method === "GET" && url.pathname.startsWith("/files/")) {
      const p = url.pathname.slice("/files/".length);
      const f = this.files.get(p);
      if (!f || !url.searchParams.get("sig")) return send(404, { error: "not found" });
      this.downloads.set(p, (this.downloads.get(p) ?? 0) + 1);
      call.status = 200;
      res.writeHead(200, { "Content-Type": f.type, "Content-Length": f.bytes.length });
      return res.end(f.bytes);
    }
    if (method === "PUT" && url.pathname.startsWith("/upload/")) {
      const a = this.assets.get(url.pathname.slice("/upload/".length));
      if (!a || url.searchParams.get("sig") !== "upload") return send(404, { error: "no such upload" });
      if (req.headers["content-type"] !== a.contentType) return send(400, { error: "content type mismatch" });
      if (raw.length !== a.sizeBytes) return send(400, { error: `size ${raw.length} != ${a.sizeBytes}` });
      a.bytes = raw;
      a.putContentType = req.headers["content-type"];
      return send(200);
    }

    if (req.headers.authorization !== `Bearer ${this.apiKey}`) return send(401, { error: "bad api key" });
    if (!req.headers["x-worker-name"]) return send(400, { error: "X-Worker-Name missing" });

    const parse = <S extends z.ZodType>(schema: S): z.infer<S> | undefined => {
      const r = schema.safeParse(body);
      if (!r.success) {
        send(400, { error: r.error.message });
        return undefined;
      }
      return r.data;
    };

    if (method === "POST" && url.pathname === "/api/worker/heartbeat") {
      const b = parse(HeartbeatRequestSchema);
      if (!b) return;
      this.heartbeats.push(b);
      const cancelJobIds = b.runningJobIds.filter((id) => this.jobs.find((j) => j.id === id)?.status === "cancelled");
      return send(200, { workerId: "wk_1", serverTime: new Date().toISOString(), cancelJobIds });
    }
    if (method === "POST" && url.pathname === "/api/worker/jobs/claim") {
      const b = parse(ClaimRequestSchema);
      if (!b) return;
      const job = this.jobs.find(
        (j) => j.status === "queued" && b.types.includes((j.payload as { type?: never })?.type as never),
      );
      if (!job) return send(200, { job: null });
      job.status = "running";
      return send(200, { job: { id: job.id, workspaceId: job.workspaceId, attempt: job.attempt, payload: job.payload } });
    }
    const m = /^\/api\/worker\/jobs\/([^/]+)\/(progress|assets|complete|fail)$/.exec(url.pathname);
    if (method === "POST" && m) {
      const job = this.jobs.find((j) => j.id === decodeURIComponent(m[1]!));
      if (!job) return send(404, { error: "no such job" });
      const action = m[2];
      if (action === "progress") {
        const b = parse(ProgressRequestSchema);
        if (!b) return;
        if (job.status === "cancelled") return send(200, { ok: true, cancelled: true });
        if (job.status !== "running") return send(409, { error: `job is ${job.status}` });
        job.progress.push({ ...b, at: Date.now() });
        return send(200, { ok: true, cancelled: false });
      }
      if (job.status !== "running") return send(409, { error: `job is ${job.status}` });
      if (action === "assets") {
        const b = parse(CreateAssetRequestSchema);
        if (!b) return;
        const assetId = `as_${randomUUID().slice(0, 8)}`;
        this.assets.set(assetId, { ...b, assetId, jobId: job.id });
        return send(200, { assetId, uploadUrl: `${this.url}/upload/${assetId}?sig=upload` });
      }
      if (action === "complete") {
        const b = parse(CompleteRequestSchema);
        if (!b) return;
        job.status = "done";
        job.result = b.result;
        return send(200, { ok: true });
      }
      const b = parse(FailRequestSchema);
      if (!b) return;
      job.status = "failed";
      job.failure = b;
      return send(200, { ok: true });
    }
    send(404, { error: `no route ${key}` });
  }
}
