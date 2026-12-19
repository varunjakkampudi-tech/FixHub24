# API error catalogue and OpenAPI completeness audit

Status: **phase 7 batch B audit, 2026-12-18, against `develop` `ae60a08`.**
Derived by reading `api/app.ts`, `api/openapi.ts` and every other
`api/*.ts` handler. This document fixes documentation only; code gaps
found are listed at the end for a later code change. Nothing here claims
the API is deployed or launch-ready — see the
[production checklist](../PRODUCTION_CHECKLIST.md).

## Error envelope

Every JSON error body has the shape
`{ "error": { "code": "...", "message": "..." }, "requestId": "<uuid>" }`.
`api/app.ts` injects `requestId` into any error body a handler produced
without one, and echoes the same id in the `x-request-id` header, so a
client can always quote one reference in a support report. Clients must
branch on `error.code`, never on `message` text (messages are
user-facing English and may be reworded; several codes share one generic
message per handler, e.g. lifecycle conflicts).

General client rules:

- `400` — fix the request; do not retry unchanged.
- `401` — sign in again, then retry once.
- `403` — do not retry; the account/role cannot do this. Refreshing the
  page only helps for `CSRF_FAILED`.
- `404` — the resource is missing **or not owned by the caller** (the API
  deliberately does not distinguish); refresh the list, do not probe ids.
- `409` — state changed under you; re-fetch current state and let the
  user decide again. Never auto-retry a mutation on `409` except
  `REQUEST_IN_PROGRESS` (wait, then retry with the **same**
  Idempotency-Key).
- `413` / `429` / `500` / `503` — back off; `429` honours the
  `RateLimit` response headers. `500`/`503` are safe to retry later for
  idempotent requests only; quote `requestId` to support.

## Catalogue (codes found in `api/*.ts`)

| Code | HTTP | Meaning (as implemented) | Client action |
| --- | --- | --- | --- |
| `ACCOUNT_NOT_FOUND` | 404 | Notification preferences for an account that no longer exists | Sign out/in; contact support if it persists |
| `ACCOUNT_UNAVAILABLE` | 403 (409 from admin role-grant on an inactive subject) | Account is not active (cannot sign in / apply / submit support / update messaging preferences) | Stop; direct the user to support. Do not retry |
| `ACTION_DENIED` | 403 | Account-deletion path not available to this account type; must use the privacy-support process | Show the support route |
| `ADDRESS_NOT_FOUND` | 404 | Address id is not one of the customer's saved addresses | Re-fetch addresses and let the user pick again |
| `APPLICATION_DECIDED` | 409 | Merchant application already decided | Refresh application status |
| `APPLICATION_NOT_FOUND` | 404 | No such merchant application | Refresh the admin/application list |
| `APPLICATION_PENDING` | 409 | An application is already awaiting review | Show pending state; do not resubmit |
| `AUTH_REQUIRED` | 401 | No valid session (also: missing/wrong metrics Bearer token) | Sign in again |
| `BOOKING_NOT_FOUND` | 404 | Booking missing or not owned by the caller | Refresh bookings |
| `BOOKING_STATE_CONFLICT` | 409 | Booking status does not allow the action (cancel/reschedule/complete/cash-confirm/dispute) | Re-fetch booking; explain current status |
| `CONFIRMATION_REQUIRED` | 400 | Explicit confirmation flag missing (account deletion, WhatsApp consent revoke) | Ask the user to confirm, then resend with confirmation |
| `CONTACT_CHANGED` | 409 | WhatsApp contact/consent changed during verification | Restart verification from the beginning |
| `CSRF_FAILED` | 403 | CSRF cookie/header mismatch | Refresh the page/session, then retry once |
| `CUSTOMER_QUOTE_NOT_APPROVED` | 409 | Merchant/technician tried to start before the customer approved the current quote | Wait for customer approval; show quote state |
| `DELIVERY_UNAVAILABLE` | 503 | Sign-in email or WhatsApp verification could not be sent | Retry later; do not loop |
| `DISPUTE_ALREADY_OPEN` | 409 | A dispute is already open for the booking | Show the existing dispute |
| `DISPUTE_CLOSED` | 409 | Dispute already resolved/closed | Refresh dispute state |
| `DISPUTE_NOT_AVAILABLE` | 409 | Booking state does not allow a dispute | Explain from current booking status |
| `DISPUTE_NOT_FOUND` | 404 | Dispute missing or not visible to the caller | Refresh disputes |
| `IDEMPOTENCY_CONFLICT` | 409 | Stored idempotent result could not be replayed | Refresh state; use a new key only for a genuinely new action |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | Missing/invalid `Idempotency-Key` header on a mutation that requires one | Generate a key (16–128 chars) and resend |
| `IDEMPOTENCY_KEY_REUSED` | 409 | Same key reused with different request details | Never reuse a key across different payloads; new action = new key |
| `INTERNAL_ERROR` | 500 | Unhandled server error (details never leaked in the body) | Retry later if idempotent; quote `requestId` |
| `INVALID_CODE` | 401 | Email/WhatsApp code invalid, expired, or no longer applicable | Request a fresh code; do not guess-retry |
| `INVALID_INPUT` | 400 | Validation failed (fields, ids, pagination, cursor) | Highlight fields from the message; fix and resend |
| `INVALID_JSON` | 400 | Request body is not valid JSON | Fix the client; not a user error |
| `INVOICE_NOT_FOUND` | 404 | Service-record document not available for this booking/caller (route name is historical; the document is a service record, not a tax invoice) | Refresh booking; only completed bookings have one |
| `JOB_NOT_FOUND` | 404 | Job missing or not assigned to the caller | Refresh jobs |
| `JOB_STATE_CONFLICT` | 409 | Job status does not allow the action (start/quote/complete/assign/cancel) | Re-fetch job; explain current status |
| `LAST_ADMIN` | 409 | Refusing to revoke the last admin role | Grant another admin first |
| `MERCHANT_NOT_ELIGIBLE` | 403 | A verified merchant account is required | Show verification status; do not retry |
| `MERCHANT_NOT_FOUND` | 404 | No merchant profile for this account / merchant id unknown | Refresh profile or admin list |
| `MERCHANT_NOT_READY` | 409 | Verified profile with location and ≥1 active service required before accepting jobs / enabling availability | Complete profile, location and services first |
| `MERCHANT_PROFILE_EXISTS` | 409 | Account already has a merchant profile | Load the existing profile |
| `NOTIFICATION_NOT_FOUND` | 404 | Notification missing or not owned by the caller | Refresh notifications |
| `NOT_FOUND` | 404 | Unknown route, or `/metrics` while the metrics token is unset (endpoint disabled) | Fix the URL; metrics 404 means "not enabled", not an outage |
| `NO_ELIGIBLE_PROVIDER` | 409 | No verified provider currently available for this service/location; no booking was created and the idempotency record is cleared | Safe to retry later with the same key; suggest another time/service |
| `NO_PENDING_APPLICATION` | 409 | No pending application to withdraw | Refresh application status |
| `NO_SHOW_ALREADY_REPORTED` | 409 | No-show already reported for this booking | Show reported state |
| `NO_SHOW_NOT_AVAILABLE` | 409 | No-show cannot be reported yet (before scheduled time / wrong status) | Wait until after the scheduled time |
| `OFFER_ALREADY_ASSIGNED` | 409 | Another merchant accepted first (first valid acceptance wins); idempotency record cleared | Refresh offers; this is expected under competition, not an error to retry |
| `OFFER_NOT_FOUND` | 404 | Offer unavailable/expired/not addressed to this merchant | Refresh offers |
| `PAYLOAD_TOO_LARGE` | 413 | JSON body over the 32 KiB cap | Shrink the payload; not retryable unchanged |
| `PAYMENT_ALREADY_RECORDED` | 409 | Cash payment already recorded with different details | Refresh payment state; raise a dispute if wrong |
| `PAYMENT_NOT_RECORDED` | 409 | Merchant tried to confirm cash before the customer recorded it | Wait for the customer, or ask them to confirm |
| `PROFILE_NOT_FOUND` | 404 | No profile row for this account | Sign in again; contact support if it persists |
| `QUOTE_CHANGED` | 409 | Quote changed after it was displayed; approval hash no longer matches | Re-display the current quote and ask for fresh approval — never auto-approve |
| `QUOTE_NOT_AVAILABLE` | 409 | No approvable quote yet (merchant has not accepted/quoted) | Wait for acceptance/quote |
| `RATE_LIMITED` | 429 | Too many requests / sign-in attempts / verification attempts (per-IP, per-email-hash, or per-subject limits depending on route) | Back off per `RateLimit` headers; show "try again later" |
| `REQUEST_IN_PROGRESS` | 409 | Same Idempotency-Key still being processed | Wait briefly, retry with the **same** key and payload |
| `RESCHEDULE_LIMIT` | 409 | Reschedule allowance exhausted for this booking | Offer cancellation/support instead |
| `REVIEW_ALREADY_SUBMITTED` | 409 | One review per booking; already submitted | Show the submitted state |
| `REVIEW_NOT_AVAILABLE` | 409 | Review only after customer-confirmed completion | Wait for completion confirmation |
| `ROLE_NOT_FOUND` | 404 | Role grant to revoke does not exist | Refresh roles |
| `ROLE_REQUIRED` | 403 | Signed in, but the account lacks the workspace role | Direct to the correct workspace; do not retry |
| `SELF_REVOKE_DENIED` | 409 | Admin cannot revoke their own admin role | Another admin must do it |
| `SERVICE_NOT_FOUND` | 404 | Service id unknown or inactive | Re-fetch the service catalogue |
| `SUBJECT_NOT_FOUND` | 404 | Target account for a role grant does not exist | Check the subject id |
| `SUPPORT_VERSION_CONFLICT` | 409 | Support request changed since it was read (`expectedVersion` mismatch) | Refresh before replying |
| `TECHNICIAN_EXISTS` | 409 | Technician already exists for this merchant (duplicate invite/record) | Refresh the technician list |
| `TECHNICIAN_NOT_FOUND` | 404 | Technician missing, inactive, or not this merchant's | Choose from the active technician list |
| `WHATSAPP_CONSENT_REQUIRED` | 409 | Enabling WhatsApp notifications before number verification + consent | Complete WhatsApp verification/consent first |

Success-side internal codes (`OK`, `ALREADY_ACCEPTED`,
`ALREADY_CANCELLED`, `ALREADY_COMPLETED`, `CANCELLED`, `REDISPATCHED`,
`REVOKED`) are transaction result markers inside handlers; idempotent
repeats return `200` with the resource state, not an error envelope.
Clients must not branch on them.

## OpenAPI completeness (audit result)

Method: route table extracted from `app.<method>(...)` registrations in
`api/app.ts` (83 operations) and compared with `paths` in
`api/openapi.ts` (71 paths, 80 operations).

- **Covered:** 80 of 83 operations, including `/health/live`,
  `/health/ready` and `/metrics`. No OpenAPI operation exists that the
  app does not register.
- **Missing from OpenAPI (code gap, fix in `api/openapi.ts`):**
  `GET /api/v1/profile` and `PATCH /api/v1/profile` (the generic
  own-profile used by technician/admin workspaces) are registered but
  undocumented. `GET /openapi.json` and `/docs` are also unlisted;
  that is defensible for a docs endpoint, but the conditional
  registration (docs disabled in production unless explicitly enabled)
  is only stated in the `info.description`.
- **Conditional registration is undocumented:** most `/api/v1/*` routes
  exist only when database pool + auth config + email sender are
  configured (WhatsApp routes additionally need the marketplace pool +
  WhatsApp config; marketplace routes need the marketplace pool).
  Unconfigured deployments return `404 NOT_FOUND` for those paths, not
  `503`. The spec does not say this; `/health/ready` is the signal.
- **No security scheme:** there is no `securitySchemes` component and
  no per-operation `security`. Cookie session + `x-csrf-token` header
  requirements appear only in some prose descriptions, so generated
  clients cannot discover auth. The metrics Bearer token is likewise
  prose-only.
- **Error responses are description-only:** the `ApiError` schema is
  defined in `components` but never `$ref`erenced; no operation lists
  the error `code` values it can return. This catalogue is the interim
  reference until the spec carries per-operation codes (or at least
  `ApiError` content on every 4xx/5xx).
- **Success bodies mostly unschematised:** only 9 `$ref`s exist in the
  whole document (support + addresses + booking input + session);
  roughly 356 responses are `{ description }` only, and only 19
  operations declare a `requestBody`. The spec is a route inventory
  with summaries, not yet a contract a client can generate types from.
- **Global failures undocumented per operation:** `429 RATE_LIMITED`
  (120/min API-wide, plus stricter auth/support/dispute/application
  limiters), `400 INVALID_JSON`, `413 PAYLOAD_TOO_LARGE` and
  `500 INTERNAL_ERROR` can occur on any `/api/v1` route but are listed
  on few/none.
- **Idempotency-Key documented on 6 operations** (support create,
  booking create, quote approval, completion, review, offer response).
  That matches where handlers require it today; other mutations
  (cancel, reschedule, cash confirmation, dispute, technician actions)
  rely on state-machine idempotence instead — the spec should state
  that explicitly rather than leaving clients to guess.
- **Stale wording in the spec (code gap):** `info.description` says
  "invoices" — the document is a service record, explicitly not a tax
  invoice (see [wording standard](../quality/wording-and-telugu-review.md));
  the `/invoice` path names and `INVOICE_NOT_FOUND` code are historical
  identifiers whose rename would be a breaking API change, so they need
  an owner decision, not a silent rename. `laborEstimatePaise` uses US
  spelling as a wire field name (renaming is breaking; document, don't
  churn). `cod-confirmation` paths keep `COD` as an internal API
  abbreviation, which the wording standard permits.
- **Summary drift:** `GET /api/v1/support/requests` summary says
  "customer's or merchant's", but the route also allows technicians
  (`supportRequesterRole`). Minor, fix with the profile paths.
- **Servers:** only `http://127.0.0.1:4000` (local) is declared. Add
  staging/production entries only when real hosts exist — do not invent
  URLs.

## Code gaps to fix later (not done in this docs batch)

1. Add `GET`/`PATCH /api/v1/profile` to `api/openapi.ts`; fix the
   support summary and the "invoices" wording in `info.description`.
2. Add `securitySchemes` (session cookie + CSRF header, metrics Bearer)
   and per-operation `security`.
3. Reference `ApiError` from error responses and list returnable codes
   per operation (this catalogue is the source list).
4. Schema the success/request bodies, or explicitly downgrade the
   spec's claim to "route inventory" in `info.description`.
5. Document conditional registration + global 400/413/429/500 in the
   spec intro.
6. Decide (owner) whether `/invoice` paths + `INVOICE_NOT_FOUND` are
   renamed to service-record terms before launch, while there are no
   external clients to break.
