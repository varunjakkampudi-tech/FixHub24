# FixHub24

**Trusted local help, at your door.** Local home services being prepared
for Tanuku — English by default, with Telugu one tap away. Bookings are
not open yet. A Viswatra product: at launch, discover a service, request
it, get matched to a verified local provider, approve the quote, and pay
cash on completion.

[![CI](https://github.com/varunjakkampudi-tech/FixHub24/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/varunjakkampudi-tech/FixHub24/actions/workflows/ci.yml)
[![Licence: Proprietary](https://img.shields.io/badge/licence-proprietary-red.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.12-brightgreen.svg)](package.json)
[![Status: Pre-launch](https://img.shields.io/badge/status-pre--launch-orange.svg)](docs/PRODUCTION_CHECKLIST.md)

![Illustrative image of a service technician at work](src/assets/fixhub24-technician.jpg)

> Illustrative image only — it does not depict a real FixHub24
> merchant or technician.

## Repository standard

Only two branches: `main` (production/deployment only, protected,
kept in sync with ready work) and `develop` (all work happens here).
This repository is public; no secrets are committed, and the licence is
proprietary all-rights-reserved — see [LICENSE](LICENSE).

## Status — read this first

> **Pre-launch. Not live. Bookings are not open yet.** Remaining gates
> are external: domain/hosting, GST/entity,
> legal self-approval, verified Tanuku merchants/pricing, WhatsApp
> Business, native Telugu sign-off, real-device screen-reader session, pilot
> and launch GO — see the
> [production checklist](docs/PRODUCTION_CHECKLIST.md).
>
> FixHub24 is being completed for a Tanuku-first web/PWA launch with cash
> on completion, per the
> [owner production decision of 2026-12-17](docs/governance/owner-production-decision-2026-12-17.md).
> Native apps and online payments are post-launch. The honest,
> evidence-based status of every launch requirement — PASS, PARTIAL,
> BLOCKED or NOT STARTED — is in the
> [production checklist](docs/PRODUCTION_CHECKLIST.md). External blockers
> (legal entity/GST and approved policies, verified Tanuku
> merchants/technicians and pricing, WhatsApp/email provider activation,
> hosting/domain/TLS/secrets, support staffing, native Telugu review,
> final owner launch GO) remain blocked until real-world evidence exists.
> No prices, merchants, reviews or ratings are published here because none
> are confirmed yet. Earlier 100%/PASS matrix claims are corrected by
> dated banners on those files.

## Disposable database recovery proof

`scripts/backup-restore-postgres-proof.mjs` starts a temporary loopback
PostgreSQL cluster (already-installed binaries only), backs up a synthetic
source database, restores it into an empty database and verifies the
result, removing its files only after confirmed shutdown. It never touches
a real database.

## Screenshots

Captured from a local preview build with fictional data (labelled
in-frame); they do not show real merchants, prices or bookings.
Workshop Precision theme (charcoal #1B1E23, safety orange #FF5A00, warm
off-white #FAF7F1, Inter + Noto Sans Telugu; 24 shots: every route
group, desktop + mobile, plus home tablet).
Regenerate with `node scripts/capture-screenshots.mjs`.

| Home (desktop)                                      | Home (mobile)                                     | Services                                            |
| --------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------- |
| ![Home desktop preview](docs/images/home-desktop.png) | ![Home mobile preview](docs/images/home-mobile.png) | ![Services preview](docs/images/services-desktop.png) |

| Booking (mobile)                                        | Merchant workspace                                            | Admin workspace                                         |
| ------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------- |
| ![Booking mobile preview](docs/images/booking-mobile.png) | ![Merchant workspace preview](docs/images/merchant-desktop.png) | ![Admin workspace preview](docs/images/admin-desktop.png) |

## Recorded quality evidence (Workshop Precision, 2026-12-18)

Local evidence only — none of this is staging, provider or field proof.
The real-PostgreSQL integration suite runs in CI; staging verification
is still pending (no staging host yet).
Figures below are the post-theme re-verification run.

| Check                        | Recorded result                                                                                                        | Caveat                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Vitest coverage              | 89.74% lines / 87.90% statements / 80.97% functions / 77.25% branches (thresholds 86/84/76/74); 945+ passed, 3 skipped | Real-PostgreSQL suite skipped locally, CI-only                 |
| Playwright                   | 142 passed, exit 0 (182 listed; chromium + mobile + preview fixture, incl. axe + visual baselines refreshed)              | Authenticated journeys use a test API                          |
| Axe accessibility            | 28 public + 41 authenticated routes                                                                                    | Browse-mode transcript pass 2026-12-24 (26 passed); real-device session external              |
| Lighthouse (desktop, 4 URLs) | Performance 98–100, accessibility 96–100, best-practices 100, SEO 91–92                                                | Local run, error-level budgets (perf ≥85)                      |
| API errors                   | 114 operations documented (path-complete; new-op schema depth in progress)                                             | See [error catalogue](docs/engineering/api-error-catalogue.md) |
| Runbooks                     | Deployment, backup/restore, monitoring/incidents (alert thresholds + 5 playbooks), rollback/kill-switch                | Drills NOT RUN — no staging host yet                           |

## What FixHub24 does

| Capability                   | Description                                                                                                    | Launch scope        |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------- |
| Service discovery            | Browse local service categories for Tanuku in English/Telugu                                                   | Web/PWA             |
| Booking                      | Request a service with address, slot and issue description                                                     | Web/PWA             |
| Atomic dispatch              | Offer broadcast with first-valid-acceptance wins; no double assignment                                         | Web/PWA             |
| Quote consent                | Itemised on-site quote approved by the customer before work proceeds                                           | Web/PWA             |
| Cash on completion           | Pay in cash when the job is done; no online payment at launch                                                  | Web/PWA             |
| Reviews & provider profiles  | Customer rating after completion; verified provider profiles (ratings shown only from real completed bookings) | Web/PWA             |
| Booking chat & photos        | In-booking messaging and photo evidence upload (private storage)                                               | Web/PWA             |
| Web push                     | Browser push notifications when VAPID keys are configured                                                      | Web/PWA             |
| Slot capacity                | Merchant per-slot capacity checked during dispatch                                                             | Web/PWA             |
| Rebook & favourites          | One-tap rebook of past jobs; favourite providers                                                               | Web/PWA             |
| Data export                  | Customer downloads their account data                                                                          | Web/PWA             |
| Earnings & CSV exports       | Merchant earnings ledger; CSV exports for merchant/admin                                                       | Web/PWA             |
| Support & disputes           | Private support requests with staff replies and dispute handling                                               | Web/PWA             |
| Merchant verification        | Onboarding and verification before a merchant can accept jobs                                                  | Web/PWA             |
| WhatsApp updates             | Booking notifications after provider/template approval and consent                                             | Blocked on provider |
| Native apps, online payments | Android/iOS apps and online payment/escrow                                                                     | Post-launch         |

## Roles

| Role       | Who                                | Core workspace                                                                                                                   |
| ---------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Customer   | Tanuku households booking services | Discovery, booking, chat/photos, tracking, quote approval, cash on completion, reviews, rebook, favourites, data export, support |
| Merchant   | Verified local service business    | Offers, jobs, chat/photos, technicians, services, coverage, slot capacity, earnings ledger, CSV exports                          |
| Technician | Merchant's field staff             | Assigned jobs, chat/photos, status progression, on-site quote, completion                                                        |
| Admin      | Platform operations                | Verification, dispatch oversight, disputes, audit, CSV exports, configuration                                                    |

## Architecture

```mermaid
flowchart LR
  Customer["Customer browser / PWA"] --> Web["React + TanStack Router web app (Vite)"]
  Merchant["Merchant / technician / admin"] --> Web
  Web -->|"HTTPS JSON API"| API["Express API (Node.js, TypeScript)"]
  API --> DB[("PostgreSQL")]
  API -.->|"Email OTP, when configured"| Email["Resend"]
  API -.->|"WhatsApp, flags + approval required"| WA["Twilio WhatsApp"]
  API --> Outbox["Notification outbox in PostgreSQL"]
  API --> Photos[("Private photo storage (volume)")]
  API -.->|"Web push, VAPID-gated"| Push["Browser push services"]
```

Production runs one real stack: the PostgreSQL-backed API. Preview personas
and in-memory data are development aids only and must not ship in a
production build; auth/API failure must fail closed. See the
[system context](docs/architecture/system-context.md) and
[platform overview](docs/architecture/platform-overview.md).

## Booking and dispatch flow

```mermaid
flowchart TD
  A["Customer creates booking request"] --> B["Request validated and stored"]
  B --> C["Offer broadcast to eligible verified merchants with slot capacity"]
  C --> D{"First valid acceptance?"}
  D -->|"Yes, atomically"| E["Merchant assigned, others notified offer closed"]
  D -->|"No acceptance before expiry"| F["Re-dispatch or customer informed"]
  F --> C
  E --> G["Technician assigned and en route"]
  G --> H["On-site inspection and itemised quote"]
  H --> I{"Customer approves quote?"}
  I -->|"No"| J["Job closed or rescheduled per policy"]
  I -->|"Yes"| K["Work completed"]
  K --> L["Cash on completion confirmed"]
  L --> M["Review and support window"]
```

## Authentication flow

```mermaid
flowchart TD
  A["User enters email"] --> B["API issues one-time code"]
  B --> C["Code delivered by email provider when configured"]
  C --> D{"Code valid and unexpired?"}
  D -->|"No"| E["Reject, rate-limit, no session"]
  D -->|"Yes"| F["Session issued with server-side role"]
  F --> G{"Role from database"}
  G -->|"customer"| H["Customer workspace"]
  G -->|"merchant"| I["Merchant workspace"]
  G -->|"technician"| J["Technician workspace"]
  G -->|"admin"| K["Admin workspace"]
  F -.->|"API or auth failure"| L["Fail closed, never fixture fallback"]
```

Roles are never self-assigned at sign-in; merchant, technician and admin
roles are granted through verification/administration only.

## Merchant onboarding and verification flow

```mermaid
flowchart TD
  A["Merchant applies with business details"] --> B["Admin reviews application"]
  B --> C{"Approved?"}
  C -->|"No, with reason"| D["Merchant informed; no job eligibility"]
  C -->|"Yes"| E["Merchant configures services, pricing, coverage"]
  E --> F{"Verified, accepting, priced service in radius?"}
  F -->|"No"| G["Not eligible for offers"]
  F -->|"Yes"| H["Eligible for dispatch offers"]
  H --> I["Suspension or withdrawal removes eligibility"]
```

Applying never guarantees approval or assigns a job. Only verified,
accepting merchants with an active priced service inside their coverage
radius receive offers; verified Tanuku supply itself is still an
external launch blocker.

## Support and dispute flow

```mermaid
flowchart TD
  A["Customer, merchant or technician raises support request or dispute"] --> B["Request recorded against the account and booking"]
  B --> C["Support reviews the booking record"]
  C --> D{"Decision recorded?"}
  D -->|"No"| E["Booking stays marked disputed"]
  D -->|"Yes"| F["Decision saved and visible to the parties"]
```

Support routes record private requests and staff replies. The draft
policies state dispute acknowledgement and resolution targets; those
targets apply only after owner approval and support staffing, and
dispute compensation and final-outcome rules still need that approval —
see the draft policies.

## Tech stack

| Layer      | Technology                                                         |
| ---------- | ------------------------------------------------------------------ |
| Web        | React 19, TanStack Router, Vite, Tailwind CSS, Radix UI primitives |
| API        | Node.js 22+, Express 5, TypeScript, Zod validation, Pino logging   |
| Database   | PostgreSQL (migrations in `api/migrations/`)                       |
| Auth       | Email one-time codes, server-side roles, HttpOnly cookie sessions  |
| Email      | Resend adapter (activation blocked on domain verification)         |
| WhatsApp   | Twilio adapter, disabled by default (blocked on approval)          |
| Tests      | Vitest, Playwright, documentation validator                        |
| CI         | GitHub Actions (`.github/workflows/ci.yml`), Dependabot            |
| Deployment | Docker / Docker Compose on a self-hosted VPS; no AWS               |

## Run locally

Requires Node.js 22.12 or newer and npm.

```bash
npm ci
cp .env.example .env   # fill in local values; never commit real secrets
npm run dev            # web on :5173, API on :4000
```

Open `http://localhost:5173/`. The API exposes `/health/live` for
liveness. Use synthetic data only for local testing. Without database and
auth configuration, only development/preview paths are available — that is
not production behaviour and proves nothing about launch readiness.

### Test and verify

```bash
npm run typecheck
npm run lint
npm test               # app + API Vitest suites
npm run test:docs      # documentation validator regressions
node scripts/validate-documentation.mjs
npm run test:coverage  # Vitest with coverage thresholds
npm run test:secret-scan
npm run test:playwright # builds web + preview fixture, then Playwright
npm run build          # production web build
```

### WhatsApp template configuration

Booking notifications remain disabled by default. Before separately authorised activation, configure two distinct, approved Content SIDs: `TWILIO_WHATSAPP_SERVICE_CONTENT_SID` for request receipts and merchant offers with variables `1` (safe status), `2` (service name), `3` (locality); and `TWILIO_WHATSAPP_STATUS_CONTENT_SID` for booking status updates with variable `1` only. Verification uses its separate `TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID`. A SID's format does not verify its approval, language, content, consent or account eligibility; those require actual provider/account evidence. Keep credentials in private environment configuration.

### Configuration notes

- Set `FIXHUB24_WEB_ORIGINS` to an explicit comma-separated origin
  allowlist for any non-local deployment; never use `*`.
- WhatsApp stays disabled unless its flags are explicitly enabled after
  provider, template, consent and budget approval. Template variable
  contracts are documented in `.env.example`; a configured SID does not
  prove template approval or account eligibility.
- Location preview links out to Google Maps only when the customer
  chooses it; no Maps SDK is loaded and no coordinates are shared
  otherwise. In-app address search remains outstanding.
- Support routes record private requests and staff replies; they send
  no external notifications. Draft dispute targets apply only after
  owner approval and support staffing.
- Booking photos need `FIXHUB24_PHOTO_STORAGE_DIR` (private, backed-up
  disk; Compose provides the `fixhub24-photos` volume). Web push needs
  all three `FIXHUB24_VAPID_*` keys. Both features fail closed when
  unset. See [environment variables](docs/engineering/environment-variables.md).

## Deployment

Containerised, self-hosted friendly deployment (for example a Hostinger
VPS) with Docker Compose: web + API + PostgreSQL, environment
example values only, migrations as a separate step. Start with the
[deployment runbook](docs/runbooks/deployment.md), then
[backup and restore](docs/runbooks/backup-restore.md),
[monitoring and incidents](docs/runbooks/monitoring-incident.md) and
[rollback and kill-switch](docs/runbooks/rollback-killswitch.md).
Staging/production hosting, domain, TLS and secrets are owner-provisioned
blockers — see the [production checklist](docs/PRODUCTION_CHECKLIST.md).

## Documentation

- [Production checklist](docs/PRODUCTION_CHECKLIST.md) — honest launch status
- [Wording standard and Telugu native-review list](docs/quality/wording-and-telugu-review.md)
- [API error catalogue and OpenAPI audit](docs/engineering/api-error-catalogue.md)
- [Environment variables](docs/engineering/environment-variables.md) ·
  [Feature completeness audit](docs/quality/feature-completeness-audit.md) ·
  [Launch readiness pack](docs/launch-readiness-pack.md)
- Frontend preview (fictional data only; not the launch site): https://varunjakkampudi-tech.github.io/FixHub24/
- [Owner production decision, 2026-12-17](docs/governance/owner-production-decision-2026-12-17.md)
- [Documentation index](docs/README.md) — product, architecture, journeys, governance
- [Master roadmap V4.1](docs/roadmap/master-roadmap.md) — governing planning history
- [Conceptual blueprint](docs/blueprint/README.md) — architecture, journeys, traceability
- [Matrices and registers](docs/matrices/README.md) — historical audit
  matrices (dated correction banners; not current readiness)
- [Decision register](docs/governance/decision-register.md) ·
  [Risk register](docs/governance/risk-register.md)
- [PROGRESS.md](PROGRESS.md) — execution register ·
  [blocker.txt](blocker.txt) — blocker register
- [CHANGELOG.md](CHANGELOG.md) · [CONTRIBUTING.md](CONTRIBUTING.md) ·
  [SECURITY.md](SECURITY.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) ·
  [AGENTS.md](AGENTS.md)

Historical note: `A–Z Services` and `viswatra-marketplace` are old
planning identifiers, not current product names. Phase 00 closed as
planning and Phase 01 feasibility was in progress at the last checkpoint;
the 2026-12-17 decision supersedes the local-only posture for the launch
scope above without rewriting that history.

## Licence

Proprietary. Copyright (c) 2026 Viswatra. All rights reserved. No use,
copying, modification or redistribution is permitted. See
[LICENSE](LICENSE) and [NOTICE](NOTICE).
