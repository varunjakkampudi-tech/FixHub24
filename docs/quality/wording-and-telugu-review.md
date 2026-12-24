# Wording standard and Telugu native-review list

Status: **phase 6B audit recorded 2026-12-18. Native Telugu review has
NOT been done.** This document is the hand-off list for a native
reviewer; nothing here claims translation quality, legal approval or
launch readiness. Launch status stays in the
[production checklist](../PRODUCTION_CHECKLIST.md) (I18N-01, I18N-02,
LEG-01).

## Canonical terms (English)

| Term | Use | Do not use |
| --- | --- | --- |
| FixHub24 | Product name, exact casing, also inside Telugu sentences | Fixhub24, Fix Hub 24, ఫిక్స్ హబ్ (drops the 24) |
| Viswatra | Parent brand | "Parent company" (legal form is unconfirmed) |
| Tanuku | Launch town, Andhra Pradesh | Any other spelling |
| Cash on completion | Customer-facing payment phrase; paid to the provider after the service is complete | Cash on delivery, (COD) in user copy. `COD` stays an internal/API abbreviation only |
| Verified provider | Customer-facing term for a business cleared to accept work | Verified merchant/professional in customer copy |
| Merchant | The business account/role and its workspace | As a synonym for technician |
| Technician | Merchant's field staff | Provider, when the assigned person is meant |
| Service record | Downloadable booking summary | Invoice, receipt, bill (it is explicitly not a tax invoice or payment receipt) |
| Policy draft | Every legal page until counsel approves final text | Policy, terms (unqualified), as if binding |
| Preview / illustrative / fictional | Preview-fixture surfaces only, clearly labelled (2026-12-24: visible DEMO/demo/sample labels replaced with preview/illustrative wording; code identifiers such as demo mode, routes and storage keys are unchanged) | Any production surface (public pages, real workspaces, service record); DEMO/demo/sample/placeholder wording anywhere user-visible |

British/Indian spelling in user copy: centre, labour, catalogue,
behaviour, neighbourhood, licence (noun). No owner personal name in UI,
examples or copy; generic example values only.

## What the phase 6B English audit covered

- All 631 keys in `src/features/fixhub24/locales.ts` plus
  `demo-copy.ts`, `location-copy.ts` and `communications-copy.ts`
  (EN/TE structural parity is enforced by
  `src/test/locale-parity.test.ts`, which now also guards the
  production keys below against demo/sample/preview wording and the
  canonical terms above).
- Inline EN/TE strings in the real workspaces (`real-*.tsx`,
  `support.tsx`, `account.tsx`, `shared.tsx`) and the public pages
  (`public.tsx`, `home.tsx`, `services.tsx`).
- Root docs: `README.md`, `CONTRIBUTING.md`, `SECURITY.md`,
  `CHANGELOG.md`, `docs/README.md`, `docs/PRODUCTION_CHECKLIST.md`.

Fixed in phase 6B (examples, not exhaustive): demo/preview wording
removed from production surfaces — service-areas, contact, cookies,
partners and FAQ copy, the legal pages (which previously reused a demo
quote note), and the real service-record download (previously labelled
"LOCAL DEMO"); per-policy draft scope copy added for terms, privacy,
cancellation, refund and merchant terms; "Verification center" →
"centre", "labor" → "labour"; `(COD)` removed from user copy; Telugu
brand restored to FixHub24 where the 24 was dropped; informal Telugu
imperatives (అంగీకరించు, ఆమోదించు, తాజా చేయి, పంపు, చేయి) made formal
(-ండి) to match the rest of the UI; నోటిఫికేషన్‌లు / సెట్టింగ్‌లు
spelling unified.

Preview surfaces keep their preview/illustrative/fictional labels on
purpose: the fixture must never look like a live booking, price or
provider. A guard test (`locale-parity.test.ts`) now rejects
DEMO/demo/sample/placeholder wording in every copy dictionary.

## Legal draft consistency (checked 2026-12-18)

All five legal routes (`/terms`, `/privacy`, `/cancellation-policy`,
`/refund-policy`, `/merchant-terms`) render the same draft banner
(`legalDraft` + `legalDesc` + `legalEntityPending`) and now each show
their own draft scope paragraph plus the shared cash-on-completion and
dispute notes. Consistency points verified:

- Every page says the legal entity name, registered address, GST
  details and grievance contact are **not approved yet**; no entity,
  GSTIN, address, fee, commission, cancellation charge, refund promise,
  retention period or response time is invented anywhere in the copy.
- Cash on completion is described identically on pricing, legal and
  booking surfaces: quote approved before work, cash paid to the
  provider after completion, no online payment collected, service
  record is not a tax invoice or payment receipt.
- Cancellation/refund drafts state no charge or refund is currently
  approved; merchant draft states no commission/fee is approved and
  applying guarantees neither approval nor jobs.
- This is a wording consistency check only. Counsel approval, entity
  and GST registration remain external blockers (LEG-01); the pages
  must stay labelled drafts until then.

## Telugu native-review list (priority order)

Reviewer: please confirm or rewrite each item in natural Tanuku/
West Godavari Telugu, keeping the canonical terms above. Money,
consent and safety items first — these block launch (I18N-02).

### P0 — money, consent, safety, legal

- Quote/cash consent: `bookingIApproveTheDisplayedPriceForCash`,
  `bookingApproveThePriceBeforeWorkStarts`,
  `bookingThisApprovesTheDisplayedPriceIfA`,
  `bookingYouApprovedTheDisplayedCashPriceIf`,
  `bookingIndicativeEstimateOnlyAcceptTheFinalProvider`,
  `bookingPartsMayBeQuotedSeparatelyPayThe`, `legalCashNote`,
  `pricingHowDesc`, `diffCodDesc`.
- Completion/payment truthfulness:
  `bookingThisConfirmsServiceCompletionOnlyItDoes`,
  `bookingCashCollectionStatusIsNotVerifiedThis`,
  `bookingThisIsAFixHub24ServiceRecordOnly`, `legalScopeRefund`.
- Legal drafts: `legalDraft`, `legalDesc`, `legalEntityPending`,
  `legalScopeTerms`, `legalScopePrivacy`, `legalScopeCancellation`,
  `legalScopeMerchant`, `legalDisputeNote`.
- Consent/privacy: WhatsApp consent paragraph in
  `src/features/fixhub24/account.tsx`, `cookieBannerDesc`,
  `deleteDesc`, account-deletion copy in `account.tsx`,
  `bookingAnExactLocationIsNeededToCheck`, `privacyOffer`.
- Safety: `check2` (isolate power), `safetyDesc`, support warning in
  `src/features/fixhub24/support.tsx` ("not an emergency service…").

### P1 — Telugu/English meaning drift (reconciled 2026-12-20)

Checked against `src/features/fixhub24/locales.ts` on 2026-12-20:
all ten entries below now match the English in source. Native-speaker

sign-off is still pending (I18N-02); source agreement is not approval.
  - `bookingOnlyVerifiedProvidersAcceptingWorkInYour` — fixed in
  source; previously Telugu talked about prices/availability instead
    of verified-only eligibility.
- `bookingAProviderConfirmsTheInspectionAndFinal` — fixed in source;
    previously Telugu dropped "unknown costs are not treated as zero".
- `bookingNoOnlinePaymentIsCollectedYouMust` — fixed in source;
    previously Telugu rephrased the consent requirement; it now states
  no online payment is collected.
- `bookingYourReviewIsStoredPrivatelyPublicDisplay` — fixed in
    source; previously Telugu said the review shows only in the account
    and omitted private storage / unavailable moderation.
- `bookingPricePreviewIsTemporarilyUnavailableTheProvider` — fixed
    in source; previously Telugu said approval "before the request".
- `bookingCouldNotLoadServicesAndSavedAddresses` — fixed in source;
  previously Telugu omitted saved addresses.
- `bookingLocationIsNotAvailableInThisBrowser` — fixed in source;
  previously Telugu said "this device", English says browser.
- `bookingRequestAHomeService` — fixed in source (2026-12-20);
  previously Telugu said "book a service"; a booking is a request
- `bookingThisIsARequestOnlyNotA` — fixed in source; previously
  Telugu for "confirmed appointment" read as verified time.

- `bookingCashPaidDirectlyToTheProviderAfter` — fixed in source;  previously Telugu was truncated and omitted "directly to the provider".  provider".

### P2 — terminology and register consistency

- Provider vocabulary mixes నిపుణుడు, సేవా ప్రదాత, ప్రదాత and
  transliterated ప్రొవైడర్ (`diffWhatsAppDesc`,
  `bookingWaitingForAProvider`, `bookingProviderAccepted`,
  `locationCopy.noProviders`). Pick one customer-facing term.
- Technician mixes సాంకేతిక నిపుణుడు (`technician`) with plain
  నిపుణుడు (`team`, `addTechnician`, category copy).
- Help vs support both render సహాయం (`help`, `support`,
  `localSupport`); support-as-noun elsewhere is మద్దతు
  (`bookingContactSupport`). Decide distinct labels.
- Quote is transliterated కోట్ in booking copy but ధర ప్రతిపాదన /
  ధర ఆమోదం elsewhere; pick one register.
- Email spelling: ఇమెయిల్ vs ఈమెయిల్ remnants; notification/settings
  ZWNJ forms were unified mechanically — confirm natural spelling.
- Register: `acceptingJobs` Telugu is first-person plural
  ("స్వీకరిస్తున్నాం") for a toggle label; `technicianSaved` uses
  honorific plural for a record; `refreshData` Telugu is a noun
  ("తాజా సమాచారం") for a Refresh button.
- Hero lines `hero1`–`hero3` split one sentence across three keys;
  confirm the Telugu word order reads naturally at every breakpoint.
- Category descriptions (`categories` in `locales.ts`), especially
  painting/cleaning, and `diffTitle`/`diffDesc` marketing lines.
- Inline Telugu in `real-merchant.tsx`, `support.tsx`, `account.tsx`
  and `shared.tsx` (functional-preview strip) — same review pass.

### How to close I18N-02

Record reviewer name/role (not in UI copy), date, and the commit that
applies corrections here and in the production checklist. Until that
evidence exists, I18N-02 stays BLOCKED and no document may claim
native review is done.

## Phase 7 batch B English audit (docs/README surfaces, 2026-12-18)

Scope: `README.md`, `docs/README.md`, `docs/engineering/`,
`docs/runbooks/` — the surfaces phase 6B did not re-check line by
line. Findings, in the order a reader meets them:

- `README.md` preview/illustrative labels are correct and intentional
  (illustrative image, preview-build screenshots, fail-closed diagram);
  no production claim hides behind them. One drift fixed: the support
  flow said "customer or merchant" — technicians can also raise
  support requests, matching the API role rule.
- `docs/engineering/api-foundation.md` was the stale surface: it
  still presented itself as current ("LOCAL DEMONSTRATION ONLY",
  a `demo/prices` endpoint that no longer exists, onboarding/support
  listed as unimplemented). It now carries a dated correction banner
  and is preserved as history, per repository documentation practice;
  its body was not rewritten.
- API-facing wording drift is recorded in the
  [error catalogue](../engineering/api-error-catalogue.md): OpenAPI
  `info.description` says "invoices" (canonical term: service
  record), `/invoice` paths and `INVOICE_NOT_FOUND` are historical
  identifiers needing an owner rename decision, and
  `laborEstimatePaise` keeps US spelling as a wire field. None of
  these reach customer copy, but they must not leak into it.
- Runbooks use "cash on completion" and "service record"
  consistently; no preview wording presents a drill or alert as
  already running — monitoring, backup drill and the new staging
  drill are all explicitly NOT RUN until a host exists.

## Telugu review — refined priorities (phase 7 batch B)

The P0/P1/P2 list above stands; batch B adds ordering and closure
rules so a native reviewer can work in three sittings without
re-deciding scope:

1. **Sitting 1 (launch-blocking):** all P0 money/consent/safety/legal
   keys, plus the API error messages a customer can actually see
   (`QUOTE_CHANGED`, `NO_ELIGIBLE_PROVIDER`, `BOOKING_STATE_CONFLICT`
   family, `RATE_LIMITED`, `INVALID_CODE` — see the error catalogue).
   API messages are English-only today; confirm the client shows
   localised copy keyed by `error.code`, never the raw English
   `message`, in Telugu mode.
2. **Sitting 2 (meaning drift):** the P1 list verbatim. Each item is
2. **Sitting 2 (meaning drift):** the P1 list above, reconciled
   against source on 2026-12-20 (all ten now match the English); the
   reviewer confirms or rewrites each item from the English.
3. **Sitting 3 (consistency):** P2 terminology/register, ending with
   one chosen customer-facing word each for provider, technician,
   support and quote, applied everywhere in the same commit.

Closure evidence per sitting: reviewer name/role (not in UI copy),
date, keys changed, and the commit. Partial sittings close only
their own items; I18N-02 stays BLOCKED until sitting 1 and 2 are
recorded, and no document may claim native review is done before
that evidence exists.
