# FixHub24 — Production checklist

Single honest launch-status register for the Tanuku web/PWA +
cash-on-completion launch approved in the
[owner production decision of 2026-12-17](governance/owner-production-decision-2026-12-17.md).
Last reconciled: **2026-12-18** after phase 4 on `develop`
(monolith splits: demo-pages/app-screens/real-booking to barrels +
modules, registry-admin 1435→813 + modules, styles.css 2142→12-line
entry + 6 partials; 14 root matrices consolidated under
`docs/matrices/`; 128 booking EN/TE strings extracted to locale keys
with parity; 14 unused UI components + 8 unused dependencies removed;
axe 14→28 public routes; visual-regression baselines 5 routes x
desktop/mobile; coverage 63.16%→68.89% lines with 380 Vitest tests;
Playwright 99 passed + 1 flaky locale-booking test hardened and
passing standalone). Honest overall estimate: **~66%**
where 100% = ALL roadmap phases complete + all EN/TE wording
production-ready + code cleanup done + deployment-ready. Breakdown:
engineering/deployment readiness ~87% (real-PostgreSQL/staging
verification + external rows remain); roadmap phases/gates ~52%
(Phase 00 closed, Phase 01 still open on field/legal evidence, phases
mapped with evidence levels below); wording/i18n ~70% (key parity +
booking extraction, native Telugu review + legal copy
pending); code cleanup ~85% (monoliths split, dead code/deps removed,
coverage toward 70%); repo standard ~80% (matrices consolidated,
visual baselines; protection/workflow-history are remote owner steps).
External blockers are listed separately below and are
not hidden inside the percentage.

Status values: **PASS** (evidence exists), **PARTIAL** (real but
incomplete), **BLOCKED** (named external dependency), **NOT STARTED**.
No overall percentage is claimed: launch requires every launch-scope row
PASS, or an explicit owner waiver recorded here. Native apps and online
payments are post-launch and listed only for traceability.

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

| ID     | Requirement                                                                     | Status      | Evidence                                                                                        | Owner / dependency                  |
| ------ | ------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------- | ----------------------------------- |
| BRD-01 | Permanent logo, colours, typography, domain, tagline                            | BLOCKED     | Identity explicitly OPEN in [AGENTS.md](../AGENTS.md)                                           | Owner brand approval                |
| BRD-02 | Current identity kept, no invented logo                                         | PASS        | Decision record; existing assets only                                                           | Contributors                        |
| BRD-03 | Image provenance / SAMPLE labelling honest                                      | PARTIAL     | README labels hero illustrative; full asset audit pending                                       | Repo workstream                     |
| REP-01 | Premium README (hero, badges, tables, flowcharts)                               | PASS        | [README.md](../README.md)                                                                       | Repo workstream                     |
| REP-02 | LICENSE/NOTICE/CODE_OF_CONDUCT/CHANGELOG/CODEOWNERS/templates                   | PASS        | Root files, `.github/` templates                                                                | Repo workstream                     |
| REP-03 | CONTRIBUTING/SECURITY accurate (code exists, private reporting)                 | PASS        | [CONTRIBUTING.md](../CONTRIBUTING.md), [SECURITY.md](../SECURITY.md)                            | Repo workstream                     |
| REP-04 | Stale 100%/PASS matrix claims corrected                                         | PASS        | Dated banners on matrices pointing here                                                         | Repo workstream                     |
| REP-05 | Root matrix clutter consolidated under `docs/`                                  | PASS        | 14 matrices/registers moved to `docs/matrices/` 2026-12-18, inbound links updated, docs validator green | Repo workstream                     |
| REP-06 | CI named `ci.yml`, concurrency, npm cache, Postgres job, Dependabot npm+actions | PARTIAL     | `.github/workflows/ci.yml` prepared locally; push may need GitHub web UI (workflows permission) | Owner push / integration permission |

## Product roles and journeys

| ID     | Requirement                                                                            | Status  | Evidence                                                                                                                 | Owner / dependency |
| ------ | -------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| PRD-01 | Customer: discovery, booking, tracking, COD, review, support (real stack)              | PARTIAL | Real booking/support/profile/addresses/notifications wired (phase 2); authenticated browser E2E on real DB still pending | Product workstream |
| PRD-02 | Merchant: onboarding/KYC, services, pricing, availability, team                        | PARTIAL | Real application, profile, services/pricing, availability, team, analytics wired; admin verification queue live          | Product workstream |
| PRD-03 | Technician: assignment, job workspace, quote, completion                               | PARTIAL | Real jobs workspace: accept/start/quote/complete APIs + UI (phase 2); photos/arrival tracking not in launch scope        | Product workstream |
| PRD-04 | Admin: operations, verification, disputes, audit log                                   | PARTIAL | Verification queue, roles, audit log, bookings/merchants, disputes wired; fabricated telemetry deleted in phase 1        | Product workstream |
| PRD-05 | Demo removed from production build; fail-closed auth/API                               | PASS    | Demo opt-in local-only, production fail-closed; gating tests + Playwright shell checks                                   | Product workstream |
| PRD-06 | Single real stack; in-memory backend quarantined/removed                               | PASS    | In-memory stack deleted (3665151); draft schema archived 2026-12-17; PostgreSQL only                                     | Product workstream |
| PRD-07 | Lifecycle: cancel/reschedule/no-show, quote consent, invoice/COD confirmation, dispute | PARTIAL | Implemented + unit-tested; real-DB verification pending CI/staging                                                       | Product workstream |
| PRD-08 | PWA manifest, installability, offline decision, SEO                                    | PARTIAL | Not verified at audit                                                                                                    | Product workstream |

## Dispatch and data

| ID     | Requirement                                                 | Status      | Evidence                                                                                                            | Owner / dependency              |
| ------ | ----------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| DSP-01 | Atomic first-valid-acceptance dispatch on real PostgreSQL   | PARTIAL     | Local tests exist; many use mocked DB clients                                                                       | Product workstream + real-DB CI |
| DSP-02 | Offer expiry and re-dispatch                                | PARTIAL     | Dispatch maintenance pass implemented + unit-tested; needs scheduled run in deployment                              | Platform workstream             |
| DSP-03 | Pagination, audit log, notifications inbox/preferences      | PARTIAL     | Implemented (migration 011, inbox mirroring, preference-aware WhatsApp suppression); live provider delivery blocked | Product workstream              |
| DAT-01 | PostgreSQL migrations as a separate, repeatable job         | PARTIAL     | `api/migrations/` exists; production migration job not evidenced                                                    | Platform workstream             |
| DAT-02 | Backups taken and restore drilled                           | NOT STARTED | [Backup/restore runbook](runbooks/backup-restore.md) written; no drill evidence                                     | Owner hosting + platform        |
| DAT-03 | Data retention, deletion and privacy-rights procedures live | BLOCKED     | Needs approved privacy policy                                                                                       | Legal (LEG-01)                  |

## Channels

| ID     | Requirement                                                 | Status  | Evidence                                             | Owner / dependency                                             |
| ------ | ----------------------------------------------------------- | ------- | ---------------------------------------------------- | -------------------------------------------------------------- |
| CHN-01 | Email OTP live (Resend domain SPF/DKIM, live send test)     | BLOCKED | Adapter exists; domain/provider not verified live    | Owner Resend account + domain DNS                              |
| CHN-02 | WhatsApp notifications (sender, templates, consent, budget) | BLOCKED | Flags off by default; no provider approval evidence  | Meta/Twilio verification, template approval, ₹ budget decision |
| CHN-03 | Support desk staffed with response expectations             | BLOCKED | Support routes record requests only; no staffing/SLA | Owner support staffing                                         |

## Internationalisation and accessibility

| ID      | Requirement                                                      | Status  | Evidence                                                                         | Owner / dependency     |
| ------- | ---------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------- | ---------------------- |
| I18N-01 | English/Telugu key completeness                                  | PARTIAL | Key-parity test covers EN/TE; new phase-2 strings await native review (I18N-02)  | Product workstream     |
| I18N-02 | Native Telugu review of money/consent/safety copy                | BLOCKED | No native review evidence                                                        | Native Telugu reviewer |
| A11Y-01 | WCAG 2.1 AA: keyboard, focus, contrast, screen reader, 200% zoom | PARTIAL | Axe automated checks on key routes; manual keyboard/SR/zoom review still pending | Product workstream     |

## Security and privacy

| ID     | Requirement                                                                            | Status  | Evidence                                                             | Owner / dependency           |
| ------ | -------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------- | ---------------------------- |
| SEC-01 | No secrets in repo; secret rotation where exposure occurred                            | PARTIAL | Rotation recorded as blocker in [blocker.txt](../blocker.txt)        | Owner                        |
| SEC-02 | Auth hardening: real OTP delivery, no plaintext OTP, session security                  | PARTIAL | In-memory path had plaintext OTP / no delivery at audit              | Product workstream           |
| SEC-03 | Authorisation: ownership checks on every real endpoint (no IDOR)                       | PARTIAL | IDOR holes in in-memory stack at audit                               | Product workstream           |
| SEC-04 | Config validation, Swagger gating, trust proxy, health/readiness correct in production | PARTIAL | Readiness could never pass as wired at audit                         | Product/platform workstreams |
| SEC-05 | Private vulnerability reporting enabled and verified                                   | PARTIAL | [SECURITY.md](../SECURITY.md) points to it; enablement unverified    | Owner GitHub settings        |
| SEC-06 | Dependency/secret scanning and SBOM in CI                                              | PARTIAL | Secret-scan script + SBOM artifact + npm audit in CI; CodeQL pending | Repo workstream              |

## Legal and field operations

| ID     | Requirement                                                                                             | Status      | Evidence                                         | Owner / dependency    |
| ------ | ------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------ | --------------------- |
| LEG-01 | Legal entity, GST/e-commerce registration, counsel-approved terms/privacy/cancellation/dispute policies | BLOCKED     | No entity details recorded; none may be invented | Owner + legal counsel |
| OPS-01 | Verified Tanuku merchants and technicians onboarded                                                     | BLOCKED     | Zero verified supply claimed                     | Owner field outreach  |
| OPS-02 | Confirmed pricing, coverage areas and service catalogue                                                 | BLOCKED     | No confirmed pricing recorded                    | Owner + merchants     |
| OPS-03 | Pilot with real bookings and feedback                                                                   | NOT STARTED | Depends on OPS-01/02 and staging                 | Owner                 |

## Engineering quality

| ID     | Requirement                                                       | Status  | Evidence                                                                                                                   | Owner / dependency  |
| ------ | ----------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| ENG-01 | Typecheck, lint, unit/integration tests green                     | PASS    | Phase 3: typecheck/lint/ESLint (0 warnings) PASS, Vitest 352 tests                                                         | Contributors        |
| ENG-02 | Authenticated end-to-end tests on the real stack                  | PARTIAL | Mock-API authenticated journeys (7) + axe on 28 public routes pass locally (chromium, 2026-12-18); real-stack/real-DB E2E still unverified                                                                 | Product workstream  |
| ENG-03 | Real-PostgreSQL integration/concurrency tests in CI               | PARTIAL | Postgres service job prepared in `ci.yml`; not yet pushed/run                                                              | Owner push (REP-06) |
| ENG-04 | Coverage, ESLint/Prettier gates, axe/Lighthouse/visual regression | PARTIAL | ESLint 0 warnings, coverage 68.89% lines / 66.24% statements / 55.16% functions / 54.63% branches measured 2026-12-18 (380 tests, thresholds raised to 65/62/50/50), axe 28 public routes, Lighthouse measured locally 2026-12-18 on 4 URLs: accessibility 98-100, best-practices 100, SEO 91-92 (error budgets pass), performance 68-84 vs 85 warn budget (assert exit 0, performance warnings open), visual-regression baselines for 5 routes x desktop/mobile; 70% line coverage pending | Repo workstream     |
| ENG-05 | Documentation validator green                                     | PASS    | Audit PASS; re-run `npm run test:docs` after docs changes                                                                  | Repo workstream     |

## Deployment and reliability

| ID     | Requirement                                                                     | Status      | Evidence                                                         | Owner / dependency            |
| ------ | ------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------- | ----------------------------- |
| DEP-01 | Dockerfile + compose (app + PostgreSQL), env placeholders                       | PASS        | `Dockerfile`, `docker-compose.yml`, `.dockerignore` in repo root | Platform workstream           |
| DEP-02 | Runbooks: deployment, backup/restore, monitoring/incident, rollback/kill-switch | PASS        | [docs/runbooks/](runbooks/deployment.md)                         | Platform workstream           |
| DEP-03 | Staging environment deployed and smoke-tested                                   | BLOCKED     | No staging host/domain/TLS yet                                   | Owner hosting/domain decision |
| DEP-04 | Production hosting, domain, TLS, production secrets                             | BLOCKED     | None provisioned; self-hosted/Hostinger VPS direction approved   | Owner                         |
| DEP-05 | Monitoring, alerting and on-call response live                                  | NOT STARTED | Runbook written; nothing deployed                                | Owner + platform              |
| DEP-06 | Rollback and kill-switch drilled                                                | NOT STARTED | Runbook written; no drill evidence                               | Platform, after DEP-03        |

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

| Phase | Subject | Status | Evidence level | Remaining / blocker |
| ----- | ------- | ------ | -------------- | ------------------- |
| 00 | Product foundation & governance | PASS | SPECIFIED + owner record | Closed as planning |
| 01 | Market, commercial, legal & technical feasibility | PARTIAL | SPECIFIED | Zero customer/merchant interviews claimed; field evidence, legal/GST, pricing/supply are external (LEG-01, OPS-01/02). Exit cannot pass on documents alone |
| 02 | Complete product requirements | PARTIAL | SPECIFIED | Spec v1.3 + matrices exist; independent coverage review pending |
| 03 | System architecture & integration contracts | PARTIAL | CODED | Single PostgreSQL stack + OpenAPI implemented; staging contract verification pending (DEP-03) |
| 04 | Journeys, state machines & notification flows | PARTIAL | UNIT-TESTED | Lifecycle/dispatch state machines tested with mocked DB; real-DB proof in CI pending push (ENG-03) |
| 05 | Branding & design system | BLOCKED | CODED (current identity) | Permanent logo/colours/domain/tagline await owner approval (BRD-01) |
| 06 | UI/UX screen specifications | PARTIAL | BROWSER-TESTED | Real role workspaces wired; remaining not-available surfaces tracked in PRD rows |
| 07 | Lovable UI implementation | SUPERSEDED | — | Replaced by direct implementation per owner decision |
| 08 | Frontend portability & mobile compatibility | PARTIAL | BROWSER-TESTED | Responsive PWA; real-device matrix pending |
| 09 | Engineering baseline & CI/CD | PARTIAL | CODED | CI prepared locally; workflow push + branch protection are remote owner steps (REP-06) |
| 10 | Backend, identity, authorization & privacy | PARTIAL | UNIT-TESTED | Email-code auth, RBAC, audit log; live email provider blocked (CHN-01), privacy policy blocked (LEG-01) |
| 11 | Merchant marketplace, catalog & search | PARTIAL | UNIT-TESTED | Onboarding/KYC/services/pricing coded; verified supply blocked (OPS-01) |
| 12 | Smart dispatch & atomic first acceptance | PARTIAL | UNIT-TESTED | Row-lock first-accept + expiry/re-dispatch coded; real-PostgreSQL concurrency proof pending CI/staging |
| 13 | Booking & service lifecycle | PARTIAL | UNIT-TESTED | Cancel/reschedule/quote/COD/dispute coded; authenticated real-DB E2E pending |
| 14 | WhatsApp, push & real-time | BLOCKED | CODED (flags off) | Provider verification/templates/budget external (CHN-02) |
| 15 | Customer, merchant & admin web integration | PARTIAL | BROWSER-TESTED | Role workspaces wired to APIs; disputes/settings completion in phase 3 |
| 16 | Android & iOS applications | POST-LAUNCH | NOT STARTED | Deferred by owner decision (LCH-03) |
| 17 | Security, reliability, performance & operations | PARTIAL | CODED | Secret-scan/SBOM/axe/Lighthouse gates added; staging, monitoring, restore drill pending (DEP-03/05, DAT-02) |
| 18 | Private pilot, QA & store approvals | NOT STARTED | — | Depends on staging + verified supply (OPS-03); store approvals post-launch |
| 19 | Coordinated public production launch | BLOCKED | — | Owner GO after every launch row PASS (GOV-05, LCH-01) |

Gates G0–G5 remain governed by the
[master roadmap](roadmap/master-roadmap.md); no gate is marked passed
here without the evidence its exit criteria require.

## How to update this file

Change a status only with evidence: link the commit, test run, provider
record or owner decision that proves it. BLOCKED rows must keep naming
the exact external dependency. Do not add percentages. Historical claims
stay in the matrices under their correction banners; this file is the
current truth.
