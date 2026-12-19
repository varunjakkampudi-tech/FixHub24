# Owner production decision — 2026-12-17

Status: **recorded owner decision**. This document records the owner's
2026-12-17 instruction to complete FixHub24 for production and the scope
approved with it. It supersedes earlier "local-only demonstration /
production not authorised" statements **for the scope below only**. It does
not claim the product is production-ready, launched, or legally cleared.

## Decision

| Item | Approved position |
|---|---|
| Launch geography | Tanuku first |
| Launch surface | Web / PWA first |
| Payments at launch | Cash on completion (COD) |
| Native Android/iOS apps | Post-launch phase |
| Online payments / escrow | Post-launch phase |
| Licence | Proprietary, all rights reserved (see [LICENSE](../../LICENSE)) |
| Working branch | `develop` only; promote to `main` when ready. No other branches unless the owner explicitly changes this rule |
| Brand identity | Still OPEN — logo, colours, typography, domain and tagline are not approved. Keep the current identity; do not invent a permanent logo |
| Parent brand / product | Viswatra / FixHub24 (unchanged) |

## What this supersedes

- Statements in [AGENTS.md](../../AGENTS.md), the root
  [README.md](../../README.md), [CONTRIBUTING.md](../../CONTRIBUTING.md),
  [SECURITY.md](../../SECURITY.md) and [PROGRESS.md](../../PROGRESS.md) that
  described the repository as a local-only demo with production/deployment
  unauthorised. Those statements are historical from 2026-12-17; the
  traceability IDs, phase history and evidence notes behind them are
  preserved, not deleted.
- The earlier "no licence / temporary proprietary posture" note is replaced
  by an explicit proprietary [LICENSE](../../LICENSE) and
  [NOTICE](../../NOTICE). This grants no reuse rights.
- The original single-coordinated-launch expectation (web + native apps
  together) is deferred: native apps move to a post-launch phase.

## What this does NOT approve or claim

- **Not launched.** No public production launch is approved by this record.
  Launch remains an owner-only GO decision after the
  [production checklist](../PRODUCTION_CHECKLIST.md) passes with evidence.
- **Not 100%.** Earlier 100% / PASS matrix claims are corrected by dated
  banners on those matrices and reconciled in the production checklist.
  Green local tests do not prove production readiness.
- **External blockers stay blocked** until real-world evidence exists:
  legal entity/GST and counsel-approved policies; verified Tanuku
  merchants/technicians with confirmed pricing and coverage; WhatsApp
  Business verification, templates, consent and budget; email (Resend)
  domain authentication; hosting/domain/TLS and production secrets;
  support staffing; native Telugu review; final owner launch GO.
- **No fabricated facts.** Prices, merchants, technicians, reviews,
  ratings, legal entity details and launch dates must never be invented in
  code, copy or documentation. Sample/demo content must be labelled as such.
- **No spending, provider activation or external communication** is
  authorised by this record alone; those still need explicit owner approval.

## Operating rules from this decision

1. Work on `develop` only. Do not create feature/other branches. Sync or
   promote to `main` only when the work is ready and verified.
2. Production must run a single real stack (PostgreSQL-backed). Demo data,
   demo personas and in-memory repositories must not ship in a production
   build, and auth/API failure must fail closed, never fall back to demo.
3. Keep the current brand identity until the owner approves a permanent
   identity. Existing imagery is illustrative/sample unless provenance says
   otherwise.
4. Every production claim needs evidence in the
   [production checklist](../PRODUCTION_CHECKLIST.md): PASS, PARTIAL,
   BLOCKED or NOT STARTED, with the named dependency for anything blocked.

## Related records

- [AGENTS.md](../../AGENTS.md) — workspace guidance with the supersession summary
- [Production checklist](../PRODUCTION_CHECKLIST.md) — honest launch status
- [PROGRESS.md](../../PROGRESS.md) — execution register (history preserved)
- [blocker.txt](../../blocker.txt) — blocker register (owner entries are owner-written only)
- [Decision register](decision-register.md) — earlier decisions, including DEC-016, DEC-017, DEC-018
