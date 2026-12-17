# Changelog

All notable changes to FixHub24 are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). FixHub24 is
pre-launch and proprietary (see [LICENSE](LICENSE)); no public release
has been made, so there are no released versions yet. Entries before
2026-12-17 are summarised from the execution register in
[PROGRESS.md](PROGRESS.md), which remains the detailed historical record.

## [Unreleased]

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
