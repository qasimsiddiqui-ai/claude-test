// The only code that queries app tables. Two entry points:
//
//   workspaceRepo(db, workspaceId)  every read and write is filtered by the workspace.
//   systemRepo(db)                  cross-workspace operations the app needs for the
//                                   worker queue and sign-in; each takes explicit ids.
//
// A test (isolation.test.ts) fails if code outside this package imports the
// schema of app tables, so a missed workspace filter cannot creep in elsewhere.

import { and, asc, desc, eq, gt, inArray, isNull, lt, max, sql, count } from "drizzle-orm";
import type { Database } from "./client";
import { newId } from "./ids";
import {
  allowedEmails,
  assets,
  comments,
  events,
  jobs,
  libraryAssets,
  librarySounds,
  sources,
  stepNotes,
  videoSteps,
  videos,
  workerWorkspaces,
  workers,
  workspaceSettings,
} from "./schema/app";
import { apikey, invitation, member, organization, user } from "./schema/auth";

export type VideoRow = typeof videos.$inferSelect;
export type AssetRow = typeof assets.$inferSelect;
export type JobRow = typeof jobs.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type CommentRow = typeof comments.$inferSelect;
export type SourceRow = typeof sources.$inferSelect;
export type WorkerRow = typeof workers.$inferSelect;
export type StepRow = typeof videoSteps.$inferSelect;
export type StepNoteRow = typeof stepNotes.$inferSelect;
export type SettingsRow = typeof workspaceSettings.$inferSelect;
export type LibrarySoundRow = typeof librarySounds.$inferSelect;
export type LibraryAssetRow = typeof libraryAssets.$inferSelect;

export type ActorKind = "user" | "claude" | "worker" | "system";
export type Actor = { kind: ActorKind; userId?: string | null };

type VideoInsert = typeof videos.$inferInsert;
type AssetInsert = typeof assets.$inferInsert;
type LibrarySoundInsert = typeof librarySounds.$inferInsert;
type LibraryAssetInsert = typeof libraryAssets.$inferInsert;

const ACTIVE_JOB = ["queued", "running"] as const;

/** Most bound variables D1 takes in one statement. */
export const D1_MAX_VARIABLES = 100;
/** Columns a sources insert binds (every column: ids, the fact, url, title, publisher, date, author, time). */
const SOURCE_COLUMNS = 10;

/** Rows split so that no insert binds more than D1_MAX_VARIABLES variables. */
export function chunkRows<T>(rows: T[], columns: number): T[][] {
  const per = Math.max(1, Math.floor(D1_MAX_VARIABLES / columns));
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += per) out.push(rows.slice(i, i + per));
  return out;
}

/** Runs `query` on slices of `ids` small enough for D1's bound-variable limit (keeping `reserved` for the other conditions), and joins the rows. */
export async function inChunks<T>(ids: string[], query: (slice: string[]) => Promise<T[]>, reserved = 4): Promise<T[]> {
  const per = D1_MAX_VARIABLES - reserved;
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += per) out.push(...(await query(ids.slice(i, i + per))));
  return out;
}

export function workspaceRepo(db: Database, workspaceId: string) {
  const ws = workspaceId;

  const repo = {
    workspaceId: ws,

    // ------------------------------------------------------------------ videos
    videos: {
      async list(opts: { includeArchived?: boolean } = {}) {
        return db
          .select()
          .from(videos)
          .where(and(eq(videos.workspaceId, ws), opts.includeArchived ? undefined : isNull(videos.archivedAt)))
          .orderBy(asc(videos.step), asc(videos.position));
      },
      async get(id: string) {
        const [row] = await db
          .select()
          .from(videos)
          .where(and(eq(videos.workspaceId, ws), eq(videos.id, id)));
        return row ?? null;
      },
      async getByNumber(number: number) {
        const [row] = await db
          .select()
          .from(videos)
          .where(and(eq(videos.workspaceId, ws), eq(videos.number, number)));
        return row ?? null;
      },
      /** Accepts an id ("vid_…"), a number (14) or "#14". */
      async find(ref: string | number) {
        if (typeof ref === "number") return repo.videos.getByNumber(ref);
        const m = /^#?(\d+)$/.exec(ref.trim());
        if (m) return repo.videos.getByNumber(Number(m[1]));
        return repo.videos.get(ref.trim());
      },
      async create(input: Omit<VideoInsert, "id" | "workspaceId" | "number" | "position"> & { position?: number }) {
        const [agg] = await db
          .select({ maxNumber: max(videos.number) })
          .from(videos)
          .where(eq(videos.workspaceId, ws));
        const [pos] = await db
          .select({ minPos: sql<number | null>`min(${videos.position})` })
          .from(videos)
          .where(and(eq(videos.workspaceId, ws), eq(videos.step, input.step ?? "idea")));
        const id = newId("vid");
        const row: VideoInsert = {
          ...input,
          id,
          workspaceId: ws,
          number: (agg?.maxNumber ?? 0) + 1,
          // New cards go to the top of their column.
          position: input.position ?? (pos?.minPos ?? 1024) - 1,
        };
        // Number allocation is read-then-insert; on a clash with a concurrent create, take the next number.
        for (let attempt = 0; ; attempt++) {
          try {
            const [created] = await db.insert(videos).values(row).returning();
            return created!;
          } catch (e) {
            if (attempt >= 4 || !/UNIQUE|constraint/i.test(String((e as Error)?.message ?? e) + String((e as { cause?: unknown })?.cause ?? ""))) throw e;
            const [again] = await db.select({ maxNumber: max(videos.number) }).from(videos).where(eq(videos.workspaceId, ws));
            row.number = (again?.maxNumber ?? 0) + 1 + attempt;
          }
        }
      },
      async update(id: string, patch: Partial<Omit<VideoInsert, "id" | "workspaceId" | "number">>) {
        const [row] = await db
          .update(videos)
          .set({ ...patch, updatedAt: new Date() })
          .where(and(eq(videos.workspaceId, ws), eq(videos.id, id)))
          .returning();
        return row ?? null;
      },
      async counts() {
        return db
          .select({ step: videos.step, status: videos.stepStatus, n: count() })
          .from(videos)
          .where(and(eq(videos.workspaceId, ws), isNull(videos.archivedAt)))
          .groupBy(videos.step, videos.stepStatus);
      },
      async finishedSince(since: Date) {
        return db
          .select({ id: videos.id, finishedAt: videos.finishedAt })
          .from(videos)
          .where(and(eq(videos.workspaceId, ws), gt(videos.finishedAt, since)));
      },
      /** Videos made in a style (any version), newest first. */
      async listByStyle(styleId: string) {
        return db
          .select()
          .from(videos)
          .where(and(eq(videos.workspaceId, ws), eq(videos.styleId, styleId), isNull(videos.archivedAt)))
          .orderBy(desc(videos.createdAt));
      },
    },

    // ------------------------------------------------------------------- steps
    steps: {
      async list(videoId: string) {
        return db
          .select()
          .from(videoSteps)
          .where(and(eq(videoSteps.workspaceId, ws), eq(videoSteps.videoId, videoId)));
      },
      /** Finished step visits in this workspace since a date, for time-per-step numbers. */
      async finishedSince(since: Date) {
        return db
          .select({ step: videoSteps.step, startedAt: videoSteps.startedAt, finishedAt: videoSteps.finishedAt })
          .from(videoSteps)
          .where(and(eq(videoSteps.workspaceId, ws), gt(videoSteps.finishedAt, since)));
      },
      async upsert(videoId: string, step: string, patch: Partial<Omit<StepRow, "videoId" | "workspaceId" | "step">>) {
        await db
          .insert(videoSteps)
          .values({ videoId, workspaceId: ws, step, ...patch })
          .onConflictDoUpdate({ target: [videoSteps.videoId, videoSteps.step], set: patch });
      },
    },

    // -------------------------------------------------------------- step notes
    stepNotes: {
      /** Append a note; notes are never overwritten. */
      async add(input: Omit<typeof stepNotes.$inferInsert, "id" | "workspaceId" | "createdAt">) {
        const [row] = await db
          .insert(stepNotes)
          .values({ id: newId("snt"), workspaceId: ws, ...input })
          .returning();
        return row!;
      },
      /** A video's notes, oldest first; optionally of one step. */
      async list(videoId: string, step?: string) {
        return db
          .select({ note: stepNotes, authorName: user.name })
          .from(stepNotes)
          .leftJoin(user, eq(user.id, stepNotes.authorId))
          .where(and(eq(stepNotes.workspaceId, ws), eq(stepNotes.videoId, videoId), step ? eq(stepNotes.step, step) : undefined))
          .orderBy(asc(stepNotes.createdAt), sql`${stepNotes}.rowid`);
      },
    },

    // ----------------------------------------------------------------- sources
    sources: {
      async list(videoId: string) {
        return db
          .select()
          .from(sources)
          .where(and(eq(sources.workspaceId, ws), eq(sources.videoId, videoId)))
          .orderBy(asc(sources.createdAt));
      },
      async replace(
        videoId: string,
        items: { fact: string; url: string; title?: string | null; publisher?: string | null; publishedAt?: string | null }[],
        createdBy: string | null,
      ) {
        await db.delete(sources).where(and(eq(sources.workspaceId, ws), eq(sources.videoId, videoId)));
        if (items.length === 0) return [];
        const rows = items.map((s) => ({ ...s, id: newId("src"), workspaceId: ws, videoId, createdBy }));
        // D1 binds at most 100 variables per statement: insert a research brief's sources a few rows at a time.
        const out: SourceRow[] = [];
        for (const part of chunkRows(rows, SOURCE_COLUMNS)) out.push(...(await db.insert(sources).values(part).returning()));
        return out;
      },
    },

    // ------------------------------------------------------------------ assets
    assets: {
      /**
       * A new asset row. Its file lives at ws/<ws>/videos/<video>/<kind>/<id>, or
       * ws/<ws>/library/<kind>/<id> for a Library file (`library: true`). `sharesFileOf`
       * points the row at another asset's stored file instead (a video using a
       * Library entry), so nothing is copied.
       */
      async create(input: Omit<AssetInsert, "id" | "workspaceId" | "r2Key"> & { id?: string; library?: boolean; sharesFileOf?: { r2Key: string } }) {
        const { library, sharesFileOf, ...values } = input;
        const id = values.id ?? newId("ast");
        const folder = library ? "library" : values.videoId ? `videos/${values.videoId}` : "shared";
        const r2Key = sharesFileOf?.r2Key ?? `ws/${ws}/${folder}/${values.kind}/${id}${extensionFor(values.filename, values.contentType)}`;
        if (!r2Key.startsWith(`ws/${ws}/`)) throw new Error("An asset can only share a file of its own workspace.");
        const [row] = await db
          .insert(assets)
          .values({ ...values, id, workspaceId: ws, r2Key })
          .returning();
        return row!;
      },
      async get(id: string) {
        const [row] = await db
          .select()
          .from(assets)
          .where(and(eq(assets.workspaceId, ws), eq(assets.id, id), isNull(assets.deletedAt)));
        return row ?? null;
      },
      async getMany(ids: string[]) {
        return inChunks(ids, (slice) =>
          db
            .select()
            .from(assets)
            .where(and(eq(assets.workspaceId, ws), inArray(assets.id, slice), isNull(assets.deletedAt))),
        );
      },
      async list(videoId: string, kind?: string) {
        return db
          .select()
          .from(assets)
          .where(
            and(
              eq(assets.workspaceId, ws),
              eq(assets.videoId, videoId),
              kind ? eq(assets.kind, kind) : undefined,
              isNull(assets.deletedAt),
            ),
          )
          .orderBy(desc(assets.createdAt));
      },
      async update(id: string, patch: Partial<Omit<AssetInsert, "id" | "workspaceId" | "r2Key">>) {
        const [row] = await db
          .update(assets)
          .set(patch)
          .where(and(eq(assets.workspaceId, ws), eq(assets.id, id)))
          .returning();
        return row ?? null;
      },
      async softDelete(id: string) {
        await db
          .update(assets)
          .set({ deletedAt: new Date() })
          .where(and(eq(assets.workspaceId, ws), eq(assets.id, id)));
      },
    },

    // ----------------------------------------------------------------- library
    // Entries are soft-deleted; their files are never deleted here (videos may share them).
    library: {
      sounds: {
        async create(input: Omit<LibrarySoundInsert, "id" | "workspaceId">) {
          const [row] = await db
            .insert(librarySounds)
            .values({ ...input, id: newId("snd"), workspaceId: ws })
            .returning();
          return row!;
        },
        async get(id: string) {
          const [row] = await db
            .select({ sound: librarySounds, file: assets })
            .from(librarySounds)
            .innerJoin(assets, and(eq(assets.id, librarySounds.assetId), eq(assets.workspaceId, ws)))
            .where(and(eq(librarySounds.workspaceId, ws), eq(librarySounds.id, id), isNull(librarySounds.deletedAt)));
          return row ?? null;
        },
        /** Every entry with its file, newest first. Pending uploads included (file.status). */
        async list(opts: { kind?: string } = {}) {
          return db
            .select({ sound: librarySounds, file: assets })
            .from(librarySounds)
            .innerJoin(assets, and(eq(assets.id, librarySounds.assetId), eq(assets.workspaceId, ws)))
            .where(and(eq(librarySounds.workspaceId, ws), opts.kind ? eq(librarySounds.kind, opts.kind) : undefined, isNull(librarySounds.deletedAt), isNull(assets.deletedAt)))
            .orderBy(desc(librarySounds.createdAt));
        },
        async byAsset(assetId: string) {
          const [row] = await db
            .select()
            .from(librarySounds)
            .where(and(eq(librarySounds.workspaceId, ws), eq(librarySounds.assetId, assetId), isNull(librarySounds.deletedAt)));
          return row ?? null;
        },
        async update(id: string, patch: Partial<Pick<LibrarySoundInsert, "name" | "kind" | "tags" | "tempoBpm" | "license" | "source">>) {
          const [row] = await db
            .update(librarySounds)
            .set({ ...patch, updatedAt: new Date() })
            .where(and(eq(librarySounds.workspaceId, ws), eq(librarySounds.id, id), isNull(librarySounds.deletedAt)))
            .returning();
          return row ?? null;
        },
        async remove(id: string) {
          const [row] = await db
            .update(librarySounds)
            .set({ deletedAt: new Date() })
            .where(and(eq(librarySounds.workspaceId, ws), eq(librarySounds.id, id), isNull(librarySounds.deletedAt)))
            .returning();
          return row ?? null;
        },
      },
      assets: {
        async create(input: Omit<LibraryAssetInsert, "id" | "workspaceId">) {
          const [row] = await db
            .insert(libraryAssets)
            .values({ ...input, id: newId("lib"), workspaceId: ws })
            .returning();
          return row!;
        },
        async get(id: string) {
          const [row] = await db
            .select({ entry: libraryAssets, file: assets })
            .from(libraryAssets)
            .innerJoin(assets, and(eq(assets.id, libraryAssets.assetId), eq(assets.workspaceId, ws)))
            .where(and(eq(libraryAssets.workspaceId, ws), eq(libraryAssets.id, id), isNull(libraryAssets.deletedAt)));
          return row ?? null;
        },
        async list(opts: { styleId?: string; kind?: string } = {}) {
          return db
            .select({ entry: libraryAssets, file: assets })
            .from(libraryAssets)
            .innerJoin(assets, and(eq(assets.id, libraryAssets.assetId), eq(assets.workspaceId, ws)))
            .where(
              and(
                eq(libraryAssets.workspaceId, ws),
                opts.styleId ? eq(libraryAssets.styleId, opts.styleId) : undefined,
                opts.kind ? eq(libraryAssets.kind, opts.kind) : undefined,
                isNull(libraryAssets.deletedAt),
              ),
            )
            .orderBy(desc(libraryAssets.createdAt));
        },
        /** The live entry promoted from a video's asset, if any. */
        async fromAsset(assetId: string) {
          const [row] = await db
            .select()
            .from(libraryAssets)
            .where(and(eq(libraryAssets.workspaceId, ws), eq(libraryAssets.fromAssetId, assetId), isNull(libraryAssets.deletedAt)));
          return row ?? null;
        },
        async fromAssets(assetIds: string[]) {
          return inChunks(assetIds, (slice) =>
            db
              .select()
              .from(libraryAssets)
              .where(and(eq(libraryAssets.workspaceId, ws), inArray(libraryAssets.fromAssetId, slice), isNull(libraryAssets.deletedAt))),
          );
        },
        async update(id: string, patch: Partial<Pick<LibraryAssetInsert, "name" | "tags">>) {
          const [row] = await db
            .update(libraryAssets)
            .set(patch)
            .where(and(eq(libraryAssets.workspaceId, ws), eq(libraryAssets.id, id), isNull(libraryAssets.deletedAt)))
            .returning();
          return row ?? null;
        },
        async remove(id: string) {
          const [row] = await db
            .update(libraryAssets)
            .set({ deletedAt: new Date() })
            .where(and(eq(libraryAssets.workspaceId, ws), eq(libraryAssets.id, id), isNull(libraryAssets.deletedAt)))
            .returning();
          return row ?? null;
        },
      },
    },

    // -------------------------------------------------------------------- jobs
    jobs: {
      async create(input: { videoId: string; type: string; params?: unknown; createdBy?: string | null }) {
        const [row] = await db
          .insert(jobs)
          .values({ id: newId("job"), workspaceId: ws, ...input })
          .returning();
        return row!;
      },
      async get(id: string) {
        const [row] = await db
          .select()
          .from(jobs)
          .where(and(eq(jobs.workspaceId, ws), eq(jobs.id, id)));
        return row ?? null;
      },
      async listForVideo(videoId: string, limit = 20) {
        return db
          .select()
          .from(jobs)
          .where(and(eq(jobs.workspaceId, ws), eq(jobs.videoId, videoId)))
          .orderBy(desc(jobs.createdAt))
          .limit(limit);
      },
      async active() {
        return db
          .select()
          .from(jobs)
          .where(and(eq(jobs.workspaceId, ws), inArray(jobs.status, [...ACTIVE_JOB])))
          .orderBy(asc(jobs.createdAt));
      },
      async activeForVideo(videoId: string, type?: string) {
        return db
          .select()
          .from(jobs)
          .where(
            and(
              eq(jobs.workspaceId, ws),
              eq(jobs.videoId, videoId),
              inArray(jobs.status, [...ACTIVE_JOB]),
              type ? eq(jobs.type, type) : undefined,
            ),
          );
      },
      async recentFailed(limit = 10) {
        return db
          .select()
          .from(jobs)
          .where(and(eq(jobs.workspaceId, ws), eq(jobs.status, "failed")))
          .orderBy(desc(jobs.finishedAt))
          .limit(limit);
      },
      /** Queued jobs are cancelled at once; running ones are flagged and the worker stops them. */
      async cancel(id: string) {
        await db
          .update(jobs)
          .set({ status: "cancelled", finishedAt: new Date() })
          .where(and(eq(jobs.workspaceId, ws), eq(jobs.id, id), eq(jobs.status, "queued")));
        await db
          .update(jobs)
          .set({ cancelRequested: true })
          .where(and(eq(jobs.workspaceId, ws), eq(jobs.id, id), eq(jobs.status, "running")));
        return repo.jobs.get(id);
      },
    },

    // ------------------------------------------------------------------ events
    events: {
      async add(actor: Actor, type: string, data?: unknown, videoId?: string | null) {
        await db.insert(events).values({
          id: newId("evt"),
          workspaceId: ws,
          videoId: videoId ?? null,
          actorKind: actor.kind,
          actorUserId: actor.userId ?? null,
          type,
          data: data ?? null,
        });
      },
      async list(opts: { videoId?: string; limit?: number } = {}) {
        return db
          .select({
            event: events,
            actorName: user.name,
            actorImage: user.image,
          })
          .from(events)
          .leftJoin(user, eq(user.id, events.actorUserId))
          .where(and(eq(events.workspaceId, ws), opts.videoId ? eq(events.videoId, opts.videoId) : undefined))
          .orderBy(desc(events.createdAt))
          .limit(opts.limit ?? 50);
      },
    },

    // ---------------------------------------------------------------- comments
    comments: {
      async add(input: { videoId: string; authorId: string; body: string; viaClaude?: boolean; step?: string | null }) {
        const [row] = await db
          .insert(comments)
          .values({ id: newId("cmt"), workspaceId: ws, ...input })
          .returning();
        return row!;
      },
      async list(videoId: string) {
        return db
          .select({ comment: comments, authorName: user.name, authorImage: user.image })
          .from(comments)
          .leftJoin(user, eq(user.id, comments.authorId))
          .where(and(eq(comments.workspaceId, ws), eq(comments.videoId, videoId)))
          .orderBy(asc(comments.createdAt));
      },
    },

    // ---------------------------------------------------------------- settings
    settings: {
      async get() {
        const [row] = await db.select().from(workspaceSettings).where(eq(workspaceSettings.workspaceId, ws));
        return row ?? null;
      },
      async upsert(patch: Partial<Omit<SettingsRow, "workspaceId" | "updatedAt">>) {
        await db
          .insert(workspaceSettings)
          .values({ workspaceId: ws, ...patch })
          .onConflictDoUpdate({ target: workspaceSettings.workspaceId, set: { ...patch, updatedAt: new Date() } });
      },
    },

    // ----------------------------------------------------------------- members
    members: {
      async list() {
        return db
          .select({ memberId: member.id, userId: user.id, name: user.name, email: user.email, image: user.image, role: member.role })
          .from(member)
          .innerJoin(user, eq(user.id, member.userId))
          .where(eq(member.organizationId, ws))
          .orderBy(asc(member.createdAt));
      },
      async roleOf(userId: string): Promise<string | null> {
        const [row] = await db
          .select({ role: member.role })
          .from(member)
          .where(and(eq(member.organizationId, ws), eq(member.userId, userId)));
        return row?.role ?? null;
      },
    },

    // ----------------------------------------------------------------- workers
    workers: {
      /** Workers serving this workspace, with their last heartbeat. */
      async list() {
        return db
          .select({ worker: workers })
          .from(workers)
          .innerJoin(workerWorkspaces, eq(workerWorkspaces.workerId, workers.id))
          .where(eq(workerWorkspaces.workspaceId, ws))
          .orderBy(desc(workers.lastSeenAt))
          .then((rows) => rows.map((r) => r.worker));
      },
      async attach(workerId: string) {
        await db.insert(workerWorkspaces).values({ workerId, workspaceId: ws }).onConflictDoNothing();
      },
      async detach(workerId: string) {
        await db
          .delete(workerWorkspaces)
          .where(and(eq(workerWorkspaces.workerId, workerId), eq(workerWorkspaces.workspaceId, ws)));
      },
    },
  };
  return repo;
}

export type WorkspaceRepo = ReturnType<typeof workspaceRepo>;

/** Cross-workspace operations. Callers must have authorised the ids they pass. */
export function systemRepo(db: Database) {
  return {
    async workspace(id: string) {
      const [row] = await db.select().from(organization).where(eq(organization.id, id));
      return row ?? null;
    },
    async workspacesForUser(userId: string) {
      return db
        .select({ id: organization.id, name: organization.name, slug: organization.slug, logo: organization.logo, role: member.role })
        .from(member)
        .innerJoin(organization, eq(organization.id, member.organizationId))
        .where(eq(member.userId, userId))
        .orderBy(asc(member.createdAt));
    },
    async isEmailAllowed(email: string) {
      return isEmailAllowedToSignIn(db, email);
    },
    async addAllowedEmail(email: string, addedBy: string) {
      await db.insert(allowedEmails).values({ email: email.toLowerCase(), addedBy }).onConflictDoNothing();
    },

    // ---------------------------------------------------------------- workers
    workers: {
      async byApiKey(apiKeyId: string) {
        const [row] = await db.select().from(workers).where(eq(workers.apiKeyId, apiKeyId));
        return row ?? null;
      },
      async get(id: string) {
        const [row] = await db.select().from(workers).where(eq(workers.id, id));
        return row ?? null;
      },
      async create(input: { apiKeyId: string; ownerUserId: string; name: string; workspaceIds: string[] }) {
        const id = newId("wkr");
        await db.insert(workers).values({ id, apiKeyId: input.apiKeyId, ownerUserId: input.ownerUserId, name: input.name });
        if (input.workspaceIds.length) {
          await db
            .insert(workerWorkspaces)
            .values(input.workspaceIds.map((workspaceId) => ({ workerId: id, workspaceId })))
            .onConflictDoNothing();
        }
        return id;
      },
      /** Delete the worker everywhere and revoke its API key. */
      async remove(id: string) {
        const [w] = await db.select().from(workers).where(eq(workers.id, id));
        await db.delete(workerWorkspaces).where(eq(workerWorkspaces.workerId, id));
        await db.delete(workers).where(eq(workers.id, id));
        if (w) await db.delete(apikey).where(eq(apikey.id, w.apiKeyId));
      },
      async workspaceIds(workerId: string) {
        const rows = await db
          .select({ id: workerWorkspaces.workspaceId })
          .from(workerWorkspaces)
          .where(eq(workerWorkspaces.workerId, workerId));
        return rows.map((r) => r.id);
      },
      async touch(workerId: string, patch: { name?: string; capabilities?: unknown }) {
        await db
          .update(workers)
          .set({ ...patch, lastSeenAt: new Date() })
          .where(eq(workers.id, workerId));
      },
    },

    // ------------------------------------------------------------------ queue
    jobs: {
      /**
       * Atomically hand the oldest queued job of the given types, in the given
       * workspaces, to a worker. One UPDATE … WHERE id = (SELECT …) RETURNING,
       * so two workers can never claim the same job.
       */
      async claim(workerId: string, workspaceIds: string[], types: string[]) {
        if (workspaceIds.length === 0 || types.length === 0) return null;
        const now = new Date();
        const next = db
          .select({ id: jobs.id })
          .from(jobs)
          .where(and(eq(jobs.status, "queued"), inArray(jobs.workspaceId, workspaceIds), inArray(jobs.type, types)))
          .orderBy(asc(jobs.createdAt))
          .limit(1);
        const [row] = await db
          .update(jobs)
          .set({
            status: "running",
            workerId,
            claimedAt: now,
            heartbeatAt: now,
            progress: 0,
            message: null,
            attempts: sql`${jobs.attempts} + 1`,
          })
          .where(and(eq(jobs.status, "queued"), eq(jobs.id, sql`(${next})`)))
          .returning();
        return row ?? null;
      },
      /** Oldest queued jobs a worker may take, with the video's style, for capability matching. */
      async candidates(workspaceIds: string[], types: string[], limit = 50, offset = 0) {
        if (workspaceIds.length === 0 || types.length === 0) return [];
        return db
          .select({ id: jobs.id, type: jobs.type, params: jobs.params, workspaceId: jobs.workspaceId, videoId: jobs.videoId, styleId: videos.styleId, styleVersion: videos.styleVersion })
          .from(jobs)
          .innerJoin(videos, eq(videos.id, jobs.videoId))
          .where(and(eq(jobs.status, "queued"), inArray(jobs.workspaceId, workspaceIds), inArray(jobs.type, types)))
          .orderBy(asc(jobs.createdAt), sql`${jobs}.rowid`)
          .limit(limit)
          .offset(offset);
      },
      /** Claim one specific queued job; null when another worker got it first. */
      async claimById(jobId: string, workerId: string) {
        const now = new Date();
        const [row] = await db
          .update(jobs)
          .set({ status: "running", workerId, claimedAt: now, heartbeatAt: now, progress: 0, message: null, attempts: sql`${jobs.attempts} + 1` })
          .where(and(eq(jobs.id, jobId), eq(jobs.status, "queued")))
          .returning();
        return row ?? null;
      },
      async getForWorker(jobId: string, workerId: string) {
        const [row] = await db
          .select()
          .from(jobs)
          .where(and(eq(jobs.id, jobId), eq(jobs.workerId, workerId)));
        return row ?? null;
      },
      async progress(jobId: string, workerId: string, progress: number, message?: string | null) {
        const [row] = await db
          .update(jobs)
          .set({ progress, message: message ?? null, heartbeatAt: new Date() })
          .where(and(eq(jobs.id, jobId), eq(jobs.workerId, workerId), eq(jobs.status, "running")))
          .returning({ cancelRequested: jobs.cancelRequested });
        return row ?? null;
      },
      async touchRunning(workerId: string, jobIds: string[]) {
        if (jobIds.length === 0) return;
        await db
          .update(jobs)
          .set({ heartbeatAt: new Date() })
          .where(and(eq(jobs.workerId, workerId), inArray(jobs.id, jobIds), eq(jobs.status, "running")));
      },
      /** Running jobs of this worker that should stop: cancelled, reassigned or finished. */
      async toCancel(workerId: string, runningJobIds: string[]) {
        if (runningJobIds.length === 0) return [];
        const rows = await db
          .select({ id: jobs.id, status: jobs.status, workerId: jobs.workerId, cancelRequested: jobs.cancelRequested })
          .from(jobs)
          .where(inArray(jobs.id, runningJobIds));
        const known = new Map(rows.map((r) => [r.id, r]));
        return runningJobIds.filter((id) => {
          const r = known.get(id);
          return !r || r.status !== "running" || r.workerId !== workerId || r.cancelRequested;
        });
      },
      async finish(jobId: string, workerId: string, patch: { status: "done" | "failed" | "queued" | "cancelled"; result?: unknown; error?: string | null }) {
        const [row] = await db
          .update(jobs)
          .set({
            status: patch.status,
            result: patch.result ?? null,
            error: patch.error ?? null,
            progress: patch.status === "done" ? 1 : sql`${jobs.progress}`,
            finishedAt: patch.status === "queued" ? null : new Date(),
            workerId: patch.status === "queued" ? null : workerId,
          })
          .where(and(eq(jobs.id, jobId), eq(jobs.workerId, workerId), eq(jobs.status, "running")))
          .returning();
        return row ?? null;
      },
      /** Requeue running jobs whose lease expired; fail those out of attempts. Returns affected rows. */
      async reapStale(leaseMs: number) {
        const cutoff = new Date(Date.now() - leaseMs);
        const stale = await db
          .select()
          .from(jobs)
          .where(and(eq(jobs.status, "running"), lt(jobs.heartbeatAt, cutoff)));
        for (const job of stale) {
          const outOfAttempts = job.attempts >= job.maxAttempts;
          await db
            .update(jobs)
            .set(
              job.cancelRequested
                ? { status: "cancelled", finishedAt: new Date() }
                : outOfAttempts
                  ? { status: "failed", error: "Worker stopped responding (lease expired).", finishedAt: new Date() }
                  : { status: "queued", workerId: null, claimedAt: null, message: "Requeued: worker stopped responding." },
            )
            .where(and(eq(jobs.id, job.id), eq(jobs.status, "running")));
        }
        return stale;
      },
    },
  };
}

export type SystemRepo = ReturnType<typeof systemRepo>;

// ---------------------------------------------------------------------------
// Sign-in helpers used by Better Auth hooks.

/** Allowlisted, or invited to a workspace with an invitation still pending. */
export async function isEmailAllowedToSignIn(db: Database, email: string): Promise<boolean> {
  const e = email.toLowerCase();
  const [allowed] = await db.select({ email: allowedEmails.email }).from(allowedEmails).where(eq(allowedEmails.email, e));
  if (allowed) return true;
  const [inv] = await db
    .select({ id: invitation.id })
    .from(invitation)
    .where(
      and(
        sql`lower(${invitation.email}) = ${e}`,
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return Boolean(inv);
}

export async function firstWorkspaceIdForUser(db: Database, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: member.organizationId })
    .from(member)
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt))
    .limit(1);
  return row?.id ?? null;
}

function extensionFor(filename: string | null | undefined, contentType: string): string {
  const fromName = filename && /\.[a-z0-9]{1,5}$/i.exec(filename)?.[0];
  if (fromName) return fromName.toLowerCase();
  const map: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/svg+xml": ".svg",
    "audio/mp4": ".m4a",
    "audio/wav": ".wav",
    "audio/mpeg": ".mp3",
    "audio/ogg": ".ogg",
    "video/mp4": ".mp4",
    "application/json": ".json",
    "text/csv": ".csv",
    "model/gltf-binary": ".glb",
    "model/gltf+json": ".gltf",
  };
  return map[contentType] ?? "";
}

