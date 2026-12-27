import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "drizzle-kit";

const rootEnvLocal = resolve(process.cwd(), "../../.env.local");
if (!process.env.DATABASE_URL && existsSync(rootEnvLocal)) {
  process.loadEnvFile(rootEnvLocal);
}

export default defineConfig({
  schema: "./src/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
});
