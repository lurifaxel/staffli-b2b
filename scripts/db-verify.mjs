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

const table = process.argv[2] || "leads";
const columns = process.argv.slice(3);
const columnsToCheck = columns.length ? columns : ["email"];

const fallbackPath = "/opt/homebrew/opt/libpq/bin/psql";

for (const column of columnsToCheck) {
  const query =
    "select 1 from information_schema.columns " +
    `where table_name='${table}' and column_name='${column}' limit 1;`;

  const primary = spawnSync("psql", [supabaseUrl, "-At", "-c", query], {
    encoding: "utf8",
  });

  const result =
    primary.error && primary.error.code === "ENOENT"
      ? spawnSync(fallbackPath, [supabaseUrl, "-At", "-c", query], {
          encoding: "utf8",
        })
      : primary;

  if (result.error) {
    if (result.error.code === "ENOENT") {
      console.error("psql is not installed or not on PATH.");
      process.exit(1);
    }
    console.error(result.error.message);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.stderr.write(result.stderr || "");
    process.exit(result.status ?? 1);
  }

  if (result.stdout.trim() !== "1") {
    console.error(`Missing ${table}.${column}.`);
    process.exit(1);
  }
}

console.log(`Verified ${table} columns: ${columnsToCheck.join(", ")}.`);
