# FixHub24 — feature completeness audit (2026-12-18)

Slice-C excellence audit: feature completeness and documentation versus
a top local-services marketplace standard (e.g. large Indian home-
services platforms), limited to gaps that can be closed internally —
no spending, legal approval, real merchants or provider activation.
Status truth remains [../PRODUCTION_CHECKLIST.md](../PRODUCTION_CHECKLIST.md);
this file records the comparison and the remaining internal backlog.

## Already present (real PostgreSQL stack, not demo)

- Discovery: bilingual (EN/TE) category catalogue, service search,
  pricing preview, quote-on-request honesty (no invented prices).
- Booking lifecycle: create, address book, schedule/reschedule, cancel,
  no-show, atomic first-valid-acceptance dispatch with offer expiry and
  re-dispatch, technician assignment, start, itemised quote with
  customer consent, completion, cash-on-completion confirmation,
  invoice/service record, private review, dispute, support requests
  with staff replies.
- Merchant: application/KYC queue, admin verification, services and
  pricing, coverage, availability, technicians/team, offers, jobs,
  analytics. Technician: assigned jobs, accept/start/quote/complete.
- Admin: verification, bookings, merchants, disputes, audit log,
  roles, health. Platform: email-code auth (fail-closed), notification
  inbox + preferences, WhatsApp contact verification (flags off),
  account deletion request, retention/erasure executor (gated off),
  PWA manifest/service worker/offline page, OpenAPI contract.

## Fixed in this audit

- Service search matched category names only, so natural queries such
  as "leak", "plumber", "air conditioner", "fridge", "washing machine"
  and "cockroach" returned no results. Search now matches names,
  EN/TE descriptions and curated synonyms, token by token, with
  regression tests (`src/test/public-surfaces.test.tsx`).
- Stale documentation claims reconciled to the checklist: README
  real-PostgreSQL CI status, `docs/README.md` overall percentage,
  checklist header brand/breakdown and Phase 08/17 figures, launch
  pack D-01/D-02/D-03/D-08/D-10/D-13 decision states and sequence,
  `PROGRESS.md` evidence banner, sitemap domain note.

## Implemented 2026-12-19 (internal completion batch)
Customer data export, rebook (full dispatch parity), public provider
profiles with aggregated real ratings, favourites (migration 014),
merchant earnings ledger (cash-confirmed, 0% pilot commission) and
admin/merchant CSV exports — API + UI + EN/TE + OpenAPI + tests.

## Implemented 2026-12-19 (remaining internal features)
In-app booking chat (migration 015, participant-only, unread counts,
push dispatch on new message), booking photo upload (016, magic-byte
validation, 5 MiB/10-per-booking, private local storage via
`FIXHUB24_PHOTO_STORAGE_DIR`, fail-closed 503 when unset), web push
(017, RFC 8291/8292 no new deps, VAPID env-gated fail-closed, service
worker push/notificationclick handlers), slot-capacity dispatch (018,
concurrent+daily merchant limits enforced in offer eligibility and
rechecked on accept). API + UI (customer/merchant/technician booking
views, merchant availability, notification settings) + EN/TE copy +
OpenAPI + tests. Real push delivery and photo storage need deploy-time
VAPID keys / storage dir (1% deployment slice); no live-DB proof yet.

## Former internal backlog (now implemented above and in prior batch)

Ordered by customer value; each is buildable without spend, legal
sign-off, real supply or providers, but is larger than a small fix and
needs its own tested change (API + UI + OpenAPI + EN/TE copy):

1. **Customer data export** — download own profile, addresses,
   bookings, reviews and support history (privacy-rights completeness;
   account deletion exists, export does not).
2. **Repeat booking / rebook** — one-tap re-request of a past service
   with the same address, and "request again" from booking history.
3. **Public provider profiles with aggregated ratings** — reviews are
   currently private; display needs aggregation, moderation rules and
   honest empty states (no invented ratings). Depends on real supply
   for content, not for the mechanism.
4. **In-app booking chat / masked contact** — customer↔merchant
   messages tied to a booking, without exposing personal numbers.
5. **Real photo upload on bookings** — issue/before/after photos on
   the real stack with size/type limits and private storage
   (currently not in launch scope per PRD-03).
6. **Web push notifications** — PWA push for offer/booking updates;
   in-app inbox and email exist, push does not. Needs VAPID keys in
   host env at deploy time, no paid provider.
7. **Favourites / saved providers** and saved-service shortcuts.
8. **Admin/merchant CSV exports** — bookings, merchants, disputes and
   audit log for operations and accounting hand-off.
9. **Merchant earnings ledger** — cash collected per job and any
   future commission record (pilot commission is decided 0%).
10. **Slot capacity awareness** — merchant-declared daily capacity so
    dispatch stops offering beyond capacity; needs merchant input
    model, no external dependency.

## Not internal — do not build around these blockers

- Coupons, referral rewards, service warranty/guarantee and
  cancellation-fee enforcement: money/policy decisions needing owner
  and counsel approval (LEG-01), not just code.
- Upfront fixed pricing, packages/add-ons and provider ranking by
  price/rating: need confirmed merchant pricing and real supply
  (OPS-01/OPS-02).
- Live technician ETA/GPS tracking: needs field devices, consent and
  privacy approval; directions links already exist.
- WhatsApp notifications, live email OTP, hosting/domain/TLS,
  staging drills, native Telugu review, pilot and launch GO: external
  blockers D-02/D-04/D-05/D-07/D-09/D-11/D-13/D-14 in the
  [launch readiness pack](../launch-readiness-pack.md).
- Native apps and online payments/escrow: post-launch by owner
  decision (LCH-03/LCH-04).

## Documentation gaps noted

- Dated phase sections in the production checklist (Phase 8/9/10A/
  theme) are historical snapshots with their then-current percentages;
  the header and decision-delegation section are current. Readers
  should not quote the historical sections as current status.
- The 183-check root register and `docs/matrices/` remain preserved
  planning detail under correction banners; where they disagree with
  the production checklist, the checklist wins.
