# FixHub24 | Viswatra product planning

[Readiness checklist](PRODUCTION_READINESS_CHECKLIST.md) · [Change history](CHANGELOG.md) · [Workflow runs](https://github.com/varunjakkampudi-tech/FixHub24/actions)

**Release on hold.** The local preview below shows fictional availability. The standard build still contains preview UI. Use synthetic data only.

![Local desktop preview of the Tanuku catalog with English and Telugu controls](docs/design/home-preview.png)


FixHub24 is the owner-selected product name under the confirmed parent company Viswatra. `A–Z Services` and `viswatra-marketplace` are historical planning identifiers, not current product names. Logo, visual identity, colors, typography, domain, and tagline remain open. `fixhub24-platform` is a recommended identifier; this public repository uses `main` as its default branch.

This repository contains planning documentation, a locally runnable UI demonstration and an optional PostgreSQL-backed API implementation. Local tests and synthetic database proofs cover selected behavior; live provider delivery and production operation remain unverified. The marketplace has not launched, and the UI is not an approved final product design. See [the documentation index](docs/README.md), [approved governing roadmap V4.1](docs/roadmap/master-roadmap.md), [document provenance](docs/governance/document-provenance.md), [contribution guidance](CONTRIBUTING.md), and [security policy](SECURITY.md).

## Local runtime architecture

```mermaid
flowchart LR
  Browser["Browser"] --> Web["React and TanStack Router · Vite :5173"]
  Web --> Demo["Demo personas and browser storage"]
  Web -->|"Configured API flows"| API["Express API · :4000"]
  API -->|"When configured"| DB[("PostgreSQL")]
  API -.->|"Optional email adapter"| Email["Resend"]
  API -.->|"WhatsApp flags and configuration required"| WA["Twilio"]
```

The demo path uses fictional data. The configured API path adds persistence for supported flows, but does not establish live provider delivery or production readiness. See the [demo storage implementation](src/features/fixhub24/demo-provider.tsx), [API entry point](api/server.ts), [API route setup](api/app.ts), and [conceptual system context](docs/architecture/system-context.md) for the proposed platform beyond this checkout.

## Disposable database recovery proof

Run this only with already-installed PostgreSQL binaries. The [runner](scripts/backup-restore-postgres-proof.mjs) starts a new temporary loopback cluster, creates a synthetic source and empty restore database inside that cluster, and removes its files only after confirmed shutdown. A startup or shutdown it cannot confirm leaves the temporary directory for inspection. It cannot take a database URL or an existing database name.

```sh
node --import tsx scripts/backup-restore-postgres-proof.mjs --pg-bin "<installed PostgreSQL bin directory>"
```

The check verifies a nonempty hashed logical archive, preservation of migration checksums and a synthetic support record, restored referential integrity, and a no-op migration rerun. The measured restore time applies only to this local fixture. It does not verify staging, production backups, off-host recovery, credentials, access grants, WAL recovery or agreed RTO/RPO targets.

## Run the local demonstration

Requires Node.js 22.12 or newer and npm. From the repository root:

```powershell
npm ci
npm run dev
```

Open `http://localhost:5173/`. Development starts the UI and a separate API on port 4000; `/docs` exposes the API's OpenAPI/Swagger reference and `/health/live` reports process liveness. Without database and authentication configuration, use the fictional demo personas and browser-stored records. Optional API paths implement email sign-in, persisted bookings and merchant offers when their dependencies are configured; this does not establish provider eligibility or production readiness. Use synthetic data for local testing. `npm test` runs app and API tests; `npm run test:docs` runs repository documentation-validator regressions; `npm run test:all` runs both. `npm run typecheck` and `npm run build` run remaining local checks. `npm start` serves the most recent UI build locally; run `npm run build` first. Set `FIXHUB24_WEB_ORIGINS` to an explicit comma-separated origin allowlist when configuring a non-local deployment; do not use `*`.

### WhatsApp template configuration

Booking notifications remain disabled by default. Before separately authorized activation, configure two distinct, approved Content SIDs: `TWILIO_WHATSAPP_SERVICE_CONTENT_SID` for request receipts and merchant offers with variables `1` (safe status), `2` (service name), `3` (locality); and `TWILIO_WHATSAPP_STATUS_CONTENT_SID` for booking status updates with variable `1` only. Verification uses its separate `TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID`. The adapter rejects blank/control-character values and unsupported booking-variable sets before a provider request. This avoids relying on [Twilio template fallback values](https://www.twilio.com/docs/content/using-variables-with-content-api). A SID's format does not verify its approval, language, content, consent or account eligibility; those still require actual provider/account evidence. Keep credentials in private environment configuration.

### Service location

Customers can explicitly request browser location or enter coordinates, then check the selected pin through a [Google Maps URL](https://developers.google.com/maps/documentation/urls/get-started). The link opens Google Maps and shares coordinates only when chosen; the app does not load a Maps SDK for this preview. Address saves and booking submissions wait for any active location lookup, and address fields stay fixed during a save. Saved-address responses expose numeric coordinates (or null), including when PostgreSQL returns numeric strings. Assigned merchants retain their existing directions links. In-app Google address search, Maps credentials/billing and applicable data-retention approval remain outstanding; the pin link does not complete those integrations.

### Private support and contact

With the database/authentication dependencies configured, `/contact`, `/customer/support` and `/merchant/support` accept signed-in customer/merchant requests and show their status and latest staff reply. `/admin/support` requires an existing support/admin role; roles cannot be self-assigned through sign-in. In-page retries reuse an idempotency key for unchanged input; the server returns the same request ID for that key and payload. Optional booking references must belong to the requester, and staff updates reject stale versions. Request pages are private, paginated and uncached; prior staff replies remain in the database history. No support content or participant contact details belong in public Git. The old contact form's simulated success has been removed. These routes record requests without promising response times or sending external notifications. Real operations still require authorized staff, retention/privacy procedures and launch approval.

The remaining proposed engineering directories in the reference architecture are specifications only; this demonstration does not authorize production infrastructure or deployment.

Read the [conceptual blueprint guide](docs/blueprint/README.md) and [owner-delegated planning approval](docs/reviews/foundation-approval.md) for architecture, all role journeys, all 20 phase plans and traceability. Phase 00 is published and closed as planning. Phase 01 remains IN PROGRESS; the [execution and evidence index](docs/product/feasibility/README.md) records ten retained scored criteria, currently ten PASS (100.0% scoped assessment coverage). The [2026-10-16 owner amendment](docs/reviews/phase-01-scope-amendment-2026-10-16.md) defers provider evidence and retains a separate owner exit gate. Zero customer or merchant interviews are claimed. Historical 12- and 14-criterion assessments are retained as history. Formal Phase 02 execution awaits Phase 01 exit; separately authorized draft preparation does not pass that gate.

## Merchant acceptance in the persistent API

The [merchant handler](api/merchant.ts) serializes competing responses against the booking. A database concurrency rehearsal across separate API workers remains a release requirement.

```mermaid
sequenceDiagram
  participant Merchant
  participant API
  participant PostgreSQL
  Merchant->>API: Respond to offer with idempotency key
  API->>PostgreSQL: Check replay and lock booking and offer
  alt Expired or already assigned
    API-->>Merchant: Reject stale response
  else Eligible acceptance
    API->>PostgreSQL: Assign merchant and expire competing offers
    PostgreSQL-->>API: Commit
    API-->>Merchant: Return accepted booking
  end
```

### Persistent booking records

Selected foreign keys from the [runtime migrations](api/migrations). The separate database directory contains a different schema.

```mermaid
erDiagram
  identity_subject ||--o{ customer_address : owns
  customer_address ||--o{ service_booking : locates
  service_catalog ||--o{ service_booking : classifies
  service_booking ||--o{ booking_offer : generates
  merchant_profile ||--o{ booking_offer : receives
  merchant_profile o|--o{ service_booking : accepts
  service_booking ||--o| booking_review : receives
```

## Verification and release boundaries

Run the browser suite on loopback with `npm run test:playwright`. This builds a **fixture** bundle for synthetic journeys. Rebuild with `npm run build` before inspecting standard behavior. Never publish fixture output. To start the API locally, supply a temporary randomly generated JWT_SECRET of at least 32 characters in the process environment and use `node --import tsx api/server.ts`. Keep credentials outside Git.

A healthy process can return 200 from /health/live while /health/ready returns 503. Check PostgreSQL connectivity, authentication and mail configuration, and the release decision. The server supplies no production approval. Production blocks ordinary requests in that state. Treat it as a release stop. Background delivery and migrations need their own controls.

Before any rollout, rehearse the eight migrations and a backup restore on an isolated database, record the candidate and rollback digests, and verify authenticated requests with synthetic users. On failure stop intake and delivery workers, preserve the outbox, restore the previous compatible version and reconcile assignments and pending messages before resuming. A deployable web server, approved operational targets and production sign-off remain outstanding.
