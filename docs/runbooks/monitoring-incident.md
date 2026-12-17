# Runbook — monitoring and incidents

FixHub24 is pre-launch with no live monitoring yet. This runbook defines
the minimum to put in place on staging, then production, using free /
self-hosted tooling only unless the owner approves spend. Status is
tracked in the [production checklist](../PRODUCTION_CHECKLIST.md).

## What to monitor

| Signal | Source | Alert when |
|---|---|---|
| API liveness | `GET /health/live` | Non-200 for 2 consecutive checks |
| Web availability | `GET /` on public origin | Non-200 or TLS error |
| Container health | `docker compose ps` healthchecks | `unhealthy` or restart loop |
| Database | Postgres healthcheck, disk usage | Unhealthy, or disk above 80% |
| Errors | App logs (`docker compose logs app`, Pino JSON) | Error-rate spike, repeated 5xx |
| Backups | Daily backup job exit + file age | Failure, or newest backup older than 36 hours |
| Providers | Resend/Twilio delivery failures in logs/outbox | Repeated failures after activation |
| Cost guardrail | WhatsApp message volume | Approaching the owner-approved monthly budget |

Uptime checks can start with a free external pinger or a host cron curl;
log review starts with `docker compose logs`. Add metrics/alerting
tooling only when staging proves the need.

## First response checklist

1. Confirm scope: web, API, database, provider, or host? Check
   `/health/live`, `docker compose ps`, recent logs, disk and memory.
2. Protect users first: if data integrity or security is in doubt, use
   the kill-switch in [rollback and kill-switch](rollback-killswitch.md).
3. Check recent changes: deployed SHA, `.env` changes, migrations,
   provider status pages.
4. Mitigate: restart a wedged container, roll back a bad release, or
   restore from backup per
   [backup and restore](backup-restore.md) — in that order of preference.
5. Communicate honestly: status note with what is known, what is not,
   and next update time. Never invent a cause or a fix time.
6. After resolution, write the incident record: timeline, impact,
   root cause, fix, follow-ups with owners. Update the production
   checklist if readiness changed.

## Security incidents

- Suspected secret exposure: rotate the secret immediately, invalidate
  sessions, check logs for misuse, record without writing the value.
- Suspected data breach: stop the app (kill-switch), preserve logs,
  inform the owner immediately; legal notification duties are the
  owner's with counsel. Do not delete evidence.
- Vulnerability reports arrive via GitHub private vulnerability
  reporting — see [SECURITY.md](../../SECURITY.md).

## Support operations link

In-app support requests record private tickets and staff replies; they do
not page anyone. Until support staffing and response expectations are
owner-approved, check the admin support queue on a defined rota and do
not promise response times in copy.
