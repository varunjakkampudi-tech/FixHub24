# FixHub24 — legal entity, GST and counsel pack (D-04)

Prepared 2026-12-18 for the Tanuku-first web/PWA + cash-on-completion
(COD) pilot. This pack turns launch item D-04 in the
[launch readiness pack](../launch-readiness-pack.md) into an exact brief
for counsel and a chartered accountant (CA). Decided product facts are
taken from the
[decision delegation record](../governance/decision-delegation-2026-12-18.md);
honest status lives in the
[production checklist](../PRODUCTION_CHECKLIST.md) (LEG-01, DAT-03).

> **Not legal or tax advice.** Nothing here is a legal opinion, a tax
> opinion, or a registration. Entity, GST, consumer-protection and
> data-protection positions must be confirmed in writing by qualified
> Indian counsel and a CA before launch. No entity name, GSTIN, address
> or registration detail is stated here because none is recorded in this
> repository, and none may be invented.

## Decided facts counsel/CA should assume

- Product: FixHub24 by Viswatra, bilingual (English/Telugu) local-services
  marketplace, web/PWA first. Native apps and online payments/escrow are
  post-launch.
- Pilot: invite-only, 4 weeks, Tanuku municipal area plus immediate
  suburbs within roughly 8 km, 10–15 verified merchants, 20+ technicians,
  100–200 invited households, four launch categories (electrical,
  plumbing, AC service, appliance repair).
- Money at launch: cash on completion only. Merchants set their own
  prices; any visit/inspection fee is shown before dispatch; no work
  beyond the customer-approved quote without fresh in-app consent; the
  approved quote is the payable amount; an invoice record is issued for
  every completed job. Platform commission is **0% during the pilot**.
- Dispatch: first valid acceptance wins; only verified merchants who are
  accepting jobs receive offers.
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
  reserved. No personal data, secrets or counsel correspondence belong in
  this repository.

## Entity options compared (India, solo founder)

General information only — counsel/CA to confirm current law, fees,
timelines and Andhra Pradesh / Tanuku local requirements.

| Option                              | Who can own it                                                                           | Liability                                                                      | Setup / ongoing compliance                                                                                                                                                 | Fit for FixHub24                                                                                                                                                                                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sole proprietorship                 | One individual; business and owner are the same legal person                             | Unlimited — personal assets exposed                                            | Lightest: trade licence / shops registration, bank account, GST/Udyam only if applicable (verify). No separate incorporation filings                                       | Fastest and cheapest for a tiny pilot, but weakest for a marketplace sending technicians into homes: contracts, brand, domain, bank and GST sit in the personal name, and later conversion means re-papering merchants, policies and registrations |
| Partnership firm                    | Minimum two partners (verify limits); partnership deed, registration position to confirm | Generally unlimited and joint for partners                                     | Moderate: deed, firm PAN/bank, possible firm registration, annual tax filings                                                                                              | Poor fit for a solo founder — it requires bringing in a partner purely for form, with unlimited liability on top                                                                                                                                   |
| Limited Liability Partnership (LLP) | Minimum two designated partners (verify); LLP agreement                                  | Limited to contribution, subject to fraud/wrongful-trading exceptions (verify) | Moderate: MCA incorporation, annual LLP filings, tax filings, audit only if thresholds are crossed (verify)                                                                | Reasonable if a genuine co-founder/partner exists; not a solo vehicle, and investor/ESOP flexibility is weaker than a company                                                                                                                      |
| Private limited company             | Minimum two shareholders/directors (verify); articles, share capital                     | Limited to shareholding, subject to statutory exceptions (verify)              | Heaviest of these: MCA incorporation, board/shareholder formalities, annual ROC filings, statutory audit, registers                                                        | Best for fundraising, ESOPs and a multi-founder future, but needs a second shareholder/director and carries the most compliance for a 4-week COD pilot                                                                                             |
| One Person Company (OPC)            | One member, with a nominee required (verify); private-company style structure            | Limited, subject to statutory exceptions (verify)                              | Company compliance, generally lighter than a multi-member private company in some respects — CA to confirm exactly which relaxations apply and current audit/filing duties | Best solo fit on paper: separate legal entity for brand, contracts, bank and GST, limited liability, one owner. Nominee, conversion triggers (turnover/capital thresholds — verify) and annual compliance cost must be confirmed                   |

### Recommendation

**Default recommendation: form an OPC for FixHub24/Viswatra before
public launch, subject to counsel/CA confirming cost, nominee,
conversion triggers and tax treatment in writing.** Rationale:

1. Solo founder — no partner or second shareholder is needed purely to
   satisfy form, unlike partnership, LLP and private limited.
2. A marketplace that dispatches technicians into customers' homes,
   publishes "verified provider" claims and holds booking/location data
   should not run on unlimited personal liability if a limited-liability
   solo form is affordable.
3. Contracts (merchant terms, policies, domain, hosting, Resend),
   invoicing identity and any GST registration then sit in the entity
   that will still exist after the pilot, avoiding a conversion that
   forces merchant re-signing and policy re-issue.
4. 0% pilot commission and COD mean pilot revenue is minimal, so the
   decision is about liability and continuity, not pilot tax optimisation.

Acceptable fallback, only if counsel/CA confirm in writing that the
risk is understood and bounded: run the **invite-only pilot** as a sole
proprietorship with counsel-approved merchant/customer terms, a fixed
conversion date or trigger (for example before public launch, before
online payments, or before hiring employees), and no public launch until
conversion. Do not drift from pilot proprietorship into public launch
without that conversion decision being re-taken.

Choose private limited instead if, before incorporation, a real
co-founder, external investor or ESOP plan appears. Choose LLP only if a
genuine partner exists and counsel advises it over a company for tax or
operational reasons. Partnership firm is not recommended for this
product.

## GST registration checklist (verify every line with the CA)

Do not treat any threshold below as settled. GST law, notifications and
state practice change; the CA must confirm the position for a services
marketplace operating from Andhra Pradesh, collecting no online payment
at launch, with merchants collecting cash from customers.

- [ ] **Characterise the supply first.** Is FixHub24 (a) only an
      intermediary/marketplace facilitating merchant-to-customer services,
      (b) supplying services on its own account, or (c) an electronic
      commerce operator for GST purposes? The answer drives registration,
      TCS, invoicing and who charges GST on the job. Counsel + CA to
      answer jointly, in writing, for the 0%-commission COD pilot and
      again for post-pilot commission and online payments.
- [ ] **Registration threshold — verify.** Commonly cited thresholds are
      ₹20 lakh aggregate turnover for services (₹10 lakh in specified
      special-category states) and ₹40 lakh for goods in many states.
      Confirm: the current services threshold for Andhra Pradesh, what
      counts toward aggregate turnover for this entity (including any
      other Viswatra activity under the same PAN), and whether pilot
      activity with 0% commission creates any taxable turnover for the
      platform at all.
- [ ] **Mandatory-registration cases — verify.** Confirm whether any
      category forces registration regardless of turnover here, in
      particular: electronic commerce operator status, collecting tax at
      source (TCS) obligations, inter-state supply of services, supply
      through an e-commerce operator, casual/non-resident taxable person
      rules, and any requirement triggered by merchants supplying through
      the platform. Do not assume the turnover threshold is the only test.
- [ ] **Merchant-side GST.** Confirm what to collect from merchants at
      onboarding (GSTIN if registered, or a declaration if not), who
      issues the customer tax invoice for the job, how the platform's
      invoice record must be worded so it does not misstate the supplier,
      and what changes if a merchant crosses their own threshold.
- [ ] **Place of supply / state registration.** Pilot is Tanuku-only;
      confirm single-state registration sufficiency now and what expansion
      (other districts/states, remote support staff) would trigger.
- [ ] **Composition scheme — verify eligibility.** Confirm whether the
      composition scheme is even available to this business model
      (services, e-commerce restrictions) before considering it; do not
      assume it.
- [ ] **Invoicing and records.** Confirm invoice fields, numbering,
      e-invoicing applicability at expected turnover, credit-note handling
      for disputed/cancelled jobs where cash already changed hands, and
      record-retention years for GST/books.
- [ ] **TDS/TCS and income tax.** Confirm TDS on any payments the entity
      makes (rent, professional fees, contractor technicians if ever paid
      directly), TCS if applicable, advance-tax and return calendar for
      the chosen entity, and salary/proprietor-draw treatment.
- [ ] **Other registrations — verify applicability, do not over-register:**
      Udyam/MSME, Shops and Establishments (Andhra Pradesh), trade
      licence (Tanuku municipality), professional tax, FSSAI (not expected
      for these categories), electrical contractor/technician licensing
      expectations for the electrical category, Legal Metrology (not
      expected), and any consumer-protection e-commerce registration or
      disclosure duty.
- [ ] **Bank and payments readiness.** Entity bank account and UPI ID in
      the entity name even though launch is COD; confirm no payment
      aggregator/gateway onboarding is needed until online payments, and
      what KYC that will require later.
- [ ] **Calendar.** CA to supply a dated compliance calendar (GST returns
      if registered, ROC/LLP filings if applicable, income-tax, TDS,
      licence renewals) with owner and cost for each item. No fee or due
      date is stated in this pack because none has been quoted.

## Counsel brief — exact policy drafts required

Counsel is asked to draft or approve final publishable text (English,
with Telugu translation to follow through native review, D-11) for each
item below. The product already has draft legal routes
(`/terms`, `/privacy`, `/cancellation-policy`, `/refund-policy`,
`/merchant-terms`) showing honest placeholder wording; counsel-approved
text replaces those placeholders. No draft in this repository is final
legal text.

1. **Terms of service (customers)** — marketplace role and who the service
   contract is with; eligibility/age; account and email-code sign-in;
   booking, first-valid-acceptance dispatch and no guarantee of
   acceptance or arrival time; quote consent and approved-quote-as-payable
   rule; visit/inspection fee disclosure before dispatch; COD payment to
   whom, and what proof of payment/invoice the customer receives;
   customer duties (access, safety, accurate address, presence of an
   adult); prohibited conduct; service-quality and warranty position (who
   warrants the work, for how long, if at all); liability caps and
   exclusions that are enforceable for consumers; suspension/termination;
   governing law and jurisdiction; change-of-terms notice.
2. **Privacy policy (DPDP Act)** — data fiduciary identity and contact;
   personal data collected per role (see decided facts above) and
   purposes; consent and withdrawal; legitimate-use grounds relied on, if
   any; children's data position; sharing with merchants/technicians
   (what a technician sees, and when — address/phone only after
   assignment), processors (hosting, Resend for sign-in codes, future
   WhatsApp provider) and authorities; cross-border transfer position for
   each processor; security safeguards described without overclaiming;
   data-principal rights (access, correction, erasure, grievance,
   nomination) and how to exercise them; breach notification commitment;
   cookie/local-storage disclosure for the PWA; policy version and date.
   Confirm DPDP commencement/notification status and any rules in force
   at launch, plus IT Act/SPDI overlap.
3. **Cancellation policy** — customer cancellation before/after merchant
   acceptance, after dispatch, after arrival, and after work starts;
   merchant cancellation/no-show; rescheduling; whether any cancellation
   or visit fee can be charged in cash, by whom, and how consent to that
   fee is captured before dispatch; no invented fee amounts — counsel to
   approve the structure, merchants set amounts under D-06.
4. **Dispute and refund handling** — dispute categories already in the
   product (service quality, price, no-show, damage, behaviour, other);
   who decides, evidence each side may submit (photos, quote record,
   invoice record), timelines matching the decided support SLA
   (acknowledge 1 business day, resolution target 5 business days);
   remedies when cash was paid directly to the merchant (rework, partial
   or full cash refund by merchant, platform goodwill — and who funds
   it); damage-to-property and personal-safety escalation; fraud/false
   dispute handling; appeal path; consumer-forum and legal-remedy
   preservation. The `/refund-policy` route must not promise refunds the
   COD model cannot deliver.
5. **Merchant terms** — see heads of terms in the
   [merchant onboarding pack](merchant-onboarding-pack.md); counsel to
   convert into a signable agreement (English + Telugu summary), covering
   verification/KYC, pricing honesty, quote consent, COD collection and
   invoicing, 0% pilot commission and how/when commission may be
   introduced later, technician responsibility, conduct and safety,
   insurance position, suspension/removal, data-protection duties,
   non-circumvention position if any, term and termination.
6. **Data retention and erasure schedule** — a table counsel approves with
   a period and legal basis per data class, matching the executor already
   built: login challenges, sessions, idempotency records, notification
   outbox, in-app notifications, erasure grace period, plus bookings,
   invoices, disputes, support requests, audit logs, merchant/technician
   records and backups. Erasure procedure: request channel, identity
   verification, grace period, anonymisation vs deletion, legal-hold
   exceptions (tax, disputes, fraud), confirmation to the requester, and
   the approved policy version string to record in configuration. Until
   this schedule exists, the executor stays gated OFF (DAT-03).
7. **Grievance redressal** — named grievance officer role (name is
   surface-only), contact channels that will actually be monitored,
   acknowledgement and resolution timelines consistent with consumer
   e-commerce rules and DPDP grievance duties (counsel to confirm exact
   statutory timelines), escalation to consumer forums / Data Protection
   Board as applicable, and the exact disclosure block for the website
   footer and legal pages: entity name, registered address, GSTIN if
   registered, grievance contact, support hours.

Also ask counsel to review, in the same engagement: launch marketing
claims ("verified", tagline, category claims), the merchant outreach
script in the onboarding pack, technician background-check consent
wording, photo-consent wording, and whether a Telugu version of each
policy is legally required or recommended for Tanuku consumers.

## Questions for counsel and CA

1. OPC vs proprietorship-for-pilot vs private limited for this exact
   model — total first-year compliance cost and effort for each, in
   writing, including nominee and conversion triggers for OPC?
2. Is the platform an electronic commerce operator / intermediary /
   supplier for GST, consumer-protection e-commerce rules, and IT
   intermediary rules respectively? What registrations, disclosures,
   nodal/grievance officers or TCS duties follow from each label?
3. Who is contractually responsible to the customer for workmanship,
   damage and technician conduct, and what wording keeps that allocation
   enforceable without misleading consumers?
4. Can a visit/cancellation fee be collected in cash, and what prior
   consent/disclosure makes it enforceable?
5. What verification of merchants/technicians is legally sufficient
   before using the word "verified", and what background checks are
   lawful and proportionate (consent, data minimisation, retention)?
6. Electrical work: any licensing requirement for merchants/technicians,
   and any category we must not launch without it?
7. DPDP: fiduciary vs processor roles for merchants, breach-notification
   readiness, children's data, consent-manager or notice-format duties,
   and processor terms needed with hosting/Resend/future WhatsApp.
8. Insurance: public liability / professional indemnity / technician
   accident cover — what is available and proportionate for the pilot,
   and what must merchant terms require merchants to carry?
9. Employment vs contractor status of technicians engaged by merchants,
   and of any support staff the entity hires; PF/ESI/professional-tax
   triggers at pilot scale (verify thresholds).
10. Brand: trademark search/filing for FixHub24 and Viswatra, domain
    ownership in the entity name, and licence/IP assignment from founder
    to entity for code, brand and content.
11. Tax calendar and entity bank/UPI setup; GST position per the
    checklist above; invoicing wording for COD jobs; treatment of 0%
    commission and later commission introduction.
12. What must be true before public launch vs what can lawfully wait
    until after the invite-only pilot? Give a dated, priced list.

## Documents and facts needed from Varun (surface-only)

Varun supplies these to counsel/CA directly — **not** into this public
repository, chat, or any tracked file:

- [ ] Government ID and address proof for incorporation/KYC, PAN, and
      nominee details if OPC is chosen (nominee consent as counsel
      directs).
- [ ] Registered-office address proof and landlord/owner NOC if the
      address is rented or family-owned (exact documents per counsel).
- [ ] Decision: entity form, entity name options in priority order,
      registered address, and whether Viswatra and FixHub24 sit in one
      entity or separate entities later.
- [ ] Any existing registrations, licences, GSTIN, Udyam, trade licence,
      bank accounts or prior business activity under his PAN that affect
      turnover aggregation or name availability — or a clear statement
      that none exist.
- [ ] Domain decision and purchase approval (`fixhub24.in` recommended,
      availability not claimed) so domain, email and policies can name the
      entity consistently.
- [ ] Support/grievance staffing names and monitored contact channels for
      the decided 07:00–21:00 IST hours.
- [ ] Pilot budget approval for counsel, CA, incorporation, insurance and
      registrations — amounts to be quoted by providers, not assumed here.
- [ ] Signed engagement letters and, when issued, entity/registration
      references and counsel-approved policy version + date to record as
      LEG-01/DAT-03 evidence (references only, never credentials).

## Surface-only Varun actions (exact)

1. Appoint counsel and CA; send them this pack plus the launch readiness
   pack and decision record.
2. Choose the entity form on their written advice (recommendation above:
   OPC, or proprietorship only as a time-boxed pilot fallback).
3. Supply the documents listed above to counsel/CA through a private
   channel; approve and pay quoted incorporation/registration fees.
4. Approve final policy texts, retention periods and grievance contacts;
   record policy version + date as checklist evidence.
5. Only then: entity/GST details are added to legal pages, retention
   executor is configured with approved periods, and LEG-01/DAT-03 can
   move. No agent can close D-04 with documents alone.
