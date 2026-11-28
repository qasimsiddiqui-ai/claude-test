// Shared result shape for server actions. Actions never throw raw errors to the
// client: expected failures become { ok: false, error } with a readable message.

import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { APIError } from "better-auth/api";
import type { Issue } from "@studio/video-spec";
import { AccessError } from "../context";
import { ConflictError, InputError } from "../core/media";
import { NotFoundError } from "../core/pipeline";

export type ActionError = { ok: false; error: string; issues?: Issue[]; blockedAt?: string };
export type ActionResult<T extends object = object> = ({ ok: true } & T) | ActionError;

export function errorMessage(e: unknown): string {
  if (e instanceof AccessError || e instanceof InputError || e instanceof ConflictError || e instanceof NotFoundError) return e.message;
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? "Invalid input.";
  if (e instanceof APIError) return e.body?.message ?? e.message ?? "Request failed.";
  console.error(e);
  return "Something went wrong. Try again.";
}

/** Run an action body, turning thrown errors into `{ ok: false }`. Redirects still propagate. */
export async function attempt<R extends ActionResult>(fn: () => Promise<R>): Promise<R | ActionError> {
  try {
    return await fn();
  } catch (e) {
    unstable_rethrow(e);
    return { ok: false, error: errorMessage(e) };
  }
}
