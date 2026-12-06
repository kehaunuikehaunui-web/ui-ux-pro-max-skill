#!/usr/bin/env bash
# Runs the pgTAP suites in supabase/tests/database against the local stack.
# Prefers `supabase test db` (pg_prove image); if that image cannot be pulled,
# falls back to psql inside the running database container.
set -uo pipefail
cd "$(dirname "$0")/.."

if npx supabase test db; then
  exit 0
fi

echo "pg_prove unavailable: running the suites with psql in the database container" >&2
container=$(docker ps --format '{{.Names}}' | grep -E '^supabase_db_' | head -1)
if [ -z "$container" ]; then
  echo "No running Supabase database container (run: npx supabase start)" >&2
  exit 1
fi

status=0
for file in supabase/tests/database/*.test.sql; do
  echo "# $file"
  output=$(docker exec -i "$container" psql -U postgres -d postgres -X -q -t -A < "$file" 2>&1)
  echo "$output"
  if echo "$output" | grep -qE '^not ok|Looks like you|ERROR'; then
    status=1
  fi
done
exit $status
