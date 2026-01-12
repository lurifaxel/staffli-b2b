#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "Missing SUPABASE_DB_URL."
  echo "Example: export SUPABASE_DB_URL=\"postgresql://USER:PASSWORD@HOST:5432/postgres\""
  exit 1
fi

required_table="${1:-leads}"
required_column="${2:-email}"

column_exists="$(
  psql "$SUPABASE_DB_URL" -At -v ON_ERROR_STOP=1 \
    -c "select 1 from information_schema.columns where table_name='${required_table}' and column_name='${required_column}' limit 1;"
)"

if [[ "$column_exists" != "1" ]]; then
  echo "Missing ${required_table}.${required_column}."
  exit 1
fi

echo "Verified ${required_table}.${required_column} exists."
