import { defineConfig } from "drizzle-kit";

// Generates SQL migrations into ./migrations. Wrangler applies them to D1:
//   npm run db:migrate:local   (or :remote)
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema/index.ts",
  out: "./migrations",
});
