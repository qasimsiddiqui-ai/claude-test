import { z } from "zod";
import { AccessError } from "../context";
import { ConflictError, InputError } from "../core/media";
import { NotFoundError } from "../core/pipeline";

/** Map service errors to JSON responses. */
export function errorResponse(e: unknown): Response {
  if (e instanceof AccessError) return Response.json({ error: e.message }, { status: e.status });
  if (e instanceof NotFoundError) return Response.json({ error: e.message }, { status: 404 });
  if (e instanceof ConflictError) return Response.json({ error: e.message }, { status: 409 });
  if (e instanceof InputError) return Response.json({ error: e.message }, { status: 400 });
  if (e instanceof z.ZodError) return Response.json({ error: "Invalid request", issues: e.issues }, { status: 400 });
  console.error(e);
  return Response.json({ error: "Internal error" }, { status: 500 });
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new InputError("Body must be JSON.");
  }
  return schema.parse(body);
}

export async function handle(fn: () => Promise<unknown>): Promise<Response> {
  try {
    const out = await fn();
    return out instanceof Response ? out : Response.json(out);
  } catch (e) {
    return errorResponse(e);
  }
}
