## Summary

<!-- What changed and why. Link the checklist ID(s) from docs/PRODUCTION_CHECKLIST.md. -->

## Branch rule

- [ ] This change is on `develop` (no feature/other branches), or is the
      approved promotion of `develop` to `main`.

## Evidence

<!-- Commands run and results. State checks NOT run. Green unit tests do
     not prove production readiness. -->

- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm test`
- [ ] `npm run test:docs` and `node scripts/validate-documentation.mjs` (docs changes)
- [ ] `npm run build` (web changes)

## Honesty checks

- [ ] No invented prices, merchants, technicians, reviews, ratings or legal details.
- [ ] Sample/demo content is labelled as such; nothing demo ships in a production build.
- [ ] No secrets, personal data or local paths. No owner's personal name in UI/copy.
- [ ] Brand identity untouched (still open); no invented permanent logo.
- [ ] Production checklist updated if launch status changed, with evidence.
