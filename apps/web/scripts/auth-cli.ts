// Used only by `npx auth generate` to emit the Drizzle schema of Better Auth's tables.
import { createAuth } from "../src/server/auth/options";

export const auth = createAuth(
  { APP_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "x".repeat(32), GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "x" },
  {} as never,
);
