import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "./schema";

export type Schema = typeof schema;
/** Drizzle over D1. Tests use better-sqlite3 cast to this type (see test-utils.ts). */
export type Database = DrizzleD1Database<Schema>;

export function createD1Database(d1: D1Database): Database {
  return drizzle(d1, { schema });
}
