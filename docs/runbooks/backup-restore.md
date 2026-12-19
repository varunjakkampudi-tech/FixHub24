# Runbook — backup and restore

PostgreSQL is the system of record for FixHub24. A backup that has never
been restored is a hope, not a backup: drill restores on staging and
record the evidence in the [production checklist](../PRODUCTION_CHECKLIST.md).

## Policy (target, confirm with owner before launch)

- Daily automated `pg_dump` of the production database, plus a manual
  backup before every deploy/migration.
- Keep at least 7 daily and 4 weekly backups, encrypted, with one copy
  off the VPS (owner-approved storage only; no new paid service without
  approval).
- Backups contain personal data: restrict access, never commit them,
  never attach them to issues or chat.
- Restore drill at least monthly on staging; record date, backup used,
  duration and result.

## Take a backup

```bash
mkdir -p /var/backups/fixhub24
docker compose exec -T postgres \
  pg_dump -U fixhub24 -d fixhub24 -Fc \
  > /var/backups/fixhub24/fixhub24-$(date +%F-%H%M).dump
```

Adjust user/database names to the host `.env` values. Verify the file is
non-empty and list its contents header:

```bash
ls -lh /var/backups/fixhub24/
docker compose exec -T postgres pg_restore --list < /var/backups/fixhub24/<file>.dump | head
```

Schedule the daily job with host cron/systemd timer running as the deploy
user, and alert on failure (see
[monitoring and incidents](monitoring-incident.md)).

## Restore (staging drill or disaster recovery)

1. Stop the app so nothing writes during restore:

   ```bash
   docker compose stop app
   ```

2. Restore into a fresh database (preferred) or the existing one with
   `--clean --if-exists` only when you are certain:

   ```bash
   docker compose exec -T postgres \
     pg_restore -U fixhub24 -d fixhub24 --clean --if-exists \
     < /var/backups/fixhub24/<file>.dump
   ```

3. Start the app, check logs and health:

   ```bash
   docker compose up -d app
   curl -fsS http://127.0.0.1:4000/health/live
   ```

4. Smoke test with synthetic accounts; verify row counts for bookings,
   users and support requests against expectations.
5. Record the drill/incident: backup timestamp, restore duration, data
   loss window, operator.

## Drill record (evidence, not intention)

A drill counts only when this table has a completed row backed by the
command output/timing from that run. Writing or reviewing this runbook is
**not** a drill. Current status: **no restore drill has been run** — there
is no staging host or production database yet (checklist DAT-02,
DEP-03/DEP-04). The first drill is due on staging before launch, then
monthly.

| Date (IST) | Environment | Backup file + age | Restore duration | Verification (health + row counts + smoke) | Operator | Result |
|---|---|---|---|---|---|---|
| — | — | — | — | — | — | NOT RUN YET |

Drill procedure checklist (staging, synthetic data only):

1. Take a backup with the command above; record file name, size, sha256.
2. Restore into a fresh staging database (not over the only copy).
3. Start the app against it; `GET /health/ready` must be 200.
4. Compare row counts (identity_subject, bookings, support requests)
   against the source at backup time; run synthetic sign-in + booking
   smoke checks.
5. Record duration end-to-end (that is the restore-time estimate; do not
   quote a recovery-time objective until a drill measures it) and the
   data-loss window implied by the backup age.
6. Delete the drill copy of the backup when finished; it contains
   personal data if it came from production.

## Disaster notes

- If the VPS is lost, rebuild from this repository plus the latest
  off-host backup and a freshly created `.env` (rotate every secret;
  never recover secrets from chat or tickets).
- Volume loss without a backup means data loss. The named volume
  `fixhub24-postgres-data` is not a backup.
