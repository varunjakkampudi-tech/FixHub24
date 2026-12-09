# FixHub24 | Viswatra product planning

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
