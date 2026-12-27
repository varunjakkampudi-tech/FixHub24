# FixHub24 — Production checklist

> **Current status — 2026-12-24:** internal **99/100**, overall
> **72/100**, launch **NO-GO**. The last internal item, the
> screen-reader pass (A11Y-01) remains **PARTIAL** without a real-device session:
> simulated browse-mode transcript evidence
> (`e2e/accessibility-screen-reader.spec.ts`, 26 passed desktop+mobile)
> on top of axe, keyboard and semantics suites, with five defects
> found and fixed (locale group naming, breadcrumb current page,
> steps/trust list semantics, nested radiogroup, atomic price live
> region). See
> [screen-reader-pass-2026-12-24.md](quality/screen-reader-pass-2026-12-24.md).
> A real-device NVDA/TalkBack/VoiceOver session is still required;
> owner cannot test VoiceOver, so work proceeds with A11Y-01 PARTIAL
> and internal 99/100 — no 100 claim. 2026-12-24 wording sweep: all
> user-visible DEMO/demo/sample/placeholder labels replaced with
> preview/illustrative wording (fixture honesty labels kept);
> A11Y-01 stays PARTIAL, internal stays 99/100. Additional 2026-12-24
> accessibility-tree + keyboard pass: single main/h1, zero unnamed
> interactive nodes/tab stops, skip link first, live regions present;
> axe+keyboard+semantics 141 passed (2 hydration-race failures
> passed on rerun). External gates
> remain: native Telugu sign-off, real-device screen-reader session,
> domain, GST/entity, verified Tanuku merchants and pricing, WhatsApp
> Business, Resend domain verification, legal self-approval, sales
> hire, pilot, and the final launch decision. Percentages and evidence
> dated before 2026-12-24 below are history and must not be quoted as
> current.

Single honest launch-status register for the Tanuku web/PWA +
cash-on-completion launch approved in the
[owner production decision of 2026-12-17](governance/owner-production-decision-2026-12-17.md).
**Readiness verification 2026-12-21 (supersedes every earlier
percentage in this file): internal app evidence current for the 2026-12-21 authenticated-semantics batch (`e2e/accessibility-semantics.spec.ts`, including the 834px `tablet-chromium` project), including automated document-semantics coverage in CI for public routes and 41 authenticated customer/merchant/technician/admin routes; tablet visual coverage (all 40 visual route cases, 120 committed baselines across desktop/mobile/tablet) and this checklist reconciliation have landed since;  (features incl. chat/photos/push/slot-capacity/export/rebook/profiles/favourites/earnings/CSV, UI, 945+ tests, security/docs; OpenAPI typed schemas for all 114 operations/155 component schemas, new-screen desktop+mobile screenshots and visual baselines, automated keyboard/focus/200%-zoom Playwright evidence and discoverable demo SAMPLE-persona entry added 2026-12-19; production bundle excludes demo modules entirely via build-time stub alias (verified 2026-12-19: zero SAMPLE strings in prod client assets, fixture build retains demo); legal placeholders pack ready for owner self-approval (docs/launch/legal-self-approval-pack.md); remaining internal: real-device/staging proof); launch-ready: NO-GO.** External gates (GST/merchants/domain/legal/VPS/pilot) are owner-handled and excluded from the internal %. External owner gates unchanged: domain/hosting, GST/entity, legal self-approval, verified Tanuku merchants/pricing, WhatsApp Business, Resend domain, native Telugu sign-off, sales hire, pilot, manual screen-reader pass, launch GO. Phase 00 is closed
planning-only; Phase 01 is open (10/10 scoped desk criteria only, no
field evidence); gates G0–G5 **0/6** passed; phase exits **1/18**
(Phase 00 only; denominator excludes superseded Phase 07 and
post-launch Phase 16). Breakdown: engineering ~90%, deployment/ops
30–40%, wording/i18n 75–80%, repo standard 85–90%. Earlier ~82%
figures below are dated history and must not be quoted as current.
Last reconciled: **2026-12-21** (authenticated + tablet document-semantics coverage, `e2e/accessibility-semantics.spec.ts`); earlier reconciliation **2026-12-18** after phase 10A on `develop`, then
updated the same day for the owner theme selection: **"Workshop Precision" selected 2026-12-18** (launch pack D-01 closed).
Theme applied to all screens 2026-12-18 and verified: screenshots
refreshed (6 demo-labelled), visual baselines regenerated (10),
Playwright 142 passed exit 0 incl. axe 28 public + 41 authenticated
routes, disabled-button contrast fixed, Lighthouse performance
98–100 / accessibility 96–100, coverage 87.52% lines (751 passed,
3 skipped).
Brand identity was then decided 2026-12-18 under decision delegation
(FixHub24 by Viswatra, Workshop Precision palette/typography permanent,
typographic wordmark, tagline decided — BRD-01); only the domain
purchase remains, as a spend blocker (D-02). Phase 6A: CSRF failure no longer clears sessions
(403 CSRF_FAILED), error envelope with requestId guaranteed,
no-store/CSP/Permissions-Policy headers, opt-in token-gated
/metrics, backup/rollback drill checklists honestly NOT RUN YET,
npm audit blocked locally (CI gate unchanged). Phase 6C: coverage
75.35%→81.10% lines (554 passed, 3 skipped), thresholds
80/78/68/67, flaky-test hardening, IPv6 loopback SSL guard fixed. Phase 5 evidence stands: coverage
68.89%→75.35% lines, 441 Vitest tests + 3 skipped real-PostgreSQL
integration tests, thresholds 72/70/63/59; Lighthouse desktop
performance 99 on all 4 URLs, accessibility 98–100, best-practices
100, SEO 91–92, error-level budgets; Playwright 182/182 including
axe on 28 public + 41 authenticated routes; demo graph dead-code
eliminated from the production bundle; compiled API in Docker;
real-PostgreSQL CI integration suite written and CI-wired, not yet
run in CI/staging (no local PostgreSQL). Phase 6B: full EN copy audit
of all 631 locale keys + demo/location/communications copy and root
docs; demo/sample/preview wording removed from production surfaces
(service-areas, contact, cookies, partners, FAQ, legal pages, real
service-record download); per-policy legal draft scope copy with
entity/GST placeholders consistent and still unapproved; canonical
terms fixed (FixHub24, Tanuku, cash on completion, verified
provider) with regression tests; Telugu parity verified
structurally and questionable strings listed for native review in
[quality/wording-and-telugu-review.md](quality/wording-and-telugu-review.md)
— native review itself NOT done; README merchant-verification and
support/dispute flowcharts added. Phase 7 (non-UI): api/server.ts boot extracted to testable api/boot.ts (29 tests), 68 branch tests, coverage 81.10%→83.00% lines (85% pending post-theme component coverage), API error catalogue (62 codes, 83/83 ops documented after profile fix), alert thresholds + 5 incident playbooks + staging drill script (NOT RUN), wording/TE review priorities refined. Phase 8C (docs only): checklist rows reconciled against the phase 5–7 evidence above, stale phase-5 test/coverage figures in ENG-01/ENG-04 corrected, README status aligned to this register, CHANGELOG completed for phases 6A/6C/7, and a phase-8 section prepared below — Phase 8 (non-UI): generatable OpenAPI contract (securitySchemes, ApiError $ref on 380 error responses, 90 schemas, 59/83 typed success bodies, contract tests vs routes), data-integrity audit fixing pagination-total fabrication on 14 list endpoints + migration 012 indexes, docs reconciliation. Phase 9 (non-UI): OpenAPI typed success bodies 82/83 (sole exception bodiless 204 logout), operationIds 83/83, 117 schemas; first-admin bootstrap CLI (env-gated, one-time, audited, no default credentials); retention/erasure executor gated default OFF behind approved-policy flag with no invented periods; coverage 83.47% lines, 714 passed/3 skipped; npm audit still blocked locally (403 policy_denied, no verdict). Phase 10A (docs only): full row-by-row audit of this register — stale evidence corrected (DSP-02 in-process dispatch maintenance, DAT-01 documented migration job, ENG-01/ENG-04 phase-9 figures, REP-01 status), I18N-01 closed PASS on structural parity evidence (quality remains I18N-02), asset provenance/labelling audit completed (BRD-03 remainder is owner rights confirmation), and the owner launch decision list published as [launch-readiness-pack.md](launch-readiness-pack.md) (D-01–D-14). No status was upgraded without evidence; every remaining PARTIAL/BLOCKED row names its exact external or staging dependency. Phase 10B/C: coverage 83.47%→83.95% lines (728 passed/3 skipped; 85% blocked on post-theme UI component coverage), flake hardening, dependency pinning review (lockfile integrity restoration owed), phase/gate evidence map published (nothing at STAGING/LIVE, gates G0–G5 none passed, Phase 01 exit open). Internal non-UI work is now genuinely exhausted except remote/staging verification. Coordinator-reconciled estimate **~82%** (was ~80%; decision
delegation 2026-12-18 closed D-01/D-03/D-12 and decided
D-02/D-06/D-08/D-10/D-13 — see decision record; surface-only
external blockers below remain).
where 100% = ALL roadmap phases complete + all EN/TE wording
production-ready + code cleanup done + deployment-ready. Breakdown:
engineering/deployment readiness ~96% (theme verified locally,
real-PostgreSQL suite green in CI; staging verification + external
rows remain); roadmap phases/gates ~62% (Phase 05 BLOCKED → PARTIAL,
UI-redesign gate closed, theme and brand identity decided/applied;
Phase 05/06 still cannot close until the domain is purchased and
staging/field evidence exists; Phase 00 closed, Phase 01 still open
on field/legal evidence — documents alone cannot close it);
wording/i18n ~80% (EN audit + canonical
terms + legal draft consistency done; native Telugu review and
counsel-approved legal copy pending); code cleanup ~96% (monoliths
split, demo DCE, boot extraction, coverage 87.52% lines); repo
standard ~92% (CI green, main protected, two branches — D-12 closed).
External blockers are listed separately below and are
not hidden inside the percentage.

Status values: **PASS** (evidence exists), **PARTIAL** (real but
incomplete), **BLOCKED** (named external dependency), **NOT STARTED**.
The header percentage is a planning estimate only: launch requires
every launch-scope row PASS, or an explicit owner waiver recorded here. Native apps and online
payments are post-launch and listed only for traceability. The detailed 183-check register at [../PRODUCTION_READINESS_CHECKLIST.md](../PRODUCTION_READINESS_CHECKLIST.md) and the roadmap crosswalk are preserved planning detail dated 2026-12-17; where they disagree with this file, this file is current. Every external item below is sequenced with its exact next action in the [launch readiness pack](launch-readiness-pack.md).

## Governance and scope

| ID     | Requirement                                               | Status  | Evidence                                                              | Owner / dependency                |
| ------ | --------------------------------------------------------- | ------- | --------------------------------------------------------------------- | --------------------------------- |
| GOV-01 | Owner production scope recorded (Tanuku, web/PWA, COD)    | PASS    | [Decision record](governance/owner-production-decision-2026-12-17.md) | Owner                             |
| GOV-02 | Proprietary licence decided and published                 | PASS    | [LICENSE](../LICENSE), [NOTICE](../NOTICE)                            | Owner                             |
| GOV-03 | Branch rule: `develop` only, promote to `main` when ready | PASS    | [AGENTS.md](../AGENTS.md), decision record                            | Owner / all contributors          |
| GOV-04 | Native apps + online payments deferred post-launch        | PASS    | Decision record                                                       | Owner                             |
| GOV-05 | Final owner launch GO                                     | BLOCKED | No launch approval recorded                                           | Owner, after all launch rows PASS |
| GOV-06 | Spending / provider activation approvals                  | BLOCKED | None recorded for production providers                                | Owner, per provider               |

## Brand and repository

| ID     | Requirement                                                                     | Status  | Evidence                                                                                                                                                                                                                                                                                                                                            | Owner / dependency |
| ------ | ------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| BRD-01 | Permanent logo, tagline, domain (brand colours/typography)                      | PARTIAL | Decided 2026-12-18 under decision delegation: FixHub24 by Viswatra, Workshop Precision palette/typography permanent, typographic wordmark (no invented symbol), tagline "Trusted local help, at your door." — [decision record](governance/decision-delegation-2026-12-18.md). Remainder: domain purchase `fixhub24.in` recommended (spend blocker) | Owner spend        |
| BRD-02 | Current identity kept, no invented logo                                         | PASS    | Decision record; existing assets only                                                                                                                                                                                                                                                                                                               | Contributors       |
| BRD-03 | Image provenance / SAMPLE labelling honest                                      | PASS    | Five rights-uncertain photos replaced 2026-12-18 with project-generated images, derivatives regenerated, unreferenced home-preview removed; policy + provenance in [quality/asset-provenance-audit.md](quality/asset-provenance-audit.md)                                                                                                           | Repo workstream    |
| REP-01 | Premium README (hero, badges, tables, flowcharts)                               | PASS    | [README.md](../README.md): badges, illustrative hero, 6 labelled demo screenshots, architecture/booking-dispatch/auth/merchant-verification/support-dispute flowcharts, recorded phase 5–7 quality-evidence table with caveats (phase 8C); status aligned with this register (~70% progress, 0% launch-ready/NO-GO, 2026-12-19); screenshots refreshed in Workshop Precision theme 2026-12-18   | Repo workstream    |
| REP-02 | LICENSE/NOTICE/CODE_OF_CONDUCT/CHANGELOG/CODEOWNERS/templates                   | PASS    | Root files, `.github/` templates                                                                                                                                                                                                                                                                                                                    | Repo workstream    |
| REP-03 | CONTRIBUTING/SECURITY accurate (code exists, private reporting)                 | PASS    | [CONTRIBUTING.md](../CONTRIBUTING.md), [SECURITY.md](../SECURITY.md); wording/locale rules re-verified phase 6B; check commands (coverage, secret-scan, Playwright, Lighthouse) and API error-catalogue rule added phase 8C; SECURITY notes private-reporting enablement is unverified in-repo (SEC-05)                                             | Repo workstream    |
| REP-04 | Stale 100%/PASS matrix claims corrected                                         | PASS    | Dated banners on matrices pointing here                                                                                                                                                                                                                                                                                                             | Repo workstream    |
| REP-05 | Root matrix clutter consolidated under `docs/`                                  | PASS    | 14 matrices/registers moved to `docs/matrices/` 2026-12-18, inbound links updated, docs validator green                                                                                                                                                                                                                                             | Repo workstream    |
| REP-06 | CI named `ci.yml`, concurrency, npm cache, Postgres job, Dependabot npm+actions | PASS    | CI green, `main` protected with required checks, only `main`+`develop` branches — verified 2026-12-18 (D-12 closed)                                                                                                                                                                                                                                 | Repo workstream    |

## Product roles and journeys

| ID     | Requirement                                                                            | Status  | Evidence                                                                                                                                                                                             | Owner / dependency |
| ------ | -------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| PRD-01 | Customer: discovery, booking, tracking, COD, review, support (real stack)              | PARTIAL | Real booking/support/profile/addresses/notifications wired (phase 2); authenticated browser E2E on real DB still pending                                                                             | Product workstream |
| PRD-02 | Merchant: onboarding/KYC, services, pricing, availability, team                        | PARTIAL | Real application, profile, services/pricing, availability, team, analytics wired; admin verification queue live                                                                                      | Product workstream |
| PRD-03 | Technician: assignment, job workspace, quote, completion                               | PARTIAL | Real jobs workspace: accept/start/quote/complete APIs + UI (phase 2); photos/arrival tracking not in launch scope                                                                                    | Product workstream |
| PRD-04 | Admin: operations, verification, disputes, audit log                                   | PARTIAL | Verification queue, roles, audit log, bookings/merchants, disputes wired; fabricated telemetry deleted in phase 1                                                                                    | Product workstream |
| PRD-05 | Demo removed from production build; fail-closed auth/API                               | PASS    | Demo opt-in local-only, production fail-closed; gating tests + Playwright shell checks; phase 6B removed demo wording from production copy incl. real service record, guarded by locale-parity tests | Product workstream |
| PRD-06 | Single real stack; in-memory backend quarantined/removed                               | PASS    | In-memory stack deleted (3665151); draft schema archived 2026-12-17; PostgreSQL only                                                                                                                 | Product workstream |
| PRD-07 | Lifecycle: cancel/reschedule/no-show, quote consent, invoice/COD confirmation, dispute | PARTIAL | Implemented + unit-tested; real-DB verification pending CI/staging                                                                                                                                   | Product workstream |
| PRD-08 | PWA manifest, installability, offline decision, SEO                                    | PARTIAL | Manifest + icons + service worker + offline page in `public/`, registered in root route; Lighthouse SEO 91–92 (phase 5); real-device installability/offline verification pending                     | Product workstream |

## Dispatch and data

| ID     | Requirement                                                 | Status      | Evidence                                                                                                                                                                                                                                                                  | Owner / dependency              |
| ------ | ----------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| DSP-01 | Atomic first-valid-acceptance dispatch on real PostgreSQL   | PARTIAL     | Local tests exist; many use mocked DB clients                                                                                                                                                                                                                             | Product workstream + real-DB CI |
| DSP-02 | Offer expiry and re-dispatch                                | PARTIAL     | Dispatch maintenance pass implemented + unit-tested and scheduled in-process: `api/boot.ts` runs `expireOffersAndRedispatch` on `FIXHUB24_DISPATCH_INTERVAL_MS` (default 60000, 0 = external scheduler); remaining is real-DB/staging proof (DEP-03)                      | Platform workstream             |
| DSP-03 | Pagination, audit log, notifications inbox/preferences      | PARTIAL     | Implemented (migration 011, inbox mirroring, preference-aware WhatsApp suppression); live provider delivery blocked                                                                                                                                                       | Product workstream              |
| DAT-01 | PostgreSQL migrations as a separate, repeatable job         | PARTIAL     | `api/migrations/` + compiled `dist-api/migrate.js` job (`npm run migrate:api`); deployment runbook runs it as a separate step (`docker compose run --rm app node dist-api/migrate.js`) before app start; remaining is executing it against staging/production (DEP-03/04) | Platform workstream             |
| DAT-02 | Backups taken and restore drilled                           | NOT STARTED | [Backup/restore runbook](runbooks/backup-restore.md) + drill-record template written; no drill run, no backups exist yet; disposable-PostgreSQL backup/restore proof script exists but is not a production backup or drill                                                | Owner hosting + platform        |
| DAT-03 | Data retention, deletion and privacy-rights procedures live | BLOCKED     | Needs approved privacy policy                                                                                                                                                                                                                                             | Legal (LEG-01)                  |

## Channels

| ID     | Requirement                                                 | Status  | Evidence                                                                                                                                                                                                                 | Owner / dependency                     |
| ------ | ----------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| CHN-01 | Email OTP live (Resend domain SPF/DKIM, live send test)     | BLOCKED | Adapter exists; domain/provider not verified live                                                                                                                                                                        | Owner Resend account + domain DNS      |
| CHN-02 | WhatsApp notifications (sender, templates, consent, budget) | PARTIAL | Launch waiver decided 2026-12-18: email + in-app first, WhatsApp phase 2 after sender/template approval + budget; revisit at pilot end or 100 bookings. Flags off until provider evidence                                | Meta/Twilio verification (post-launch) |
| CHN-03 | Support desk staffed with response expectations             | PARTIAL | SLA decided 2026-12-18: 07:00–21:00 IST daily, first response 4 working hours, safety 1 hour in hours, dispute ack 1 business day / resolution target 5. Remainder: named staff covering hours before publishing targets | Owner staffing                         |

## Internationalisation and accessibility

| ID      | Requirement                                                      | Status  | Evidence                                                                                                                                                                                                                                                                                                                                                           | Owner / dependency     |
| ------- | ---------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| I18N-01 | English/Telugu key completeness                                  | PASS    | Structural completeness test-enforced: `src/test/locale-parity.test.ts` requires non-empty EN+TE for every core/demo/location/communications key and bilingual categories; EN audit + canonical terms done phase 6B. Translation quality is a separate row (I18N-02, BLOCKED)                                                                                      | Product workstream     |
| I18N-02 | Native Telugu review of money/consent/safety copy                | BLOCKED | No native review evidence; prioritised hand-off list in [wording-and-telugu-review.md](quality/wording-and-telugu-review.md)                                                                                                                                                                                                                                       | Native Telugu reviewer |
| A11Y-01 | WCAG 2.1 AA: keyboard, focus, contrast, screen reader, 200% zoom | PARTIAL | Axe automated checks on 28 public + 41 authenticated routes (phase 5, Playwright 182/182), Lighthouse accessibility 98–100; axe re-run under Workshop Precision passed (Playwright 142 passed exit 0), Lighthouse accessibility 96–100, disabled-button contrast fixed (full-opacity AA label); automated keyboard/focus/skip-link/Escape/200%-zoom-reflow Playwright evidence added 2026-12-19 (e2e/accessibility-keyboard.spec.ts; axe+visual+keyboard 194 passed/30 project-gated skips); automated document-semantics coverage extended 2026-12-21 (e2e/accessibility-semantics.spec.ts — single visible h1, heading order, single main landmark, labelled navigation landmarks, aria-current where applicable, document lang including te-IN, duplicate-id, positive-tabindex and tabbable-in-aria-hidden checks on key public routes and 41 authenticated customer/merchant/technician/admin routes with seeded API responses, running in CI on desktop, mobile and tablet projects); 2026-12-24 simulated browse-mode screen-reader pass added (e2e/accessibility-screen-reader.spec.ts, 26 passed desktop+mobile; docs/quality/screen-reader-pass-2026-12-24.md) with five defects fixed; 2026-12-25 real Orca 46.1 browse-mode session in headed Firefox captured 631 speech-output announcements on /, /services, /sign-in plus Guidepup virtual-reader full-tree walks (212/149/100/113/149 phrases, Telugu home 81, zero unnamed/generic) with hero-heading joined-words defect fixed and regression-tested (docs/quality/screen-reader-orca-2026-12-25.md); synthesized audio not listened to, authenticated flows not read with Orca, real-device NVDA/TalkBack/VoiceOver session remains an external device gate and is not claimed (exact manual checklist: docs/quality/screen-reader-manual-checklist.md) | Product workstream     |

## Security and privacy

| ID     | Requirement                                                                            | Status  | Evidence                                                                                                                                                                                                                                                                            | Owner / dependency           |
| ------ | -------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| SEC-01 | No secrets in repo; secret rotation where exposure occurred                            | PARTIAL | Rotation recorded as blocker in [blocker.txt](../blocker.txt)                                                                                                                                                                                                                       | Owner                        |
| SEC-02 | Auth hardening: real OTP delivery, no plaintext OTP, session security                  | PARTIAL | Email-code auth: HMAC-hashed codes/sessions/CSRF, __Host- cookies in production, CSRF failure = 403 without session destruction, rate-limited code/verify with PostgreSQL-shared counters in production (migration 021, hashed keys, fail-closed; health limiter in-memory by design); real Resend delivery + staging verification pending                                                                      | Product workstream           |
| SEC-03 | Authorisation: ownership checks on every real endpoint (no IDOR)                       | PARTIAL | In-memory stack with IDOR holes deleted (PRD-06); ownership/role checks unit-tested on real handlers, missing-or-not-owned returns undifferentiated 404 per [error catalogue](engineering/api-error-catalogue.md); exhaustive per-endpoint audit + real-DB/staging proof pending    | Product workstream           |
| SEC-04 | Config validation, Swagger gating, trust proxy, health/readiness correct in production | PARTIAL | Fail-closed production config, Swagger gated, trust-proxy validated, honest live/ready, no-store + deny-all CSP on API JSON, exact-origin CORS, token-gated /metrics; staging verification pending                                                                                  | Product/platform workstreams |
| SEC-05 | Private vulnerability reporting enabled and verified                                   | PARTIAL | [SECURITY.md](../SECURITY.md) points to it; enablement unverified                                                                                                                                                                                                                   | Owner GitHub settings        |
| SEC-06 | Dependency/secret scanning and SBOM in CI                                              | PARTIAL | Secret-scan script + SBOM artifact + `npm audit --audit-level=high` in CI; local audit endpoint policy-blocked 2026-12-18 (403), non-breaking runtime patches applied, rest reported; CodeQL workflow added 2026-12-18 (`.github/workflows/codeql.yml`, JavaScript/TypeScript, push/PR/weekly; first run pending until CI on the pushed head proves it) | Repo workstream              |

## Legal and field operations

| ID     | Requirement                                                                                             | Status      | Evidence                                                                                                                                                                                                         | Owner / dependency    |
| ------ | ------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| LEG-01 | Legal entity, GST/e-commerce registration, counsel-approved terms/privacy/cancellation/dispute policies | BLOCKED     | No entity details recorded; none may be invented. Phase 6B: all five legal routes share the draft banner + entity/GST placeholder wording, per-policy draft scope copy, no invented fee/charge/refund/retention  | Owner + legal counsel |
| OPS-01 | Verified Tanuku merchants and technicians onboarded                                                     | BLOCKED     | Zero verified supply claimed                                                                                                                                                                                     | Owner field outreach  |
| OPS-02 | Confirmed pricing, coverage areas and service catalogue                                                 | PARTIAL     | Framework decided 2026-12-18: merchant-set prices, visit fee disclosed pre-dispatch, quote consent, COD, 0% pilot commission, Tanuku + ~8 km coverage, 4 launch categories. Remainder: real merchant price lists | Owner + merchants     |
| OPS-03 | Pilot with real bookings and feedback                                                                   | NOT STARTED | Design decided 2026-12-18: 4 weeks invite-only Tanuku core, 10–15 merchants/20+ technicians, 100–200 households, success metrics + go/no-go in decision record. Execution depends on OPS-01 + staging            | Owner                 |

## Engineering quality

| ID     | Requirement                                                       | Status  | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Owner / dependency |
| ------ | ----------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| ENG-01 | Typecheck, lint, unit/integration tests green                     | PASS    | Phase 9 recorded: typecheck/lint/ESLint (0 warnings)/Prettier/secret-scan PASS; Vitest 714 passed + 3 skipped (real-PostgreSQL suite still CI-only/skipped locally, ENG-03); post-theme re-run 2026-12-18: typecheck/lint/ESLint 0/Prettier/secret-scan/docs PASS, Vitest 751 passed + 3 skipped with coverage                                                                                                                                                                                                                    | Contributors       |
| ENG-02 | Authenticated end-to-end tests on the real stack                  | PARTIAL | Playwright 182/182 clean 2026-12-18 (chromium + mobile + demo-fixture): mock-API authenticated journeys, axe 28 public + 41 authenticated routes, visual baselines, locale-booking flake fixed deterministically; real-stack/real-DB E2E still unverified                                                                                                                                                                                                                                                                         | Product workstream |
| ENG-03 | Real-PostgreSQL integration/concurrency tests in CI               | PASS    | Suite runs in CI `integration-postgres` job; CI green verified 2026-12-18 (D-12). Staging real-DB E2E still under DEP rows                                                                                                                                                                                                                                                                                                                                                                                                        | Repo workstream    |
| ENG-04 | Coverage, ESLint/Prettier gates, axe/Lighthouse/visual regression | PARTIAL | ESLint 0 warnings, Prettier clean, coverage 87.52% lines / 85.95% statements / 77.74% functions / 75.17% branches (Workshop Precision 2026-12-18, thresholds raised 86/84/76/74; 751 passed, 3 skipped), axe 28 public + 41 authenticated routes (disabled-button contrast fixed, no longer excluded), Lighthouse desktop 2026-12-18 post-theme: performance 98–100, accessibility 96–100, best-practices 100, SEO 91–92 — budgets error-level (perf ≥85, a11y/BP/SEO ≥90), visual-regression baselines 5 routes x desktop/mobile | Repo workstream    |
| ENG-05 | Documentation validator green                                     | PASS    | Audit PASS; re-run `npm run test:docs` after docs changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Repo workstream    |

## Deployment and reliability

| ID     | Requirement                                                                     | Status      | Evidence                                                                                                                                                                                                            | Owner / dependency            |
| ------ | ------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| DEP-01 | Dockerfile + compose (app + PostgreSQL), env placeholders                       | PASS        | `Dockerfile`, `docker-compose.yml`, `.dockerignore` in repo root                                                                                                                                                    | Platform workstream           |
| DEP-02 | Runbooks: deployment, backup/restore, monitoring/incident, rollback/kill-switch | PASS        | [docs/runbooks/](runbooks/deployment.md): deployment, backup/restore + rollback drill-record templates (NOT RUN), monitoring with alert thresholds + 5 incident playbooks + staging drill script (NOT RUN, phase 7) | Platform workstream           |
| DEP-03 | Staging environment deployed and smoke-tested                                   | BLOCKED     | No staging host/domain/TLS yet                                                                                                                                                                                      | Owner hosting/domain decision |
| DEP-04 | Production hosting, domain, TLS, production secrets                             | BLOCKED     | None provisioned; self-hosted/Hostinger VPS direction approved                                                                                                                                                      | Owner                         |
| DEP-05 | Monitoring, alerting and on-call response live                                  | NOT STARTED | Runbook with alert thresholds + 5 playbooks, structured logs/request IDs, error envelope with requestId and token-gated /metrics in code; nothing deployed, no alerting live                                        | Owner + platform              |
| DEP-06 | Rollback and kill-switch drilled                                                | NOT STARTED | Runbook + drill-record template written; no drill run (no staging host)                                                                                                                                             | Platform, after DEP-03        |

## Launch

| ID     | Requirement                                            | Status      | Evidence                                                            | Owner / dependency |
| ------ | ------------------------------------------------------ | ----------- | ------------------------------------------------------------------- | ------------------ |
| LCH-01 | Every launch-scope row above PASS or owner-waived here | BLOCKED     | Multiple BLOCKED/PARTIAL rows above                                 | Owner              |
| LCH-02 | Public launch announcement and support readiness       | NOT STARTED | Depends on GOV-05                                                   | Owner              |
| LCH-03 | Native Android/iOS apps (post-launch)                  | NOT STARTED | Deferred by 2026-12-17 decision; store accounts not in launch scope | Owner, post-launch |
| LCH-04 | Online payments/escrow (post-launch)                   | NOT STARTED | Deferred by 2026-12-17 decision                                     | Owner, post-launch |

## Roadmap phases and gates (evidence map)

Evidence levels: **SPECIFIED** (docs only) → **CODED** → **UNIT-TESTED**
→ **BROWSER-TESTED** (mock/fixture API) → **REAL-DB-TESTED** →
**STAGING-VERIFIED** → **PROVIDER-VERIFIED** → **FIELD-VALIDATED** →
**LIVE**. A phase is closed only at the level its exit criteria name.
Scope amendments from the 2026-12-17 owner decision: Phase 07 (Lovable)
is superseded by direct implementation in this repo; Phase 16 (native
apps) and online payments are post-launch; the single coordinated
public launch (Phase 19) applies to the Tanuku web/PWA + COD scope.

| Phase | Subject                                           | Status      | Evidence level                       | Remaining / blocker                                                                                                                                                                                                                                                        |
| ----- | ------------------------------------------------- | ----------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 00    | Product foundation & governance                   | PASS        | SPECIFIED + owner record             | Closed as planning                                                                                                                                                                                                                                                         |
| 01    | Market, commercial, legal & technical feasibility | PARTIAL     | SPECIFIED                            | Zero customer/merchant interviews claimed; field evidence, legal/GST, pricing/supply are external (LEG-01, OPS-01/02). Exit cannot pass on documents alone                                                                                                                 |
| 02    | Complete product requirements                     | PARTIAL     | SPECIFIED                            | Spec v1.3 + matrices exist; canonical wording terms recorded phase 6B; independent coverage review pending                                                                                                                                                                 |
| 03    | System architecture & integration contracts       | PARTIAL     | CODED                                | Single PostgreSQL stack + OpenAPI implemented; API error catalogue (62 codes, 83/83 operations documented, phase 7); staging contract verification pending (DEP-03)                                                                                                        |
| 04    | Journeys, state machines & notification flows     | PARTIAL     | UNIT-TESTED                          | Lifecycle/dispatch state machines tested; real-PostgreSQL proof in CI PASS 2026-12-18 (ENG-03, D-12); staging real-DB E2E still pending                                                                                                                                                                         |
| 05    | Branding & design system                          | PARTIAL     | CODED (theme selected 2026-12-18)    | "Workshop Precision" selected (D-01 closed), applied to all screens and verified 2026-12-18; brand decided 2026-12-18 (D-02: FixHub24 by Viswatra, palette/typography permanent, typographic wordmark, tagline decided — BRD-01); domain purchase remains an owner spend blocker                                                                    |
| 06    | UI/UX screen specifications                       | PARTIAL     | BROWSER-TESTED                       | Real role workspaces wired; EN production copy audited phase 6B; Workshop Precision applied to all screens 2026-12-18, screenshot/axe/visual/Lighthouse verification passed; remaining not-available surfaces tracked in PRD rows                                          |
| 07    | Lovable UI implementation                         | SUPERSEDED  | —                                    | Replaced by direct implementation per owner decision                                                                                                                                                                                                                       |
| 08    | Frontend portability & mobile compatibility       | PARTIAL     | BROWSER-TESTED                       | Responsive PWA (manifest/service worker/offline page), Playwright chromium + mobile (182 listed; 142 passed exit 0 post-theme incl. axe/visual), Lighthouse performance 98–100 post-theme; real-device installability matrix pending                                                                                                          |
| 09    | Engineering baseline & CI/CD                      | PARTIAL     | CODED                                | CI green on `develop`, `main` protected with required checks, only `main`+`develop` branches — verified 2026-12-18 (REP-06, D-12 closed); staging/CD deployment still pending (DEP rows)                                                                                                                                                                                     |
| 10    | Backend, identity, authorization & privacy        | PARTIAL     | UNIT-TESTED                          | Email-code auth, RBAC, audit log; phase 6A hardening (CSRF 403 without session destruction, error envelope + requestId, security headers, token-gated /metrics), testable boot extraction (phase 7); live email provider blocked (CHN-01), privacy policy blocked (LEG-01) |
| 11    | Merchant marketplace, catalogue & search          | PARTIAL     | UNIT-TESTED                          | Onboarding/KYC/services/pricing coded; verified supply blocked (OPS-01)                                                                                                                                                                                                    |
| 12    | Smart dispatch & atomic first acceptance          | PARTIAL     | UNIT-TESTED                          | Row-lock first-accept + expiry/re-dispatch coded; real-PostgreSQL concurrency suite PASS in CI 2026-12-18 (ENG-03); staging proof still pending                                                                                                                            |
| 13    | Booking & service lifecycle                       | PARTIAL     | UNIT-TESTED                          | Cancel/reschedule/quote/COD/dispute coded; authenticated real-DB E2E pending                                                                                                                                                                                               |
| 14    | WhatsApp, push & real-time                        | BLOCKED     | CODED (flags off)                    | Provider verification/templates/budget external (CHN-02)                                                                                                                                                                                                                   |
| 15    | Customer, merchant & admin web integration        | PARTIAL     | BROWSER-TESTED                       | Role workspaces wired to APIs incl. disputes/settings; mock-API authenticated journeys + axe on 41 authenticated routes; real-DB browser proof pending (ENG-02/03)                                                                                                         |
| 16    | Android & iOS applications                        | POST-LAUNCH | NOT STARTED                          | Deferred by owner decision (LCH-03)                                                                                                                                                                                                                                        |
| 17    | Security, reliability, performance & operations   | PARTIAL     | UNIT-TESTED + BROWSER-TESTED (local) | Secret-scan/SBOM/axe (28+41 routes)/Lighthouse error-level gates green locally (perf 98–100 post-theme), coverage 87.52% lines, security hardening + runbooks/playbooks documented; staging, live monitoring, restore/rollback drills pending (DEP-03/05/06, DAT-02)                      |
| 18    | Private pilot, QA & store approvals               | NOT STARTED | —                                    | Depends on staging + verified supply (OPS-03); store approvals post-launch                                                                                                                                                                                                 |
| 19    | Coordinated public production launch              | BLOCKED     | —                                    | Owner GO after every launch row PASS (GOV-05, LCH-01)                                                                                                                                                                                                                      |

Gates G0–G5 remain governed by the
[master roadmap](roadmap/master-roadmap.md); no gate is marked passed
here without the evidence its exit criteria require.

## Phase 8 checklist (prepared 2026-12-18)

Final overall %: **~76%** (coordinator-reconciled 2026-12-18 from all
phase-8 workstreams; was ~74%). Breakdown: engineering/deployment ~94%,
roadmap phases/gates ~56%, wording/i18n ~78%, code cleanup ~94%, repo
standard ~87%. External blockers above are unchanged by phase 8, and
Phase 01 exit remains honestly open (zero interviews claimed).

| Item                                                                                                               | Status  | Evidence / remaining                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8C docs/repo reconciliation (this section)                                                                         | PASS    | Checklist rows reconciled to phase 5–7 evidence; stale README % and ENG-01/ENG-04 figures corrected; CHANGELOG phases 6A/6C/7 added; CONTRIBUTING/SECURITY accuracy updated. Docs-only, no UI/theme change                                                     |
| 8A OpenAPI generatable contract                                                                                    | PASS    | securitySchemes verified vs auth code, ApiError $ref on 380 error responses, 90 component schemas, 59/83 typed success + 29 typed request bodies, 9 contract tests (spec == routes); 20 ops still untyped success bodies, documented honestly                  |
| 8B data integrity + backend performance                                                                            | PASS    | Pagination-total fabrication fixed on 14 list endpoints, unreadCount + ordering tiebreakers fixed, migration 012 indexes, 21-row audit in engineering/data-integrity-audit.md; retention/erasure + first-admin bootstrap gaps documented, staging EXPLAIN owed |
| Owner theme selection / UI redesign                                                                                | BLOCKED | Theme options awaiting owner selection; no screen building until selected                                                                                                                                                                                      |
| External launch blockers (legal/GST, supply/pricing, providers, hosting, support, native Telugu review, launch GO) | BLOCKED | Unchanged — see GOV/LEG/OPS/CHN/DEP/I18N rows above                                                                                                                                                                                                            |

## Phase 9 checklist (2026-12-18)

Final overall %: **~78%** (was ~76%). Breakdown: engineering/deployment
~95%, roadmap phases/gates ~57%, wording/i18n ~78%, code cleanup ~95%,
repo standard ~88%. External blockers unchanged; Phase 01 exit honestly
open (zero interviews claimed).

| Item                                | Status  | Evidence / remaining                                                                                                                                  |
| ----------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 9A OpenAPI completion               | PASS    | Typed success 82/83 (204 logout bodiless exception), operationIds 83/83 unique, 117 schemas, 12 contract tests                                        |
| 9B first-admin bootstrap            | PASS    | CLI-only, env-gated, one-time, audited, no defaults; runbook docs/runbooks/first-admin-bootstrap.md; staging rehearsal owed                           |
| 9B retention/erasure executor       | PARTIAL | Code + dry-run + legal-hold migration 013 done; execute gated OFF until approved policy version + periods (external)                                  |
| 9C coverage/audit/roadmap           | PASS    | 83.47% lines, 714 passed/3 skipped; npm audit 403 policy_denied locally, CI gate authoritative; evidence doc docs/quality/phase-9-roadmap-evidence.md |
| Owner theme selection / UI redesign | BLOCKED | 8 theme options awaiting owner selection                                                                                                              |
| External launch blockers            | BLOCKED | Legal/GST, supply/pricing, providers, hosting, support, Telugu review, launch GO                                                                      |

## Phase 10A checklist (2026-12-18)

Docs-only audit; overall % unchanged at **~78%** (no external blocker
moved, and honest evidence correction is not progress toward launch).
Breakdown unchanged from phase 9.

| Item                                              | Status  | Evidence / remaining                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 10A row-by-row audit of this register             | PASS    | Every internal row now DONE with evidence or honestly PARTIAL/BLOCKED naming the exact dependency; stale DSP-02/DAT-01/ENG-01/ENG-04/REP-01/REP-06/SEC-06 evidence corrected; register hierarchy vs the 183-check root register stated in the header                                                                                             |
| 10A I18N-01 closure                               | PASS    | Structural EN/TE completeness is test-enforced (locale-parity); translation quality stays BLOCKED as I18N-02                                                                                                                                                                                                                                     |
| 10A asset provenance audit (BRD-03 internal part) | PASS    | [quality/asset-provenance-audit.md](quality/asset-provenance-audit.md); remainder external: owner rights confirmation for five source JPGs (D-03)                                                                                                                                                                                                |
| 10A launch readiness pack                         | PASS    | [launch-readiness-pack.md](launch-readiness-pack.md): owner decisions D-01–D-14 (theme, brand, image rights, legal/GST, supply, pricing, Resend, WhatsApp, hosting/staging/drills, support, Telugu review, repo remote steps, pilot, final GO), each with exact next action, owner, unblocks and evidence to record, plus critical-path sequence |
| Owner theme selection / UI redesign               | PASS    | Workshop Precision selected + applied to all screens + verified 2026-12-18 (see Theme section below)                                                                                                                                                                                                                                |
| External launch blockers                          | BLOCKED | Unchanged — see D-02–D-14 in the launch pack                                                                                                                                                                                                                                                                                                     |

## Theme selection (2026-12-18)

Overall %: **~80%** (was ~78%). Breakdown: engineering/deployment
~95%, roadmap phases/gates ~60%, wording/i18n ~78%, code cleanup ~96%,
repo standard ~89%. Theme applied + verified and coverage past 85%;
external blockers unchanged.

| Item                             | Status  | Evidence / remaining                                                                                                                                                                                                                                                  |
| -------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-01 theme selection             | PASS    | Owner selected "Workshop Precision" on 2026-12-18; the other presented options stay unbuilt                                                                                                                                                              |
| UI redesign under selected theme | PASS    | Applied to public/auth/customer/merchant/technician/admin/demo 2026-12-18; screenshots refreshed, visual baselines regenerated, Playwright 142 passed exit 0 (axe incl.), Lighthouse perf 98–100, coverage 87.52% lines                                               |
| Permanent brand identity (D-02)  | BLOCKED | Logo, tagline and domain still owner-open; selected palette is theme-only and does not close BRD-01                                                                                                                                                                   |
| External launch blockers         | BLOCKED | Unchanged — legal/GST, verified merchants/pricing, Resend/WhatsApp activation, hosting/domain/secrets/staging, support staffing, native Telugu review, image rights, pilot, final GO (D-02–D-14); push/CI/branch-protection steps remain with the parent/owner (D-12) |

## How to update this file

Change a status only with evidence: link the commit, test run, provider
record or owner decision that proves it. BLOCKED rows must keep naming
the exact external dependency. Do not add percentages to rows; the header estimate is the only
percentage and must be re-derived from row evidence. Historical claims
stay in the matrices under their correction banners; this file is the
current truth.

## Decision delegation (2026-12-18)

Overall %: **~82%** (was ~80%). Breakdown: engineering/deployment
~96%, roadmap phases/gates ~62%, wording/i18n ~80%, code cleanup ~96%,
repo standard ~92%. Owner instructed Muse to decide everything;
decisions + rationale in
[governance/decision-delegation-2026-12-18.md](governance/decision-delegation-2026-12-18.md).

| Item                  | Status      | Evidence / remaining                                                                                   |
| --------------------- | ----------- | ------------------------------------------------------------------------------------------------------ |
| D-02 brand/domain     | PARTIAL     | Name/palette/typography/wordmark/tagline decided; domain purchase is spend blocker                     |
| D-03 image rights     | PASS        | Rights-uncertain photos replaced with project-generated images                                         |
| D-06 pricing/coverage | PARTIAL     | Framework + coverage boundary decided; real merchant prices surface-only                               |
| D-08 WhatsApp         | PARTIAL     | Launch waiver decided (email + in-app); WhatsApp phase 2                                               |
| D-10 support/SLA      | PARTIAL     | Hours/targets/escalation decided; named staff surface-only                                             |
| D-12 repo remote      | PASS        | CI green, main protected, only main+develop                                                            |
| D-13 pilot            | NOT STARTED | Design + success metrics decided; execution needs merchants + staging                                  |
| Surface-only          | BLOCKED     | D-04 legal/GST/counsel, D-05 merchants, D-07 Resend, D-09 hosting, D-11 Telugu sign-off, D-14 final GO |

## Launch execution packs (2026-12-18)

Overall %: **~82% (unchanged)** — preparation is not launch progress;
no external blocker closed. Execution-ready packs published under
[launch/](launch/README.md): legal/GST, merchant onboarding, Resend,
WhatsApp/Twilio, hosting/staging, pilot, support. Internal
preparation for D-04–D-10/D-13 is now complete; remainder is
surface-only owner/external execution named in each pack. Also fixed:
`docker-compose.yml` now passes provider/contact/runtime env keys
through (empty = off), closing a gap the packs found.
