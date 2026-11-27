import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { getDb, getEnv } from "../env";
import { createAuth, type Auth } from "./options";

/** Better Auth for the current request. Bindings exist only at request time, so it is built per request. */
export const getAuth = cache((): Auth => {
  const env = getEnv();
  return createAuth(env, getDb(env));
});

/** The signed-in session for server components, actions and route handlers, or null. */
export const getSession = cache(async () => {
  return getAuth().api.getSession({ headers: await headers() });
});
