// In-memory SQLite with the real migrations, for tests. Not exported from the package root.
import BetterSqlite3 from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./schema";
import type { Database } from "./client";

export function createTestDatabase(): { db: Database; sqlite: BetterSqlite3.Database } {
  const sqlite = new BetterSqlite3(":memory:");
  const dir = join(import.meta.dirname, "..", "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(join(dir, file), "utf8").split("--> statement-breakpoint")) {
      if (stmt.trim()) sqlite.exec(stmt);
    }
  }
  const db = drizzle(sqlite, { schema }) as unknown as Database;
  return { db, sqlite };
}

export function seedWorkspace(sqlite: BetterSqlite3.Database, id: string, userId: string, email = `${userId}@example.com`) {
  const now = Date.now();
  sqlite.prepare(`insert or ignore into user (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, 1, ?, ?)`).run(userId, userId, email, now, now);
  sqlite.prepare(`insert into organization (id, name, slug, created_at) values (?, ?, ?, ?)`).run(id, id, id, now);
  sqlite.prepare(`insert into member (id, organization_id, user_id, role, created_at) values (?, ?, ?, 'owner', ?)`).run(`m_${id}_${userId}`, id, userId, now);
}
