# Changelog

All notable changes to FixHub24 are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). FixHub24 is
pre-launch and proprietary (see [LICENSE](LICENSE)); no public release
has been made, so there are no released versions yet. Entries before
2026-12-17 are summarised from the execution register in
[PROGRESS.md](PROGRESS.md), which remains the detailed historical record.

## [Unreleased]

### Fixed (non-UI code audit batch, 2026-12-23)

- Technician invites from several merchants can no longer block sign-in;
  only the earliest verified merchant's invite links, suspended merchants
  cannot confer the technician role, and inviting an already-linked
  technician returns a conflict instead of an error.
- Role revocation now stops merchant accepting/offers and deactivates
  technician profiles; granting admin/support ends existing sessions.
- Future-dated bookings are governed by that day's daily capacity, not
  today's concurrent cap; rescheduling checks capacity and clears stale
  no-show/technician-acceptance state; merchant suspension no longer
  deadlocks with an in-flight acceptance; a suspended merchant's jobs
  cannot start through the technician path; re-assignment notifications
  are no longer suppressed by dedupe keys.
- Deactivated technicians lose booking-photo access; photo participation
  requires the matching session role.
- Privacy erasure now covers chat, favourites, push subscriptions, and
  booking photos including stored files; the customer data export
  (format version 2) includes chat, photo metadata, favourites,
  notifications, disputes, and masked WhatsApp contact state.
- Control characters in chat/profile/address/rebook text and impossible
  earnings date-time bounds now return validation errors instead of
  server errors or silently shifted ranges.
- Status registers reconciled to internal 99/100, overall 72/100, launch
  NO-GO, with the manual screen-reader pass (A11Y-01) as the only
  remaining internal item.


### Added (feature completion + rc.1 polish, 2026-12-19)

- Data export, rebook, public provider profiles/ratings, favourites,
  merchant earnings ledger, CSV exports; booking chat, photo evidence,
  web push (VAPID-gated), merchant slot-capacity dispatch.
- Compose photo volume + VAPID/photo env pass-through; env docs
  completed; dead Pages flag removed; `license: UNLICENSED`;
  version `1.0.0-rc.1`; release notes draft
  `docs/releases/v1.0.0-rc.1.md`.
- Vitest 843 passed / 3 skipped (real-PostgreSQL suite CI-only).

### Fixed (UI fidelity + responsive verification, 2026-12-19)

- Workshop Precision fidelity across all 213 routes via shared
  tokens/components: safety-orange CTA (`--cta #ff5a1f`, charcoal text),
  charcoal secondary/rail everywhere (incl. fixture customer/merchant/
  technician/admin), footer/legal link spacing, compact cookie bar,
  framed hero photo (no gradient), radius 4/8 + zeroed shadows,
  per-state status badges, mono price/time/ID/KPI, 56px header with
  typographic wordmark only, Mobile1-style category tiles (4-col
  mobile, charcoal 1.75-stroke line icons, orange active), square
  skeletons, 1.75-stroke icons, reduced-motion-safe transitions,
  themed 404/500 panels.
- Responsive sweep (`scripts/responsive-check.mjs`, `--sample` for CI):
  213 routes x 360/390/768/1024/1440, fixture personas + prod
  public/auth = 1,285 checks; overflow/clipping/horizontal-scroll/
  touch-target failures fixed (checkbox label targets, app H1s).
  Interaction crawl (`scripts/interaction-crawl.mjs`): 470 page crawls,
  13,244 links, 4,749 buttons, 1,806 safe clicks all responded, no
  dead `#` links. Axe 138 passed, visual baselines regenerated (10),
  Vitest 762 passed / 3 skipped, Lighthouse performance 100 x4,
  accessibility 98-100.
- GitHub Pages frontend preview workflow (`.github/workflows/pages.yml`
  + `scripts/build-pages.mjs`): demo/fixture build at `/FixHub24/`
  with SPA 404 fallback; fictional data only, backend stays VPS-later.
- Readiness figures corrected: **~70% progress toward
  deployment-ready; 0% launch-ready / NO-GO** (gates 0/6, phase exits
  1/18). Earlier ~82%/~78% figures are superseded history.

### Fixed (feature/docs excellence audit, 2026-12-18)

- Service search now matches category names, EN/TE descriptions and
  common synonyms token-by-token ("leak", "plumber", "air
  conditioner", "fridge" previously returned no results), with
  regression tests. Feature-completeness comparison and the remaining
  internal-only backlog are recorded in
  `docs/quality/feature-completeness-audit.md`.
- Stale status claims reconciled to the production checklist (~82%):
  README real-PostgreSQL CI status, docs index percentage, checklist
  header brand/breakdown, launch-pack decision states (D-01/D-02/
  D-03/D-08/D-10/D-13) and sequence, PROGRESS evidence banner and
  sitemap domain note. External blockers unchanged.

### Changed (Workshop Precision theme applied, 2026-12-18)

- Owner selected Muse Theme 2 "Workshop Precision" on 2026-12-18,
  closing launch-pack decision D-01 and the UI-redesign gate; the
  other presented theme options stay unbuilt. Applied to all
  screens (public, auth, customer, merchant, technician, admin,
  demo): off-white/charcoal/safety-orange tokens, Swiss grid, 1px
  rules, radius 4/8, monospace price labels, charcoal workspace
  rail, flat header/footer/bottom-nav, disabled-button contrast
  fixed. Verified: screenshots refreshed (6, demo-labelled), visual
  baselines regenerated (10), Playwright 142 passed exit 0 incl.
  axe 28 public + 41 authenticated routes, Lighthouse performance
  98–100 / accessibility 96–100 / best-practices 100 / SEO 91–92,
  coverage 87.52% lines (751 passed, 3 skipped; thresholds raised
  to 86/84/76/74).
- Production checklist, launch readiness pack and README status
  reconciled: overall ~78% → ~80% (roadmap phases/gates ~57% → ~60%
  for Phase 05 BLOCKED → PARTIAL; engineering, wording, cleanup and
  repo shares unchanged). Selected palette is theme-only — permanent
  logo, tagline and domain remain owner-open (D-02), and all external
  blockers (legal/GST, merchants/pricing, Resend/WhatsApp,
  hosting/domain/secrets/staging, support, Telugu review, pilot,
  final GO) are unchanged.

### Changed (phase 9 non-UI, 2026-12-18)

- OpenAPI contract completed: typed success bodies 82/83 (sole exception
  bodiless 204 logout), operationIds 83/83, 117 component schemas.
- First-admin bootstrap CLI: env-gated, one-time, audited, no default
  credentials; production boot refuses if left armed.
- Retention/erasure executor with legal-hold migration 013, gated default
  OFF behind approved-policy flag; no invented retention periods.
- Coverage 83.47% lines (714 passed, 3 skipped). Overall ~78%.
  External blockers unchanged; no visual/theme change.

### Changed (phase 7 non-UI + phase 8C docs, 2026-12-18)

- API boot extracted to a testable module (29 tests) and 68 branch tests
  added; coverage 81.10% → 83.00% lines (thresholds 82/80/70/70; 85%
  pending post-theme component coverage).
- API error catalogue published (`docs/engineering/api-error-catalogue.md`):
  62 codes, 83/83 operations documented; monitoring runbook gained alert
  thresholds, 5 incident playbooks and a staging drill script (NOT RUN).
- Phase 8C: production checklist reconciled against phase 5–7 evidence,
  README status aligned to ~74%, stale test/coverage figures corrected,
  phase-8 checklist section prepared with the final overall % left as a
  coordinator placeholder. External blockers unchanged; Phase 01 exit
  remains open (zero interviews). No visual/theme change.

### Changed (phase 6C coverage, 2026-12-18)

- Behaviour tests for the lowest-covered logic modules; coverage
  75.35% → 81.10% lines (554 passed, 3 skipped), thresholds raised to
  80/78/68/67. Flaky-test hardening (timer/storage cleanup, deterministic
  clocks) and an IPv6 loopback SSL-guard fix.

### Changed (phase 6B wording/docs, 2026-12-18)

- Full English production copy audit (631 locale keys plus
  demo/location/communications copy and root docs): canonical terms
  fixed — FixHub24, Tanuku, cash on completion (no "(COD)" in user
  copy), verified provider in customer copy, centre/labour spelling.
- Demo/sample/preview wording removed from production surfaces
  (service areas, contact, cookies, partners, FAQ, legal pages and
  the real service-record download, previously labelled "LOCAL
  DEMO"); demo-fixture surfaces keep their labels. Regression tests
  guard production keys against demo wording.
- Legal pages: per-policy draft scope copy for terms, privacy,
  cancellation, refund and merchant terms; entity/GST placeholders
  consistent, still unapproved, pages stay labelled drafts.
- Telugu: structural EN/TE parity verified; brand name restored to
  FixHub24 where the 24 was dropped; formal imperatives and spelling
  unified. Native review NOT done — prioritised hand-off list in
  `docs/quality/wording-and-telugu-review.md`.
- README: status reconciled to ~70%, merchant verification and
  support/dispute flowcharts added, private-review and payment-record
  wording corrected. CONTRIBUTING/SECURITY accuracy re-verified.
  No visual/theme change (owner theme selection pending).

### Changed (phase 6A security hardening, 2026-12-18)

- CSRF failure on a valid session is 403 `CSRF_FAILED` and no longer
  clears session cookies; every JSON error body carries `requestId`;
  no-store/CSP/Permissions-Policy and related headers on API JSON;
  exact-origin CORS; opt-in token-gated `/metrics`. Backup/rollback
  drill-record templates added with honest NOT RUN status. `npm audit`
  was policy-blocked locally; the CI audit gate is unchanged.

### Changed (phase 5, 2026-12-18)

- Coverage raised to 75.35% lines (441 tests + 3 skipped
  real-PostgreSQL integration tests); authenticated axe coverage on
  41 routes; demo graph dead-code eliminated from the production
  bundle; Lighthouse desktop performance 99 on all 4 URLs with
  error-level budgets; compiled API in Docker; real-PostgreSQL CI
  integration suite added (not yet run in CI/staging).

### Changed (phase 4, 2026-12-18)

- Split demo-pages, app-screens and real-booking monoliths into module
  folders with barrel re-exports; registry-admin reduced 1435→813 lines
  plus extracted modules; styles.css split into six partials under
  `src/styles/`. No behaviour change.
- Consolidated 14 root matrices/registers under `docs/matrices/` with
  an index; inbound links updated, documentation validator green.
- Extracted 128 inline booking EN/TE strings into locale keys with
  parity coverage; fixed the `FIXHUB2424` service-record typo.
- Removed 14 unused UI components and 8 unused dependencies.
- Axe coverage extended to 28 public routes; visual-regression
  baselines added for 5 routes on desktop and mobile; Lighthouse
  budgets cover 4 URLs. Coverage raised to 68.89% lines (380 tests).

- Merged remote `develop` work: local self-hosted fonts, Vite 8.4.4,
  disposable PostgreSQL backup/restore and migration-rollback proofs,
  honest demo analytics, bilingual demo continuity tests. Demo-router
  isolation was superseded by the single-PostgreSQL-stack removal.

### Added

- Owner production decision record dated 2026-12-17: Tanuku web/PWA +
  cash-on-completion launch scope, proprietary licence, `develop`-only
  branch rule, native apps and online payments post-launch, brand
  identity still open
  ([docs/governance/owner-production-decision-2026-12-17.md](docs/governance/owner-production-decision-2026-12-17.md)).
- Proprietary [LICENSE](LICENSE) and [NOTICE](NOTICE),
  [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), CODEOWNERS, issue and pull
  request templates.
- [Production checklist](docs/PRODUCTION_CHECKLIST.md) as the single
  honest launch-status register (PASS / PARTIAL / BLOCKED / NOT STARTED
  with evidence and named dependencies).
- Deployment platform files: `Dockerfile`, `docker-compose.yml`,
  `.dockerignore`, and runbooks for deployment, backup/restore,
  monitoring/incidents and rollback/kill-switch under `docs/runbooks/`.
- CI workflow renamed to `.github/workflows/ci.yml` with a real
  PostgreSQL service job; Dependabot now covers npm and GitHub Actions.

### Changed

- [README.md](README.md) rewritten as the premium repository front page
  with an honest pre-launch status box, feature/role tables and
  architecture, booking/dispatch and auth flowcharts.
- [AGENTS.md](AGENTS.md), [CONTRIBUTING.md](CONTRIBUTING.md) and
  [SECURITY.md](SECURITY.md) updated: application code exists, the
  local-only statements are superseded for the approved scope, and
  security reporting uses GitHub private vulnerability reporting.
- Stale 100% / PASS claims in the matrices carry dated correction
  banners pointing to the production checklist. Historical content is
  preserved below the banners.
- Root matrices/registers consolidated under `docs/matrices/`
  (2026-12-18) with an index; inbound links updated. Launch sign-in
  wording corrected to email OTP + PostgreSQL atomic acceptance
  (no phone-OTP/Redlock in launch scope); native apps and online
  payments remain post-launch.

## History (pre-2026-12-17, summarised)

- Governed planning foundation: product charter, requirements,
  architecture and journey specifications, 20-phase roadmap (V4.1),
  decision/risk registers and traceability matrices under `docs/`.
- Local demonstration UI (React + Vite) with fictional demo personas and
  browser storage, plus a narrow PostgreSQL-backed Express API slice
  (email sign-in, persisted bookings, merchant offers, support requests)
  with Vitest and Playwright suites. Demo and in-memory paths coexisted
  with the real stack; the 2026-12-17 audit found the product not
  production-ready and earlier readiness percentages unreliable.
- Phase 00 closed as planning; Phase 01 feasibility in progress at the
  last checkpoint. See [PROGRESS.md](PROGRESS.md) and
  [blocker.txt](blocker.txt) for the full record.
