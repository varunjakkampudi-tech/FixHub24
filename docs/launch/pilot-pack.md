# FixHub24 — 4-week invite-only Tanuku pilot pack

Status: **plan only. FixHub24 is pre-launch and not live.** Nothing in this
pack claims that merchants, technicians, households, prices, hosting or
support staff exist today. It operationalises the pilot design decided
2026-12-18 in
[../governance/decision-delegation-2026-12-18.md](../governance/decision-delegation-2026-12-18.md)
(D-13), within the launch scope in
[../launch-readiness-pack.md](../launch-readiness-pack.md): Tanuku first,
web/PWA first, cash on completion (COD).

## 1. Decided pilot parameters (do not silently change)

| Parameter     | Decided value                                                                                                                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duration      | 4 weeks, invite-only                                                                                                                                                                                       |
| Area          | Tanuku municipal area plus immediate suburbs within roughly 8 km of Tanuku centre                                                                                                                          |
| Categories    | Electrical, plumbing, AC service, appliance repair                                                                                                                                                         |
| Supply target | 10–15 verified merchants, 20+ technicians across the four categories                                                                                                                                       |
| Demand target | 100–200 invited households                                                                                                                                                                                 |
| Payment       | Cash on completion only. No online payment, no escrow, no platform-held money                                                                                                                              |
| Pricing       | Merchants set their own prices. Visit/inspection fee (if any) shown before dispatch. No work beyond the customer-approved quote without fresh consent in the app; the approved quote is the payable amount |
| Commission    | 0% during the pilot                                                                                                                                                                                        |
| Support hours | 07:00–21:00 IST, all days (see [support-pack.md](support-pack.md))                                                                                                                                         |
| Notifications | Email + in-app at launch. WhatsApp is phase 2 (waiver decided, D-08); do not promise WhatsApp updates in pilot copy                                                                                        |
| Brand         | FixHub24 by Viswatra — "Trusted local help, at your door." / "నమ్మకమైన స్థానిక సేవ, మీ ఇంటి వద్దకే."                                                                                                                 |

Any change to a parameter above, or to a go/no-go threshold in §8, needs a
written owner decision recorded before it takes effect. A missed threshold
is not quietly redefined after the results are known.

## 2. Entry gates — pilot Week 1 must not start until these hold

These are external gates, not documentation tasks. Each needs evidence
recorded in [../PRODUCTION_CHECKLIST.md](../PRODUCTION_CHECKLIST.md).

- [ ] **Supply real (D-05):** merchants/technicians recruited in Tanuku,
      verified through the real admin verification flow, covering all four
      categories inside the pilot boundary. Record counts per category only —
      no personal data in this repo.
- [ ] **Prices real (D-06):** every onboarded merchant has confirmed their
      own price/quote basis, inclusions, service area and availability hours
      under the decided framework. No invented price is published anywhere.
- [ ] **Staging/production real (D-09):** hosting, domain, TLS and secrets
      provisioned; staging deploy, migration job, smoke tests, real-database
      E2E, backup + restore drill, rollback/kill-switch drill and
      monitoring/alerting all done and dated.
- [ ] **Sign-in works (D-07):** Resend domain verified (SPF/DKIM), host
      environment keys set outside the repo, and a live sign-in-code send
      test to an owner-controlled inbox passed. Auth is email-code based, so
      the pilot cannot run without this.
- [ ] **Legal position explicit (D-04):** counsel-approved terms, privacy,
      cancellation and dispute/refund text live, **or** a written owner
      waiver for the pilot scope recorded in the checklist (LCH-01) naming
      the accepted risk. Legal pages must not carry invented entity/GST
      details.
- [ ] **Support staffed (D-10):** named people cover 07:00–21:00 IST for all
      4 pilot weeks, including backup cover (rota in
      [support-pack.md](support-pack.md)). Publish SLA targets only once
      this is true.
- [ ] **Telugu reviewed (D-11):** native Telugu sign-off on money, consent
      and safety strings, including the invite copy in §6 of this pack.
- [ ] **Dashboard rehearsed:** every query in §7 run read-only against
      staging with seeded/test data, results sanity-checked by hand, and the
      pilot window parameters (`pilot_start`, `pilot_end`) agreed.
- [ ] **Incident log ready:** a private operational log (outside this public
      repo) for safety incidents, quote-consent exceptions and manual
      interventions, with one named owner per shift.
- [ ] **Owner GO for pilot start:** dated owner decision to open invites.
      This is separate from the final public-launch GO (D-14).

> **Surface-only — Varun (owner) actions:** domain purchase and DNS (D-02),
> legal entity/GST and counsel approval (D-04), merchant/technician field
> outreach (D-05), merchant price confirmation (D-06), Resend account and
> DNS (D-07), hosting spend and secrets (D-09), naming support staff (D-10),
> appointing the Telugu reviewer (D-11), approving any external
> communication or spend, and the pilot-start and launch GO decisions
> (D-13/D-14). Agents prepare, verify and record; they cannot close these.

## 3. Roles (placeholders — no invented names)

| Role                        | Responsibility during pilot                                                        | Named person                              |
| --------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------- |
| Owner                       | Pilot scope, invites approval, pause/stop, go/no-go                                | Varun                                     |
| Operations lead             | Daily dispatch health, merchant liaison, dispute decisions within agreed authority | `[name — surface-only, owner to fill]`    |
| Support (L1)                | First response, macros, ticket hygiene, escalation                                 | `[names — surface-only, owner to fill]`   |
| Merchant/technician liaison | Onboarding help, availability checks, no-show follow-up                            | `[name — may be operations lead]`         |
| Data/dashboard owner        | Daily metrics pull, weekly report, data-quality checks                             | `[name]`                                  |
| Safety escalation           | Safety incidents within 1 hour in support hours                                    | `[name + phone — keep outside this repo]` |

Contact details, phone numbers and household/merchant personal data stay in
private operational systems, never in this repository.

## 4. Week-by-week plan

Invite tranches below are **plan targets inside the decided 100–200
household range**, not claims about real households. Adjust tranche sizes
to real verified supply; never invite demand the supply cannot serve
honestly. If a category has no verified supply in an area, do not invite
households for that category there.

### Pre-week (readiness, not counted in the 4 weeks)

- Close every entry gate in §2; freeze pilot scope, categories and area.
- Rehearse end-to-end with test accounts on staging: sign-in code, booking,
  offer/accept, quote + customer consent, completion, COD confirmation,
  invoice record, cancellation, no-show report, dispute, support ticket.
- Brief merchants/technicians: quote-consent rule, COD handling, behaviour
  and safety expectations, support hours, escalation path, 0% pilot
  commission, and that pilot participation does not guarantee public-launch
  listing.
- Prepare the invited-household list with consent to contact recorded per
  household (source, date, channel). No purchased or scraped lists.
- Agree the daily stand-up time inside support hours and the weekly report
  template (§7.4).

### Week 1 — controlled first bookings

Objective: prove the full loop safely with a small cohort; find blocking
defects before volume.

- Invite tranche 1: roughly the first quarter of the household list,
  spread across the four categories and the pilot area.
- Operations lead manually watches every booking during support hours:
  request → offer → first accept → quote → consent → completion → COD
  confirmation. Intervene early; log every manual intervention (it is a
  product/ops defect signal, not a success to hide).
- Daily: dashboard pull (§7), support-ticket review, merchant availability
  check for the next day, defect triage. Fix launch-blocking issues;
  defer cosmetic issues to a written list.
- End of week: cohort-1 feedback calls/messages (owner-approved channel),
  quote-consent exception review, decision to proceed to tranche 2.
- **Pause rule:** any unresolved safety incident, any pattern of work done
  without quote consent, or sign-in/dispatch outage pauses new invites
  until the owner reviews.

### Week 2 — expand demand, test dispatch honesty

Objective: test whether first-accept times and quote consent hold at
higher volume without manual heroics.

- Invite tranche 2: roughly the next third of the household list, only
  into category/area combinations where Week 1 supply actually responded.
- Reduce manual watching to exception-based monitoring (unaccepted
  requests ageing, dispatch-exhausted bookings, disputes, safety tickets).
- Mid-pilot merchant check-in: availability accuracy, quote discipline,
  COD issues, category/area gaps. Recruit/verify additional supply only
  through the real verification flow.
- Publish the first weekly metrics report against §8 thresholds, with
  denominators shown. Small-sample caution stated plainly.
- End of week: go/adjust decision for tranche 3 — adjust category/area
  mix based on evidence, not optimism.

### Week 3 — full pilot load and repeat behaviour

Objective: run at full invited volume; observe repeat bookings, disputes
and support load under normal staffing (no unsustainable overtime).

- Invite remaining households (total invited stays within 100–200).
- Encourage — never pressure — second bookings from satisfied households;
  track repeat rate separately from rebook _intent_.
- Run one planned drill inside support hours: e.g. merchant no-show
  handling and a safety-ticket escalation rehearsal with the on-duty team.
- Audit a sample of completed bookings end-to-end: approved quote vs
  amount paid in cash, invoice record issued, consent timestamp present,
  review requested. Record audit pass/fail per booking in the private log.
- Freeze non-essential product changes; only safety, money/consent and
  blocking-defect fixes land during Week 3–4.

### Week 4 — complete, survey, decide

Objective: finish cleanly, measure honestly, and produce the go/no-go
evidence pack.

- No new invite tranche. Existing invited households may still book.
- Send the rebook-intent survey (§6.5) to every household that completed
  at least one booking; one reminder maximum.
- Close or explicitly carry over every dispute and support ticket; safety
  incidents must reach zero unresolved or the pilot cannot pass (§8).
- Day 28: freeze the pilot window, pull final metrics, write the pilot
  report (counts, rates with denominators, defects found/fixed, manual
  interventions, merchant and household feedback themes, unit-economics
  observations at 0% commission).
- Day 35 final check: re-pull dispute and safety counts for pilot bookings
  (late disputes/safety reports linked to pilot bookings count against the
  thresholds), then owner records go/no-go per §8 before any D-14 launch
  decision.

## 5. Household recruitment rules

- **Invite-only means invite-only.** No public sign-up promotion, no
  public launch announcement, no press/social post about the pilot
  without explicit owner approval (external communication rule).
- Recruit through owner-approved, permission-based channels only:
  personal/community introductions, merchant-referred households with the
  household's consent, and local community groups where the admin has
  agreed. Record consent-to-contact per household.
- Eligibility check before inviting: household is inside the pilot area,
  needs at least one launch category plausibly, has an email address for
  sign-in codes, and understands COD and quote consent. Households outside
  the boundary are thanked and waitlisted, not booked.
- Honest expectations in every invite: this is a limited pilot, services
  are limited to four categories and the Tanuku pilot area, availability
  depends on verified local merchants, prices are quoted by the merchant
  and approved by the household before work, payment is cash on
  completion, support hours are 07:00–21:00 IST.
- Never promise: a specific price, a specific arrival time, a named
  technician, WhatsApp updates, online payment/refund, or that the pilot
  will definitely become a public launch.
- One reminder maximum per household per tranche. A decline or no-reply
  ends outreach for the pilot.
- Referrals: an invited household may suggest another household, but the
  referred household is invited only after its own consent to contact and
  only within the 100–200 cap.

## 6. Invite and survey copy (EN / TE)

Placeholders in `[brackets]` are filled at send time. No price, date,
support address or link is invented here: `[invite link]`,
`[support email]` and `[closing date]` exist only after D-02/D-07/D-09.
Telugu copy must pass native review (D-11) before first use. Send only
through owner-approved channels.

### 6.1 Main invite — English

> Hello, you are invited to try FixHub24, a new local home-services pilot
> in Tanuku by Viswatra — trusted local help, at your door.
>
> During this limited pilot you can book verified local help for
> electrical work, plumbing, AC service and appliance repair in the
> Tanuku pilot area. Here is how it works: you raise a request, a local
> merchant responds, you see the quote and approve it in the app before
> any work starts, and you pay in cash only after the work is completed.
> No work beyond your approved quote without your fresh approval.
>
> Places are limited because this is a pilot, and availability depends on
> local merchants. Support is available 7 AM–9 PM IST. If you would like
> to take part, please sign up here: [invite link]
>
> If you do not want to take part, just ignore this message — we will not
> contact you again about the pilot. Your feedback, good or bad, will
> help us decide whether to launch FixHub24 for everyone in Tanuku.

### 6.2 Main invite — Telugu

> నమస్కారం, తణుకులో కొత్తగా ప్రారంభమవుతున్న FixHub24 పైలట్‌లో పాల్గొనడానికి
> మిమ్మల్ని ఆహ్వానిస్తున్నాం. ఇది Viswatra తరఫున వస్తున్న సేవ — నమ్మకమైన
> స్థానిక సేవ, మీ ఇంటి వద్దకే.
>
> ఈ పరిమిత పైలట్‌లో, తణుకు పైలట్ ప్రాంతంలో ఎలక్ట్రికల్ పనులు, ప్లంబింగ్,
> AC సర్వీస్ మరియు ఇంటి ఉపకరణాల రిపేర్ కోసం ధృవీకరించబడిన స్థానిక
> సర్వీస్ ప్రొవైడర్లను బుక్ చేసుకోవచ్చు. విధానం ఇది: మీరు అభ్యర్థన
> పంపుతారు, స్థానిక మర్చంట్ స్పందిస్తారు, పని మొదలవ్వడానికి ముందే మీరు
> యాప్‌లో ధర (కోట్) చూసి ఆమోదిస్తారు, పని పూర్తయిన తర్వాతే నగదు
> చెల్లిస్తారు. మీరు ఆమోదించిన ధరకు మించి, మీ కొత్త ఆమోదం లేకుండా
> ఎటువంటి పనీ చేయరు.
>
> ఇది పైలట్ కాబట్టి స్థానాలు పరిమితం, సేవ లభ్యత స్థానిక మర్చంట్లపై
> ఆధారపడి ఉంటుంది. సపోర్ట్ ఉదయం 7 గంటల నుండి రాత్రి 9 గంటల వరకు (IST)
> అందుబాటులో ఉంటుంది. పాల్గొనాలనుకుంటే ఇక్కడ నమోదు చేసుకోండి:
> [invite link]
>
> పాల్గొనడం ఇష్టం లేకపోతే ఈ సందేశాన్ని వదిలేయండి — పైలట్ గురించి మళ్లీ
> మిమ్మల్ని సంప్రదించం. మీ అభిప్రాయం మంచిదైనా, చెడ్డదైనా, FixHub24ను
> తణుకు అందరికీ ప్రారంభించాలా వద్దా అని నిర్ణయించడానికి మాకు
> సహాయపడుతుంది.

### 6.3 Short invite (in-person / notice / brief message)

EN:

> FixHub24 pilot, Tanuku: book verified local help for electrical,
> plumbing, AC and appliance repair. Approve the quote in the app first;
> pay cash after the work is done. Invite-only pilot — sign up:
> [invite link]. Support 7 AM–9 PM IST.

TE:

> FixHub24 పైలట్, తణుకు: ఎలక్ట్రికల్, ప్లంబింగ్, AC మరియు ఉపకరణాల
> రిపేర్ కోసం ధృవీకరించబడిన స్థానిక సేవను బుక్ చేసుకోండి. ముందు యాప్‌లో
> ధరను ఆమోదించండి; పని పూర్తయిన తర్వాత నగదు చెల్లించండి. ఇది
> ఆహ్వానితులకు మాత్రమే — నమోదు: [invite link]. సపోర్ట్ ఉదయం 7 – రాత్రి
> 9 గంటల వరకు (IST).

### 6.4 Reminder (once only) and waitlist/decline thanks

Reminder EN:

> A gentle reminder: your FixHub24 Tanuku pilot invite is open until
> [closing date]. Book electrical, plumbing, AC or appliance help, approve
> the quote before work starts, and pay cash on completion: [invite link].
> Not interested? No reply needed — we will not remind you again.

Reminder TE:

> చిన్న గుర్తుచేయడం: మీ FixHub24 తణుకు పైలట్ ఆహ్వానం [closing date]
> వరకు అందుబాటులో ఉంది. ఎలక్ట్రికల్, ప్లంబింగ్, AC లేదా ఉపకరణాల
> సేవను బుక్ చేసుకోండి, పని మొదలవ్వడానికి ముందే ధరను ఆమోదించండి, పని
> పూర్తయిన తర్వాత నగదు చెల్లించండి: [invite link]. ఆసక్తి లేకపోతే
> సమాధానం అవసరం లేదు — మళ్లీ గుర్తు చేయం.

Waitlist (outside area / pilot full) EN:

> Thank you for your interest in FixHub24. Our pilot is currently limited
> to the Tanuku pilot area and a small number of households, so we cannot
> invite you yet. With your permission we will contact you if FixHub24
> opens in your area.

Waitlist TE:

> FixHub24పై మీ ఆసక్తికి ధన్యవాదాలు. మా పైలట్ ప్రస్తుతం తణుకు పైలట్
> ప్రాంతానికి, కొద్ది మంది కుటుంబాలకు మాత్రమే పరిమితం, కాబట్టి ఇప్పుడు
> మిమ్మల్ని ఆహ్వానించలేం. మీ అనుమతి ఉంటే, మీ ప్రాంతంలో FixHub24
> ప్రారంభమైనప్పుడు మిమ్మల్ని సంప్రదిస్తాం.

### 6.5 Post-pilot rebook-intent survey (send Week 4)

EN:

> Thank you for taking part in the FixHub24 Tanuku pilot. One question:
> if FixHub24 launches in Tanuku, would you book a service with us again?
> Reply YES, NO, or NOT SURE. You may also tell us in one line what we
> should fix first. Your answer directly affects our launch decision.

TE:

> FixHub24 తణుకు పైలట్‌లో పాల్గొన్నందుకు ధన్యవాదాలు. ఒకే ఒక ప్రశ్న:
> FixHub24 తణుకులో ప్రారంభమైతే, మళ్లీ మా ద్వారా సేవను బుక్
> చేసుకుంటారా? YES, NO లేదా NOT SURE అని సమాధానం ఇవ్వండి. ముందుగా ఏమి
> సరిచేయాలో ఒక వాక్యంలో కూడా చెప్పవచ్చు. మీ సమాధానం మా ప్రారంభ
> నిర్ణయాన్ని నేరుగా ప్రభావితం చేస్తుంది.

## 7. Metrics dashboard specification

### 7.1 Rules for every metric

- **Pilot window:** `[pilot_start, pilot_end)` in Asia/Kolkata, agreed
  before Week 1 and frozen at Day 28. Late dispute/safety check at
  Day 35 (§4, Week 4).
- **Sources are the real PostgreSQL tables** (`service_booking`,
  `booking_offer`, `booking_quote`, `booking_dispute`, `booking_payment`,
  `booking_invoice`, `booking_review`, `support_ticket`,
  `merchant_profile`, `technician_profile`) plus the private incident/
  survey logs. Table/column names below are taken from `api/migrations/`;
  re-verify against the deployed schema on staging before first use.
- Queries are **read-only**, run by the dashboard owner, and must never
  export customer names, addresses, phone numbers or free-text notes into
  reports or this repo. Report aggregates and booking IDs only.
- Every rate is reported with numerator and denominator. A rate without a
  denominator is not evidence.
- Test/seed bookings are excluded by an agreed marker (e.g. test customer
  IDs recorded privately before Week 1) — never by deleting rows.
- Definitions are frozen before Week 1. A definition change mid-pilot is
  recorded with date and reason, and both versions are reported.

### 7.2 Go/no-go metrics (decided thresholds)

| #   | Metric                                   | Definition (numerator / denominator)                                                                                                                                                                                                                                                                                                                                                                                      | Source                                                    | Cadence                           | Threshold               |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------- | ----------------------- |
| G1  | Completed bookings                       | Distinct bookings with `completed_at` inside pilot window. `completed_at` is canonical because a completed booking can later move to `disputed` status                                                                                                                                                                                                                                                                    | `service_booking`                                         | Daily, final Day 28               | **≥ 50**                |
| G2  | Quote-consent compliance                 | Completed pilot bookings with `customer_quote_accepted_at IS NOT NULL` and `customer_quote_accepted_at <= completed_at` / all completed pilot bookings. Consent fields are cleared on re-quote, so a present timestamp means the current quote was accepted. Manual audit (Week 3) verifies accepted quote = amount paid on a sample; every completed booking without consent is individually reviewed in the private log | `service_booking`, `booking_quote`, private audit log     | Daily; audit Week 3 and Day 28    | **≥ 90%**               |
| G3  | Median first-accept time (support hours) | For bookings created 07:00–21:00 IST in the pilot window that were accepted: `min(booking_offer.responded_at where status='accepted') − service_booking.created_at`; report median, p90 and count. Bookings never accepted are reported separately (dispatch-exhausted / still open), never silently dropped                                                                                                              | `service_booking`, `booking_offer`                        | Daily                             | **Median < 30 minutes** |
| G4  | Dispute rate                             | Distinct completed pilot bookings with at least one `booking_dispute` row (any category, raised by customer or merchant) / completed pilot bookings. Provisional Day 28, final Day 35 to capture late disputes                                                                                                                                                                                                            | `booking_dispute`, `service_booking`                      | Daily; final Day 35               | **< 5%** (strictly)     |
| G5  | Rebook intent                            | Survey respondents who completed ≥1 pilot booking and answered YES / respondents who completed ≥1 pilot booking and answered YES, NO or NOT SURE. Also report response rate (respondents / households that completed ≥1) and YES / all completing households as a sensitivity figure — a high rate on a tiny response base must be flagged, not celebrated                                                                | Private survey log (§6.5)                                 | Week 4; final Day 35              | **≥ 40%**               |
| G6  | Unresolved safety incidents              | Safety incidents linked to pilot bookings still unresolved at Day 35 check. Safety incident = credible report of harm, threat, harassment, unsafe work, or property damage creating danger, from any channel (`booking_dispute` categories `behaviour`/`damage`, support tickets, direct reports), logged in the private incident log with severity and status                                                            | Private incident log, `booking_dispute`, `support_ticket` | Immediate on report; daily review | **Zero unresolved**     |

### 7.3 Operational metrics (diagnostic, no decided threshold)

Report daily unless stated; use them to explain G1–G6, not to replace them.

| Metric               | Definition / source                                                                                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invite funnel        | Invited → signed up → raised ≥1 request → completed ≥1 booking. Invite list is private; sign-ups/requests from `identity_subject` / `service_booking`                                                     |
| Request outcomes     | Bookings by status (`requested`, `offered`, `accepted`, `scheduled`, `in_progress`, `completed`, `cancelled`, `disputed`) created in window                                                               |
| Never-accepted rate  | Requests with `dispatch_exhausted_at IS NOT NULL` or still `requested`/`offered` after 24 h / all requests. Split by category                                                                             |
| Offer response       | Offers by status (`pending`, `accepted`, `declined`, `expired`, `cancelled`); decline + expiry share per merchant (private, for liaison conversations)                                                    |
| Cancellation         | Cancelled bookings / accepted bookings; split by `cancelled_by` role and reason theme; reschedule count distribution                                                                                      |
| No-show              | Bookings with `no_show_reported_at IS NOT NULL` / scheduled bookings; split customer-reported vs merchant-reported                                                                                        |
| Category / area mix  | Requests and completions per launch category; completions inside vs outside the ~8 km boundary (outside must be zero — investigate any exception)                                                         |
| Quote movement       | Bookings with >1 `booking_quote` row / accepted bookings; approved quote vs `booking_payment.amount_paise` mismatches (count only in reports)                                                             |
| COD confirmation     | Completed bookings with `booking_payment.status='confirmed'` / completed; `customer_confirmed` ageing; `disputed` payments count                                                                          |
| Invoice coverage     | Completed bookings with a `booking_invoice` row / completed (target: every completed job)                                                                                                                 |
| Reviews              | `booking_review` count and rating distribution for pilot completions; never publish pilot ratings as public marketing without owner + reviewer consent                                                    |
| Support load & SLA   | Tickets opened/resolved, first-response time vs 4-working-hour target, safety tickets vs 1-hour target, dispute ack/resolution vs 1 / 5 business days (definitions in [support-pack.md](support-pack.md)) |
| Dispute ageing       | Open `booking_dispute` rows by age bucket and category (`service_quality`, `price`, `no_show`, `damage`, `behaviour`, `other`)                                                                            |
| Repeat behaviour     | Households with ≥2 completed pilot bookings / households with ≥1                                                                                                                                          |
| Manual interventions | Count and theme from private log (dispatch nudges, phone coordination, data fixes). Rising count = product/ops gap                                                                                        |
| Supply health        | Verified merchants/technicians per category (counts only), merchants with zero offers accepted, availability gaps by day                                                                                  |

### 7.4 Reference queries (read-only; validate on staging first)

Parameters are psql variables set by the dashboard owner, e.g.
`\set pilot_start 'YYYY-MM-DD 00:00:00+05:30'`. Test-customer exclusion
list is applied the same way and kept private. Do not run against
production without owner approval and a read-only role.

```sql
-- G1 + G2: completed bookings and quote-consent compliance
SELECT
  count(*) AS completed_bookings,
  count(*) FILTER (
    WHERE customer_quote_accepted_at IS NOT NULL
      AND customer_quote_accepted_at <= completed_at
  ) AS with_quote_consent,
  round(100.0 * count(*) FILTER (
    WHERE customer_quote_accepted_at IS NOT NULL
      AND customer_quote_accepted_at <= completed_at
  ) / NULLIF(count(*), 0), 1) AS quote_consent_pct
FROM service_booking
WHERE completed_at >= :'pilot_start'::timestamptz
  AND completed_at <  :'pilot_end'::timestamptz;

-- G3: median first-accept, bookings created in support hours (IST)
WITH first_accept AS (
  SELECT b.id,
         b.created_at,
         min(o.responded_at) AS first_accepted_at
  FROM service_booking b
  JOIN booking_offer o
    ON o.booking_id = b.id AND o.status = 'accepted'
  WHERE b.created_at >= :'pilot_start'::timestamptz
    AND b.created_at <  :'pilot_end'::timestamptz
    AND extract(hour FROM b.created_at AT TIME ZONE 'Asia/Kolkata')
        BETWEEN 7 AND 20
  GROUP BY b.id, b.created_at
)
SELECT
  count(*) AS accepted_bookings,
  percentile_cont(0.5) WITHIN GROUP (
    ORDER BY extract(epoch FROM first_accepted_at - created_at) / 60
  ) AS median_first_accept_minutes,
  percentile_cont(0.9) WITHIN GROUP (
    ORDER BY extract(epoch FROM first_accepted_at - created_at) / 60
  ) AS p90_first_accept_minutes
FROM first_accept;

-- G4: dispute rate over completed pilot bookings
SELECT
  count(DISTINCT b.id) AS completed_bookings,
  count(DISTINCT d.booking_id) AS disputed_bookings,
  round(100.0 * count(DISTINCT d.booking_id)
        / NULLIF(count(DISTINCT b.id), 0), 2) AS dispute_rate_pct
FROM service_booking b
LEFT JOIN booking_dispute d ON d.booking_id = b.id
WHERE b.completed_at >= :'pilot_start'::timestamptz
  AND b.completed_at <  :'pilot_end'::timestamptz;

-- Diagnostics: request outcomes and never-accepted
SELECT status, count(*) AS bookings
FROM service_booking
WHERE created_at >= :'pilot_start'::timestamptz
  AND created_at <  :'pilot_end'::timestamptz
GROUP BY status ORDER BY status;

SELECT count(*) FILTER (WHERE dispatch_exhausted_at IS NOT NULL)
         AS dispatch_exhausted,
       count(*) FILTER (WHERE no_show_reported_at IS NOT NULL)
         AS no_show_reported,
       count(*) AS requests_created
FROM service_booking
WHERE created_at >= :'pilot_start'::timestamptz
  AND created_at <  :'pilot_end'::timestamptz;
```

G5 (survey) and G6 (safety) come from the private survey/incident logs;
the dashboard shows their counts beside G1–G4 with the same window rules.
Support SLA queries follow the clock definitions in
[support-pack.md](support-pack.md) §2 and use `support_ticket.created_at`
plus the first `support_ticket_response.created_at` per ticket.

### 7.5 Reporting cadence

| When                        | Output                                                                                                            | Audience                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Daily, inside support hours | One-page ops snapshot: G1–G4, G6, never-accepted, open disputes/tickets ageing, manual interventions, supply gaps | Operations lead, support, owner |
| End of Weeks 1–3            | Weekly report: all §7.2/§7.3 metrics with denominators, feedback themes, defects, next-tranche recommendation     | Owner                           |
| Day 28                      | Pilot report + provisional go/no-go assessment                                                                    | Owner                           |
| Day 35                      | Final G4/G5/G6 re-check; owner records go/no-go decision                                                          | Owner                           |

## 8. Go / no-go criteria

**GO** (proceed to D-14 final launch decision) only if **all** of these
hold on final (Day 35) numbers:

1. Completed bookings **≥ 50**.
2. Quote-consent compliance **≥ 90%**, with every exception individually
   explained in the private log.
3. Median first-accept **< 30 minutes** for support-hours bookings.
4. Dispute rate **< 5%** of completed bookings.
5. Rebook intent **≥ 40%** of survey respondents who completed a booking,
   with response rate reported alongside.
6. **Zero** unresolved safety incidents.

**NO-GO / conditional:** any missed threshold means no public launch on
pilot evidence alone. Options, in order of preference: (a) fix the cause
and extend/repeat a focused pilot tranche; (b) narrow launch scope
(category or area) to where thresholds were met, with evidence per
segment; (c) written owner waiver per missed metric, recorded in the
production checklist (LCH-01) naming the metric, the actual result, the
reason and the accepted risk — as decided in D-13. A waiver never applies
to G6: an unresolved safety incident blocks launch until resolved.

**Immediate pause/stop during the pilot** (owner or operations lead may
pause invites/bookings; only the owner restarts):

- Credible safety incident, or a pattern of behaviour complaints against
  one merchant/technician.
- Work being done or cash demanded beyond the approved quote without
  fresh consent.
- Sign-in, dispatch or notification outage with no workaround inside
  support hours.
- Support cover falls below the rota minimum in
  [support-pack.md](support-pack.md).
- Legal/regulatory instruction to stop.

## 9. Evidence to record when the pilot ends

Pilot dates and window, invited/completed counts, G1–G6 results with
denominators, feedback summary, defects found/fixed, manual-intervention
themes, go/no-go decision and any waivers — in the production checklist
(OPS-03) and the pilot report. Personal data stays in private systems;
this repo records aggregates and decisions only.
