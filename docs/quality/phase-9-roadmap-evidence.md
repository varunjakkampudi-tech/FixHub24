# Phase 9C — roadmap phases/gates evidence-advance notes (non-UI)

Prepared 2026-12-18 on `develop` (base `6ded829`) as coordinator input.
This file **does not change any status** in
[PRODUCTION_CHECKLIST.md](../PRODUCTION_CHECKLIST.md), the README, or the
CHANGELOG; the coordinator reconciles those. No phase or gate is closed
by this document, no UI/theme/visual work is included, and no interview,
merchant, pricing, legal, provider, or staging evidence is claimed that
does not exist.

## What phase 9C added (evidence, not status changes)

### Coverage / function raise — api/ behaviour tests only

Coverage config (`vite.config.ts`): v8, include
`src/features/**/*.{ts,tsx}` + `api/**/*.ts`, thresholds
lines 82 / statements 80 / functions 70 / branches 70 (trailing measured
coverage by ~1 point). Recorded phase-7 measurement: lines 83.00%,
statements 81.52%, functions 71.30%, branches 71.14%. Re-measured at the
start of phase 9C on `6ded829`: **lines 83.16%, statements 81.69%,
functions 71.39%, branches 71.24%** (5,242/6,303 lines, 1,188/1,664
functions). The `api/` tree itself was already 99.16% lines / 98.78%
functions; the uncovered remainder was concentrated in the migration
entrypoint and a small set of guard branches, while the function-count
gap is dominated by UI components (out of scope until owner theme
selection — no UI component tests were added).

New real behaviour tests (20 tests, mocked-pool evidence only):

- `api/test/migrate-entrypoint.test.ts` (4 tests) — `api/migrate.ts` was
  0% covered. Now verified: fails closed with exit 1 and applies nothing
  when no database pool is configured; reports applied migration names;
  reports a no-op run; pool errors are logged by code only; the pool is
  closed on success, no-op, **and** when applying throws.
- `api/test/readiness-and-lifecycle-branches.test.ts` (16 tests) —
  readiness fallback with no runtime probe (ready outside production
  with dependencies honestly reported `not_configured`; never ready in
  production unconfigured; configured-database probe failure and
  pool-connect failure both report `not_ready`, client released);
  technician assignment refused with 409 `JOB_STATE_CONFLICT` for
  offered/completed/cancelled jobs with no writes; technician acceptance
  refused for in-progress/completed jobs with no writes; technician
  quote refused with 403 `MERCHANT_NOT_ELIGIBLE` for pending-verification
  and missing merchant profiles with no quote inserted/superseded;
  technician update de-duplicates service categories, passes
  `active=false` through as `false` (not null, so deactivation works
  through `COALESCE`), and audits `technician.updated` with
  `{active:false}`; `pageTotal` runs its count query only for an empty
  page beyond offset 0 and falls back to 0 for missing/non-numeric/
  negative totals instead of inventing a total.

Honestly not covered, by decision rather than omission:

- `api/server.ts` (thin entrypoint) and `api/boot.ts` exit-code line —
  bootstrap files owned by a parallel workstream in phase 9; boot logic
  itself is already unit-tested (phase 7).
- `api/migrations.ts` invalid-filename guard and
  `api/notification-outbox.ts` malformed-payload / unknown-event
  early-returns in the delivery-time recheck — defensive lines not
  reachable through the public surface without corrupting state between
  resolution and delivery, or adding a badly named migration file.
  Forcing them would be coverage gaming; they are candidates for a
  deliberate keep-or-remove decision, not silent deletion.

After-measurement (full `npm run test:coverage`, 714 passed / 3 skipped):
**lines 83.47%, statements 81.98%, functions 71.69%, branches 71.65%**,
with `api/migrate.ts`, `api/lifecycle.ts` (lines), and
`api/pagination.ts` at 100% and `api/app.ts` at 99.55% lines. Caveat:
parallel phase-9 workstreams had uncommitted files in the tree during
the after-run (denominator grew from 6,303 to 6,518 lines), so these
figures are not a clean before/after pair; the coordinator should
re-measure on the reconciled tree before updating ENG-04 figures or
raising thresholds.

### Dependency / security audit — exact result

- `npm audit --json` **could not run**: the registry audit endpoint is
  policy-blocked in this environment —
  `403 Forbidden - POST https://registry.npmjs.org/-/npm/v1/security/audits/quick - policy_denied`
  (`x-hatch-policy: zz_managed_internal_spaces_package_registries`).
  This is an environment restriction, not a clean audit. **No
  vulnerability conclusion is claimed.** The CI gate
  `npm audit --audit-level=high` in `.github/workflows/ci.yml` is
  unchanged and remains the authoritative check once workflows run.
- No alternative scanner (osv-scanner / audit-ci / snyk / trivy) is
  installed, and none was installed for this task.
- `npm outdated` (registry metadata, succeeded): 23 direct dependencies
  are listed; 19 have a newer version inside their declared semver
  range (`wanted` > current), and 5 have a newer major outside it
  (`@testing-library/jest-dom` 6.9.1→8.0.0, `@types/node` 22.x→26.x,
  `helmet` 8.3.1→9.0.0, `jsdom` 26.1.0→31.3.0, `typescript`
  5.9.3→7.1.2 — majors are breaking by definition and were not
  applied; `@types/node` also has an in-range patch). Every in-range update is a UI or
  dev-tooling package (Radix, TanStack, lucide-react, Tailwind,
  Playwright, tsx, supertest, type packages); **no API runtime
  dependency** (express, pg, helmet, cors, express-rate-limit, pino,
  zod, dotenv, swagger-ui-express) has an in-range patch pending.
- Lockfile inspection (`package-lock.json`, lockfileVersion 3, 517
  package entries, 27 runtime + 29 dev direct dependencies): only 30
  entries carry `resolved`/`integrity` fields, all pointing at
  `registry.npmjs.org`, none of those 30 lacks integrity, and no entry
  is flagged `deprecated`. The remaining 486 entries carry no
  resolved/integrity data, so tarball-integrity verification from the
  lockfile alone is not possible for them — recorded as an observation
  for the coordinator, not silently "fixed" by regenerating the
  lockfile mid-phase. Three packages declare install scripts
  (`@scarf/scarf`, `esbuild`, `fsevents` — all transitive tooling).
  `npm ls --depth=0` is clean (no missing/extraneous direct deps).
- **No dependency updates were applied in phase 9C.** Rationale: there
  is no security evidence to act on (audit blocked, not clean), no API
  runtime patch is available, the in-range updates are UI packages
  (excluded by the non-UI/theme-selection gate) or dev tooling, and
  `package.json` was concurrently modified by a parallel phase-9
  workstream, so lockfile churn would risk conflicts. Recommended
  coordinator action: apply the in-range UI/dev updates in one
  deliberate, test-verified change after theme selection (or sooner for
  dev-only patches such as tsx/supertest if desired), and treat the
  first real CI `npm audit` result as the security baseline for SEC-06.

## Roadmap phases/gates — evidence advance notes

Evidence levels and phase statuses remain as recorded in
[PRODUCTION_CHECKLIST.md](../PRODUCTION_CHECKLIST.md) and governed by
the [master roadmap](../roadmap/master-roadmap.md) and
[stage-gate policy](../governance/stage-gate-policy.md). The notes below
only record what evidence exists now versus what each exit still needs;
they advance no status by themselves.

- **Phase 00 — foundation & governance:** closed as planning. No change.
- **Phase 01 — feasibility: EXIT REMAINS HONESTLY OPEN.** Reconciliation
  of the two records: the
  [feasibility exit criteria](../product/feasibility/exit-criteria.md)
  record 10/10 retained scoped desk-assessment criteria PASS after
  owner amendments that (a) removed formal customer/merchant interviews
  from the active criteria on 2026-10-15 because the founder cannot
  undertake them — **zero interviews occurred, none are claimed, and
  nothing was backfilled** — (b) deferred `P01-DOD-008`
  (provider/account/billing evidence) to before provider selection and
  the Phase 14 exit, and (c) removed `P01-DOD-014` (owner exit
  disposition) from the scored denominator while keeping it as a
  separate gate. The checklist therefore correctly keeps Phase 01
  PARTIAL/SPECIFIED: desk research cannot substitute for field demand,
  verified supply, confirmed pricing, or legal/GST clearance
  (LEG-01, OPS-01/02), and the owner exit disposition is still
  unrecorded. Phase 9C adds no Phase 01 evidence and fabricates none.
- **Phases 02–04 — requirements, architecture, journeys:** SPECIFIED /
  CODED / UNIT-TESTED as recorded. Phase 9C test evidence marginally
  strengthens Phase 04 (lifecycle guard branches) and Phase 03
  (readiness contract behaviour) at the UNIT-TESTED level only;
  independent coverage review (02) and staging contract verification
  (03) and real-DB proof (04, ENG-03) remain owed.
- **Phase 05 — branding:** BLOCKED on owner identity approval (BRD-01).
  Theme options await owner selection; no UI work was done in 9C.
- **Phase 06 — UI/UX specs:** BROWSER-TESTED as recorded; unchanged.
- **Phase 07 — Lovable:** SUPERSEDED by direct implementation. No change.
- **Phase 08 — frontend portability:** BROWSER-TESTED; real-device
  installability matrix still owed. Unchanged by 9C.
- **Phase 09 — engineering baseline & CI/CD:** CODED. 9C adds coverage
  tests and an exact dependency-audit record (blocked locally, CI gate
  unchanged). Exit still needs the workflow push, branch protection,
  and a first green CI run including `npm audit --audit-level=high`
  and the real-PostgreSQL job (REP-06, ENG-03) — remote owner steps.
- **Phase 10 — backend/identity/privacy:** UNIT-TESTED. 9C strengthens
  readiness/migration-entrypoint behaviour; live email provider
  (CHN-01) and privacy policy (LEG-01) remain external blockers.
- **Phases 11–13 — marketplace, dispatch, lifecycle:** UNIT-TESTED.
  9C adds lifecycle/onboarding guard-branch evidence (assignment,
  acceptance, quote eligibility, technician deactivation). Verified
  supply (OPS-01), real-DB concurrency proof (ENG-03), and real-DB
  browser E2E (ENG-02) remain owed; no status advance is justified on
  mocked-pool tests alone.
- **Phase 14 — WhatsApp/push:** BLOCKED, flags off, provider evidence
  external (CHN-02); deferred `P01-DOD-008` also lands here.
- **Phase 15 — web integration:** BROWSER-TESTED (mock API); real-DB
  browser proof pending. Unchanged.
- **Phase 16 — native apps:** POST-LAUNCH. No change.
- **Phase 17 — security/reliability/operations:** UNIT-TESTED +
  BROWSER-TESTED locally. 9C's audit record is a **non-result**
  (endpoint policy-blocked), so SEC-06 must not advance on it; staging,
  live monitoring, and restore/rollback drills remain pending
  (DEP-03/05/06, DAT-02).
- **Phase 18 — private pilot:** NOT STARTED; depends on staging +
  verified supply (OPS-03).
- **Phase 19 — public launch:** BLOCKED on owner GO after every launch
  row passes (GOV-05, LCH-01).

Gates G0–G5: **none is passed or advanced by phase 9C.** G0 still lacks
field/legal feasibility evidence and owner exit disposition for
Phase 01; G1 awaits branding/UI approval; G2 was superseded in form by
direct implementation but its mobile-compatibility proof is still
partial; G3 awaits real-DB/staging end-to-end verification; G4 awaits
security/operational proof and pilot; G5 awaits explicit owner GO.

## Suggested coordinator reconciliations (proposals only)

1. ENG-04: replace phase-7 coverage figures with a fresh measurement on
   the reconciled phase-9 tree; consider raising thresholds only to
   ~1 point below that measurement, per the existing policy comment.
2. SEC-06: append the exact 2026-12-18 phase-9C audit non-result
   (403 `policy_denied`, no conclusion claimed, no updates applied and
   why) so the row does not imply a local audit passed.
3. DAT-01: note the migration entrypoint is now behaviour-tested
   (fail-closed without `DATABASE_URL`, pool always closed); production
   migration job evidence is still owed, so PARTIAL stands.
4. Phase table: no status changes from 9C. Phase 01 stays PARTIAL with
   zero interviews claimed; Phase 09/17 evidence text may cite this
   file.
5. Decide deliberately on the defensive unreachable lines listed above
   (keep with a comment, or remove) instead of chasing them for
   coverage percentage.
