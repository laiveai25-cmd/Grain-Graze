#!/usr/bin/env bash
# Builds a throwaway Postgres, applies every migration in order (twice, to prove they are safe to re-run),
# then runs policies_test.sql. Needs Postgres 15+ installed locally. Nothing touches the live database.
set -euo pipefail
cd "$(dirname "$0")/../.."
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
DIR=$(mktemp -d); PORT=${PGPORT_TEST:-55432}
if [ "$(id -u)" = "0" ]; then RUN="su postgres -c"; chown postgres "$DIR"; else RUN="bash -c"; fi
cleanup() { $RUN "$PGBIN/pg_ctl -D $DIR -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT
$RUN "$PGBIN/initdb -D $DIR -A trust -U postgres >/dev/null"
$RUN "$PGBIN/pg_ctl -D $DIR -o '-p $PORT -k /tmp' -l $DIR/log -w start >/dev/null"
export PGOPTIONS="-c client_min_messages=warning"
PSQL="psql -h /tmp -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$PSQL -f tests/db/supabase_stub.sql
for pass in 1 2; do
  for f in supabase/migrations/*.sql; do $PSQL -f "$f" >/dev/null || { echo "Migration failed: $f (pass $pass)"; exit 1; }; done
done
echo "Migrations applied twice without errors."
OUT=$($PSQL -f tests/db/policies_test.sql 2>&1) || { echo "$OUT" | grep -E "FAILED|ERROR" ; echo "Database checks failed"; exit 1; }
echo "$OUT" | grep -q "ALL DATABASE CHECKS PASSED" && echo "ALL DATABASE CHECKS PASSED"
