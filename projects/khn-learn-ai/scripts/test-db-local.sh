#!/usr/bin/env bash
# Runs the migrations, the seed and the pgTAP suites on a plain PostgreSQL
# server (no Docker, no Supabase CLI): CI or a local `postgres` with pgTAP.
# Connection comes from the usual PG* variables (PGHOST, PGPORT, PGUSER, PGPASSWORD).
# The database named by KHN_TEST_DB (default khn_learn_test) is dropped and recreated.
set -euo pipefail
cd "$(dirname "$0")/.."

db="${KHN_TEST_DB:-khn_learn_test}"
psql_db() { psql -X -q -v ON_ERROR_STOP=1 -d "$db" "$@"; }

dropdb --if-exists "$db"
createdb "$db"
psql -X -q -d "$db" -c "alter database \"$db\" set search_path = \"\$user\", public, extensions"

psql_db -f supabase/tests/local/supabase_shim.sql
for file in supabase/migrations/*.sql; do
  echo "# migration $(basename "$file")"
  psql_db -f "$file"
done
psql_db -f supabase/seed.sql

status=0
for file in supabase/tests/database/*.test.sql; do
  echo "# $file"
  output=$(psql -X -q -t -A -d "$db" -f "$file" 2>&1) || status=1
  echo "$output"
  if echo "$output" | grep -qE '^not ok|Looks like you|ERROR'; then
    status=1
  fi
done
exit $status
