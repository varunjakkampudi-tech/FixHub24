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

## Disaster notes

- If the VPS is lost, rebuild from this repository plus the latest
  off-host backup and a freshly created `.env` (rotate every secret;
  never recover secrets from chat or tickets).
- Volume loss without a backup means data loss. The named volume
  `fixhub24-postgres-data` is not a backup.
