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

Built-in signals already in the API (no extra service needed):

- Structured Pino JSON logs; every request carries a UUID `requestId`
  (echoed in the `x-request-id` response header and in every error body),
  and log serializers exclude query strings, bodies and contact data.
  Correlate a user-reported error reference with
  `docker compose logs app | grep <requestId>`.
- `GET /health/live` (process up) and `GET /health/ready` (dependencies
  configured + database probe; production without them is never ready).
- `GET /metrics` — opt-in process-local counters (uptime, request totals
  by status class; `/metrics` itself excluded). Disabled (404) unless
  `FIXHUB24_METRICS_TOKEN` (≥32 bytes, distinct secret) is set, then
  Bearer-token gated. Counters reset on restart and cover one process
  only: a readiness/smoke signal, not a metrics platform, and not a
  substitute for the alerting rows above, which remain NOT STARTED until
  a host exists (checklist DEP-05).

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

## Alert thresholds (starting values, tune on staging)

These are proposed starting thresholds for when a staging/production
host exists — **none of this alerting is running today** (no host;
checklist DEP-05). They are deliberately simple (host cron + log/DB
checks) until staging proves a need for a metrics platform. `/metrics`
counters are process-local and reset on restart, so alert on deltas
between scrapes, never on absolute values, and treat a counter reset
as a restart event worth a log check.

| Signal | Warn | Page (act now) | Notes |
|---|---|---|---|
| `GET /health/live` | 1 failed check | 2 consecutive failures (≤2 min apart) | Process down or wedged |
| `GET /health/ready` | — | 503 for >2 min while live is 200 | Dependency (DB/auth/email config) broken; production without deps is never ready by design |
| 5xx rate (`/metrics` delta + logs) | >2% of requests over 10 min, or >10 in 10 min | >10% over 5 min, or any sustained `INTERNAL_ERROR` burst | Low launch traffic makes percentages noisy; the absolute count matters |
| 429 rate | >20/min sustained 10 min | Auth-route 429s from many distinct IPs (see auth abuse) | A single IP hitting limits is the limiter working, not an incident |
| DB disk | >70% | >85% | Backups and WAL grow silently; check backup retention first |
| DB connections / slow queries | Pool wait or query >2 s in logs | Repeated connection failures, `SELECT 1` probe failing | Readiness probe covers reachability only |
| Dispatch: bookings stuck `offered` | Any booking `offered` >30 min (offer TTL is 15 min) | >5 such bookings, or oldest >2 h | Means expiry/re-dispatch or merchant supply is broken |
| Dispatch: `NO_ELIGIBLE_PROVIDER` | >5 in an hour for one service/locality | Sustained all-day for a core service | Usually supply/coverage, not code — do not "fix" by widening eligibility silently |
| Outbox backlog | Oldest `pending` row >15 min, or >50 pending | Oldest pending >1 h, any `uncertain` rows, or `failed`/`attempts_exhausted` growing | Lease is 2 min; a healthy worker drains in minutes. `uncertain` = provider may have accepted — never blind-resend |
| Auth abuse | >20 failed code verifies/hour, or code requests for many distinct emails from one IP | Credential-stuffing pattern, or `ACCOUNT_UNAVAILABLE` spikes | Limiters: code 5/15 min and verify 10/15 min per IP+email-hash; codes are 6-digit, 10-min, single-use, 5-attempt cap |
| Backup age | Newest backup >30 h | >36 h or last job failed | See [backup and restore](backup-restore.md) |
| Container restarts | ≥2 restarts/hour | Restart loop (≥5/hour) or `unhealthy` | Check OOM (`docker inspect`), disk, bad deploy |
| Provider delivery | Repeated Resend/Twilio failures in logs/outbox `last_error_code` | All sends failing >30 min | Check provider status + credentials/quota before code |

## Incident playbooks

General order for every playbook: confirm scope → protect users/data →
mitigate with the smallest reversible step → communicate honestly →
record. Quote `requestId` from error bodies when correlating logs
(`docker compose logs app | grep <requestId>`). Never edit production
rows by hand to "fix" state without recording exactly what changed and
why in the incident record.

### API down (live failing, web up or down with it)

1. `docker compose ps`; is `app` running, restarting, or exited?
   Check `docker compose logs --tail=200 app` and host disk/memory.
2. Restart loop → read the first error after boot (config validation
   fails closed on bad origins/secrets — that is intentional; fix the
   `.env`, do not weaken validation).
3. Wedged but running (live times out, no logs): restart `app` once;
   if it wedges again, roll back to the last known-good image/SHA per
   [rollback and kill-switch](rollback-killswitch.md) and keep the
   logs for diagnosis.
4. Verify `/health/live` 200, then `/health/ready` 200, then a
   synthetic sign-in + service-list smoke check. Announce recovery
   only after the smoke check, not after the restart.

### Database down (ready 503, live 200)

1. `docker compose ps` + `docker compose logs postgres`; check disk
   full first (most common), then OOM, then corruption messages.
2. Disk full: free space by rotating logs/old backups per retention —
   never delete the newest backup or the data volume to make room.
3. Do not restart-loop Postgres against a corrupt volume. If the
   volume is lost/corrupt, stop `app`, restore the latest backup per
   [backup and restore](backup-restore.md), and state the data-loss
   window (backup age) honestly in the incident record.
4. After recovery: `/health/ready` 200, row-count sanity (bookings,
   subjects, support), check outbox for rows stuck `processing`
   past the 2-minute lease (worker reclaims them; `uncertain` rows
   need manual review, see outbox playbook).

### Dispatch stuck (bookings offered, nobody accepting / not expiring)

1. Distinguish supply from software: count bookings by status and age
   (`offered` older than the 15-minute TTL), pending offers past
   `expires_at`, and recent `NO_ELIGIBLE_PROVIDER` / 
   `OFFER_ALREADY_ASSIGNED` rates in logs. Expired offers that never
   re-dispatch = software; fresh offers with no acceptances = supply.
2. Software: check the expiry/re-dispatch path is running (app logs,
   no repeated transaction errors), merchant eligibility data
   (verified + accepting + location + active service + radius) has
   not been wiped by a bad deploy/migration.
3. Supply: contact verified merchants for that service/locality;
   do not lower verification or radius rules to force a match.
   Customers stuck >2 h get an honest support reply, not a fake ETA.
4. Never hand-assign a merchant in the DB to clear the queue; first
   valid acceptance and quote consent are integrity rules, not
   inconveniences. If a booking must be cancelled operationally, use
   the product cancellation path so audit/outbox stay consistent.

### Outbox backlog (notifications not going out)

1. Inspect `transactional_outbox` by status and age: `pending`,
   `processing` (lease 2 min), `uncertain`, `failed`, plus
   `attempt_count` and `last_error_code`. Check the worker is enabled
   (explicit env flags) and running; WhatsApp/email each have their
   own enable flag and credentials.
2. Provider failing (auth/quota/template): fix credentials/quota with
   the provider; backlog drains with backoff (5 s doubling). Watch
   the per-minute provider rate cap before raising throughput.
3. `uncertain` rows: the provider may already have accepted the
   message. Do not resend blindly (duplicate WhatsApp messages cost
   money and trust); reconcile with provider logs first, then mark
   resolved with a note in the incident record.
4. `attempts_exhausted`/`failed` growth: read `last_error_code`
   distribution before touching anything; a template/consent error
   will not heal by retrying. Users who missed a booking update get
   the in-app notification as the source of truth — say so in support
   replies.

### Auth abuse (code guessing / enumeration / spam sign-ups)

1. Confirm pattern in logs: failed verifies, code requests per
   IP/email-hash, 429s on `/api/v1/auth/code|verify`. The API avoids
   confirming whether an account exists; keep it that way in any
   support reply.
2. Production limiters count in PostgreSQL (`rate_limit_counter`,
   hashed keys): restarts do not reset them and instances share one
   limit. If the database is unreachable the limiters fail closed
   (requests refused), so check database health before assuming an
   abuse event is a limiter fault. If abuse is distributed,
   tighten at the reverse proxy/host firewall (block abusive IPs)
   rather than weakening code rules.
3. Check for successful sign-ins that look wrong (new roles are
   customer-only by design; any unexpected merchant/admin session is
   a security incident — kill-switch, preserve logs, rotate secrets,
   see Security incidents above).
4. Email-cost abuse (code-request spam burning Resend quota): the
   per-IP+email limiter caps one target; many-target spam needs
   proxy-level throttling and, if sustained, temporarily disabling
   code requests via kill-switch with an honest status note.

## Staging drill

`scripts/staging-drill.sh` is the rehearsal checklist for the above
(health/ready/metrics, migration status, backup-restore steps). It is
dry-run by default, has **not been run against any staging host**
(none exists yet), and each live step is gated behind an explicit
environment flag. A drill counts only when its output is recorded
with date, environment and operator — in the production checklist and,
for restore, the drill table in
[backup and restore](backup-restore.md).
