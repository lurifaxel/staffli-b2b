import { config as loadEnv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const envPath = resolve(process.cwd(), ".env.local");
if (existsSync(envPath)) {
  loadEnv({ path: envPath });
}

const supabaseUrl = process.env.SUPABASE_URL;
if (!supabaseUrl) {
  console.error("Missing SUPABASE_URL.");
  console.error(
    'Example: SUPABASE_URL="postgresql://USER:PASSWORD@HOST:5432/postgres"'
  );
  process.exit(1);
}

const sqlFile = process.argv[2];
if (!sqlFile) {
  console.error("Usage: node scripts/db-apply.mjs <sql-file>");
  process.exit(1);
}

if (!existsSync(sqlFile)) {
  console.error(`SQL file not found: ${sqlFile}`);
  process.exit(1);
}

const primary = spawnSync(
  "psql",
  [supabaseUrl, "-v", "ON_ERROR_STOP=1", "-f", sqlFile],
  { stdio: "inherit" }
);

const fallbackPath = "/opt/homebrew/opt/libpq/bin/psql";
const result =
  primary.error && primary.error.code === "ENOENT"
    ? spawnSync(
        fallbackPath,
        [supabaseUrl, "-v", "ON_ERROR_STOP=1", "-f", sqlFile],
        { stdio: "inherit" }
      )
    : primary;

if (result.error && result.error.code === "ENOENT") {
  console.error("psql is not installed or not on PATH.");
  process.exit(1);
}

process.exit(result.status ?? 1);
