# Contributing

FixHub24 is a proprietary Viswatra product (see [LICENSE](LICENSE)).
This repository contains application code — a React/Vite web app in
`src/` and an Express/PostgreSQL API in `api/` — plus product and
governance documentation in `docs/`. It is pre-launch; the approved
launch scope is Tanuku web/PWA with cash on completion, per the
[owner production decision of 2026-12-17](docs/governance/owner-production-decision-2026-12-17.md).
Contributions are accepted only from people the owner has authorised;
participation grants no licence or ownership rights.

## Before proposing a change

- Read [AGENTS.md](AGENTS.md) and the relevant documents in
  [docs](docs/README.md). Current launch status is in
  [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md).
- Only two branches exist — `main` and `develop`. Work on the `develop` branch only; `main` is production/deployment only, kept in sync with ready, verified work and protected with required checks. Do not create feature or other
  branches unless the owner explicitly changes that rule. Promotion to
  `main` happens only when work is ready and verified.
- Preserve stable requirement, decision, risk, role, permission, and
  definition-of-done identifiers.
- Label proposals, assumptions, owner decisions, and verified evidence
  distinctly. Do not imply product readiness, launch approval, or
  implementation evidence without records.
- Never invent prices, merchants, technicians, reviews, ratings or legal
  entity details. Label sample/demo content as such. Never put the
  owner's personal name in UI, placeholders, examples or copy.
- Brand identity (logo, colours, typography, domain, tagline) is still
  open: keep the current identity, do not add a permanent logo.
- Do not add external integrations, paid services or production
  infrastructure without explicit owner authorization.

## Changes and review

- Keep changes scoped. Run the checks that cover your change and describe
  any checks not run:
  - `npm run typecheck` and `npm run lint`
  - `npm test` (app + API Vitest suites)
  - `npm run test:docs` (documentation validator regressions) and
    `node scripts/validate-documentation.mjs` for documentation changes
  - `npm run build` for web changes
- Production code must use the single PostgreSQL-backed stack. Demo
  personas, in-memory repositories and fake adapters must not ship in a
  production build; auth/API failure must fail closed.
- Do not include secrets, personal data, confidential content, or local
  machine paths. The repository is public. Use environment variable
  placeholders from `.env.example`, never real values.
- Apply the [risk-based solo-maintainer policy](docs/governance/solo-maintainer-policy.md).
  Owner self-review is not an independent GitHub approval, and enforced
  branch protections cannot be bypassed.
- Note: changes under `.github/workflows/` may need to be pushed through
  the GitHub web UI because the current integration lacks the workflows
  permission.

Security issues go through private vulnerability reporting — see
[SECURITY.md](SECURITY.md). Conduct expectations are in
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
