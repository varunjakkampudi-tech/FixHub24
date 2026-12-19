# Runbook — rollback and kill-switch

For a bad release or an active incident on the self-hosted FixHub24
deployment. Practise on staging before launch and record drill evidence
in the [production checklist](../PRODUCTION_CHECKLIST.md).

## Kill-switch (stop the bleeding)

Fastest safe stop — web and API down, database preserved:

```bash
docker compose stop app
```

Stronger stop — also block at the reverse proxy with a maintenance page
so users see an honest message instead of connection errors. Keep
Postgres running unless the database itself is the incident; stopping it
mid-write risks corruption.

Feature kill-switches already in configuration:

- WhatsApp verification: `FIXHUB24_WHATSAPP_VERIFICATION_ENABLED=false`
- WhatsApp notifications: `FIXHUB24_WHATSAPP_NOTIFICATIONS_ENABLED=false`

Change `.env`, then `docker compose up -d app` to apply. These flags must
stay off until owner-approved provider activation.

## Rollback a release

1. Identify the last known-good commit SHA from the release log.
2. Back up the current database first
   ([backup and restore](backup-restore.md)) — rollback must never
   destroy the evidence or newer data by default.
3. Check out the known-good SHA on the host and rebuild:

   ```bash
   git checkout <known-good-sha>
   docker compose build
   docker compose up -d
   ```

4. Migrations caution: if the bad release applied a schema migration,
   code rollback alone may not be safe. Prefer forward-fix migrations;
   restore the pre-deploy backup only with owner approval, accepting the
   data-loss window explicitly.
5. Verify `/health/live`, web load, and synthetic smoke checks.
6. Record what was rolled back, why, and the follow-up fix. Return the
   host checkout to the tracked branch (`develop` for staging, verified
   `main` for production) once the fix lands.

## Decision guide

| Situation | Action |
|---|---|
| Bad deploy, no migration | Roll back code to known-good SHA |
| Bad deploy with migration | Owner decision: forward-fix vs backup restore |
| Provider outage (email/WhatsApp) | Disable that channel flag, keep core booking up |
| Suspected security/data incident | Kill-switch app, preserve logs, owner + counsel |
| Host failure | Rebuild on new VPS from repo + off-host backup, rotate secrets |

## Drill record (evidence, not intention)

A rollback/kill-switch drill counts only with a completed row below from
an actual staging exercise. Current status: **no drill has been run** —
no staging host exists yet (checklist DEP-06, blocked on DEP-03).

| Date (IST) | Environment | Scenario drilled | From SHA → to SHA | Time to restore service | Verification | Operator | Result |
|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | NOT RUN YET |

Staging drill checklist (before launch, then after any deploy-pipeline
change):

1. Deploy a known-good build; record SHA; verify `/health/ready` 200.
2. Deploy a deliberately broken build (or stop the app) and time the
   kill-switch: users see the maintenance page, database untouched.
3. Roll back to the known-good SHA with the steps above, including the
   pre-rollback database backup; verify health + synthetic smoke checks.
4. Repeat once with a migration in the bad release and practise the
   forward-fix vs restore decision (restore needs owner approval).
5. Record timings honestly; do not quote a recovery objective that no
   drill has measured.

## After any use

Write the incident record (see
[monitoring and incidents](monitoring-incident.md)), update the
production checklist, and add a regression test or checklist item so the
same failure cannot silently recur.
