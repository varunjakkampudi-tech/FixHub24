# FixHub24 — roadmap phase/gate evidence map (phase 10C)

Final evidence mapping for roadmap phases 00–19 and gates G0–G5,
prepared 2026-12-18 on `develop` (base `a3e4e3f`); readiness
re-verified 2026-12-19: **~70% progress toward deployment-ready; 0% launch-ready / NO-GO**; gates G0–G5 0/6,
phase exits 1/18 (denominator excludes superseded Phase 07 and
post-launch Phase 16; Phase 00 closed planning-only, Phase 01 open
with 10/10 scoped desk criteria only). Earlier overall ~78% where
100% = all phases/gates complete + production EN/TE wording + cleanup +
repo standard + deployment-ready). This document maps evidence; it
**closes no phase and passes no gate**. The honest status register
remains [PRODUCTION_CHECKLIST.md](../PRODUCTION_CHECKLIST.md); phase
definitions and exits are governed by the
[master roadmap V4.1](master-roadmap.md) (hash-locked, unedited here)
and the [stage-gate policy](../governance/stage-gate-policy.md). Scope
amendments come from the
[owner production decision of 2026-12-17](../governance/owner-production-decision-2026-12-17.md):
Tanuku web/PWA + cash on completion first, native apps and online
payments post-launch, proprietary licence, `develop`-only.

## Evidence levels

| Level         | Meaning                                                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `SPECIFIED`   | Documents/specs exist; no implementation evidence claimed                                                                           |
| `IMPLEMENTED` | Code exists in this repo (checklist: CODED)                                                                                         |
| `TESTED`      | Automated tests pass locally — mocked-DB unit and/or mock-API browser; real-DB proof is named separately because it has not run yet |
| `STAGING`     | Deployed and verified in a staging environment (checklist: STAGING-VERIFIED / PROVIDER-VERIFIED / FIELD-VALIDATED)                  |
| `LIVE`        | Running in production for real users                                                                                                |

No phase is at `STAGING` or `LIVE`. Nothing is deployed; there is no
staging environment, no live provider, and no field/pilot evidence.
Local test evidence at phase 9: 714 passed / 3 skipped (the 3 skipped
are the real-PostgreSQL integration tests), coverage 83.47% lines,
Playwright 182/182 against a fixture/mock API, Lighthouse desktop
performance 99. Mocked evidence never substitutes for real-database,
provider, staging, or field evidence.

## Phase map (summary)

| Phase | Subject                                           | Evidence level                 | Exit state        | Blocked on (external/owner)                                       |
| ----- | ------------------------------------------------- | ------------------------------ | ----------------- | ----------------------------------------------------------------- |
| 00    | Product foundation & governance                   | SPECIFIED + owner record       | CLOSED (planning) | —                                                                 |
| 01    | Market, commercial, legal & technical feasibility | SPECIFIED                      | OPEN              | Field evidence, legal/GST, pricing/supply, owner exit disposition |
| 02    | Complete product requirements                     | SPECIFIED                      | OPEN              | Independent coverage review; Phase 01 exit                        |
| 03    | System architecture & integration contracts       | IMPLEMENTED                    | OPEN              | Staging contract verification                                     |
| 04    | Journeys, state machines & notification flows     | TESTED (mocked DB)             | OPEN              | Real-DB proof (CI run)                                            |
| 05    | Branding & design system                          | IMPLEMENTED (current identity) | OPEN              | Owner identity/theme approval (BRD-01)                            |
| 06    | UI/UX screen specifications                       | TESTED (mock API browser)      | OPEN              | Owner theme selection; remaining surfaces                         |
| 07    | Lovable UI implementation                         | —                              | SUPERSEDED        | Replaced by direct implementation (owner decision)                |
| 08    | Frontend portability & mobile compatibility       | TESTED (mock API browser)      | OPEN              | Real-device installability matrix                                 |
| 09    | Engineering baseline & CI/CD                      | IMPLEMENTED                    | OPEN              | Workflow push, branch protection, first green CI (owner/remote)   |
| 10    | Backend, identity, authorization & privacy        | TESTED (mocked DB)             | OPEN              | Live email provider, approved privacy policy                      |
| 11    | Merchant marketplace, catalogue & search          | TESTED (mocked DB)             | OPEN              | Verified Tanuku supply/pricing                                    |
| 12    | Smart dispatch & atomic first acceptance          | TESTED (mocked DB)             | OPEN              | Real-PostgreSQL concurrency proof (CI run)                        |
| 13    | Booking & service lifecycle                       | TESTED (mocked DB)             | OPEN              | Real-DB authenticated E2E                                         |
| 14    | WhatsApp, push & real-time                        | IMPLEMENTED (flags off)        | OPEN              | WhatsApp provider/templates/budget (external)                     |
| 15    | Customer, merchant & admin web integration        | TESTED (mock API browser)      | OPEN              | Real-DB browser proof                                             |
| 16    | Android & iOS applications                        | —                              | POST-LAUNCH       | Deferred by owner decision                                        |
| 17    | Security, reliability, performance & operations   | TESTED (local)                 | OPEN              | Staging, live monitoring, restore/rollback drills, CI audit       |
| 18    | Private pilot, QA & store approvals               | —                              | NOT STARTED       | Staging + verified supply                                         |
| 19    | Coordinated public production launch              | —                              | OPEN              | Every launch row PASS + explicit owner GO                         |

## Phase detail

### Phase 00 — Product foundation & governance — CLOSED (planning)

- Exit: complete, internally consistent, owner-reviewable foundation
  documents with owner approval.
- Evidence in repo: charter/scope/requirements under `docs/product/`,
  decision and risk registers under `docs/governance/`, V4.1 roadmap
  approval recorded 2026-10-15 in
  [foundation-approval.md](../reviews/foundation-approval.md), planning
  publication verified at `main` `ff6425a` with post-merge CI.
- External/owner-blocked: none for the planning exit. Closure is
  planning-only; it passes no later gate (G0 included).

### Phase 01 — Feasibility — OPEN, exit honestly not passed

- Exit: evidence-based feasibility assessment with blockers and
  mitigation plans.
- Evidence in repo: desk research under `docs/product/feasibility/`;
  the [exit criteria](../product/feasibility/exit-criteria.md) record
  10/10 retained scoped desk-assessment criteria PASS after owner
  amendments (2026-10-15/16) that removed formal interviews from the
  active criteria, deferred `P01-DOD-008` (provider/account/billing
  evidence) to before provider selection and the Phase 14 exit, and
  kept `P01-DOD-014` (owner exit disposition) as a separate gate
  outside the scored denominator.
- **Zero customer interviews and zero merchant interviews occurred;
  none are claimed and nothing was backfilled.** The 10/10 is scoped
  desk-assessment coverage only — not field demand, verified supply,
  confirmed pricing, or legal clearance.
- External/owner-blocked: field demand/supply evidence, legal
  entity/GST and counsel-approved policies (LEG-01), verified Tanuku
  merchants/technicians and pricing/coverage (OPS-01/02), and the
  unrecorded owner exit disposition (`P01-DOD-014`). Documents alone
  cannot close this phase.

### Phase 02 — Complete product requirements — SPECIFIED, OPEN

- Exit: approved requirements with traceable coverage.
- Evidence in repo: spec v1.3 and matrices, functional/non-functional
  requirements with stable IDs (`docs/product/requirements/`,
  validator-checked ID inventory), canonical EN wording terms recorded
  in phase 6B, [requirements draft](../product/requirements/product-requirements-draft.md).
- External/owner-blocked: independent coverage review still pending;
  formal approval is sequenced behind the open Phase 01 exit. The
  2026-12-17 owner decision authorised production completion work; it
  did not record a Phase 02 approval, and none is claimed.

### Phase 03 — Architecture & integration contracts — IMPLEMENTED, OPEN

- Exit: independently reviewed architecture contracts and risk
  decisions.
- Evidence in repo: architecture docs under `docs/architecture/`;
  single PostgreSQL-backed Express API in `api/` (the only production
  stack; demo/in-memory stack removed from production builds);
  generatable OpenAPI contract — 83/83 operations with operationIds,
  82/83 typed success bodies (sole exception: bodiless 204 logout),
  117 schemas, contract tests asserting spec == routes; API error
  catalogue (62 codes) in
  [api-error-catalogue.md](../engineering/api-error-catalogue.md);
  data-integrity audit in
  [data-integrity-audit.md](../engineering/data-integrity-audit.md).
- External/owner-blocked: staging contract verification (DEP-03);
  independent architecture review not recorded.

### Phase 04 — Journeys, state machines & notifications — TESTED (mocked), OPEN

- Exit: approved state transitions and cross-channel behaviour.
- Evidence in repo: behaviour/state/notification catalogues under
  `docs/product/behaviour/`; lifecycle and dispatch state machines
  implemented in `api/lifecycle.ts` / `api/dispatch.ts` and unit-tested
  with a mocked DB, including guard branches (assignment/acceptance/
  quote refusals write nothing).
- External/owner-blocked: real-database proof — the real-PostgreSQL
  suite is written and CI-wired but has not run in CI or staging
  (ENG-03). Cross-channel behaviour cannot be verified while WhatsApp
  is inactive (Phase 14).

### Phase 05 — Branding & design system — IMPLEMENTED (current identity), OPEN

- Exit: explicit owner approval of branding and global UX direction.
- Evidence in repo: [design-system proposal](../design/design-system-proposal.md),
  candidate tokens, concept board; current identity kept in code, no
  invented permanent logo (BRD-02 PASS).
- External/owner-blocked: permanent logo, colours, typography, domain
  and tagline await owner approval (BRD-01); theme options await owner
  selection before any UI redesign. No G1 approval is implied.

### Phase 06 — UI/UX screen specifications — TESTED (mock API), OPEN

- Exit: every required design approved before implementation.
- Evidence in repo: real customer/merchant/technician/admin workspaces
  wired in `src/`; EN production copy audited across all 631 locale
  keys (phase 6B); Playwright + axe coverage (28 public + 41
  authenticated routes).
- External/owner-blocked: owner theme selection gates any visual
  redesign; remaining not-available surfaces are tracked in the
  checklist PRD rows; native Telugu review of copy is outstanding
  (I18N-02). Screen approval in the roadmap's original sense was
  overtaken by the 2026-12-17 production-completion decision and is
  not claimed as a formal sign-off.

### Phase 07 — Lovable UI implementation — SUPERSEDED

- Replaced by direct implementation in this repository per the
  2026-12-17 owner decision. No Lovable export evidence exists or is
  needed; the phase is not "passed", it is out of scope.

### Phase 08 — Frontend portability & mobile compatibility — TESTED (mock API), OPEN

- Exit: mobile implementation and source-integration strategy proven.
- Evidence in repo: responsive PWA (manifest, service worker, offline
  page), Playwright chromium + mobile 182/182, Lighthouse performance
  99 / accessibility 98–100 / SEO 91–92 (desktop, local).
- External/owner-blocked: real-device installability matrix not done;
  no physical-device evidence. Native-app strategy is post-launch
  (Phase 16), so the roadmap's Capacitor/React-Native proof is
  deferred, not passed.

### Phase 09 — Engineering baseline & CI/CD — IMPLEMENTED, OPEN

- Exit: reproducible development environment and verified engineering
  baseline.
- Evidence in repo: `src/` web app + `api/` Express API, Dockerfile +
  compose, CI workflow prepared locally (`.github/workflows/ci.yml`
  with PostgreSQL job, `npm audit --audit-level=high`, secret scan,
  SBOM), typecheck/lint/test/coverage gates (83.47% lines, thresholds
  trailing measurement), documentation validator green.
- External/owner-blocked: workflow push (integration lacks workflows
  permission — web-UI step), branch protection, and the first green CI
  run including the real-PostgreSQL job and `npm audit` (REP-06,
  ENG-03). Local `npm audit` is policy-blocked (403 `policy_denied`,
  2026-12-18) — a non-result, not a clean audit; see
  [phase-9-roadmap-evidence.md](../quality/phase-9-roadmap-evidence.md).

### Phase 10 — Backend, identity, authorization & privacy — TESTED (mocked), OPEN

- Exit: authentication, tenant isolation, and security tests pass.
- Evidence in repo: email-OTP sign-in (HMAC-hashed codes/sessions,
  `__Host-` cookies in production, CSRF failure = 403 without session
  destruction), RBAC and ownership checks unit-tested on real handlers,
  audit log, migrations 001–013, first-admin bootstrap CLI (env-gated,
  one-time, audited, no default credentials;
  [runbook](../runbooks/first-admin-bootstrap.md)), retention/erasure
  executor gated default OFF behind an approved-policy flag with no
  invented periods ([runbook](../runbooks/retention-erasure.md)).
- External/owner-blocked: live email provider with SPF/DKIM and a live
  send test (CHN-01); counsel-approved privacy policy and retention
  periods (LEG-01, DAT-03); staging verification of auth/session
  behaviour.

### Phase 11 — Merchant marketplace, catalogue & search — TESTED (mocked), OPEN

- Exit: search, merchant eligibility, and verification behaviour
  validated.
- Evidence in repo: onboarding/KYC, services, pricing, availability,
  team and technician management implemented (`api/onboarding.ts`,
  `api/merchant.ts`, `api/marketplace.ts`) and unit-tested.
- External/owner-blocked: verified Tanuku merchants/technicians and
  confirmed pricing/coverage (OPS-01/02) — no real supply exists yet,
  and no merchant, price, or rating is invented in the product.

### Phase 12 — Smart dispatch & atomic first acceptance — TESTED (mocked), OPEN

- Exit: zero double assignments and capacity overbooking under defined
  concurrency tests.
- Evidence in repo: row-lock first-valid-acceptance, offer expiry and
  re-dispatch, capacity checks implemented (`api/dispatch.ts`) and
  unit-tested with a mocked DB; real-PostgreSQL concurrency suite
  written and CI-wired.
- External/owner-blocked: the concurrency proof itself — the suite has
  not run against a real database in CI or staging (ENG-03, DSP-01).
  The exit criterion is therefore not yet evidenced.

### Phase 13 — Booking & service lifecycle — TESTED (mocked), OPEN

- Exit: full lifecycle and exception paths validated.
- Evidence in repo: quote/inspection consent, technician assignment
  and acceptance, arrival/work/completion, cancel/reschedule/no-show,
  cash-on-completion confirmation, invoice/service record, reviews,
  disputes implemented (`api/lifecycle.ts`, `api/quote.ts`,
  `api/support.ts`) and unit-tested including exception guards.
- External/owner-blocked: authenticated end-to-end proof on the real
  stack (ENG-02); real fulfilment evidence belongs to the Phase 18
  pilot.

### Phase 14 — WhatsApp, push & real-time — IMPLEMENTED (flags off), OPEN

- Exit: cross-channel integration and failure recovery verified.
- Evidence in repo: notification outbox, inbox/preferences, WhatsApp
  contact code present but flag-gated off; no provider is activated.
- External/owner-blocked: WhatsApp Business sender, approved
  templates, consent flow and budget (CHN-02, GOV-06); deferred
  `P01-DOD-008` provider evidence lands here. No message has been sent
  through a live provider.

### Phase 15 — Web integration — TESTED (mock API), OPEN

- Exit: complete staging web experiences with passing end-to-end tests.
- Evidence in repo: customer/merchant/technician/admin workspaces
  wired to the real API surface; authenticated journeys and axe checks
  pass against a mock/fixture API (Playwright 182/182); demo personas
  are development-fixture only and dead-code-eliminated from the
  production bundle; auth/API failure fails closed.
- External/owner-blocked: real-DB browser proof (ENG-02/03) and any
  staging verification (DEP-03). The exit names staging, so it cannot
  pass yet.

### Phase 16 — Android & iOS applications — POST-LAUNCH

- Deferred by the 2026-12-17 owner decision (LCH-03). Not started; no
  signed builds, no store accounts, no device validation claimed.

### Phase 17 — Security, reliability, performance & operations — TESTED (local), OPEN

- Exit: no unresolved launch-blocking security or reliability defects.
- Evidence in repo: security headers, fail-closed config, token-gated
  `/metrics`, secret-scan script, SBOM generation, axe/Lighthouse
  gates green locally, coverage 83.47% lines; runbooks for
  [deployment](../runbooks/deployment.md),
  [backup/restore](../runbooks/backup-restore.md),
  [monitoring/incidents](../runbooks/monitoring-incident.md) and
  [rollback/kill-switch](../runbooks/rollback-killswitch.md), alert
  thresholds and incident playbooks documented.
- External/owner-blocked: staging environment (DEP-03), production
  hosting/domain/TLS/secrets (DEP-04), live monitoring/on-call
  (DEP-05), backup-restore and rollback drills — checklists exist,
  drills are honestly NOT RUN YET (DAT-02, DEP-06); CI `npm audit`
  verdict and CodeQL pending (SEC-06); private vulnerability reporting
  enablement unverified (SEC-05); secret rotation recorded in
  `blocker.txt` (SEC-01).

### Phase 18 — Private pilot, QA & store approvals — NOT STARTED

- Exit: product, merchant supply, real-world fulfilment, and app-store
  readiness verified.
- Evidence in repo: none — no pilot has run, no real booking exists.
- External/owner-blocked: staging deployment plus verified supply
  (OPS-03); store approvals are post-launch with Phase 16.

### Phase 19 — Coordinated public production launch — OPEN

- Exit: explicit owner authorization, operational readiness, published
  channels, verified production health, stabilization review.
- Evidence in repo: none — the product is pre-launch and not live.
- External/owner-blocked: every launch-scope checklist row PASS or
  explicitly owner-waived (LCH-01), then the final owner GO (GOV-05).
  The 2026-12-17 decision authorised production _completion_, not
  launch.

## Gate map (G0–G5)

No gate is passed. A gate advances only on the evidence its exit names
plus recorded owner sign-off; none of that exists yet beyond Phase 00
planning approval.

| Gate | Required before proceeding                                                         | Evidence that exists                                                                                                          | Verdict                                            | What is missing (external/owner)                                                                                                  |
| ---- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| G0   | Product foundation, complete requirements, technical/business feasibility reviewed | Phase 00 closed as planning; requirements specified with traceable IDs; desk feasibility 10/10 scoped                         | **NOT PASSED**                                     | Phase 01 field/legal evidence and owner exit disposition; Phase 02 formal approval + independent coverage review                  |
| G1   | Branding and complete UI/UX explicitly approved before UI implementation           | Design-system proposal, candidate tokens, current identity in code; workspaces built under the 2026-12-17 completion decision | **NOT PASSED**                                     | Owner identity approval (BRD-01) and theme selection; no formal brand/UX sign-off recorded                                        |
| G2   | UI export, role-isolated applications, mobile compatibility proven                 | Lovable superseded by direct implementation; role workspaces in one web/PWA; responsive PWA browser-tested                    | **NOT PASSED** (superseded in form, proof partial) | Real-device installability/compatibility matrix; native strategy deferred post-launch                                             |
| G3   | Backend, dispatch, integrations, client functionality verified end to end          | Backend/dispatch/lifecycle unit-tested (mocked DB); web journeys browser-tested (mock API)                                    | **NOT PASSED**                                     | Real-PostgreSQL concurrency + authenticated E2E proof, staging verification, live WhatsApp/email channels                         |
| G4   | Security, operational readiness, private pilot, required store approvals verified  | Local security hardening, runbooks/playbooks, axe/Lighthouse gates                                                            | **NOT PASSED**                                     | Staging, live monitoring, restore/rollback drills, CI audit verdict, staffed support, private pilot (store approvals post-launch) |
| G5   | Explicit owner GO for the single coordinated public launch                         | Production-completion decision recorded 2026-12-17                                                                            | **NOT PASSED**                                     | Every launch row PASS/waived, then explicit owner launch GO (GOV-05, LCH-01)                                                      |

## Honestly-open summary

- **Internal, still owed by engineering:** real-PostgreSQL CI run
  (concurrency + integration), authenticated real-DB E2E, workflow
  push + branch protection + first green CI (incl. `npm audit`
  verdict), independent requirements coverage review, real-device PWA
  matrix, manual accessibility review, staging smoke tests once
  staging exists.
- **External/owner-blocked, no code or doc can close these:** legal
  entity/GST + counsel-approved policies (LEG-01); verified Tanuku
  merchants/technicians + confirmed pricing/coverage (OPS-01/02);
  WhatsApp Business activation (CHN-02) and email domain
  authentication (CHN-01); hosting/domain/TLS/secrets (DEP-03/04);
  support staffing (CHN-03); native Telugu review (I18N-02); owner
  identity/theme approval (BRD-01); Phase 01 owner exit disposition
  (`P01-DOD-014`); spending/provider approvals (GOV-06); final launch
  GO (GOV-05).
- **Not claimed anywhere:** interviews (zero occurred), merchants,
  prices, ratings, legal entity details, staging, pilot results, or
  live operation. Phase 01 exit remains open; gates G0–G5 remain
  unpassed.
