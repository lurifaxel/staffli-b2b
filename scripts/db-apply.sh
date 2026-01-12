#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "Missing SUPABASE_DB_URL."
  echo "Example: export SUPABASE_DB_URL=\"postgresql://USER:PASSWORD@HOST:5432/postgres\""
  exit 1
fi

if [[ $# -lt 1 ]]; then
  echo "Usage: scripts/db-apply.sh <sql-file>"
  exit 1
fi

sql_file="$1"

if [[ ! -f "$sql_file" ]]; then
  echo "SQL file not found: $sql_file"
  exit 1
fi

psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f "$sql_file"
