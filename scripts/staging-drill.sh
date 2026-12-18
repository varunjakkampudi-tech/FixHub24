#!/usr/bin/env bash
# FixHub24 staging drill — rehearsal checklist for docs/runbooks/.
#
# STATUS: NOT RUN. No staging host exists yet; this script has never
# been executed against a real environment and proves nothing until a
# drill run is recorded (date, environment, operator, output) in
# docs/PRODUCTION_CHECKLIST.md and docs/runbooks/backup-restore.md.
#
# Safety model:
#   - Dry-run by default: prints every step, executes nothing.
#   - Each live step needs its own explicit env flag (below), so one
#     flag can never silently enable the destructive steps.
#   - No secrets in this file. The metrics token, if used, is read
#     from the environment and never printed.
#   - Backup restore is print-only even when gated on: restoring over
#     a database is an operator decision made by hand from the
#     runbook, not something this script does unattended.
#
# Usage (dry-run, safe anywhere):
#   bash scripts/staging-drill.sh
# Live read-only checks against a staging API:
#   FIXHUB24_DRILL_BASE_URL=https://staging.example.invalid \
#   FIXHUB24_DRILL_LIVE_CHECKS=1 bash scripts/staging-drill.sh
# Optional gates:
#   FIXHUB24_DRILL_METRICS=1        also GET /metrics (needs
#                                   FIXHUB24_METRICS_TOKEN in env)
#   FIXHUB24_DRILL_MIGRATIONS=1     show migration-status commands
#                                   (print-only; needs DATABASE_URL
#                                   on the staging host, never here)
#   FIXHUB24_DRILL_BACKUP_RESTORE=1 show backup/restore drill steps
#                                   (print-only, per runbook)

set -u

BASE_URL="${FIXHUB24_DRILL_BASE_URL:-http://127.0.0.1:4000}"
LIVE_CHECKS="${FIXHUB24_DRILL_LIVE_CHECKS:-0}"
CHECK_METRICS="${FIXHUB24_DRILL_METRICS:-0}"
SHOW_MIGRATIONS="${FIXHUB24_DRILL_MIGRATIONS:-0}"
SHOW_BACKUP_RESTORE="${FIXHUB24_DRILL_BACKUP_RESTORE:-0}"

failures=0

step() { printf '\n== %s ==\n' "$1"; }
note() { printf '   %s\n' "$1"; }
dry() { printf '   [dry-run] would run: %s\n' "$1"; }

# check_http <path> <expected-status> [bearer-token]
check_http() {
  path="$1"
  expected="$2"
  token="${3:-}"
  if [ "$LIVE_CHECKS" != "1" ]; then
    dry "curl -sS -o /dev/null -w '%{http_code}' ${BASE_URL}${path}  (expect ${expected})"
    return 0
  fi
  if [ -n "$token" ]; then
    # Token goes in a header via stdin config so it never appears in
    # the process list or in this script's output.
    status="$(printf 'header = "Authorization: Bearer %s"\n' "$token" |
      curl -sS -K - -o /dev/null -w '%{http_code}' "${BASE_URL}${path}" || echo "000")"
  else
    status="$(curl -sS -o /dev/null -w '%{http_code}' "${BASE_URL}${path}" || echo "000")"
  fi
  if [ "$status" = "$expected" ]; then
    note "PASS ${path} -> ${status}"
  else
    note "FAIL ${path} -> ${status} (expected ${expected})"
    failures=$((failures + 1))
  fi
}

printf 'FixHub24 staging drill (dry-run unless FIXHUB24_DRILL_LIVE_CHECKS=1)\n'
printf 'Base URL: %s\n' "$BASE_URL"
note "Record date (IST), environment, operator and full output when"
note "this is run for real; an unrecorded run does not count."

step "1. API liveness and readiness"
note "live = process up; ready = DB/auth/email configured + DB probe."
note "Production without dependencies is never ready (by design)."
check_http "/health/live" "200"
check_http "/health/ready" "200"
note "If live passes and ready is 503: database-down playbook in"
note "docs/runbooks/monitoring-incident.md."

step "2. Metrics (opt-in, token-gated)"
if [ "$CHECK_METRICS" != "1" ]; then
  dry "GET /metrics with Bearer token (set FIXHUB24_DRILL_METRICS=1)"
  note "404 without FIXHUB24_METRICS_TOKEN configured is correct"
  note "behaviour (endpoint disabled), not an outage."
elif [ -z "${FIXHUB24_METRICS_TOKEN:-}" ]; then
  note "FAIL FIXHUB24_DRILL_METRICS=1 but FIXHUB24_METRICS_TOKEN unset"
  failures=$((failures + 1))
else
  check_http "/metrics" "200" "$FIXHUB24_METRICS_TOKEN"
  note "Counters are process-local and reset on restart; alert on"
  note "deltas between scrapes, never absolute values."
fi

step "3. Migration status (print-only)"
if [ "$SHOW_MIGRATIONS" != "1" ]; then
  dry "show migration commands (set FIXHUB24_DRILL_MIGRATIONS=1)"
else
  note "Run on the staging host, with its own DATABASE_URL:"
  note "  npm run build:api && npm run migrate:api"
  note "    -> 'No pending migrations' on an up-to-date database,"
  note "       or the list it applied. Migrations are forward-only;"
  note "       recovery from a bad one is restore-from-backup."
  note "  psql \"\$DATABASE_URL\" -c 'SELECT name FROM schema_migration ORDER BY name;'"
  note "    -> compare with api/migrations/*.sql in the deployed SHA;"
  note "       a recorded name missing from source fails closed."
fi

step "4. Backup and restore drill (print-only, never automated here)"
if [ "$SHOW_BACKUP_RESTORE" != "1" ]; then
  dry "show backup/restore steps (set FIXHUB24_DRILL_BACKUP_RESTORE=1)"
else
  note "Follow docs/runbooks/backup-restore.md by hand:"
  note "  1. pg_dump the staging DB; record file name, size, sha256."
  note "  2. pg_restore into a FRESH staging database (never over"
  note "     the only copy; --clean only when certain)."
  note "  3. Start the app against it; /health/ready must be 200."
  note "  4. Compare row counts (identity_subject, bookings,"
  note "     support requests) with the source at backup time."
  note "  5. Synthetic sign-in + booking smoke check."
  note "  6. Record duration + data-loss window in the runbook"
  note "     drill table; delete the drill backup copy after."
fi

step "5. Playbook walk-through (tabletop, no commands)"
note "Read each playbook in docs/runbooks/monitoring-incident.md and"
note "confirm the operator can find: container logs, requestId"
note "correlation, kill-switch, rollback, outbox status query,"
note "dispatch stuck-booking query, auth-abuse log pattern."
note "Anything the operator cannot locate is a drill finding."

printf '\n'
if [ "$LIVE_CHECKS" != "1" ]; then
  printf 'Dry-run complete: nothing was executed. NOT RUN against staging.\n'
  exit 0
fi
if [ "$failures" -gt 0 ]; then
  printf 'Live checks finished with %s failure(s).\n' "$failures"
  exit 1
fi
printf 'Live checks passed. Record this run before claiming a drill.\n'
exit 0
