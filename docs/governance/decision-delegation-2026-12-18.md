# Decision delegation record — 2026-12-18

The owner instructed Muse to decide everything with the best decisions
(2026-12-18). This record closes every launch-pack decision
([launch-readiness-pack.md](../launch-readiness-pack.md) D-01–D-14)
that can legitimately be decided without fabricating facts, spending
money, or accepting legal/provider terms. Items that need real-world
evidence stay surface-only with an exact next action; nothing below
claims a merchant, price, licence, account, hire or approval that does
not exist.

## Decided

### D-01 Theme — CLOSED

Muse Theme 2 "Workshop Precision" selected by the owner and applied to
all screens 2026-12-18 (recorded in the launch pack). No change.

### D-02 Brand and domain — DECIDED (purchase is a spend blocker)

- **Name:** FixHub24, by Viswatra. Kept — short, service-clear,
  already the repo/product name; renaming would waste existing equity.
- **Palette/typography (now permanent, not theme-only):** off-white
  `#F7F7F5`, charcoal `#1F242B`, safety orange `#FF6A00` (AA-adjusted
  variant in code where contrast requires), Manrope for Latin,
  Noto Sans Telugu for Telugu, monospace price labels. Rationale:
  utilitarian trust for a workshop-grade service; flat colour, no
  gradient/glass, readable outdoors on low-end phones.
- **Wordmark:** typographic only — "FixHub" in charcoal bold + "24" in
  safety orange, Manrope ExtraBold. No symbol/logo mark is invented;
  a symbol can be commissioned later without changing the wordmark.
- **Tagline:** EN "Trusted local help, at your door." TE "నమ్మకమైన
  స్థానిక సేవ, మీ ఇంటి వద్దకే." Telugu-first, benefit-led, no
  unverifiable superlative. Final Telugu wording quality still goes
  through native review (D-11) like every string.
- **Domain recommendation (no purchase made):** first choice
  `fixhub24.in`; fallbacks `fixhub24.com`, then `getfixhub24.in`.
  Availability is **not claimed** — check at purchase. Purchase +
  DNS = owner spend approval (surface-only).

### D-03 Image rights — CLOSED by replacement

The five rights-uncertain source photographs were replaced on
2026-12-18 with images generated for this project (hero technician +
AC/plumbing/electrician/appliance service photos), derivatives
regenerated at the same sizes, and the unreferenced
`docs/design/home-preview.png` removed. Policy going forward: only
generated, owned, or licence-recorded imagery, always labelled
illustrative, never presented as a real FixHub24 person; real
merchant/technician photos only with written consent on file.
Provenance: [asset-provenance-audit.md](../quality/asset-provenance-audit.md).

### D-06 Pricing framework and coverage — FRAMEWORK DECIDED

Actual merchant prices cannot be invented; the framework they slot
into is decided:

- Merchants set their own prices; FixHub24 publishes no invented
  price. Every booking shows the visit/inspection fee (if any)
  **before** dispatch.
- No work beyond the customer-approved quote without fresh consent
  in the app; the approved quote is the payable amount.
- Cash on completion at launch; invoice record issued for every
  completed job (tax treatment follows D-04 legal/GST).
- Platform commission: **0% during the pilot** to maximise supply
  onboarding and price honesty; revisit with pilot unit economics
  before public launch pricing is locked.
- **Coverage boundary:** Tanuku municipal area plus immediate suburbs
  within roughly 8 km of Tanuku centre for pilot/launch. Expansion
  only when verified supply density keeps first-accept times honest.
- **Launch categories:** electrical, plumbing, AC service, appliance
  repair — the four with catalogue, photos and dispatch support ready.

Remaining surface-only: each onboarded merchant's real price list
(D-05/D-06 field work).

### D-08 WhatsApp — WAIVER DECIDED for launch

Launch on email + in-app notifications; WhatsApp is phase 2 after
sender/template approval and a budget cap exist. Rationale: email OTP
already forces a verified email channel; blocking launch on Meta/
Twilio template timelines risks the whole launch for a notification
nicety. Revisit trigger: pilot completion or 100 completed bookings,
whichever is first. Flags stay off until provider evidence exists.

### D-10 Support and SLA — DECIDED (staffing names surface-only)

- Hours: 07:00–21:00 IST, all days, during pilot and launch.
- Channels: in-app support requests + support email (address follows
  D-02 domain + D-07 activation).
- First response target: 4 working hours; safety/urgent issues
  1 hour within support hours.
- Disputes: acknowledge within 1 business day, resolution target
  5 business days, escalation support → operations lead → owner.
- Publish these targets in help copy only once named staff cover the
  hours; hiring/naming people is surface-only (owner).

### D-12 Repository remote steps — CLOSED

CI green, `main` protected with required checks, only `main` +
`develop` branches (verified by the parent/owner 2026-12-18).
Checklist REP-06/ENG-03 updated to match.

### D-13 Pilot design — DECIDED (execution needs real supply)

- 4 weeks, invite-only, Tanuku core coverage area (D-06 boundary).
- Supply target: 10–15 verified merchants, 20+ technicians across the
  four launch categories. Demand: 100–200 invited households.
- Success metrics: ≥50 completed bookings; ≥90% quote-consent
  compliance; median first-accept under 30 minutes in support hours;
  dispute rate under 5%; ≥40% of pilot customers say they would book
  again; zero unresolved safety incidents.
- Go/no-go: all metrics met or a written owner waiver per missed
  metric before D-14. Execution depends on D-05/D-09 reality.

## Surface-only (cannot be decided or fabricated)

| Item                          | Exact next action                                                              | Owner             |
| ----------------------------- | ------------------------------------------------------------------------------ | ----------------- |
| D-02 domain purchase          | Approve spend, buy `fixhub24.in` (or fallback), DNS to host                    | Owner             |
| D-04 legal entity/GST/counsel | Choose entity, GST registration, counsel-approved policies + retention periods | Owner + counsel   |
| D-05 merchants/technicians    | Field outreach in Tanuku, KYC through admin queue                              | Owner             |
| D-06 real prices              | Each merchant confirms price list under the decided framework                  | Owner + merchants |
| D-07 Resend                   | Account, domain SPF/DKIM, host env keys, live send test                        | Owner             |
| D-09 hosting/TLS/secrets      | Provision VPS + domains, staging drills per runbooks                           | Owner spend       |
| D-10 staffing                 | Name people covering 07:00–21:00 IST                                           | Owner             |
| D-11 Telugu review            | Native reviewer sign-off on prioritised strings                                | Reviewer          |
| D-14 launch GO                | Only after external gates pass or are waived in writing                        | Owner             |
