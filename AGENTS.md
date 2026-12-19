# Workspace guidance

FixHub24 is a bilingual (English/Telugu) local-services marketplace under
the Viswatra parent brand, being completed for a Tanuku-first production
launch as a web/PWA with cash on completion. It is **pre-launch and not
live**. Its canonical GitHub repository is `varunjakkampudi-tech/FixHub24`.
Read relevant documents and this file before changing project material.

## Governance supersession — owner decision 2026-12-17

The owner approved production completion on 2026-12-17. The full record is
[docs/governance/owner-production-decision-2026-12-17.md](docs/governance/owner-production-decision-2026-12-17.md).
It supersedes earlier "local-only demonstration / production and deployment
not authorised" statements for this scope:

- **Scope:** Tanuku first, web/PWA first, cash on completion (COD).
- **Post-launch:** native Android/iOS apps and online payments/escrow.
- **Licence:** proprietary, all rights reserved — see [LICENSE](LICENSE)
  and [NOTICE](NOTICE). No reuse or redistribution rights.
- **Branch rule:** only two branches exist — `main` and `develop`. Work on `develop` only; `main` is production/deployment only, kept in sync with ready, verified work and protected with required checks. Do not create feature or other
  branches unless the owner explicitly changes this rule. Promote/sync to
  `main` only when the work is ready and verified. (`main` remains the
  default branch on GitHub.)
- **Brand identity:** DECIDED 2026-12-18 under owner decision
  delegation ([decision record](docs/governance/decision-delegation-2026-12-18.md)):
  FixHub24 by Viswatra, Workshop Precision palette/typography permanent,
  typographic wordmark only (no invented symbol), tagline "Trusted local
  help, at your door." Domain purchase (`fixhub24.in` recommended) is a
  spend blocker.
- **External blockers remain blocked:** legal entity/GST and approved
  policies, verified Tanuku merchants/technicians and pricing/coverage,
  WhatsApp Business activation, email domain authentication,
  hosting/domain/TLS/secrets, support staffing, native Telugu review and
  the final owner launch GO. No agent can close these with code or docs.
- **No fabricated readiness:** never claim 100%, launched, or PASS without
  evidence. The honest status register is
  [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md). Never invent
  prices, merchants, technicians, reviews, ratings or legal entity details.
  Label sample/demo content as such.
- Spending, provider activation, external communication and public launch
  still need explicit owner approval.

Historical governance (preserved for traceability, not current authority):
Phase 00 was published and closed as planning; Phase 01 feasibility was in
progress with sequential phase gates G0–G5; the 2026-10-15 work authority
([docs/governance/product-foundation-work-authority.md](docs/governance/product-foundation-work-authority.md))
permitted research/requirements/architecture preparation and a separately
authorised local-only UI demonstration. Stable requirement, decision
(including DEC-016, DEC-017, DEC-018), risk (including RISK-005, RISK-016)
and other traceability IDs remain intact and must be preserved.

## Product and brand constraints

- Viswatra is the confirmed parent brand.
- FixHub24 is the owner-selected product name under Viswatra.
- “A–Z Services” and `viswatra-marketplace` are historical planning identifiers, not current product names.
- Brand identity decided 2026-12-18 (see decision record); domain purchase pending owner spend approval.
- `fixhub24-platform` remains a recommended identifier only; the owner-selected repository currently uses `FixHub24`. Do not rename this workspace or repository absent a separate owner decision.
- Do not invent a logo symbol beyond the decided typographic wordmark.
- Never put the owner's personal name in app/website UI, placeholders,
  examples or copy. Use generic placeholders.

## Implementation boundaries

- Production runs **one real stack**: the PostgreSQL-backed API. Demo
  personas, browser-storage records, in-memory repositories and fake
  adapters must not ship in a production build, and auth/API failure must
  fail closed — never silently fall back to demo mode.
- Do not assume Lovable can access or import this workspace or a GitHub
  repository. Keep any existing Lovable project untouched.
- The `apps/`, `services/`, `packages/`, `infrastructure/`, and `tests/`
  trees in older architecture material are specifications, not a scaffold
  instruction. The real code lives in `src/` (web) and `api/` (Express API).
- Do not install dependencies, create paid infrastructure, spend credits,
  or deploy/publish without explicit task authorization. Self-hosted /
  Hostinger VPS friendly deployment is the approved direction; do not
  introduce AWS into this product.
- The repository is public. Do not put secrets, private filesystem paths,
  personal data, or confidential material in tracked content. Historical
  commits may retain previously committed content even after current files
  are corrected.
- Repository security settings, CI results, and local documentation checks
  are separate evidence; never infer application security or production
  readiness from documentation validation or green unit tests alone.

## Documentation practice

### Domain-oriented structure

Use meaningful product/domain names for active files, folders and tests, not numbered phase or temporary import/migration names. Roadmap phase identifiers 00–19, their order, stable traceability IDs and approval gates remain intact inside the governing content. Keep retired locations only as explicit commit-relative provenance, not duplicate active files. Update links, scripts, inventories, hashes and regression fixtures together. Record reference-only changes without pretending they approve requirements, identity, implementation or phase exit. Temporary restructure tooling must be removed after replacements are verified. Historical originals and private recovery data must not be fabricated, exposed or deleted as a side effect of filename cleanup.

- Preserve stable requirement, decision, risk, and other traceability IDs.
- Mark facts, proposals, assumptions, and unresolved external dependencies distinctly.
- Do not claim owner approval, roadmap completion, implementation, testing, or release evidence that is not present.
- Matrices and registers under `docs/matrices/` keep their historical
  content under dated correction banners; current status lives in
  [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md).
- Historical roadmap V4 remains unavailable/unverified. Reconstructed V4.1
  is approved as governing future planning through explicit owner
  delegation recorded 2026-10-15 in
  [docs/reviews/foundation-approval.md](docs/reviews/foundation-approval.md);
  the provenance limitation is accepted without claiming recovery. The
  2026-12-17 decision changes launch sequencing (web/PWA + COD first,
  native/payments post-launch); it does not rewrite roadmap history.

## Ownership and review workflow

The human owner retains legal, financial, account and external authority
and final merge/launch accountability. Agents implement and verify within
the authorised scope, resolve routine internal decisions without repeated
confirmation, and surface genuine blockers, spending, secrets and
consequential choices. Do not simulate independent approval, weaken branch
protections, fabricate checks, or merge/promote to `main` before the work
is ready. Read the
[solo-maintainer policy](docs/governance/solo-maintainer-policy.md) before
delivery. Note: pushing changes under `.github/workflows/` may require the
GitHub web UI because the current integration lacks the workflows
permission.
