# Runbook — deployment

Self-hosted deployment for FixHub24 (Tanuku web/PWA + COD). Direction:
Docker Compose on a single VPS (for example Hostinger KVM) behind a TLS
reverse proxy. No AWS. **Pre-launch:** staging/production hosting, domain,
TLS and production secrets are owner-provisioned blockers in the
[production checklist](../PRODUCTION_CHECKLIST.md) — this runbook does not
authorise a public launch.

## Topology

```mermaid
flowchart LR
  Internet["Customers / merchants"] --> Proxy["Caddy or Nginx on host, TLS"]
  Proxy --> App["app container, web :8080 and API :4000, localhost only"]
  App --> DB[("postgres container, compose network only")]
  App -.->|"Only after owner activation"| Providers["Resend / Twilio WhatsApp"]
```

## Prerequisites

- VPS with Docker Engine + Compose plugin, a non-root deploy user, SSH keys.
- Domain DNS pointing at the VPS (owner decision; brand/domain still open).
- `.env` on the host created from `.env.example`, filled with unique
  per-environment secrets, file mode `600`, never committed. Key
  classification (required / feature-gated / removed) and the exact
  missing provider keys: [environment-variables.md](../engineering/environment-variables.md).
- `FIXHUB24_WEB_ORIGINS` set to the exact public origin, never `*`.
- WhatsApp flags left `false` until provider/template/consent/budget
  approval is recorded.

## First deploy (staging first, always)

1. Clone the repository on the host and check out `develop` for staging
   (production promotes only from verified `main`).
2. Create `.env` from `.env.example`; set every `${VAR:?}` required value
   in `docker-compose.yml`.
3. Build and start:

   ```bash
   docker compose build
   docker compose up -d
   docker compose ps
   docker compose logs -f app
   ```

4. Migrations: run them as a deliberate step before opening traffic.
   Take a backup first (see [backup and restore](backup-restore.md)),
   then run the compiled migration job against the target database:

   ```bash
   docker compose run --rm app node dist-api/migrate.js
   ```

   Migrations are checksum-verified and idempotent; a second run must
   report no pending migrations. The API also checks/applies migrations
   on startup as a safety net, but the explicit job is the release gate.
   Verify schema and logs before opening traffic.
5. Verify locally on the host:

   ```bash
   curl -fsS http://127.0.0.1:4000/health/live
   curl -fsS http://127.0.0.1:8080/ >/dev/null
   ```

   `/health/ready` must return 200 only when the database pool, auth
   configuration and email sender are configured and the database answers
   `SELECT 1`; in production an unconfigured deployment is never ready.
   Record the staging `/health/ready` response in the release log — until
   a staging host exists this remains unverified (checklist DEP-03).
6. Put Caddy/Nginx in front with automatic TLS, proxying the web origin
   to `127.0.0.1:8080` and the API path to `127.0.0.1:4000`. Keep both
   container ports bound to localhost only, as in `docker-compose.yml`.
7. Smoke test with synthetic accounts only: sign-in, booking creation,
   merchant offer, support request. Never seed demo/fictional accounts in
   staging or production.

## Routine release

1. Confirm CI green on the exact commit; note the commit SHA.
2. Backup the database ([backup and restore](backup-restore.md)).
3. `git pull`, `docker compose build`, `docker compose up -d`.
4. Watch logs and health endpoints; run the smoke checks above.
5. Record the deployed SHA, time and operator in the release log.
6. If anything fails, follow
   [rollback and kill-switch](rollback-killswitch.md).

## Known platform gaps

- API runs compiled (`node dist-api/server.js`, built by
  `npm run build:api`); web still runs via `vite preview`. Replace with a
  dedicated SSR/static server and prune devDependencies from the image
  before public launch; tracked in the production checklist.
- Real-PostgreSQL verification runs in CI (`integration-postgres` job:
  migrations, dispatch offers, concurrent first-accept race, idempotent
  replay against a throwaway `postgres:16-alpine` service). It has not
  run against staging; do not claim staging verification until DEP-03
  evidence exists.
- No staging environment exists yet; creating one is the first deployment
  milestone, before any production host.
- Pushing `.github/workflows/` changes may require the GitHub web UI
  (integration lacks the workflows permission), so CI changes and host
  deploys are separate steps.
