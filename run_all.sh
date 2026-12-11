#!/usr/bin/env bash
# Run every automated check. From the repo root: bash tests/run_all.sh
#   1. unit tests (Node 20+, no installs)            — the sums and the rules
#   2. database tests (local Postgres 15+)           — migrations + who-may-do-what, on a throwaway database
#   3. end-to-end tests (Python + Playwright)        — real browser, fake Supabase, offline saving, staff
# A part is skipped (not failed) when its tool is not installed.
set -u
cd "$(dirname "$0")/.."
fail=0
echo "== 1. Unit tests"
out=$(node --test tests/unit/*.test.js 2>&1) || fail=1; echo "$out" | grep -E "^# (pass|fail)"
echo "== 2. Database tests"
if ls -d /usr/lib/postgresql/*/bin >/dev/null 2>&1 || command -v initdb >/dev/null; then bash tests/db/run.sh || fail=1; else echo "skipped (no Postgres)"; fi
echo "== 3. End-to-end tests"
if python3 -c "import playwright" 2>/dev/null; then out=$(python3 tests/e2e/run_e2e.py 2>&1) || fail=1; echo "$out" | grep -E "^FAIL|passed"; else echo "skipped (pip install playwright)"; fi
[ $fail = 0 ] && echo "ALL CHECKS PASSED" || { echo "SOME CHECKS FAILED"; exit 1; }
