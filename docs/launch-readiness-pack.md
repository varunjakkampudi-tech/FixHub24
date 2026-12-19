# FixHub24 — launch readiness pack (owner decision list)

Prepared 2026-12-18 (phase 10A, docs only); updated 2026-12-18 under
the owner's decision delegation — every legitimately decidable item is
decided with rationale in
[governance/decision-delegation-2026-12-18.md](governance/decision-delegation-2026-12-18.md).
This is the complete list of decisions and external actions that stand
between the current pre-launch state (~70% progress toward deployment-ready; 0% launch-ready / NO-GO; ~82% was the superseded figure on the
[production checklist](PRODUCTION_CHECKLIST.md) definition) and a
public Tanuku web/PWA + cash-on-completion launch. Closed: D-01 theme,
D-03 image rights (replaced), D-12 repo remote steps. Decided, with
only real-world execution remaining: D-02 brand/domain (purchase =
spend), D-06 pricing framework/coverage, D-08 WhatsApp launch waiver,
D-10 support/SLA, D-13 pilot design. Surface-only: D-04 legal/GST,
D-05 merchants, D-07 Resend, D-09 hosting, D-11 Telugu review,
D-14 final GO.
Nothing here can be closed by code or documentation alone; each item
names the exact next action, who must do it, what it unblocks, and the
evidence to record when it is done.

Rules that apply to every item:

- Spending, provider activation, external communication and public
  launch each need explicit owner approval (checklist GOV-06). No
  amount in this pack is pre-approved; no price, fee or budget is
  stated here because none has been confirmed.
- A checklist row changes status only with evidence: link the commit,
  test run, provider record or owner decision that proves it.
- An item the owner chooses not to do before launch is not silently
  dropped: record an explicit waiver in the production checklist
  (LCH-01) naming the row, the reason and the accepted risk.
- Secrets (API keys, passwords, HMAC secrets) go only into the host
  environment / provider dashboards — never into this repository, chat
  or documents.

Execution-ready packs for D-04–D-10 and D-13 are in
[launch/](launch/README.md) (legal/GST, merchant onboarding, Resend,
WhatsApp/Twilio, hosting/staging, pilot, support).

## Decision list

### D-01 — Theme selection (UI redesign gate) — CLOSED 2026-12-18

- **Decision:** owner selected **Muse Theme 2 "Workshop Precision"**
  on 2026-12-18. The other presented options stay unbuilt.
- **Status:** selection closed; theme applied to all screens and
  verified 2026-12-18 — screenshots refreshed, visual baselines
  regenerated, Playwright 142 passed exit 0 incl. axe, Lighthouse
  performance 98–100, coverage 87.52% lines (ENG-04, A11Y-01).
- **Scope limit:** theme selection alone did not settle brand
  identity; that was decided separately the same day under D-02
  (decision delegation), leaving only the domain purchase.
- **Unblocks:** UI redesign of all screens under the chosen theme,
  component coverage toward 85% lines (ENG-04), refreshed visual
  baselines, the disabled-button contrast re-check (A11Y-01), roadmap
  Phase 05/06 visual progress (Phase 05 BLOCKED → PARTIAL; neither
  phase closes until verification + D-02).

### D-02 — Permanent brand identity — DECIDED 2026-12-18 (domain purchase = spend blocker)

- **Decided 2026-12-18:** FixHub24 by Viswatra, Workshop Precision
  palette/typography permanent, typographic wordmark only (no invented
  symbol), tagline "Trusted local help, at your door." — see the
  decision record. **Next action (spend blocker):** owner approves
  purchase of the recommended domain `fixhub24.in` (or an alternative),
  then DNS/TLS wiring under D-09.
- **Owner:** owner (domain spend approval).
- **Unblocks:** BRD-01; absolute URLs in `public/sitemap.xml` and
  `public/robots.txt` (both currently relative with a replace-before-
  submission note); final PWA manifest name/icons; domain-dependent
  items D-07/D-09; trademark/domain checks if the owner wants them.
- **Evidence to record:** approved identity assets + domain registrar
  record; waiver wording if launching on the current identity.

### D-03 — Image rights confirmation — CLOSED 2026-12-18 (replaced with generated images)

- **Closed 2026-12-18:** the five rights-uncertain source photographs
  were replaced with project-generated images and derivatives
  regenerated; provenance and labelling policy are recorded in
  [quality/asset-provenance-audit.md](quality/asset-provenance-audit.md).
  No owner rights confirmation is outstanding for the replaced files.
- **Owner:** closed (repo workstream).
- **Unblocks:** BRD-03 → PASS; safe public use of the hero and service
  photos at launch.
- **Evidence to record:** source + licence per file in the provenance
  audit, or the replacement commit.

### D-04 — Legal entity, GST and counsel-approved policies

- **Next action:** owner decides the legal entity form, completes any
  GST/e-commerce registration counsel says applies, and has counsel
  approve the final text of: terms of service, privacy policy,
  cancellation policy, dispute/refund handling, and the data-retention
  periods + erasure procedure. Entity name/GST details are then
  supplied for the legal pages (currently honest placeholders).
- **Owner:** owner + legal counsel. Contributors cannot draft final
  legal text or invent entity details.
- **Unblocks:** LEG-01; DAT-03 (retention/deletion live); enabling the
  retention/erasure executor, which is built and gated OFF until an
  approved policy version + periods exist; final legal-page copy;
  Phase 01 legal exit evidence.
- **Evidence to record:** entity/registration references (not
  credentials), counsel-approved policy version + date, approved
  retention periods.

### D-05 — Verified Tanuku merchants and technicians

- **Next action:** owner-led field outreach in Tanuku: recruit
  merchants/technicians per launch service category, collect the KYC /
  verification documents the admin queue expects, and approve them
  through the real verification flow once staging exists (D-09). Zero
  verified supply is claimed today.
- **Owner:** owner (field work); contributors support with the admin
  verification queue and onboarding flow.
- **Unblocks:** OPS-01; pilot (D-13); Phase 01/11 field evidence;
  honest "verified provider" claims in copy.
- **Evidence to record:** count of verified merchants/technicians per
  category + coverage area (no personal data in the repo).

### D-06 — Pricing/coverage — FRAMEWORK DECIDED 2026-12-18 (real merchant prices surface-only)

- **Next action:** owner + onboarded merchants confirm, per service:
  price or quote basis, what is included, service areas within/around
  Tanuku, and availability hours. Until then the product shows
  quote-on-request wording and no invented prices.
- **Owner:** owner + merchants.
- **Unblocks:** OPS-02; final pricing-page and service copy; pilot
  bookings with real amounts; unit-economics validation (Phase 01).
- **Evidence to record:** the confirmed catalogue/pricing sheet version
  - date; amounts live in product data, not in this pack.

### D-07 — Resend email activation (sign-in codes)

- **Next action:** owner creates/approves the Resend account, verifies
  the sending domain (SPF/DKIM DNS records; DMARC as counsel/provider
  advise), sets `RESEND_API_KEY` + `RESEND_FROM_EMAIL` in the host
  environment only, then a live send test of a real sign-in code to an
  owner-controlled inbox.
- **Owner:** owner (account, DNS, spending approval); contributors run
  the send test and record the result.
- **Unblocks:** CHN-01; SEC-02 real OTP delivery; real customer
  sign-in at launch (auth is email-code based, so this is on the
  critical path — it cannot be waived without changing the auth
  design).
- **Evidence to record:** domain-verification status + dated live send
  test result (no keys, no codes).

### D-08 — WhatsApp — LAUNCH WAIVER DECIDED 2026-12-18 (email + in-app first, WhatsApp phase 2)

- **Decided 2026-12-18:** launch waiver — email + in-app first,
  WhatsApp phase 2 (revisit at pilot end or 100 bookings). Phase-2
  activation means:
  Meta/Twilio sender verification, template approval for each
  notification type, consent wording, and an approved monthly budget
  cap; flags stay off until then.
- **Owner:** owner (provider verification, budget); contributors wire
  approved templates and run provider-verified tests.
- **Unblocks:** CHN-02; roadmap Phase 14; WhatsApp dispatch
  notifications in production.
- **Evidence to record:** sender/template approval references + budget
  cap, or the signed waiver in the checklist.

### D-09 — Hosting, domain, TLS, secrets — staging first

- **Next action:** owner provisions the approved self-hosted direction
  (Hostinger VPS or equivalent): server, production + staging domains
  (depends on D-02), TLS via host reverse proxy, and production secrets
  generated into the host `.env` only. Then, in order, using the
  existing runbooks: deploy staging → run the separate migration job
  (`docker compose run --rm app node dist-api/migrate.js`) → smoke
  tests + real-database E2E → first-admin bootstrap rehearsal →
  backup taken + restore drill → rollback/kill-switch drill →
  monitoring/alerting live with an on-call contact → repeat for
  production.
- **Owner:** owner (provisioning, spending, secrets); contributors
  execute runbooks and record drill results.
- **Unblocks:** DEP-03/04/05/06; DAT-01/DAT-02; ENG-02/ENG-03 real-DB
  proof; SEC-02/03/04 staging verification; PRD-01–04/07, DSP-01–03
  real-stack evidence; pilot (D-13).
- **Evidence to record:** staging/production URLs, dated drill records
  (backup/restore, rollback), alert test result, migration job output.
  Drill templates already exist in `docs/runbooks/` and are honestly
  marked NOT RUN until this item happens.

### D-10 — Support/SLA — DECIDED 2026-12-18 (staffing names surface-only)

- **Decided 2026-12-18:** SLA 07:00–21:00 IST daily, first response
  4 working hours, safety 1 hour in hours, dispute ack 1 business day /
  resolution target 5 (CHN-03). **Next action:** owner names who staffs
  those hours at launch; publish only expectations that will actually
  be met.
- **Owner:** owner.
- **Unblocks:** CHN-03; honest contact/help copy; LCH-02 support
  readiness.
- **Evidence to record:** staffing + hours + response target as
  approved; copy updated to match exactly.

### D-11 — Native Telugu review

- **Next action:** a native Telugu reviewer works through the
  prioritised hand-off list in
  [quality/wording-and-telugu-review.md](quality/wording-and-telugu-review.md)
  (money/consent/safety strings first), corrections are applied, and
  the reviewer signs off the final strings. Structural EN/TE key
  completeness is already test-enforced (I18N-01); this item is about
  translation quality.
- **Owner:** native Telugu reviewer (owner appoints); contributors
  apply corrections and re-run parity tests.
- **Unblocks:** I18N-02; wording/i18n share of the overall percentage;
  trustworthy Telugu money/consent/safety copy at launch.
- **Evidence to record:** reviewer sign-off + date + list of changed
  keys.

### D-12 — Repository remote steps — CLOSED 2026-12-18 (CI green, main protected, two branches)

- **Next action:** owner pushes `develop` (workflow-file changes may
  need the GitHub web UI — the current integration lacks the workflows
  permission), confirms CI runs green including the real-PostgreSQL
  integration job and `npm audit`, enables branch protection with
  required checks on `main` (and `develop` per the branch rule),
  enables private vulnerability reporting, and completes the recorded
  secret-rotation item. Local `npm audit` is policy-blocked (403), so
  the CI audit job is the authoritative dependency verdict.
- **Owner:** owner (account settings, push approval); contributors
  prepare everything locally first.
- **Unblocks:** REP-06; ENG-03 (real-PostgreSQL CI proof); SEC-05;
  SEC-01/SEC-06 closure evidence; promotion of ready work to `main`.
- **Evidence to record:** CI run links, protection settings screenshot
  or export, rotation completion note (no secret values).

### D-13 — Private pilot — DESIGN DECIDED 2026-12-18 (execution needs D-05/D-09)

- **Design decided 2026-12-18:** 4 weeks invite-only Tanuku core,
  10–15 merchants/20+ technicians, 100–200 households, success metrics
  + go/no-go in the decision record. **Next action:** after D-05, D-06
  and D-09, execute that design with real customers, merchants and cash
  on completion; collect feedback/defects; owner reviews results
  against the agreed go/no-go criteria.
- **Owner:** owner (pilot scope, participants, go/no-go); contributors
  support and fix.
- **Unblocks:** OPS-03; roadmap Phase 18; field validation that no
  document or test can substitute.
- **Evidence to record:** pilot dates, booking counts, feedback
  summary, defects found/fixed, go/no-go decision.

### D-14 — Final launch GO and announcement

- **Next action:** owner reviews the production checklist: every
  launch-scope row PASS, or an explicit waiver recorded per row
  (LCH-01). Only then: record the launch GO, promote `develop` to
  `main`, deploy production from `main`, and publish the launch
  announcement with support readiness in place (D-10).
- **Owner:** owner alone.
- **Unblocks:** GOV-05; LCH-01/LCH-02; roadmap Phase 19.
- **Evidence to record:** dated GO decision + deployed commit +
  production URL.

## Suggested sequence

Tracks that can run in parallel now (no dependencies): D-02 domain
purchase (spend), D-04 legal/GST, D-11 Telugu review, D-05/D-06 field
outreach. (D-01 theme, D-03 image rights and D-12 repo remote steps
closed 2026-12-18.)

Critical path to launch:

1. D-02 domain → D-09 hosting/TLS/secrets (staging) → D-07 Resend live
   sign-in → drills + monitoring (inside D-09).
2. D-04 legal policies → legal copy final + retention executor enabled.
3. D-05 + D-06 supply/pricing → D-13 pilot → fixes.
4. D-01 theme + UI redesign application + screenshot/axe-contrast/
   coverage/visual-baseline verification — done 2026-12-18.
5. D-10 support + D-11 Telugu sign-off + D-08 WhatsApp decision →
   D-14 final GO.

Post-launch (already decided, not in this pack's critical path):
native Android/iOS apps (LCH-03) and online payments/escrow (LCH-04).
