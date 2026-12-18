# Data integrity and backend performance audit

Status: **phase 8B audit, 2026-12-18, against `develop` `10dd8e7`.**
Scope: migrations `001`–`011`, `api/database.ts`, `api/pagination.ts`, and
the query shape of every list handler. Method: static reading of all
migration SQL and handler queries, plus mocked-pool unit tests. **No local
PostgreSQL was run for this audit** — nothing here is EXPLAIN, planner, or
live-database evidence; index and migration behaviour on a populated
database still needs staging verification. Overall readiness stays as
recorded in the [production checklist](../PRODUCTION_CHECKLIST.md); this
document does not change any checklist status.

## Findings

Result key: `pass` = checked, no issue found; `fixed` = proven issue fixed
in this change; `gap` = proven issue left open, with the reason.

| # | Area checked | Result | Evidence / notes |
| --- | --- | --- | --- |
| 1 | Migration runner safety | pass | `api/migrations.ts`: filename pattern, advisory transaction lock, checksum recorded per migration, drift and missing-recorded-migration both fail closed, whole run in one transaction. Forward-only; recovery is restore (see `api/migrate.ts`). |
| 2 | Enum/status constraints | pass | Every status/role/category column has a `CHECK` enumerating exactly the values handlers write (identity, booking, offer, dispute, payment, invoice tax status, locale, audit actor role, …). No free-text status column found. |
| 3 | Money bounds | pass | All paise columns bounded `0..100000000`, totals capped at `200000000`. Migration `003` made `parts_estimate_paise` nullable, so the booking total `CHECK` evaluates to NULL (passes) when parts are unknown — but visit + labor alone cannot exceed the cap (each ≤ 100000000), so no over-cap row is reachable. Quote/invoice use `COALESCE(parts, 0)`. |
| 4 | Pair/consistency checks | pass | Quote-acceptance timestamp+hash, cancellation/no-show timestamp+actor, dispute/privacy/application resolution timestamp+actor, support response text+author, latitude/longitude pairs, HMAC/ciphertext octet lengths, phone last-four shape. |
| 5 | Foreign keys | pass | Every relationship column has an FK except the three polymorphic/pre-account references in row 6. Delete behaviour is deliberate: `CASCADE` for owned ephemeral data (sessions, roles, addresses, WhatsApp contact/events, notifications, preferences, idempotency), `RESTRICT` for transaction/audit history (bookings, offers, reviews, quotes, disputes, payments, invoices, support, applications, audit actor), `SET NULL` only for `user_notification.booking_id`. |
| 6 | Non-FK references | pass | `audit_log.entity_id` and `transactional_outbox.aggregate_id` are polymorphic (entity type varies), so no single FK is possible. `email_login_challenge.email_normalized` is pre-account (challenges precede identity creation). All three are intentional; retention for challenge rows is row 12. |
| 7 | Uniqueness / one-open invariants | pass | Partial unique indexes enforce one open deletion request, one pending merchant application, and one open dispute per booking. Unique: email, session token HMAC, catalog slug, offer per (booking, merchant), review/payment/invoice per booking, invoice number, technician subject, pending technician invite per (merchant, email), notification dedupe per (subject, key). |
| 8 | Idempotency storage | pass | `request_idempotency` PK is (subject, route, key) with a payload hash handlers compare before replay; support tickets unique per (subject, key) with hash check; outbox `idempotency_key` unique. No expiry/purge — see row 12. |
| 9 | Seed data | pass | Only seed is the four-row `service_catalog` insert in `002` with fixed UUIDs, applied once under the checksum runner; re-runs skip it. No demo users, merchants, or prices are seeded. |
| 10 | First-admin bootstrap | gap | No bootstrap mechanism or runbook exists: roles other than `customer` are granted only by an existing admin (`api/onboarding.ts`), merchant approval, or technician invite, so the first admin can only be created by direct database insert by an operator. That path is unaudited (no `audit_log` row, `granted_by` NULL) and undocumented. Not fixed here: choosing a bootstrap mechanism (env-gated one-time grant vs documented operator SQL) is an owner/security decision, and the config surface is outside this change. Needs a decision before launch provisioning. |
| 11 | Account deletion completeness | gap | `POST /api/v1/customer/account-deletion` records a `privacy_request`, sets `deletion_pending`, and revokes sessions; it honestly does not claim erasure. There is no erasure executor: `RESTRICT` FKs correctly block hard-deleting a subject with bookings/support/audit history, `CASCADE` would remove sessions/roles/addresses/WhatsApp/notifications/preferences/idempotency, and `email_login_challenge` rows (keyed by email, no FK) plus outbox payloads would survive a subject delete. Address soft-delete (`deleted_at`) is consistent: list/read paths filter it, bookings keep the row. Completing erasure/anonymisation needs the approved privacy policy (checklist DAT-03, blocked on legal), so no retention period or anonymisation rule is invented here. |
| 12 | Retention / purge jobs | gap | No purge exists for expired `email_login_challenge` or `identity_session` rows (expiry indexes exist but nothing deletes), consumed challenges, `request_idempotency` rows (including stored `response_body`), sent/suppressed outbox rows, read notifications, or audit log. Tables grow unboundedly and challenge/idempotency rows retain personal data indefinitely. Blocked on the same approved retention policy as row 11; periods must not be invented in code. |
| 13 | Pagination bounds | pass | `parsePagination` coerces and bounds `limit` 1–100 (default 50) and `offset` 0–100000; invalid input is a 400 on every list endpoint. All 14 offset-paginated lists return `{ items, pagination: { limit, offset, total } }`. |
| 14 | Pagination total on empty pages | fixed | Proven bug: list queries select `count(*) OVER() AS total_count`, which returns no row when `OFFSET` skips past the end, and `paginated()` fell back to `total = offset` — inventing rows (e.g. total 100 for a 4-row list at offset 100). `paginated()` now never invents a total, and `pageTotal()` runs a filter-identical count query only for an empty page at offset > 0 (no extra query on normal pages). Applied to all 14 list endpoints; the count SQL must be kept in sync with each list filter. |
| 15 | Notifications unread count on empty page | fixed | Same class: `unreadCount` rode on page rows and reported 0 for an empty page even with unread items. Empty pages now count unread directly. |
| 16 | Deterministic page order | fixed | 12 of 14 lists already ordered by `(created_at, id)` or equivalent unique tiebreaker. Two did not: services ordered by `(category, name)` with non-unique names, and technician jobs by `(scheduled_at, created_at)` — ties could repeat/skip rows across pages. Now `(category, name, slug)` and `(…, b.id DESC)`. Support lists use cursor pagination (fixed page size 25, `(created_at, id)` cursor) — bounded and deterministic, but a different contract from the offset lists; unifying it is a client-contract change, not done here. |
| 17 | N+1 query patterns | pass | No list handler issues per-row queries. Admin merchant list (3 correlated counts/row) and merchant analytics (~12 aggregate subqueries) are single queries; their filter columns are indexed (row 18 for the one exception). Per-candidate offer inserts in dispatch and per-item outbox claiming are bounded write loops inside transactions/leases, not read N+1. `count(*) OVER()` forces a full filtered count per page — accepted at launch scale, revisit with staging `EXPLAIN` if lists grow. |
| 18 | Indexes for existing query paths | fixed | Five filter/join paths had no leading-column index; migration `012_data_integrity_indexes.sql` adds: `merchant_service (service_id, merchant_id) WHERE active` (dispatch/pricing eligibility), `booking_review (merchant_id) INCLUDE (rating)` (merchant analytics), `service_booking (address_id)` (address soft-delete reference check + FK), `identity_role (role, subject_id)` (last-admin count), `booking_dispute (booking_id, created_at DESC)` ("my disputes" join; existing unique index is partial to open disputes). Index-only, no data/constraint change. The runner's single transaction means plain `CREATE INDEX`, not `CONCURRENTLY`; staging must confirm lock time on a populated database. |
| 19 | FK columns still without indexes | pass | Remaining unindexed FK columns (e.g. `support_ticket.booking_id`/`responded_by`, `merchant_application.reviewed_by`, `booking_quote.merchant_id`, `service_booking.service_id`/`cancelled_by`/`no_show_reported_by`, `user_notification.booking_id`, `identity_role.granted_by`) have no query path filtering or joining on them in `api/*.ts`; they only matter for parent-row deletes, and those parents are `RESTRICT`-protected history that is not hard-deleted. Adding indexes without a query path was deliberately avoided; re-check if admin/reporting queries appear. |
| 20 | Pool / transaction handling | pass | `api/database.ts`: bounded pool (1–50), connection/statement/query/idle-in-transaction timeouts, production TLS required except loopback, pool errors logged by code only. `inTransaction` rolls back on error and destroys the client if rollback fails. No change needed. |
| 21 | WhatsApp phone uniqueness | pass | `whatsapp_contact.phone_hmac` is not unique across subjects. No requirement says one subject per phone (shared/family numbers are plausible), so no uniqueness was invented. Consent events are append-only per subject and cascade on subject delete. |

## What changed in this fix

- `api/pagination.ts` — `paginated()` no longer fabricates `total = offset`;
  new `pageTotal()` count fallback for empty pages beyond the end.
- List handlers in `api/admin.ts`, `api/lifecycle.ts`, `api/marketplace.ts`,
  `api/merchant.ts`, `api/notifications.ts`, `api/onboarding.ts` — count
  fallback wired with filter-identical count SQL; two `ORDER BY`
  tiebreakers; notifications unread-count fallback.
- `api/migrations/012_data_integrity_indexes.sql` — five indexes (row 18).
- `api/test/data-integrity-pagination.test.ts` — regression tests;
  `api/test/migrations.test.ts` — migration list/count updated for `012`.

## Remaining gaps and external verification

- First-admin bootstrap decision + runbook (row 10) — owner/security.
- Retention periods, purge jobs, and the account-erasure executor
  (rows 11–12) — blocked on approved privacy policy (DAT-03 / LEG-01).
- Staging PostgreSQL verification: apply `012` on a populated database,
  confirm index lock time and that the five query paths use the new
  indexes (`EXPLAIN`), and re-check `count(*) OVER()` cost on the largest
  lists. None of that was run locally for this audit.
- Support cursor pagination vs offset pagination contract difference
  (row 16) — unify only with a client-contract decision.
