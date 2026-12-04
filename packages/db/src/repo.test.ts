import { beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, seedWorkspace } from "./test-utils";
import { chunkRows, D1_MAX_VARIABLES, systemRepo, workspaceRepo, isEmailAllowedToSignIn, firstWorkspaceIdForUser } from "./repo";
import type { Database } from "./client";

let db: Database;
let sqlite: ReturnType<typeof createTestDatabase>["sqlite"];

beforeEach(() => {
  ({ db, sqlite } = createTestDatabase());
  seedWorkspace(sqlite, "wsA", "alice");
  seedWorkspace(sqlite, "wsB", "bob");
});

const baseVideo = { title: "T", styleId: "paper", styleVersion: 1, createdBy: "alice" };

describe("workspaceRepo isolation", () => {
  it("never returns another workspace's rows", async () => {
    const a = workspaceRepo(db, "wsA");
    const b = workspaceRepo(db, "wsB");
    const v = await a.videos.create(baseVideo);
    expect(await b.videos.get(v.id)).toBeNull();
    expect(await b.videos.list()).toHaveLength(0);
    expect(await b.videos.update(v.id, { title: "hacked" })).toBeNull();
    expect((await a.videos.get(v.id))?.title).toBe("T");
    const asset = await a.assets.create({ videoId: v.id, kind: "image", contentType: "image/png", filename: "x.png" });
    expect(await b.assets.get(asset.id)).toBeNull();
    expect(asset.r2Key).toBe(`ws/wsA/videos/${v.id}/image/${asset.id}.png`);
  });

  it("numbers videos per workspace and puts new cards on top", async () => {
    const a = workspaceRepo(db, "wsA");
    const v1 = await a.videos.create(baseVideo);
    const v2 = await a.videos.create(baseVideo);
    const w1 = await workspaceRepo(db, "wsB").videos.create({ ...baseVideo, createdBy: "bob" });
    expect([v1.number, v2.number, w1.number]).toEqual([1, 2, 1]);
    expect(v2.position).toBeLessThan(v1.position);
    expect((await a.videos.find("#2"))?.id).toBe(v2.id);
    expect((await a.videos.find(1))?.id).toBe(v1.id);
  });
});

describe("D1 statement limits", () => {
  it("stores a long source list in statements of at most 100 bound variables", async () => {
    expect(chunkRows([1, 2, 3, 4, 5], 40).map((c) => c.length)).toEqual([2, 2, 1]);
    const a = workspaceRepo(db, "wsA");
    const v = await a.videos.create(baseVideo);
    // Count the variables of every statement SQLite prepares (D1 refuses more than 100; SQLite here would not).
    const counts: number[] = [];
    const prepare = sqlite.prepare.bind(sqlite);
    sqlite.prepare = ((sql: string) => {
      counts.push((sql.match(/\?/g) ?? []).length);
      return prepare(sql);
    }) as typeof sqlite.prepare;
    const items = Array.from({ length: 27 }, (_, i) => ({ fact: `fact ${i}`, url: `https://example.com/${i}`, title: `t${i}`, publisher: "p", publishedAt: "2026-12-04" }));
    const stored = await a.sources.replace(v.id, items, "alice");
    sqlite.prepare = prepare;
    expect(stored).toHaveLength(27);
    expect((await a.sources.list(v.id)).map((x) => x.fact).sort()).toEqual(items.map((x) => x.fact).sort());
    expect(Math.max(...counts)).toBeLessThanOrEqual(D1_MAX_VARIABLES);
  });

  it("looks up many assets (a video page, a job's outputs) in statements of at most 100 bound variables", async () => {
    const a = workspaceRepo(db, "wsA");
    const v = await a.videos.create(baseVideo);
    const ids: string[] = [];
    for (let i = 0; i < 230; i++) ids.push((await a.assets.create({ videoId: v.id, kind: "image", contentType: "image/png", filename: `${i}.png`, status: "ready" })).id);
    const counts: number[] = [];
    const prepare = sqlite.prepare.bind(sqlite);
    sqlite.prepare = ((sql: string) => {
      counts.push((sql.match(/\?/g) ?? []).length);
      return prepare(sql);
    }) as typeof sqlite.prepare;
    const found = await a.assets.getMany(ids);
    const promoted = await a.library.assets.fromAssets(ids);
    sqlite.prepare = prepare;
    expect(found).toHaveLength(230);
    expect(promoted).toEqual([]);
    expect(Math.max(...counts)).toBeLessThanOrEqual(D1_MAX_VARIABLES);
    expect(await a.assets.getMany([])).toEqual([]);
  });
});

describe("job queue", () => {
  it("claims oldest job once, only from served workspaces and types", async () => {
    const a = workspaceRepo(db, "wsA");
    const b = workspaceRepo(db, "wsB");
    const v = await a.videos.create(baseVideo);
    const vb = await b.videos.create({ ...baseVideo, createdBy: "bob" });
    const j1 = await a.jobs.create({ videoId: v.id, type: "render" });
    await b.jobs.create({ videoId: vb.id, type: "render" });
    const sys = systemRepo(db);
    expect(await sys.jobs.claim("w1", ["wsA"], ["tts"])).toBeNull();
    const claimed = await sys.jobs.claim("w1", ["wsA"], ["render", "tts"]);
    expect(claimed?.id).toBe(j1.id);
    expect(claimed?.status).toBe("running");
    expect(claimed?.attempts).toBe(1);
    expect(await sys.jobs.claim("w2", ["wsA"], ["render"])).toBeNull();
  });

  it("cancels, reports cancellation, finishes and reaps stale jobs", async () => {
    const a = workspaceRepo(db, "wsA");
    const v = await a.videos.create(baseVideo);
    const sys = systemRepo(db);
    const j = await a.jobs.create({ videoId: v.id, type: "stills" });
    await sys.jobs.claim("w1", ["wsA"], ["stills"]);
    expect((await sys.jobs.progress(j.id, "w1", 0.5))?.cancelRequested).toBe(false);
    expect(await sys.jobs.progress(j.id, "other", 0.5)).toBeNull();
    await a.jobs.cancel(j.id);
    expect((await sys.jobs.progress(j.id, "w1", 0.6))?.cancelRequested).toBe(true);
    expect(await sys.jobs.toCancel("w1", [j.id, "job_unknown"])).toEqual([j.id, "job_unknown"]);
    const done = await sys.jobs.finish(j.id, "w1", { status: "done", result: { ok: 1 } });
    expect(done?.status).toBe("done");

    const j2 = await a.jobs.create({ videoId: v.id, type: "render" });
    await sys.jobs.claim("w1", ["wsA"], ["render"]);
    sqlite.prepare("update jobs set heartbeat_at = ? where id = ?").run(Date.now() - 10 * 60_000, j2.id);
    const reaped = await sys.jobs.reapStale(120_000);
    expect(reaped.map((r) => r.id)).toEqual([j2.id]);
    expect((await a.jobs.get(j2.id))?.status).toBe("queued");
  });
});

describe("sign-in helpers", () => {
  it("allows allowlisted and invited emails only", async () => {
    expect(await isEmailAllowedToSignIn(db, "x@example.com")).toBe(false);
    await systemRepo(db).addAllowedEmail("X@example.com", "alice");
    expect(await isEmailAllowedToSignIn(db, "x@example.com")).toBe(true);
    sqlite
      .prepare("insert into invitation (id, organization_id, email, role, status, expires_at, inviter_id) values ('i1','wsA','Inv@Example.com','member','pending',?, 'alice')")
      .run(Date.now() + 60_000);
    expect(await isEmailAllowedToSignIn(db, "inv@example.com")).toBe(true);
    expect(await firstWorkspaceIdForUser(db, "alice")).toBe("wsA");
    expect(await firstWorkspaceIdForUser(db, "nobody")).toBeNull();
  });
});
