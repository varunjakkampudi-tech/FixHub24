# FixHub24 — Production checklist

Single honest launch-status register for the Tanuku web/PWA +
cash-on-completion launch approved in the
[owner production decision of 2026-12-17](governance/owner-production-decision-2026-12-17.md).
Last reconciled: **2026-12-17** after phase 1+2 on `develop`
(single PostgreSQL stack, real role workspaces wired to APIs, premium
repo, quality gates). Honest overall estimate: **~58%** where 100% = ALL roadmap phases
complete + all EN/TE wording production-ready + code cleanup done +
deployment-ready. Breakdown: engineering/deployment readiness ~82%
(real-PostgreSQL/staging verification + external rows remain);
roadmap phases/gates ~45% (Phase 00 closed, Phase 01 still open,
later phases draft/preparation only); wording/i18n ~60% (key parity
done, native Telugu review + legal copy pending); code cleanup ~65%
(demo stack deleted, monoliths/stale matrices remain); repo standard
~70% (main+develop locally, protection/workflow-history are remote
owner steps). External blockers are listed separately below and are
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
| REP-04 | Stale 100%/PASS matrix claims corrected                                         | PASS        | Dated banners on root matrices pointing here                                                    | Repo workstream                     |
| REP-05 | Root matrix clutter consolidated under `docs/`                                  | NOT STARTED | Matrices kept in place to avoid breaking validator/links                                        | Repo workstream, later              |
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
| ENG-01 | Typecheck, lint, unit/integration tests green                     | PASS    | Audit: typecheck/lint PASS, Vitest 220/220 on `94d0f3d`                                                                    | Contributors        |
| ENG-02 | Authenticated end-to-end tests on the real stack                  | PARTIAL | Playwright exists; authenticated real-stack E2E unverified                                                                 | Product workstream  |
| ENG-03 | Real-PostgreSQL integration/concurrency tests in CI               | PARTIAL | Postgres service job prepared in `ci.yml`; not yet pushed/run                                                              | Owner push (REP-06) |
| ENG-04 | Coverage, ESLint/Prettier gates, axe/Lighthouse/visual regression | PARTIAL | ESLint flat config, coverage thresholds, axe Playwright spec, Lighthouse CI job added (phase 2); visual regression pending | Repo workstream     |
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

## How to update this file

Change a status only with evidence: link the commit, test run, provider
record or owner decision that proves it. BLOCKED rows must keep naming
the exact external dependency. Do not add percentages. Historical claims
stay in the matrices under their correction banners; this file is the
current truth.
