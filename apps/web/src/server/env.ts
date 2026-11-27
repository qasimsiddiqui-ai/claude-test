import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createD1Database, type Database } from "@studio/db";

export type AppEnv = CloudflareEnv & {
  APP_URL: string;
  BETTER_AUTH_SECRET: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  OWNER_EMAILS?: string;
  ENABLE_DEV_LOGIN?: string;
};

/** Bindings and secrets of the current request (D1, R2, vars). */
export function getEnv(): AppEnv {
  return getCloudflareContext().env as AppEnv;
}

export function getDb(env: AppEnv = getEnv()): Database {
  return createD1Database(env.DB);
}

export function appUrl(env: AppEnv = getEnv()): string {
  return env.APP_URL.replace(/\/$/, "");
}

/** Run work after the response is sent (Workers waitUntil), e.g. reaping stale jobs. */
export function background(promise: Promise<unknown>) {
  try {
    getCloudflareContext().ctx.waitUntil(promise.catch((e) => console.error("background task failed", e)));
  } catch {
    void promise.catch((e) => console.error("background task failed", e));
  }
}
