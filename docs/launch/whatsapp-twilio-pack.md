# FixHub24 — WhatsApp / Twilio activation pack (phase 2)

Status: **not activated, not a launch blocker.** Under D-08 in the
[launch readiness pack](../launch-readiness-pack.md) and the
[decision delegation record](../governance/decision-delegation-2026-12-18.md),
launch notifications run on **email + in-app first**; WhatsApp is phase 2.
Revisit trigger: pilot completion or 100 completed bookings, whichever is
first. Both feature flags stay `false` until every gate in this pack has
evidence. Nothing here authorises spending, provider sign-up, or sending a
single message.

Rules carried from the governing docs:

- No provider price, fee, or budget figure is stated in this pack because
  none has been verified. Every price input is marked **verify in
  Twilio/Meta pricing** at activation time, with the date recorded.
- Secrets and template SIDs go only into the host environment / provider
  dashboards — never into this repository, chat, or documents. Key names
  only, per [environment-variables.md](../engineering/environment-variables.md).
- Telugu template copy below is a draft. It must pass native Telugu review
  (D-11) before submission to Meta/Twilio, exactly like app strings —
  money, consent, and safety wording first.
- Consent is transactional only. This pack does not authorise marketing
  messages; marketing would need its own consent, templates, and owner
  decision.

## Surface-only actions — Varun (exact)

These cannot be done by contributors and each needs explicit approval:

1. **Approve spend + accept provider terms:** create/approve the Twilio
   account and the Meta WhatsApp Business account, accept their terms, and
   add a payment method.
2. **Approve the sender:** buy/register the WhatsApp sender number (a
   dedicated number, not a personal number), complete Meta business
   verification with the legal entity documents from D-04, and approve the
   display name "FixHub24".
3. **Approve the monthly budget cap:** fill in the cap amount using the
   budget framework below after verifying current Twilio/Meta pricing.
   No cap on record = flags stay off.
4. **Approve template submission:** approve the final EN + TE template
   text (after D-11 native review) for submission to Meta/Twilio.
5. **Approve consent wording:** final consent copy goes through the same
   counsel review as the privacy policy (D-04).
6. **Approve production enablement:** explicit GO to flip the two flags in
   the production host environment, after staging evidence exists.

## What the code actually supports today (verified, not assumed)

Checked against `api/twilio.ts` and `api/notification-outbox.ts`:

| Capability                                              | State                                                                                                                                                                                                                         |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sender via Twilio Messages API with approved ContentSid | Implemented; config validated (account/key/SID formats, E.164)                                                                                                                                                                |
| Verification (OTP) template                             | Wired: `TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID`                                                                                                                                                                             |
| Booking context template (3 variables)                  | Wired: `TWILIO_WHATSAPP_SERVICE_CONTENT_SID`; variables are `{{1}}` label, `{{2}}` service name, `{{3}}` locality. Events: `request.created` (customer), `merchant.booking_offer` (merchant)                                  |
| Booking status template (1 variable)                    | Wired: `TWILIO_WHATSAPP_STATUS_CONTENT_SID`; variable is `{{1}}` label. Events: `customer.booking_accepted`, `customer.booking_in_progress`, `merchant.booking_completed`                                                     |
| Quote / dispute / support templates                     | **Not wired.** No outbox events or env keys exist for them yet. The catalogue below is the submission target; each needs an outbox event + env key + tests before it can send.                                                |
| Consent + verified contact gating                       | Implemented: sends are suppressed without verified phone + active consent (`missing_consent_or_verified_contact`); consent events recorded with policy version `transactional-whatsapp-v1`; revoke endpoint exists in the app |
| Localised variable values                               | **Gap.** Label values sent today are English strings (e.g. "Provider accepted"). A Telugu template with an English label variable is not acceptable — variable values must be localised to the recipient's language first.    |
| Compose pass-through                                    | **Gap.** `docker-compose.yml` passes the two feature flags into the app container but not the `TWILIO_*` / `WHATSAPP_CONTACT_*` keys. Setting them in the host `.env` alone will not reach the app until compose is extended. |

Consequence for activation sequencing: the first live slice can only be
verification + offered/accepted/completed (context + status templates).
Quote, dispute, and support join only after their code slice lands. Do not
submit templates for events the code cannot send and then claim coverage.

## Sender setup (activation-time steps)

Verify each step against current Twilio and Meta documentation at
activation; provider requirements change and this pack does not freeze them.

1. Twilio account + API key pair created by Varun; key stored only in the
   host environment (`TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`,
   `TWILIO_API_KEY_SECRET`).
2. Meta Business account for the D-04 legal entity; business verification
   completed; WhatsApp Business Account (WABA) created.
3. Dedicated sender number registered to the WABA via Twilio; display name
   "FixHub24" approved; sender value recorded as `TWILIO_WHATSAPP_FROM`
   (host env only).
4. Business profile completed honestly: category, description using the
   decided tagline "Trusted local help, at your door.", support email and
   website once the D-02 domain is live. No unverifiable claims.
5. Messaging limits / quality rating: note the starting tier and the
   provider's current rules for raising it — **verify in Twilio/Meta
   docs**; plan pilot volume inside the starting limit.
6. Webhook endpoints (status callbacks, inbound messages) configured only
   after the code slice that handles them is verified; inbound opt-out
   (STOP) handling must be tested before production enablement, not
   assumed.

## Template catalogue (EN + TE draft)

Naming: `fixhub24_<event>_<lang>_v1` (e.g. `fixhub24_booking_offered_te_v1`).
Category column is the expected Meta category — **verify classification in
Twilio/Meta at submission**; category drives pricing. Variables are
placeholders only; no price, name, or time is invented here. Amount
variables carry the exact app-approved amount; the approved quote is the
payable amount (D-06) and templates must never state a different figure.

| #   | Event              | Recipient         | Variables                                                                        | Category (verify) | Code state                                                                     |
| --- | ------------------ | ----------------- | -------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------ |
| 0   | Phone verification | Customer/merchant | `{{1}}` code, `{{2}}` expiry minutes                                             | Authentication    | Wired (`TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID`)                             |
| 1   | Booking offered    | Merchant          | `{{1}}` service, `{{2}}` locality, `{{3}}` offer expiry time                     | Utility           | Wired via context template, but variable mapping differs — see gap note        |
| 2   | Booking accepted   | Customer          | `{{1}}` service, `{{2}}` provider name as shown in app, `{{3}}` scheduled window | Utility           | Wired via status template (label only) — richer variables need code change     |
| 3   | Quote ready        | Customer          | `{{1}}` service, `{{2}}` quote amount, `{{3}}` quote validity                    | Utility           | **Not wired** — needs outbox event + env key                                   |
| 4   | Booking completed  | Customer          | `{{1}}` service, `{{2}}` amount paid (cash), `{{3}}` booking reference           | Utility           | Partially wired (merchant copy via status template); customer copy needs event |
| 5   | Dispute update     | Customer/merchant | `{{1}}` booking reference, `{{2}}` dispute status                                | Utility           | **Not wired** — needs outbox event + env key                                   |
| 6   | Support update     | Customer/merchant | `{{1}}` support reference, `{{2}}` status                                        | Utility           | **Not wired** — needs outbox event + env key                                   |

### Draft copy

**0 — Verification**
EN: `FixHub24: Your verification code is {{1}}. It expires in {{2}} minutes. Do not share this code with anyone.`
TE: `FixHub24: మీ ధృవీకరణ కోడ్ {{1}}. ఇది {{2}} నిమిషాల్లో ముగుస్తుంది. ఈ కోడ్‌ను ఎవరితోనూ పంచుకోవద్దు.`

**1 — Booking offered (merchant)**
EN: `FixHub24: New {{1}} request in {{2}}. Open the app to view details and respond before {{3}}.`
TE: `FixHub24: {{2}}లో కొత్త {{1}} అభ్యర్థన వచ్చింది. వివరాలు చూసి {{3}} లోపు స్పందించడానికి యాప్ తెరవండి.`

**2 — Booking accepted (customer)**
EN: `FixHub24: Your {{1}} booking is accepted by {{2}}. Scheduled window: {{3}}. Track it in the app.`
TE: `FixHub24: మీ {{1}} బుకింగ్‌ను {{2}} అంగీకరించారు. నిర్ణీత సమయం: {{3}}. యాప్‌లో వివరాలు చూడండి.`

**3 — Quote ready (customer)**
EN: `FixHub24: Quote for your {{1}} job is ₹{{2}}, valid until {{3}}. No work starts without your approval in the app.`
TE: `FixHub24: మీ {{1}} పనికి కోట్ ₹{{2}}, {{3}} వరకు వర్తిస్తుంది. యాప్‌లో మీ ఆమోదం లేకుండా పని ప్రారంభం కాదు.`

**4 — Booking completed (customer)**
EN: `FixHub24: Your {{1}} job is completed. Amount paid in cash: ₹{{2}}. Booking reference: {{3}}. Invoice is in the app.`
TE: `FixHub24: మీ {{1}} పని పూర్తయింది. నగదుగా చెల్లించిన మొత్తం: ₹{{2}}. బుకింగ్ రిఫరెన్స్: {{3}}. ఇన్‌వాయిస్ యాప్‌లో ఉంది.`

**5 — Dispute update**
EN: `FixHub24: Update on your dispute for booking {{1}}: {{2}}. Full details are in the app.`
TE: `FixHub24: బుకింగ్ {{1}}పై మీ వివాదం గురించి నవీకరణ: {{2}}. పూర్తి వివరాలు యాప్‌లో ఉన్నాయి.`

**6 — Support update**
EN: `FixHub24: Update on your support request {{1}}: {{2}}. Open the app to reply.`
TE: `FixHub24: మీ సపోర్ట్ అభ్యర్థన {{1}} గురించి నవీకరణ: {{2}}. సమాధానం ఇవ్వడానికి యాప్ తెరవండి.`

Submission rules:

- Submit EN and TE as separate language versions of each template; the
  recipient's app language decides which is sent. Never send the English
  template to a Telugu-preference user as a fallback without recording it
  as a known defect.
- Status/dispute/support variable values (`{{2}}` above) must be
  localised strings from the app's i18n catalogue, not raw enum values.
- No URL buttons until the production domain (D-02) is live and the exact
  deep links are tested. "Open the app" wording only.
- Any copy change after approval = new template version (`_v2`), new
  approval, env SID swapped in host env only. Never edit an approved
  template in place and assume it stays approved.

## Consent flow

Design (matches the implemented gating; wording needs D-04 counsel +
D-11 review before use):

1. **Separate, unchecked opt-in** in account settings / onboarding — never
   bundled into terms acceptance, never pre-ticked, never required to book.
   Email + in-app notifications keep working without it.
2. Draft consent copy shown next to the toggle:
   EN: `Send me WhatsApp updates about my FixHub24 bookings (offers, quotes, completion, disputes and support). Transactional messages only, no marketing. I can turn this off anytime in the app.`
   TE: `నా FixHub24 బుకింగ్‌ల గురించి (ఆఫర్‌లు, కోట్‌లు, పని పూర్తి, వివాదాలు, సపోర్ట్) WhatsApp నవీకరణలు పంపండి. లావాదేవీ సందేశాలు మాత్రమే, మార్కెటింగ్ కాదు. యాప్‌లో ఎప్పుడైనా దీన్ని ఆపవచ్చు.`
3. **Phone verification before first send:** user enters number, receives
   the verification template (event 0), enters the code in the app. No
   booking notification is sent to an unverified number.
4. **Record:** consent event stored with timestamp, policy version
   (`transactional-whatsapp-v1` today; bump the version if wording
   changes), and phone HMAC — never the raw number in logs or docs.
5. **Preference gate:** the WhatsApp toggle can only be on while consent
   is active and the phone is verified (already enforced server-side).
6. **Revocation:** one tap in the app (revoke endpoint exists) stops all
   further sends immediately; queued outbox rows for that user must be
   suppressed, which the current consent check at send time already does.
   Inbound STOP handling must additionally be built/verified before
   production enablement — do not claim it works until tested.
7. **Re-consent** after revocation requires a fresh opt-in + phone
   verification; old consent is never silently reactivated.
8. **Number change** = new verification + new consent record; the old
   number stops receiving messages at once.
9. Merchants follow the same flow; a merchant's personal number is never
   messaged on the basis of a business listing alone.

## Budget estimate framework (no invented prices)

Fill every `P_*` input from the current Twilio WhatsApp pricing page and
Meta WhatsApp pricing for India, on the day of the estimate, and record
the date + source next to each value. Pricing unit (per message vs per
conversation), category rates, and currency conversion all **verify in
Twilio/Meta pricing** — do not copy figures from blogs or old quotes.

Inputs:

| Symbol       | Meaning                                                        | Source                   |
| ------------ | -------------------------------------------------------------- | ------------------------ |
| `B`          | Completed bookings per month                                   | Pilot actuals / forecast |
| `O`          | Average merchant offers sent per booking                       | Dispatch logs            |
| `R_optin`    | Share of recipients with verified WhatsApp consent (0–1)       | App data                 |
| `R_deliv`    | Delivered share of attempted sends (0–1)                       | Provider reports         |
| `P_util`     | Price per delivered utility message/conversation, India        | **Verify Twilio/Meta**   |
| `P_auth`     | Price per delivered authentication message/conversation, India | **Verify Twilio/Meta**   |
| `P_sender`   | Sender number monthly rental                                   | **Verify Twilio**        |
| `P_platform` | Any Twilio platform/minimum fees                               | **Verify Twilio**        |
| `T`          | Taxes (GST etc.) and FX conversion factor if billed in USD     | Invoice / bank rate      |
| `C`          | Contingency fraction chosen by Varun (e.g. retries, growth)    | Owner decision           |

Message volume per month (attempted):

```text
M_offered    = B × O × R_optin(merchant)
M_accepted   = B × R_optin(customer)
M_quote      = B × R_optin(customer)          (once wired)
M_completed  = B × R_optin(customer)          (once customer copy wired)
M_dispute    = disputes_per_month × updates_per_dispute × R_optin
M_support    = support_threads_per_month × updates_per_thread × R_optin
M_verify     = new_or_changed_numbers_per_month
M_utility    = M_offered + M_accepted + M_quote + M_completed + M_dispute + M_support
```

Monthly cost:

```text
Cost = [ (M_utility × R_deliv × P_util)
       + (M_verify  × R_deliv × P_auth)
       + P_sender + P_platform ] × T × (1 + C)
```

Worked volume anchor (volumes only, still no prices): the D-13 pilot
target is ≥50 completed bookings in 4 weeks with 10–15 merchants. Plug
`B = 50`, the observed `O` from dispatch logs, and measured `R_optin`
into the formulas to get pilot message volume, then price it with the
verified `P_*` values. Repeat at `B = 100` (the D-08 revisit trigger)
and at a growth case Varun chooses, so the cap is set with headroom
visible.

Cap enforcement:

- Varun sets a hard monthly cap in ₹ after seeing the priced scenarios.
- Provider-side spend alerts / balance thresholds configured at 50%, 80%,
  and 100% of cap — **verify what alerting Twilio currently offers**;
  if none, a weekly manual usage check is the fallback and must be named
  in the ops routine.
- Kill switch: set both flags `false` in host env and restart the app;
  email + in-app notifications continue. This must be rehearsed on
  staging before production enablement.

## Activation checklist

Prerequisites (all must be true):

- [ ] D-08 revisit trigger reached (pilot complete or 100 bookings) or
      Varun explicitly re-decides earlier activation.
- [ ] D-04 legal entity exists (Meta business verification needs it).
- [ ] D-02 domain live (business profile + support email).
- [ ] D-11 native Telugu review signed off on template + consent copy.
- [ ] Budget cap approved by Varun with dated, verified pricing inputs.
- [ ] Code gaps closed: compose pass-through for `TWILIO_*` /
      `WHATSAPP_CONTACT_*`, localised variable values, inbound STOP
      handling; quote/dispute/support events if those templates are in
      the activation slice.

Provider setup (Varun executes / approves each):

- [ ] Twilio account, API key pair, payment method.
- [ ] Meta Business account + business verification + WABA.
- [ ] Sender number registered, display name "FixHub24" approved.
- [ ] Templates submitted EN + TE; approval references recorded
      (template name + language + date; SIDs only in host env).

Staging verification (synthetic/owner-controlled numbers only):

- [ ] Host env keys set (names below); flags on in staging only.
- [ ] Verification flow end-to-end: opt-in → code → verified → toggle on.
- [ ] Each wired event sends the correct language template with correct
      variables; suppressed correctly without consent / after revoke.
- [ ] STOP / revoke stops queued and future sends.
- [ ] Kill-switch rehearsal: flags off → no sends, email/in-app unaffected.
- [ ] Provider delivery/failure statuses reconciled with outbox records.

Production enablement:

- [ ] Varun's explicit GO recorded.
- [ ] Flags enabled in production host env; first sends monitored.
- [ ] Spend alerts live; weekly usage-vs-cap check in ops routine.
- [ ] Checklist CHN-02 updated with evidence links (approval refs,
      staging test record, cap) — no secret values anywhere.

## Environment keys (names only)

From [environment-variables.md](../engineering/environment-variables.md);
values live only in the host `.env` (mode `600`):

| Key                                        | Purpose                                              |
| ------------------------------------------ | ---------------------------------------------------- |
| `FIXHUB24_WHATSAPP_VERIFICATION_ENABLED`   | Feature flag, default `false`                        |
| `FIXHUB24_WHATSAPP_NOTIFICATIONS_ENABLED`  | Feature flag, default `false`                        |
| `TWILIO_ACCOUNT_SID`                       | Twilio account                                       |
| `TWILIO_API_KEY_SID`                       | Twilio API key                                       |
| `TWILIO_API_KEY_SECRET`                    | Twilio API key secret                                |
| `TWILIO_WHATSAPP_FROM`                     | Approved WhatsApp sender                             |
| `TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID` | Event 0 template                                     |
| `TWILIO_WHATSAPP_SERVICE_CONTENT_SID`      | Context template (offered / request created)         |
| `TWILIO_WHATSAPP_STATUS_CONTENT_SID`       | Status template (accepted / in progress / completed) |
| `TWILIO_WHATSAPP_CONTENT_SID`              | Legacy fallback only; prefer per-feature SIDs        |
| `WHATSAPP_CONTACT_HMAC_SECRET`             | Phone-number HMAC; distinct from `AUTH_HMAC_SECRET`  |
| `WHATSAPP_CONTACT_ENCRYPTION_KEY`          | Phone-number encryption at rest                      |

Future keys for quote/dispute/support templates do not exist yet; name
them following the same pattern when that code slice is built and update
[environment-variables.md](../engineering/environment-variables.md) in the
same change.
