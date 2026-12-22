# FixHub24 — support pack (pilot and launch)

Status: **operating plan only. FixHub24 is pre-launch and not live.**
Support model decided 2026-12-18: **Varun + Muse initially** — no other
staff are named or invented. Varun (owner) handles every customer-facing
decision, call and field action and sends/approves every reply; Muse
drafts replies from the macros below, triages severity, prepares
escalation briefs and maintains logs/weekly SLA counts. Muse never sends
to customers/merchants autonomously and has zero refund/goodwill
authority. This pack operationalises D-10 in
[../governance/decision-delegation-2026-12-18.md](../governance/decision-delegation-2026-12-18.md)
for the Tanuku web/PWA + cash-on-completion launch. **Publish these
targets in help copy only when Varun actually covers the hours**
("publish only when staffed"). No price, refund amount or support address
is invented here; `[bracketed]` fields are filled by the owner at launch.

## 1. Decided support parameters

| Parameter       | Decided value                                                                                                                                                                                                        |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hours           | 07:00–21:00 IST, all days, during pilot and launch                                                                                                                                                                   |
| Channels        | In-app support requests + support email (`[support email]` — domain not ready yet; exists only after domain D-02 and Resend domain verification D-07). WhatsApp support is **not** offered at launch (phase 2, D-08) |
| First response  | Within **4 working hours**                                                                                                                                                                                           |
| Safety / urgent | Within **1 hour** inside support hours                                                                                                                                                                               |
| Disputes        | Acknowledge within **1 business day**; resolution target **5 business days**                                                                                                                                         |
| Escalation      | Muse (draft/triage/log) → Varun (decide, call, send). No other tier initially                                                                                                                                        |
| Languages       | English and Telugu. Reply in the language the customer used; if unsure, reply bilingually with English first (the app default) for Tanuku pilot households                                                                              |
| Payment context | Cash on completion only. FixHub24 holds no customer money at launch, so support never promises an online refund                                                                                                      |

> **Surface-only — Varun (owner) actions:** confirming he can personally
> cover 07:00–21:00 IST during the pilot (or pausing intake when he
> cannot), approving the support email address and any phone number once
> the domain exists, confirming the business-day definition in §2,
> appointing the native Telugu reviewer for the macros in §6 (D-11), and
> approving publication of SLA targets in help copy. Until Varun covers
> the hours, this pack is a template, not a promise to customers.

## 2. Clock definitions (so the SLA is measurable)

- **Working hours** = 07:00–21:00 IST. The 4-working-hour first-response
  clock runs only inside those hours: a ticket arriving at 20:00 IST is
  due by 10:00 IST next day (1 hour that evening + 3 next morning). A
  ticket arriving outside support hours starts its clock at 07:00 IST.
- **First response** = first substantive human reply in the ticket/email
  thread. An automated acknowledgement does not count.
- **Safety clock:** 1 hour inside support hours from when the report is
  received on any channel. Safety reports received outside support hours
  are first action at 07:00 IST; help copy must say clearly that
  immediate danger means calling emergency services (112) first, not
  waiting for FixHub24.
- **Dispute acknowledgement** = human message confirming the dispute is
  logged, what happens next, and the 5-business-day resolution target.
  **Resolution** = decision communicated to both parties with the agreed
  remedy recorded, not merely an internal decision.
- **Business day (draft, owner self-approval pending):** Monday–Saturday
  excluding Andhra Pradesh public holidays. Support itself runs all
  days; if Varun changes this definition, update help copy and macros
  together. Never promise a date Varun cannot meet.
- Clocks pause only while waiting for information explicitly requested
  from the customer/merchant, and the pause and reason are written in the
  ticket. Silence from FixHub24 never pauses a clock.

Measurement sources: `support_ticket.created_at` and first
`support_ticket_response.created_at` per ticket; `booking_dispute`
created/acknowledged/resolved timestamps from the dispute record and
ticket thread. Report SLA attainment weekly during the pilot with counts,
not just percentages (see [pilot-pack.md](pilot-pack.md) §7).

## 3. Coverage model — Varun + Muse (07:00–21:00 IST)

Initial cover is one person: **Varun is on duty for the full support
window during the pilot; Muse is the drafting/triage/logging layer, not
a second support agent.** Minimum cover = Varun reachable and able to
act inside the SLA clocks. If Varun cannot cover a day (travel, illness,
family), that is a pilot pause trigger (pilot-pack §8): pause new
invites/bookings intake for that period and update customers honestly —
never silently breach the SLA or publish targets while unstaffed.

| Role                    | Who   | Does                                                                                                                                                                           | Never does                                                                                                                    |
| ----------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Owner / customer-facing | Varun | Approves and sends every reply, all calls and field visits, every refund/goodwill/suspension/fee decision, merchant liaison, final dispute decisions                           | —                                                                                                                             |
| Draft / triage / log    | Muse  | Classifies severity, drafts EN/TE replies from §6 macros, prepares escalation briefs with booking facts and clock status, maintains ticket/incident logs and weekly SLA counts | Send to customers/merchants, promise amounts/times, approve refunds/goodwill, contact merchants, state legal/policy positions |

Daily rhythm inside support hours:

- **07:00** — Muse prepares the overnight queue summary (new tickets,
  safety items first, dispute clocks, ageing unaccepted bookings);
  Varun reviews and acts.
- **Midday + 18:00** — queue sweeps: first-response clocks, no-accept
  ageing, merchant nudges Varun approves/sends.
- **21:00 close** — Muse logs the day (tickets, severities, clocks met/
  missed, promises made with deadlines); open P0/P1 items carry to next
  morning explicitly, never dropped.
- Breaks/unavailable stretches: queue waits inside the SLA clocks;
  safety guidance (call 112) is in help copy so no one waits on Varun
  in immediate danger. Personal phone/email are not given to customers;
  official channels only.
- Hiring trigger: if ticket volume makes 07:00–21:00 single-person cover
  unsustainable or SLA clocks start missing, Varun hires/names L1 cover
  before expanding beyond the pilot — recorded as a staffing decision,
  not absorbed as silent overtime.

## 4. Triage severities

| Severity                | Examples                                                                                                       | First response                                                      | Owner of next step                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------- |
| **P0 — Safety**         | Harm, threat, harassment, unsafe work, dangerous damage, technician refusing to leave, customer feeling unsafe | **1 hour** in support hours; immediate-danger guidance first (§6.5) | Varun immediately, same shift; Muse drafts/logs |
| **P1 — Money/consent**  | Cash demanded beyond approved quote, work done without consent, payment dispute, suspected fraud               | Same shift; dispute ack ≤1 business day                             | Varun decides; Muse drafts/logs                 |
| **P2 — Booking stuck**  | No acceptance, long delay, no-show, cancellation problem, merchant unreachable                                 | ≤4 working hours                                                    | Varun, escalate per §7 (Muse drafts)            |
| **P3 — Account/how-to** | Sign-in code, address/profile help, merchant onboarding questions                                              | ≤4 working hours                                                    | Varun (Muse drafts)                             |

When in doubt between severities, choose the higher one. Downgrading a
P0/P1 needs Varun's agreement recorded in the ticket.

## 5. Ticket hygiene and guardrails

- One issue, one ticket; link the booking ID whenever a booking exists.
  Record: category, severity, language, what was promised, next step and
  its deadline. Close only with a resolution message to the customer.
- **Never ask for** a sign-in code, password, bank/UPI PIN or full card
  details. FixHub24 will never need them; say so proactively in
  account-help replies.
- Never invent a price, arrival time, refund, compensation or policy.
  Quote only the approved quote on the booking, the decided SLA targets,
  and owner-approved policy text once it exists (D-04 proprietor draft,
  owner self-approval pending). Until then, do not state legal/policy
  positions — Muse flags, Varun decides.
- Do not share a customer's address/phone with anyone except the assigned
  merchant/technician for that booking; do not share merchant/technician
  personal details with customers beyond what the app shows.
- Keep personal data and free-text case details in the ticket system.
  This repo and public channels get aggregates only.
- Tone: direct, respectful, no blame. Apologise for the experience
  without admitting legal liability; state facts, next step and time.

## 6. Macros — English + Telugu

How to use: pick the macro, fill `[brackets]` from the booking/ticket,
delete lines that do not apply, and send in the customer's language.
Telugu below is written to sound natural spoken Telugu in script; it
still needs native review sign-off (D-11) before customer use, like all
money/consent/safety strings. Internal next steps are **not** sent.

### 6.1 Booking delay / no acceptance yet

Use when: request raised, no merchant has accepted yet, or accepted
merchant is running late. Do not promise an arrival time you do not have.

EN:

> Hello, thank you for booking with FixHub24. We are sorry for the delay
> with your [service] booking. We are checking with local merchants now
> and will update you by [time] today. You do not need to pay anything
> until the work is completed, and no work will start without your
> approval of the quote in the app. If the delay does not work for you,
> tell us here and we will help you cancel or reschedule.

TE:

> నమస్కారం, FixHub24లో బుక్ చేసినందుకు ధన్యవాదాలు. మీ [service] బుకింగ్
> ఆలస్యం అవుతున్నందుకు క్షమించండి. స్థానిక మర్చంట్లతో ఇప్పుడే
> తెలుసుకుంటున్నాం, ఈరోజు [time] లోపు మీకు సమాచారం ఇస్తాం. పని
> పూర్తయ్యే వరకు మీరు ఏమీ చెల్లించాల్సిన అవసరం లేదు, యాప్‌లో ధరను మీరు
> ఆమోదించకుండా పని మొదలవ్వదు. ఈ ఆలస్యం మీకు కుదరకపోతే ఇక్కడే చెప్పండి,
> బుకింగ్ రద్దు చేయడానికి లేదా మరో సమయానికి మార్చడానికి సహాయం చేస్తాం.

Internal: check dispatch state and offer expiry; nudge eligible merchants
through official channels; log manual intervention; escalate if
dispatch-exhausted or ageing beyond the shift (§7).

### 6.2 Quote dispute (price higher than approved / extra work)

Use when: customer says the amount asked differs from the approved
quote, or extra work was added. This is P1.

EN:

> Hello, we are sorry for this confusion. On FixHub24, the quote you
> approved in the app is the amount payable, and any extra work needs
> your fresh approval in the app before it is done. Please do not pay
> more than your approved quote of [approved amount] while we check
> this. We have logged your dispute and will confirm the next step
> within 1 business day; our target is to resolve it within 5 business
> days. If you can, please share a photo of any bill or note the
> technician gave you.

TE:

> నమస్కారం, ఈ గందరగోళానికి క్షమించండి. FixHub24లో మీరు యాప్‌లో
> ఆమోదించిన ధరే చెల్లించాల్సిన మొత్తం. అదనపు పని ఏదైనా ఉంటే, అది
> చేయడానికి ముందు యాప్‌లో మీ కొత్త ఆమోదం తప్పనిసరి. మేము ఈ విషయం
> పరిశీలించే వరకు, మీరు ఆమోదించిన [approved amount] కంటే ఎక్కువ
> చెల్లించకండి. మీ ఫిర్యాదు నమోదు చేశాం; 1 పని దినంలోపు తదుపరి
> అడుగు తెలియజేస్తాం, 5 పని దినాల్లోపు పరిష్కరించడం మా లక్ష్యం.
> వీలైతే, టెక్నీషియన్ ఇచ్చిన బిల్లు లేదా నోట్ ఫోటో పంపండి.

Internal: open/link `booking_dispute` (category `price`), freeze further
charges on the booking, get merchant's version same day, Varun
owns the decision. Never tell the customer to "just pay and claim later".

### 6.3 No-show (technician did not arrive / customer not available)

Customer reports technician no-show:

EN:

> Hello, we are sorry the technician did not arrive for your [service]
> booking at [scheduled time]. We are contacting the merchant now. You
> do not owe any payment for a visit that did not happen. We will update
> you by [time] with a new time or help you cancel and rebook, whichever
> you prefer.

TE:

> నమస్కారం, [scheduled time]కు మీ [service] బుకింగ్ కోసం టెక్నీషియన్
> రాకపోవడం పట్ల క్షమించండి. మర్చంట్‌ను ఇప్పుడే సంప్రదిస్తున్నాం. జరగని
> సందర్శనకు మీరు ఎటువంటి చెల్లింపూ చేయాల్సిన అవసరం లేదు. కొత్త సమయం
> ఇవ్వడమో, లేదా మీరు కోరుకుంటే బుకింగ్ రద్దు చేసి మళ్లీ బుక్
> చేయడంలో సహాయం చేయడమో — [time] లోపు మీకు తెలియజేస్తాం.

Merchant/technician reports customer not available:

EN:

> Hello, thank you for reaching the customer's location for booking
> [booking reference]. We have noted that the customer was not available
> at [time]. Please do not wait beyond [agreed wait time] and do not
> collect any payment for this visit unless the approved quote included
> a visit fee shown before dispatch. We will contact the customer and
> update you by [time].

TE:

> నమస్కారం, [booking reference] బుకింగ్ కోసం కస్టమర్ ప్రదేశానికి
> చేరుకున్నందుకు ధన్యవాదాలు. [time]కు కస్టమర్ అందుబాటులో లేరని నమోదు
> చేశాం. దయచేసి [agreed wait time] కంటే ఎక్కువ వేచి ఉండకండి. డిస్పాచ్‌కు
> ముందే చూపించిన విజిట్ ఫీజు ఆమోదించిన ధరలో ఉంటే తప్ప, ఈ సందర్శనకు
> ఎటువంటి చెల్లింపూ తీసుకోకండి. కస్టమర్‌ను సంప్రదించి [time] లోపు
> మీకు తెలియజేస్తాం.

Internal: record no-show on the booking (`no_show_reported_at`), verify
with the other party before any penalty/consequence, watch for repeat
patterns per merchant or customer. Visit-fee handling follows the
approved quote only — no invented fee.

### 6.4 Payment confusion — cash on completion

Use when: customer asks how/when to pay, is asked to pay in advance, or
is unsure whether payment was recorded.

EN:

> Hello, on FixHub24 you pay in cash only after the work is completed —
> there is no advance payment and no online payment in the pilot. The
> amount payable is the quote you approved in the app: [approved
> amount]. Please do not pay in advance or pay to any personal account.
> After paying, please confirm the payment in the app so your invoice
> record is issued correctly. If anyone asks you to pay differently,
> please tell us here before paying.

TE:

> నమస్కారం, FixHub24లో పని పూర్తయిన తర్వాతే నగదు చెల్లించాలి — పైలట్‌లో
> ముందస్తు చెల్లింపు లేదు, ఆన్‌లైన్ చెల్లింపూ లేదు. మీరు యాప్‌లో
> ఆమోదించిన ధరే చెల్లించాల్సిన మొత్తం: [approved amount]. దయచేసి
> ముందుగా చెల్లించకండి, ఎవరి వ్యక్తిగత ఖాతాకూ పంపకండి. చెల్లించిన
> తర్వాత యాప్‌లో చెల్లింపును ధృవీకరించండి, అప్పుడే మీ ఇన్‌వాయిస్
> రికార్డు సరిగ్గా వస్తుంది. ఎవరైనా వేరే విధంగా చెల్లించమని అడిగితే,
> చెల్లించే ముందు ఇక్కడ మాకు తెలియజేయండి.

Internal: check `booking_payment` status; if advance/personal-account
payment was demanded, treat as P1, flag to Varun same shift.

### 6.5 Technician behaviour / safety

Use when: rude/threatening behaviour, harassment, unsafe work, damage
creating danger, or customer feels unsafe. P0 — 1-hour response in
support hours. Safety of people first, booking second.

EN:

> Hello, we are very sorry this happened. Your safety comes first: if
> you are in immediate danger, please call 112 now and move to a safe
> place — do not wait for us. You do not have to allow the technician
> to continue the work. We have marked this as urgent and the FixHub24
> owner will contact you within 1 hour during our support hours
> (7 AM–9 PM IST). Please tell us, when you can: what happened, whether
> anyone is hurt, and whether the technician is still at your home. We
> will not send the same technician to your home again while this is
> being reviewed.

TE:

> నమస్కారం, ఇలా జరగడం పట్ల చాలా బాధగా ఉంది. మీ భద్రతే ముందు: మీరు
> తక్షణ ప్రమాదంలో ఉంటే, దయచేసి ఇప్పుడే 112కు కాల్ చేసి సురక్షిత
> ప్రదేశానికి వెళ్లండి — మా కోసం వేచి ఉండకండి. టెక్నీషియన్‌ను పని
> కొనసాగించనివ్వాల్సిన అవసరం మీకు లేదు. దీన్ని అత్యవసరంగా గుర్తించాం;
> మా సపోర్ట్ వేళల్లో (ఉదయం 7 – రాత్రి 9, IST) 1 గంటలోపు FixHub24 యజమాని మిమ్మల్ని
> సంప్రదిస్తారు. వీలైనప్పుడు చెప్పండి: ఏం జరిగింది,
> ఎవరికైనా గాయమైందా, టెక్నీషియన్ ఇంకా మీ ఇంటి వద్దే ఉన్నారా. ఈ
> విషయం పరిశీలనలో ఉన్నంత వరకు అదే టెక్నీషియన్‌ను మళ్లీ మీ ఇంటికి
> పంపం.

Internal: log in private incident log immediately (severity, status),
flag to Varun same shift, suspend further dispatch to
that customer from that merchant/technician pending review, preserve
booking/dispute records, do not mediate a face-to-face confrontation.
Zero unresolved safety incidents is a pilot go/no-go gate.

### 6.6 Cancellation

Use when: customer or merchant cancels, or asks about cancellation
charges. Do not invent a cancellation fee; state only what the approved
quote/policy actually says once owner-approved policy exists (D-04).

EN:

> Hello, your [service] booking for [scheduled time] has been cancelled
> as requested. [If true: No payment is due for this cancelled booking.]
> If you still need the service, you can book again any time in the app,
> and we will do our best to find a verified local merchant. Thank you
> for trying FixHub24, and please tell us if anything about this booking
> disappointed you.

TE:

> నమస్కారం, మీరు కోరినట్లుగా [scheduled time]కు ఉన్న మీ [service]
> బుకింగ్ రద్దు చేశాం. [If true: ఈ రద్దైన బుకింగ్‌కు ఎటువంటి చెల్లింపూ
> లేదు.] మీకు సేవ ఇంకా అవసరమైతే యాప్‌లో ఎప్పుడైనా మళ్లీ బుక్
> చేసుకోవచ్చు, ధృవీకరించబడిన స్థానిక మర్చంట్‌ను కనుగొనడానికి మేము
> ప్రయత్నిస్తాం. FixHub24ను ప్రయత్నించినందుకు ధన్యవాదాలు, ఈ బుకింగ్‌లో
> ఏదైనా నిరాశ కలిగిస్తే దయచేసి మాకు చెప్పండి.

Internal: record cancellation on the booking with reason; if the
merchant cancelled late or repeatedly, liaison follow-up; if a visit fee
was in the approved quote and a visit happened, escalate rather than
improvising.

### 6.7 Refund / money-back dispute (COD reality)

Use when: customer paid cash and wants money back (poor work, incomplete
work, overcharge). Be honest: FixHub24 holds no money, so any return of
cash is decided through the dispute process with the merchant. Never
promise an amount or a date beyond the dispute SLA.

EN:

> Hello, we are sorry the service did not meet your expectations. Because
> payment on FixHub24 is cash on completion, we do not hold your money —
> so we resolve this through our dispute process with the merchant. We
> have logged your dispute today; we will confirm the next step within
> 1 business day and aim to resolve it within 5 business days. To help
> us decide fairly, please share photos of the work and tell us what was
> agreed in the approved quote versus what was done. We will inform you
> of the decision and, if a cash return or rework is agreed, exactly how
> and when it will happen.

TE:

> నమస్కారం, సేవ మీ అంచనాలకు తగ్గట్టు లేకపోవడం పట్ల క్షమించండి.
> FixHub24లో చెల్లింపు పని పూర్తయిన తర్వాత నగదు కాబట్టి, మీ డబ్బు మా
> వద్ద ఉండదు — అందుకే మర్చంట్‌తో మా ఫిర్యాదు ప్రక్రియ ద్వారా దీన్ని
> పరిష్కరిస్తాం. మీ ఫిర్యాదు ఈరోజే నమోదు చేశాం; 1 పని దినంలోపు తదుపరి
> అడుగు తెలియజేస్తాం, 5 పని దినాల్లోపు పరిష్కరించడం మా లక్ష్యం.
> న్యాయంగా నిర్ణయించడానికి, పని ఫోటోలు పంపండి, ఆమోదించిన ధరలో ఏమి
> ఒప్పుకున్నారు, వాస్తవంగా ఏమి చేశారో చెప్పండి. నిర్ణయం తెలియజేస్తాం;
> నగదు తిరిగి ఇవ్వడం లేదా పని మళ్లీ చేయడం ఒప్పుకుంటే, అది ఎలా, ఎప్పుడు
> జరుగుతుందో స్పష్టంగా చెబుతాం.

Internal: `booking_dispute` with correct category, both parties' evidence,
Varun's decision (§7 authority: owner-only); record remedy and
proof of completion (rework done / cash returned with customer
confirmation) before closing.

### 6.8 Account / sign-in code (OTP) help

Use when: sign-in code not received, expired, or account access trouble.
Auth is email-code based. Never ask for the code.

EN:

> Hello, we can help you sign in. FixHub24 sends a sign-in code to your
> email address — please check your inbox and spam/junk folder, and make
> sure you entered the same email address you registered with. If the
> code has expired, request a new code in the app and use the newest
> one. Important: never share your sign-in code with anyone, including
> anyone claiming to be from FixHub24 — our team will never ask for it.
> If it still does not work, tell us the email address you used and the
> time you requested the code, and we will check from our side.

TE:

> నమస్కారం, సైన్ ఇన్ చేయడంలో మేము సహాయం చేస్తాం. FixHub24 మీ ఇమెయిల్
> చిరునామాకు సైన్-ఇన్ కోడ్ పంపుతుంది — దయచేసి మీ ఇన్‌బాక్స్‌తో పాటు
> స్పామ్/జంక్ ఫోల్డర్ కూడా చూడండి, నమోదు చేసిన అదే ఇమెయిల్
> చిరునామానే ఇచ్చారో లేదో సరిచూసుకోండి. కోడ్ గడువు ముగిస్తే యాప్‌లో
> కొత్త కోడ్ అడిగి, అన్నింటికంటే కొత్తదాన్ని వాడండి. ముఖ్యం: మీ
> సైన్-ఇన్ కోడ్‌ను ఎవరితోనూ పంచుకోకండి, FixHub24 నుండి అని చెప్పే
> వారితో కూడా — మా బృందం దాన్ని ఎప్పుడూ అడగదు. అయినా పని చేయకపోతే,
> మీరు వాడిన ఇమెయిల్ చిరునామా, కోడ్ అడిగిన సమయం చెప్పండి, మా వైపు
> నుండి పరిశీలిస్తాం.

Internal: check outbox/delivery status without viewing or relaying codes;
repeated failures escalate as possible D-07/provider issue; suspected
account takeover is P1 to Varun immediately.

### 6.9 Merchant onboarding

Use when: a merchant/technician asks how to join, or is mid-verification.
Do not promise approval, booking volume, income or a launch date.

EN:

> Hello, thank you for your interest in joining FixHub24 in Tanuku. We
> are starting with a limited pilot for electrical, plumbing, AC service
> and appliance repair, so onboarding is by verification: please complete
> your application in the app with your business and service details and
> the documents requested there. Our team will review it and inform you
> of the decision; approval is not guaranteed. During the pilot there is
> no platform commission, you set your own prices, the customer approves
> the quote in the app before work starts, and the customer pays you in
> cash on completion. Support hours are 7 AM–9 PM IST if you need help
> with your application.

TE:

> నమస్కారం, తణుకులో FixHub24లో చేరాలనే మీ ఆసక్తికి ధన్యవాదాలు. మేము
> ఎలక్ట్రికల్, ప్లంబింగ్, AC సర్వీస్ మరియు ఉపకరణాల రిపేర్ కోసం పరిమిత
> పైలట్‌తో ప్రారంభిస్తున్నాం, కాబట్టి నమోదు ధృవీకరణ ద్వారానే జరుగుతుంది:
> దయచేసి యాప్‌లో మీ వ్యాపార, సేవ వివరాలు మరియు అక్కడ అడిగిన పత్రాలతో
> దరఖాస్తు పూర్తి చేయండి. మా బృందం పరిశీలించి నిర్ణయం తెలియజేస్తుంది;
> ఆమోదం ఖచ్చితంగా వస్తుందని హామీ లేదు. పైలట్ సమయంలో ప్లాట్‌ఫారమ్
> కమిషన్ లేదు, ధరలు మీరే నిర్ణయిస్తారు, పని మొదలవ్వడానికి ముందు కస్టమర్
> యాప్‌లో ధరను ఆమోదిస్తారు, పని పూర్తయిన తర్వాత కస్టమర్ మీకు నగదు
> చెల్లిస్తారు. దరఖాస్తులో సహాయం కావాలంటే సపోర్ట్ వేళలు ఉదయం 7 –
> రాత్రి 9 (IST).

Internal: route to admin verification queue; KYC documents only through
the app/admin flow, never over personal email/chat; field outreach and
final verification decisions are Varun's work (D-05).

## 7. Escalation and authority limits

One escalation step: **Muse → Varun.** Muse prepares every brief;
Varun decides and acts. Nothing below is delegated to Muse.

| Situation                                 | Muse drafts / triages / logs                           | Varun decides / does                                                                                                        |
| ----------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Safety / behaviour (P0)                   | §6.5 draft, incident log entry, flag immediately       | Contact customer within 1h in hours, stop dispatch from that merchant/technician to that customer, suspension decision      |
| Quote/consent violation, overcharge (P1)  | §6.2 draft, dispute record, evidence checklist         | Merchant call, dispute decision, any cash-return/rework remedy                                                              |
| Refund / cash-return / goodwill           | §6.7 draft, both parties' evidence summary             | **Owner-only:** approve or refuse any refund, cash return, goodwill amount or fee waiver — no exceptions, no Muse authority |
| Booking delay / no acceptance             | §6.1 draft, dispatch-ageing flag                       | Merchant nudges/calls, cancel/reschedule offer, supply-gap recruitment                                                      |
| No-show                                   | §6.3 draft, booking record update                      | Verify both sides; repeat-pattern suspension/removal decision                                                               |
| Cancellation / visit-fee argument         | §6.6 draft with approved-quote facts only              | Any fee decision or policy exception                                                                                        |
| Advance-payment / personal-account demand | §6.4 draft, P1 flag                                    | Merchant confrontation, fraud-pattern suspension decision                                                                   |
| Sign-in code failures                     | §6.8 draft, delivery-status check summary              | Provider (Resend) escalation, security-incident decisions                                                                   |
| Merchant onboarding / verification        | §6.9 draft, admin-queue summary                        | Verification/rejection/appeal decisions, field outreach                                                                     |
| Legal / media / regulator contact         | Verbatim record, holding-reply draft promising nothing | Owner only (counsel if Varun appoints one)                                                                                  |
| Varun unavailable / SLA at risk           | Queue + clock-risk summary                             | Pause intake/invites decision (§3)                                                                                          |
| Product outage                            | Affected-customer update drafts, workaround log        | Pause/rollback decisions                                                                                                    |

Escalation brief from Muse must include: ticket/booking ID, severity,
customer language, facts verified vs claimed, amount/quote figures from
the booking record, what was already promised, deadline clock status,
draft reply, and the exact decision needed from Varun.

**Authority limits (decided):** refunds, cash returns, goodwill,
fee waivers, merchant suspension/removal, policy exceptions and public
statements are **Varun-only**. Muse's authority limit is zero — draft
and recommend only. No other person may approve these until Varun names
them in writing in this pack.

## 8. Quality checks

- Varun reviews all P0/P1 tickets and a sample of P2/P3 weekly (Muse
  prepares the sample and counts):
  correct severity, macro accuracy, Telugu quality, promises kept, clocks
  met. Findings feed macro updates (versioned in this file) and the
  pilot weekly report.
- Any macro change touching money, consent or safety goes through native
  Telugu review again before use (D-11).
- Repeated ticket themes become product/ops defects with an owner and a
  date — support effort must not silently absorb a fixable product gap.
- SLA attainment, dispute ageing and safety status are reported with the
  pilot dashboard ([pilot-pack.md](pilot-pack.md) §7.3); a missed safety
  clock is flagged to Varun the same day, with cause.
