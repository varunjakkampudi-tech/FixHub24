# Environment variables

Canonical classification of every environment key the code reads
(audited against `api/`, `src/`, and `scripts/`). Key names only — never
commit values. The template is [`.env.example`](../../.env.example);
production boot refusal rules live in `api/config.ts`.

## Required now — Tanuku web/PWA + cash on completion

Production boot refuses to start without the starred keys.

| Key | Purpose |
| --- | --- |
| `NODE_ENV`* | `development` / `test` / `production` |
| `FIXHUB24_ENVIRONMENT` | Deployment-intent guard; set `production` on production hosts |
| `API_HOST`, `API_PORT` | API bind address/port |
| `LOG_LEVEL` | Structured log level |
| `FIXHUB24_WEB_ORIGINS`* | Exact CORS origins; HTTPS, non-loopback in production |
| `FIXHUB24_COOKIE_SAME_SITE` | `lax` default; `none` only for cross-site frontend (Pages), production only |
| `FIXHUB24_TRUST_PROXY` | `false`, hop count 1–5, or subnet list |
| `FIXHUB24_RUN_MIGRATIONS_ON_BOOT` | `false` when migrations run as a deploy step |
| `DATABASE_URL`* | PostgreSQL connection string |
| `DATABASE_POOL_MAX` | Connection pool size |
| `DATABASE_SSL_MODE` | `require` / `disable` (loopback-only disable in production) |
| `AUTH_HMAC_SECRET`* | ≥32 random bytes; signs login codes, sessions, CSRF |
| `RESEND_API_KEY`*, `RESEND_FROM_EMAIL`* | Email sign-in codes; verified sending domain required |

Tuning with safe defaults (not required): `FIXHUB24_OFFER_TTL_MINUTES`,
`FIXHUB24_DISPATCH_INTERVAL_MS`, `FIXHUB24_ENABLE_API_DOCS`.

## Optional / feature-gated

| Keys | Gate |
| --- | --- |
| `FIXHUB24_WHATSAPP_VERIFICATION_ENABLED`, `FIXHUB24_WHATSAPP_NOTIFICATIONS_ENABLED` | Both default `false`; enabling requires all Twilio keys below |
| `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_WHATSAPP_FROM` | Twilio WhatsApp sender |
| `TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID`, `TWILIO_WHATSAPP_SERVICE_CONTENT_SID`, `TWILIO_WHATSAPP_STATUS_CONTENT_SID` | Approved per-feature templates |
| `TWILIO_WHATSAPP_CONTENT_SID` | Legacy single-template fallback; prefer per-feature SIDs |
| `WHATSAPP_CONTACT_HMAC_SECRET`, `WHATSAPP_CONTACT_ENCRYPTION_KEY` | Phone-number protection; distinct from `AUTH_HMAC_SECRET` |
| `RESEND_API_BASE_URL` | Optional Resend endpoint override |
| `FIXHUB24_METRICS_TOKEN` | Unset disables `GET /metrics` |
| `FIXHUB24_BOOTSTRAP_ADMIN_ENABLED`, `FIXHUB24_BOOTSTRAP_ADMIN_EMAIL`, `FIXHUB24_BOOTSTRAP_ADMIN_SECRET` | One-off CLI only — see [first-admin-bootstrap.md](../runbooks/first-admin-bootstrap.md); never in the API environment |
| `FIXHUB24_RETENTION_POLICY_APPROVED`, `FIXHUB24_RETENTION_POLICY_VERSION`, `FIXHUB24_RETENTION_LOGIN_CHALLENGE_DAYS`, `FIXHUB24_RETENTION_SESSION_DAYS`, `FIXHUB24_RETENTION_IDEMPOTENCY_DAYS`, `FIXHUB24_RETENTION_OUTBOX_DAYS`, `FIXHUB24_RETENTION_NOTIFICATION_DAYS`, `FIXHUB24_RETENTION_ERASURE_GRACE_DAYS` | Retention executor, default off — see [retention-erasure.md](../runbooks/retention-erasure.md) |
| `VITE_FIXHUB24_DEMO_MODE`, `VITE_FIXHUB24_SITE_URL`, `VITE_FIXHUB24_API_BASE_URL` | Public web-build values only, never secrets |

## Test / CI / drill only — never in production

`TEST_DATABASE_URL`, `REQUIRE_POSTGRES_INTEGRATION`,
`FIXHUB24_DRILL_BASE_URL`, `FIXHUB24_DRILL_LIVE_CHECKS`,
`FIXHUB24_DRILL_MIGRATIONS`, `FIXHUB24_DRILL_BACKUP_RESTORE`,
`FIXHUB24_DRILL_METRICS`.

## Removed — must not be set

`FIXHUB24_LOCAL_DEMO_SEED`, `JWT_SECRET`, `SMS_DLT_KEY`,
`WEBHOOK_VERIFY_TOKEN` configured the deleted in-memory demo stack.
Production boot refuses if any is present.

## External blockers — provider keys still missing

No values exist yet for: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
(verified domain + SPF/DKIM), and the full WhatsApp set
(`TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`,
`TWILIO_WHATSAPP_FROM`, the three per-feature content SIDs) plus
production `DATABASE_URL`, `FIXHUB24_WEB_ORIGINS`, and generated
production secrets (`AUTH_HMAC_SECRET`, `WHATSAPP_CONTACT_HMAC_SECRET`,
`WHATSAPP_CONTACT_ENCRYPTION_KEY`). WhatsApp flags stay `false` until
provider approval, templates, consent, and budget are in place.

## Optional feature gates (fail-closed when unset)

- `FIXHUB24_PHOTO_STORAGE_DIR` — private directory for booking photos;
  unset disables photo upload/download with 503.
- `FIXHUB24_VAPID_PUBLIC_KEY`, `FIXHUB24_VAPID_PRIVATE_KEY` (secret),
  `FIXHUB24_VAPID_SUBJECT` (`mailto:` or `https:`) — all three required
  to enable web push; partial/invalid config refuses boot, unset
  reports push disabled.
