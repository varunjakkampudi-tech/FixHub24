# FixHub24 — hosting and staging pack (D-09)

Status: **nothing is provisioned.** No server, domain, TLS, or production
secret exists yet; D-09 in the [launch readiness pack](../launch-readiness-pack.md)
is surface-only until Varun approves spend. Approved direction (AGENTS.md):
self-hosted Docker Compose on a Hostinger VPS or equivalent, TLS reverse
proxy on the host, **no AWS**. This pack turns D-09 into an executable
sequence: sizing, cost framework, deployment order, secrets checklist,
staging drills, and rollback/backup verification. It does not authorise
provisioning or a public launch.

Current stack reality (from `docker-compose.yml`, `Dockerfile`, and the
[deployment runbook](../runbooks/deployment.md)): one app container (compiled
API on :4000, web via `vite preview` on :8080 — a known pre-launch gap),
one PostgreSQL 16 container on the compose network only, image built on
the host, container ports bound to localhost behind a Caddy/Nginx TLS
proxy. Pilot scale from D-13: 10–15 merchants, 20+ technicians, 100–200
invited households, ≥50 completed bookings in 4 weeks, Tanuku only.

## Surface-only actions — Varun (exact spend approvals)

1. **Approve domain purchase:** `fixhub24.in` first choice (fallbacks
   `fixhub24.com`, `getfixhub24.in`); availability checked at purchase,
   not claimed here (D-02).
2. **Approve VPS spend:** production VPS + staging VPS (sizing below),
   billing term, and whether auto-renew is on with a payment method
   attached or renewals stay manual with a calendar reminder. State the
   approved monthly ceiling in ₹ before ordering.
3. **Approve backup storage spend** if off-host backups use a paid
   storage bucket/service (free/self-hosted alternative must still be
   off the production VPS itself).
4. **Approve any paid monitoring/alerting tier** — default is free /
   self-hosted tooling per the
   [monitoring runbook](../runbooks/monitoring-incident.md).
5. **Approve Resend activation** (D-07) — separate pack item, but staging
   sign-in tests depend on it.
6. **Final launch GO** (D-14) after staging + production evidence below.

No other spend is authorised by this pack. Quotes are gathered first,
Varun approves the exact figures, then provisioning happens.

## VPS sizing recommendation

Two separate VPS instances — staging must be free to break (restore
drills, rollback rehearsals, migration tests) without touching production
data. Sharing one host with two compose projects is explicitly not
recommended: a staging restore drill or disk-full event would take
production down with it.

| Role       | Recommended                       | Minimum floor                    | Why                                                                                                                                                                                                                              |
| ---------- | --------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production | 4 vCPU, 8 GB RAM, 100 GB NVMe SSD | 2 vCPU, 4 GB RAM, 50 GB NVMe SSD | App + PostgreSQL + reverse proxy on one host; image builds run on the host (`npm ci`, Vite build, API compile) and are the memory peak; headroom for logs, backups staging area, and pilot growth without a resize during launch |
| Staging    | 2 vCPU, 4 GB RAM, 50 GB NVMe SSD  | 2 vCPU, 4 GB RAM, 50 GB NVMe SSD | Same compose stack, synthetic data only; must be big enough that drill timings (restore, rollback) are meaningful                                                                                                                |

Other requirements, whichever plan is quoted:

- **Region:** India (Mumbai) if the provider offers it — verify at quote
  time; otherwise the nearest region, with the latency trade-off noted.
  Users are in Tanuku; do not accept a far region silently.
- **OS:** current Ubuntu LTS, Docker Engine + Compose plugin, non-root
  deploy user, SSH key-only login.
- **Bandwidth / snapshots:** confirm included transfer and whether
  provider snapshots cost extra — **quotes needed**, do not assume.
- **Resize path:** confirm the plan can be upgraded in place (CPU/RAM/
  disk) without IP change; DNS and TLS depend on it.

Upgrade triggers (any one sustained over a week = resize discussion with
Varun, with metrics attached):

- CPU above ~70% sustained during support hours (07:00–21:00 IST).
- RAM above ~80% or any OOM kill / swap thrashing during builds.
- Disk above 70% after log rotation and backup pruning are verified.
- p95 API latency degrading while database size is still small (points
  at CPU/IO, not query tuning).
- Completed bookings consistently above the pilot rate (D-13) after
  public launch.

## Cost framework (quotes needed — no figures invented)

Gather dated quotes for every line before Varun approves spend. Record
provider, plan name, region, billing term, introductory vs renewal price,
and taxes for each. Introductory prices that renew higher must be shown
at the renewal rate in the monthly total.

| Line item                          | Quote inputs to capture                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------- |
| Production VPS                     | Plan, vCPU/RAM/disk, region, term, intro + renewal price                            |
| Staging VPS                        | Same                                                                                |
| Domain (`fixhub24.in` or fallback) | Registrar, first-year + renewal price, privacy protection                           |
| Off-host backup storage            | Capacity, per-GB + egress pricing, or self-hosted cost                              |
| Monitoring/alerting                | Free tier limits vs paid tier (only if Varun approves)                              |
| Resend (D-07)                      | Plan vs expected sign-in code volume                                                |
| TLS certificates                   | No certificate fee expected via Let's Encrypt through Caddy/Nginx — verify at setup |
| WhatsApp/Twilio                    | Phase 2 only; see [whatsapp-twilio-pack.md](whatsapp-twilio-pack.md)                |

Monthly total formula:

```text
Monthly = VPS_prod_renewal_rate
        + VPS_staging_renewal_rate
        + domain_annual_renewal / 12
        + backup_storage_monthly
        + monitoring_monthly
        + resend_monthly
        all × tax factor (GST etc. as invoiced)
        with any USD billing converted at the actual charged rate
```

Present Varun three numbers: first-month cash outlay, steady-state
monthly at renewal rates, and 12-month total. Approval is against the
steady-state figure, not the introductory one.

## Deployment sequence — staging first, then production

Branch rule throughout: staging deploys `develop`; production deploys
only verified `main`. Full commands live in the
[deployment runbook](../runbooks/deployment.md); this is the order and
the gates.

### Phase A — provision (after Varun's spend approval)

1. Buy domain; create DNS records: production apex/`www` → production
   VPS, `staging` subdomain → staging VPS. Exact hostnames recorded in
   the release log once chosen.
2. Provision both VPS instances; harden before anything else: SSH keys
   only, password login off, firewall allowing only 22/80/443, automatic
   security updates, Docker log rotation configured, time sync on.
3. Install Docker Engine + Compose plugin; create the non-root deploy
   user on both hosts.

### Phase B — staging bring-up

4. Clone the repo on staging, check out `develop`.
5. Create host `.env` from `.env.example`, mode `600`, staging-unique
   secrets (checklist below). WhatsApp flags `false`.
6. `docker compose build && docker compose up -d`; confirm `ps` healthy.
7. Run migrations as the deliberate job
   (`docker compose run --rm app node dist-api/migrate.js`); re-run and
   confirm no pending migrations.
8. Verify locally: `/health/live` and `/health/ready` on :4000, web on
   :8080. Record the `/health/ready` response (checklist DEP-03).
9. Reverse proxy + TLS for the staging hostname; container ports stay
   localhost-only. Confirm HTTPS end-to-end and that :4000/:8080 are not
   reachable from the internet.
10. Smoke test with synthetic accounts only: email sign-in (needs D-07
    Resend test send), booking creation, merchant offer/accept, quote
    consent, completion, support request. Never seed demo personas.
11. Run the staging drill order below. Staging is not "done" until every
    drill has a dated record.

### Phase C — production bring-up (only after staging drills pass)

12. Promote verified `develop` to `main` (owner approval per branch
    rule); production checks out `main` at the exact recorded SHA.
13. Repeat steps 5–10 on production with production-unique secrets,
    production origins, and `FIXHUB24_ENVIRONMENT=production`. No secret
    value is shared between staging and production.
14. First-admin bootstrap on production (runbook below), then disable
    bootstrap env immediately.
15. Production backup taken and verified restorable (restore into
    staging, never over production) before any public traffic.
16. Monitoring/alerting live with a named on-call contact and a test
    alert received.
17. Hold at this point for D-14: public launch only on Varun's GO with
    the production checklist PASS or waived per row.

### Routine release (after launch)

CI green on the exact SHA → backup → pull/build/up on staging → smoke →
promote to `main` → backup production → deploy production → watch health

- logs → record SHA/time/operator. Any failure: rollback runbook.

## Secrets checklist (key names only)

Values are generated per environment, stored only in the host `.env`
(mode `600`) or provider dashboards, and never committed, pasted in
chat, or copied between staging and production. Classification source:
[environment-variables.md](../engineering/environment-variables.md).

Required for launch (production boot refuses without the starred keys):

- [ ] `NODE_ENV`*, `FIXHUB24_ENVIRONMENT`, `API_HOST`, `API_PORT`,
      `LOG_LEVEL`
- [ ] `FIXHUB24_WEB_ORIGINS`* — exact HTTPS origin, never `*`
- [ ] `FIXHUB24_TRUST_PROXY` — set for the Caddy/Nginx hop
- [ ] `FIXHUB24_RUN_MIGRATIONS_ON_BOOT` — `false`; migrations are a
      deliberate deploy job
- [ ] `DATABASE_URL`*, `DATABASE_POOL_MAX`, `DATABASE_SSL_MODE`
- [ ] `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` (compose-level;
      password generated, unique per host)
- [ ] `AUTH_HMAC_SECRET`* — ≥32 random bytes, generated per environment
- [ ] `RESEND_API_KEY`_, `RESEND_FROM_EMAIL`_ — after D-07 domain
      verification (SPF/DKIM)
- [ ] `WEB_HOST_PORT`, `API_HOST_PORT` if non-default localhost ports

Feature-gated (set only when the feature is approved):

- [ ] WhatsApp set — both flags stay `false` at launch; keys listed in
      [whatsapp-twilio-pack.md](whatsapp-twilio-pack.md)
- [ ] `FIXHUB24_METRICS_TOKEN` — only if `/metrics` is scraped
- [ ] Retention set (`FIXHUB24_RETENTION_*`) — stays off until D-04
      counsel-approved policy + periods exist
- [ ] Tuning keys (`FIXHUB24_OFFER_TTL_MINUTES`,
      `FIXHUB24_DISPATCH_INTERVAL_MS`, `FIXHUB24_ENABLE_API_DOCS`) —
      defaults unless a reason is recorded

One-off / never in the API environment:

- [ ] `FIXHUB24_BOOTSTRAP_ADMIN_ENABLED`,
      `FIXHUB24_BOOTSTRAP_ADMIN_EMAIL`,
      `FIXHUB24_BOOTSTRAP_ADMIN_SECRET` — CLI only during first-admin
      bootstrap, removed immediately after
- [ ] Test/drill keys (`TEST_DATABASE_URL`, `FIXHUB24_DRILL_*`, …) —
      never on production
- [ ] Removed keys (`FIXHUB24_LOCAL_DEMO_SEED`, `JWT_SECRET`,
      `SMS_DLT_KEY`, `WEBHOOK_VERIFY_TOKEN`) — must be absent; production
      boot refuses if present

Known config gap to close before relying on host env alone:
`docker-compose.yml` currently passes only a subset of keys into the app
container. `FIXHUB24_ENVIRONMENT`, `FIXHUB24_TRUST_PROXY`,
`FIXHUB24_RUN_MIGRATIONS_ON_BOOT`, `FIXHUB24_METRICS_TOKEN`, the
retention set, tuning keys, and the WhatsApp/Twilio set are **not**
passed through today. Extending compose pass-through (with
`${VAR:-default}` so boot behaviour is unchanged when unset) is a code
task that must land and be verified on staging before any of those keys
is treated as live configuration.

Rotation: any suspected exposure = rotate that secret on the affected
host, restart, and record the rotation date (never the value). Provider
keys (Resend, later Twilio) rotate in the provider dashboard first, then
host env.

## Staging drill execution order

Run in this order on staging; each drill links its runbook and produces a
dated evidence record for the production checklist. A drill that has not
run is marked NOT RUN — never assumed.

1. **Deploy + migrate + health** — [deployment](../runbooks/deployment.md).
   Pass: clean build, migration job idempotent on re-run,
   `/health/ready` 200 recorded, HTTPS via proxy, container ports not
   publicly reachable.
2. **First-admin bootstrap rehearsal** —
   [first-admin-bootstrap](../runbooks/first-admin-bootstrap.md).
   Pass: admin created via CLI, can sign in, bootstrap env removed,
   second run cannot create another admin silently.
3. **Real-stack smoke + E2E** — synthetic accounts through sign-in,
   booking, offer, accept, quote consent, completion, dispute, support.
   Pass: all flows on the real PostgreSQL stack; no demo fallback
   anywhere (auth failure fails closed).
4. **Backup + restore drill** — [backup-restore](../runbooks/backup-restore.md).
   Pass: backup taken, restored into a fresh staging database, row
   counts / spot checks match, restore duration timed and recorded.
5. **Rollback + kill-switch drill** —
   [rollback-killswitch](../runbooks/rollback-killswitch.md).
   Pass: previous image/SHA redeployed and healthy; kill switch stops
   new bookings/notifications as designed; recovery path timed.
6. **Monitoring + alert test** —
   [monitoring-incident](../runbooks/monitoring-incident.md).
   Pass: health, disk, and error alerts fire to the named on-call
   contact in a deliberate test (e.g. stop the app container) and
   recover cleanly.
7. **Retention/erasure** — [retention-erasure](../runbooks/retention-erasure.md).
   **Gated OFF** until D-04 approved policy exists. Drill only the
   dry-run/reporting path if available; do not enable deletion.

Repeat drills 4–6 on a fixed cadence after launch (monthly is the
proposal; Varun confirms) and after any infrastructure change.

## Rollback and backup verification plan

Proposed targets for Varun to confirm (not yet approved commitments):
**RPO 24 hours** during pilot (daily backups), **RTO 4 hours** within
support hours. Tighten only with evidence the routine actually holds.

Backups:

- Daily automated PostgreSQL backup on production, plus a manual backup
  before every production deploy and migration.
- Backups encrypted and copied **off the production VPS** (separate
  storage approved in the cost framework). A backup that only exists on
  the same disk is not a backup.
- Retention proposal: 7 daily + 4 weekly copies; confirm against the
  D-04 retention policy once counsel approves it — backup retention must
  not silently outlive erasure obligations.
- Every backup job logs success/failure; failure alerts the on-call
  contact the same day. Silent backup failure is the failure mode this
  plan exists to prevent.
- Verification: monthly restore of the latest production backup into
  staging with row-count/spot checks and a timed duration; record date,
  backup timestamp, restore duration, and checker. Unrestored backups
  are reported as unverified, however green the job log looks.

Rollback:

- Every production deploy records the previous known-good SHA and image
  before updating; rollback = redeploy that SHA per the
  [rollback runbook](../runbooks/rollback-killswitch.md).
- Database migrations are forward-only unless a migration ships a tested
  reversal; if a release's migration is not backward-compatible with the
  previous app version, rollback includes restore-from-backup and that
  must be stated in the release record **before** deploying.
- Kill switch (stop new bookings / notifications) is the first move in
  an incident, rollback second, root-cause third.
- Rollback decision owner during an incident: on-call contact, escalating
  to Varun; no one waits for a meeting while customers are affected.

## Evidence to record

| Evidence                                             | Where                              |
| ---------------------------------------------------- | ---------------------------------- |
| Dated quotes + Varun's approved ceiling              | Release log / checklist D-09       |
| Staging + production hostnames, deployed SHAs        | Release log                        |
| `/health/ready` staging response                     | Checklist DEP-03                   |
| Drill records (date, operator, pass/fail, durations) | Production checklist               |
| Backup verification records                          | Production checklist DAT-01/DAT-02 |
| Alert test result + on-call contact                  | Monitoring runbook record          |
| Secret rotation dates (never values)                 | Release log                        |

Until these exist, hosting status stays honestly at: **not provisioned,
staging NOT RUN, production NOT RUN.**
