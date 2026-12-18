# FixHub24 — proprietor legal, GST and owner-approval pack (D-04)

Prepared 2026-12-18, revised the same day to **proprietor-first** for the
Tanuku-first web/PWA + cash-on-completion pilot. This pack turns launch
item D-04 in the [launch readiness pack](../launch-readiness-pack.md)
into an exact owner action list. Decided product facts are taken from the
[decision delegation record](../governance/decision-delegation-2026-12-18.md);
honest status lives in the
[production checklist](../PRODUCTION_CHECKLIST.md) (LEG-01, DAT-03).

> **Status: owner self-approval pending; not reviewed by licensed
> counsel.** The five policy drafts in the product (`/terms`, `/privacy`,
> `/cancellation-policy`, `/refund-policy`, `/merchant-terms`) are
> publish-ready proprietor drafts, not counsel-approved text, and no
> counsel review is claimed anywhere. Nothing here is legal or tax
> advice or a registration. GST and registration positions must be
> verified with a chartered accountant (CA); a licensed counsel review
> remains available to the owner as an optional risk-reduction step
> before or after launch, but it is not represented as done. No
> proprietor name, GSTIN, address or registration detail is stated here
> because none is recorded in this repository, and none may be invented —
> bracketed placeholders mark every fact the owner must supply.

## Decided facts the drafts assume

- Product: FixHub24 by Viswatra, bilingual (English/Telugu) local-services
  marketplace, web/PWA first. Native apps and online payments/escrow are
  post-launch.
- Pilot: invite-only, 4 weeks, Tanuku municipal area plus immediate
  suburbs within roughly 8 km, 10–15 verified merchants, 20+ technicians,
  100–200 invited households, four launch categories (electrical,
  plumbing, AC service, appliance repair).
- Money at launch: cash on completion only, paid by the customer directly
  to the merchant. Merchants set their own prices; any visit/inspection
  fee is shown and accepted before dispatch; no work beyond the
  customer-approved quote without fresh consent; the approved quote is
  the payable amount; a service/invoice record is issued for every
  completed job (the merchant issues any tax invoice/receipt the law
  requires of the merchant). Platform commission is **0% during the
  pilot**.
- Dispatch: first valid acceptance wins; only verified merchants who are
  accepting jobs receive offers. Customer name/address/phone are shared
  with the merchant/technician only after acceptance and assignment.
- Notifications at launch: in-app + email (sign-in codes). WhatsApp is
  phase 2 under the recorded launch waiver.
- Support: 07:00–21:00 IST all days during pilot/launch, first response
  target 4 working hours (1 hour for safety/urgent within support hours),
  disputes acknowledged within 1 business day, resolution target
  5 business days, escalation support → operations lead → owner. Staffing
  names are surface-only and not yet recorded.
- Data already handled by the product: email sign-in identities, roles
  (customer/merchant/technician/support/admin), merchant business name
  and public phone, service categories, locality and coordinates, service
  radius, merchant prices, technician display name/phone/categories,
  bookings, quotes and consent records, cash-completion confirmation,
  invoice records, disputes, support requests, in-app notifications,
  notification preferences and audit logs. The retention/erasure executor
  is built and gated **OFF** until an approved policy version and periods
  exist; no retention period is invented in code.
- Repository is public and the licence is proprietary, all rights
  reserved. No personal data, secrets or adviser correspondence belong in
  this repository.

## Launch entity: sole proprietorship (proprietor-first)

**Decision for launch: operate FixHub24 as a sole proprietorship of the
owner, trading as `[Trade name, if any]`.** This replaces the earlier
OPC-first recommendation in this pack. Rationale:

1. Solo founder, invite-only 4-week pilot, 0% commission, cash paid
   directly to merchants — pilot platform revenue is minimal, so the
   lightest lawful form that can contract, open a bank account and
   register for GST as planned (below) is proportionate. No partner, second
   shareholder or nominee is needed purely to satisfy form.
2. Fastest and cheapest to start and to keep compliant: no incorporation,
   no annual company/LLP filings, no statutory audit. Setup is typically
   a trade licence / shops registration as locally applicable, a current
   bank account in the trade name, GST registration as planned for all
   the owner's businesses (timing per CA, before/at launch — see GST
   section), and Udyam if applicable — CA to verify each item for
   Andhra Pradesh / Tanuku.
3. The known cost is accepted openly: **unlimited liability** — the
   proprietor and the business are the same legal person, so business
   obligations can reach personal assets. The drafts reduce, but cannot
   remove, that exposure: merchants are independent contractors
   responsible for workmanship, damage and their technicians; quote
   consent and cash-on-completion keep platform money-handling at zero;
   liability wording is capped to the extent consumer law permits;
   insurance (below) is the remaining mitigant to price before launch.
4. Brand, domain, contracts, bank and any GST registration sit in the
   proprietor/trade name. That is workable for the pilot; converting
   later means re-papering merchant terms, policies and registrations,
   so conversion triggers are fixed now (below) instead of drifting.

### Conversion triggers — re-take the entity decision when any occurs

- Before public (non-invite) launch beyond the pilot, or before expanding
  beyond the Tanuku pilot area.
- Before online payments/escrow, before charging merchant commission, or
  before holding customer money in any form.
- Before hiring employees (as opposed to contractors), signing a lease,
  or taking on material fixed obligations.
- If a genuine co-founder, external investor or ESOP plan appears
  (private limited then fits better), or a genuine partner appears
  (LLP then becomes possible).
- If turnover, GST registration or contract value reaches a level where
  the CA advises in writing that limited liability is worth its
  compliance cost. OPC remains the solo limited-liability option at that
  point (nominee and conversion rules to verify then); partnership firm
  remains not recommended.

### Entity options compared (reference only — proprietorship chosen)

General information only — CA/counsel to confirm current law, fees and
timelines if the decision is re-taken.

| Option                              | Who can own it                                                                           | Liability                                                                      | Setup / ongoing compliance                                                                                                                                                 | Fit for FixHub24                                                                                                                                                  |
| ----------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Sole proprietorship (chosen)**    | One individual; business and owner are the same legal person                             | Unlimited — personal assets exposed                                            | Lightest: trade licence / shops registration, bank account, GST planned before/at launch per CA, Udyam if applicable (verify). No incorporation filings                                                 | **Launch entity.** Fastest/cheapest for the invite-only COD pilot; unlimited liability accepted and mitigated as above; conversion triggers fixed               |
| Partnership firm                    | Minimum two partners (verify limits); partnership deed, registration position to confirm | Generally unlimited and joint for partners                                     | Moderate: deed, firm PAN/bank, possible firm registration, annual tax filings                                                                                              | Poor fit for a solo founder — requires a partner purely for form, with unlimited liability on top        |
| Limited Liability Partnership (LLP) | Minimum two designated partners (verify); LLP agreement                                  | Limited to contribution, subject to fraud/wrongful-trading exceptions (verify) | Moderate: MCA incorporation, annual LLP filings, tax filings, audit only if thresholds are crossed (verify)                                                                | Only if a genuine partner exists; not a solo vehicle                                                     |
| Private limited company             | Minimum two shareholders/directors (verify); articles, share capital                     | Limited to shareholding, subject to statutory exceptions (verify)              | Heaviest: MCA incorporation, board/shareholder formalities, annual ROC filings, statutory audit, registers                                                                 | Best for fundraising/ESOPs/multi-founder future; excess compliance for a 4-week COD pilot                |
| One Person Company (OPC)            | One member, with a nominee required (verify); private-company style structure            | Limited, subject to statutory exceptions (verify)                              | Company compliance, generally lighter than a multi-member private company in some respects — CA to confirm relaxations, audit/filing duties                                 | Solo limited-liability option if a conversion trigger fires; not the launch default under proprietor-first |

## GST position — planned, CA-timed (owner decision 2026-12-18)

> **Owner decision recorded 2026-12-18: GST registration is planned for
> all of the owner's businesses, including FixHub24.** Registration is
> to be completed **before or at launch, on the CA's timing** — the CA
> confirms whether that means before the invite-only pilot, at public
> launch, or at a threshold/trigger, and the mechanics for each
> business. This records intent and timing only: **no GST registration
> is claimed today and no GSTIN is invented or shown anywhere** until a
> GSTIN is actually issued; the drafts keep the `[GSTIN, or "Not
> GST-registered" if that is the confirmed position]` placeholder until
> then. Because aggregation is per PAN, the CA plan must cover all of
> the owner's businesses together, not FixHub24 in isolation.

Do not treat any threshold below as settled. GST law, notifications and
state practice change; the CA must confirm the position for a services
marketplace operating from Andhra Pradesh, collecting no online payment
at launch, with merchants collecting cash from customers. The practical
question for the CA is timing and mechanics, not whether to plan for
registration.

- [ ] **Characterise the supply first.** Is FixHub24 (a) only an
      intermediary/marketplace facilitating merchant-to-customer services,
      (b) supplying services on its own account, or (c) an electronic
      commerce operator for GST purposes? The answer drives registration,
      TCS, invoicing and who charges GST on the job. CA (with counsel if
      engaged) to answer in writing, for the 0%-commission cash pilot and
      again for post-pilot commission and online payments.
- [ ] **Registration thresholds — generally:** ₹20 lakh aggregate turnover
      for services and ₹40 lakh for goods in many states (lower services
      threshold, commonly ₹10 lakh, in specified special-category
      states). Confirm: the current services threshold for Andhra Pradesh,
      what counts toward aggregate turnover for the proprietor (including
      any other business activity under the same PAN — aggregation is
      per PAN, so other planned businesses matter), and whether pilot
      activity at 0% commission creates taxable turnover for the platform
      at all. FixHub24 sells services, not goods; the goods threshold is
      listed only so it is not mistakenly applied.
- [ ] **Mandatory-registration cases — verify.** Confirm whether any
      category forces registration regardless of turnover here, in
      particular: electronic commerce operator status, collecting tax at
      source (TCS) obligations, inter-state supply of services, supply
      through an e-commerce operator (including whether merchants
      supplying services through the platform must register regardless of
      their own turnover), and casual/non-resident taxable person rules.
      Do not assume the turnover threshold is the only test. Pilot supply
      is intra-state (Tanuku, Andhra Pradesh); confirm what expansion,
      remote support staff, or serving customers/merchants in another
      state would trigger.
- [ ] **Registration timing (planned, before/at launch).** Given the
      owner decision to register for all businesses, CA to fix the exact
      point — before the pilot (GSTIN for merchant/customer trust, input
      tax credit, but return-filing duties from day one and GST charging
      on any taxable platform supply), at public launch, or at a
      threshold/commission trigger — and confirm it still satisfies
      "before or at launch". Record the decision and date; do not
      display a GSTIN before it is issued.
- [ ] **Merchant-side GST.** Confirm what to collect from merchants at
      onboarding (GSTIN if registered, or a declaration if not — already
      in the merchant-terms draft), who issues the customer tax invoice
      for the job, how the platform's service record must be worded so it
      does not misstate the supplier (drafts already state it is not a
      merchant tax invoice), and what changes if a merchant crosses their
      own threshold.
- [ ] **Composition scheme — verify eligibility.** Confirm whether the
      composition scheme is even available to this business model
      (services, e-commerce restrictions) before considering it; do not
      assume it.
- [ ] **Invoicing and records.** Confirm invoice fields, numbering,
      e-invoicing applicability at expected turnover, credit-note handling
      for disputed/cancelled jobs where cash already changed hands, and
      record-retention years for GST/books.
- [ ] **TDS/TCS and income tax.** Confirm TDS on any payments the
      proprietor makes (rent, professional fees, contractor technicians if
      ever paid directly), TCS if applicable, advance-tax and return
      calendar for a proprietorship, and proprietor-draw treatment
      (business income taxed in the owner's hands).
- [ ] **Other registrations — verify applicability, do not over-register:**
      Udyam/MSME, Shops and Establishments (Andhra Pradesh), trade
      licence (Tanuku municipality), professional tax, FSSAI (not expected
      for these categories), electrical contractor/technician licensing
      expectations for the electrical category, Legal Metrology (not
      expected), and any consumer-protection e-commerce disclosure duty.
- [ ] **Bank and payments readiness.** Current account and UPI ID in the
      trade name even though launch is cash on completion; confirm no
      payment aggregator/gateway onboarding is needed until online
      payments, and what KYC that will require later.
- [ ] **Calendar.** CA to supply a dated compliance calendar (GST returns
      if registered, income-tax, TDS, licence renewals) with owner and
      cost for each item. No fee or due date is stated in this pack
      because none has been quoted.

## Policy drafts — what is written, and the approval path

The product now carries full proprietor drafts (English, with Telugu
parity copy pending native review, D-11) at `/terms`, `/privacy`,
`/cancellation-policy`, `/refund-policy` and `/merchant-terms`. Every
page is labelled **"Proprietor draft · owner self-approval pending; not
reviewed by licensed counsel"** and shows the operator/grievance/
effective-date placeholder block. The drafts already cover:

1. **Terms of service (customers)** — proprietor as operator;
   marketplace/intermediary role described without claiming any statutory
   intermediary exemption (IT Act s.79 safe-harbour eligibility is a
   legal conclusion the drafts deliberately do not assert); service
   contract with the accepting merchant; 18+ eligibility and email-code
   account security; first-valid-acceptance dispatch with no guarantee of
   acceptance or arrival time; merchant/seller information display before
   booking (business name, categories, locality, visit fee, GSTIN where
   the merchant is registered and supplied it) and no-unfair-trade
   commitment, per Consumer Protection (E-Commerce) Rules, 2020 basics;
   visit-fee disclosure before dispatch; quote consent and
   approved-quote-as-payable; cash on completion to the merchant, 0%
   pilot commission, service record vs merchant tax invoice; customer
   duties and adult presence; merchant workmanship/warranty; liability
   cap (amount payable for the booking) with death/personal-injury,
   fraud and statutory consumer rights carved out; grievance officer
   placeholder with 1-business-day acknowledgement / 5-business-day
   resolution target; change-of-terms notice; Indian law with
   `[District], Andhra Pradesh` jurisdiction placeholder and consumer
   forum rights preserved.
2. **Privacy policy (DPDP Act 2023 basics)** — proprietor as data
   fiduciary with placeholders; data collected per role; purposes;
   consent and withdrawal, legitimate-use limitation; sharing only after
   acceptance/assignment (address/phone), processors placeholder, no sale
   of data; retention by purpose with a `[Retention schedule …]`
   placeholder to fill before publication (executor stays gated OFF until
   then, DAT-03); data-principal rights (summary/access, correction,
   erasure, grievance, nomination) and grievance officer placeholder;
   security safeguards without overclaiming; breach notification as
   required by law; 18+ accounts / children's data position; essential
   cookies and optional-analytics choice; change notice.
3. **Cancellation policy** — free cancellation before acceptance and
   after acceptance before dispatch; after dispatch/arrival the only
   payable amount is the visit/inspection fee disclosed and accepted
   before dispatch (no separate platform cancellation fee at launch; no
   disclosed fee = nothing payable); stopping work mid-job pays only for
   work/materials properly done; merchant cancellation/no-show costs the
   customer nothing and triggers a re-offer attempt without guarantee;
   free rescheduling before dispatch; safety/unlawful-job refusal without
   charge.
4. **Refund policy** — honest cash model: FixHub24 holds no customer
   money, so refunds are paid by the merchant who took the cash, with the
   platform recording/facilitating/escalating; do-not-pay-unapproved-
   amounts guidance; rework-or-refund grounds (work not done/materially
   defective, charge above approved quote, undisclosed visit fee,
   merchant no-show, double collection, materials not supplied); dispute
   window and evidence placeholders; 1/5-business-day dispute targets;
   merchant payment method/deadline placeholder; no guarantee of
   recovery from a refusing merchant and discretionary goodwill stated
   plainly; Consumer Protection Act, 2019 rights preserved.
5. **Merchant terms** — independent-business status (no employment/
   partnership/agency); verification/KYC before accepting work (identity
   and authority, business/address/phone, categories/area, technician
   details, category licences especially electrical, GSTIN or
   non-registration declaration, consent-based background checks where
   used, update duties); listing accuracy and seller-information display;
   no unfair trade/misleading pricing; dispatch, quote-consent and
   conduct duties; cash collection, merchant tax invoice/GST duties, 0%
   pilot commission and future commission only after prior written notice
   (`[Commission notice period]`) plus agreement, never retrospective;
   customer-data confidentiality and DPDP duties; merchant responsibility
   and proportionate indemnity; insurance placeholder; suspension/removal
   and exit (`[Termination notice period]`) with survival of past-job
   duties; grievance, changes, Indian law / `[District], Andhra Pradesh`
   jurisdiction.

### Owner self-approval checklist (replaces "counsel-approved" gate)

The drafts may be published as the proprietor's policies when, and only
when, the owner has:

- [ ] Filled every bracketed placeholder (list below) with true facts —
      no placeholder may remain in published copy.
- [ ] Confirmed the retention schedule periods and processor list, or
      kept the retention executor gated OFF until they exist (DAT-03).
- [ ] Read each draft end-to-end (English; Telugu after native review,
      D-11) and recorded self-approval with version + effective date as
      LEG-01 evidence.
- [ ] Confirmed support/grievance channels named in the drafts are
      actually monitored during the stated hours.
- [ ] Taken the CA's written GST/registration position (checklist above)
      and aligned the GSTIN line in the drafts with reality.
- [ ] Decided on insurance (public liability / professional indemnity /
      technician accident) or explicitly accepted operating without it
      for the pilot, and set `[Merchant insurance requirement, if any]`
      accordingly.
- [ ] Optionally, engaged licensed counsel to review the drafts and
      recorded the outcome; until that happens, published copy must keep
      the honest status line and never claim counsel review. If counsel
      review is completed, update the status line with reviewer + date
      through a normal copy change.

Also review before launch marketing: "verified" claims, tagline and
category claims, the merchant outreach script in the onboarding pack,
technician background-check consent wording, and photo-consent wording.

## Placeholders the owner must fill (exact list)

In the policy drafts (public copy):

- `[Proprietor legal name]` — the proprietor's legal name as it should
  appear as operator/data fiduciary.
- `[Trade name, if any]` — trade name if different from FixHub24/Viswatra
  branding, or delete the phrase.
- `[Address]` — proprietor/business address for the operator and
  grievance disclosure block.
- `[Support email]`, `[Support hours]` — monitored support channel and
  hours (decided: 07:00–21:00 IST all days; confirm before publishing).
- `[Grievance officer name]`, `[Grievance email]` — named grievance
  officer (Consumer Protection (E-Commerce) Rules, 2020 and DPDP
  grievance duties) and a monitored email.
- `[GSTIN, or "Not GST-registered" …]` — only after CA position and, if
  registering, after the GSTIN is actually issued.
- `[Effective date]`, `[Version]` — set at owner self-approval.
- `[District], Andhra Pradesh` — jurisdiction district (e.g. the district
  of the proprietor's address; owner to confirm, not assumed here).
- Privacy only: `[Processor list or location …]`,
  `[Retention schedule …]` periods by data class.
- Refund only: `[Dispute window, e.g. 7 days]`,
  `[Refund payment period, e.g. 7 business days]` — confirm or change the
  suggested values.
- Merchant terms only: `[Commission notice period]`,
  `[Merchant insurance requirement, if any]`,
  `[Termination notice period]`.

Never into this public repository: government ID, PAN, address proof,
bank details, or adviser correspondence. Those go to the CA/bank/
authorities through private channels only.

## Questions for the CA (and counsel, if engaged)

1. Proprietorship setup for Tanuku/Andhra Pradesh: trade licence, Shops
   and Establishments, professional tax, Udyam — which actually apply,
   in what order, at what quoted cost?
2. GST characterisation (intermediary vs supplier vs electronic commerce
   operator), TCS duties, and merchant-registration-through-platform
   rules for the 0%-commission cash pilot; same question again for
   commission + online payments.
3. Threshold and aggregation across all of the proprietor's businesses
   under one PAN; voluntary registration now vs at threshold — written
   recommendation with filing calendar and cost.
4. Invoicing wording for cash jobs and the platform service record;
   credit notes for disputed cash jobs; record-retention years.
5. Electrical category: any licensing requirement for merchants/
   technicians, and any category that must not launch without it?
6. Insurance: public liability / professional indemnity / technician
   accident cover available and proportionate for the pilot, and what
   merchant terms should require merchants to carry.
7. Employment vs contractor status of merchants' technicians and of any
   support staff the proprietor hires; PF/ESI/professional-tax triggers
   at pilot scale (verify thresholds).
8. Brand: trademark search/filing for FixHub24 and Viswatra, and domain
   ownership in the proprietor/trade name.
9. Conversion: at which trigger (turnover, commission, online payments,
   hiring, public launch) does OPC/private limited become worth it —
   total first-year compliance cost in writing at that point.
10. What must be true before public launch vs what can lawfully wait
    until after the invite-only pilot? Dated, priced list.

## Surface-only owner actions (exact)

1. Confirm proprietorship as launch entity (this pack) or record a
   different choice; fix trade name and business address.
2. Appoint a CA; send this pack plus the launch readiness pack and
   decision record; obtain the written GST/registration position and
   compliance calendar; register for GST before/at launch on the CA's timing (owner
   decision 2026-12-18: GST planned for all businesses; no GSTIN
   claimed until issued) and complete trade-licence/shops/Udyam items
   the CA confirms apply.
3. Open the trade-name current account/UPI; supply KYC documents to
   CA/bank/authorities privately — never into this repository.
4. Fill every placeholder above, confirm retention periods and processor
   list, name the grievance officer and support staffing for
   07:00–21:00 IST, decide insurance, then read and self-approve the five
   drafts with version + effective date (LEG-01 evidence). Optional:
   licensed counsel review, recorded honestly either way.
5. Only then: placeholders are replaced in copy, the status line is
   updated to the approved version, the retention executor is configured
   with approved periods, and LEG-01/DAT-03 can move. No agent can close
   D-04 with documents alone.
