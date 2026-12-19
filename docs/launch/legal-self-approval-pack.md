# FixHub24 — legal placeholders & owner self-approval pack

Prepared 2026-12-19 for the owner's self-approval of the five proprietor
policy drafts already in the product. Companion to
[legal-gst-pack.md](legal-gst-pack.md) (entity/GST reasoning) and
[gst-registration-pack.md](gst-registration-pack.md) (one-GST plan).

> **Status: owner self-approval pending; not reviewed by licensed
> counsel.** No counsel review is claimed anywhere. Nothing here is legal
> or tax advice. No proprietor name, GSTIN, address, or registration
> detail is stated in this pack because none is recorded in this
> repository, and none may be invented — every fact the owner must supply
> is a bracketed placeholder below. **Do not fill any placeholder with a
> guessed, sample, or placeholder value in a published build.**

## Where the drafts live

| Policy | Route | Source keys (`src/features/fixhub24/locales.ts`) |
| --- | --- | --- |
| Terms of service | `/terms` | `legalScopeTerms`, `legalTerms1`–`legalTerms8` |
| Privacy policy | `/privacy` | `legalScopePrivacy`, `legalPrivacy1`–`legalPrivacy7` |
| Cancellation policy | `/cancellation-policy` | `legalScopeCancellation`, `legalCancel1`–`legalCancel6` |
| Refund policy | `/refund-policy` | `legalScopeRefund`, `legalRefund1`–`legalRefund6` |
| Merchant terms | `/merchant-terms` | `legalScopeMerchant`, `legalMerchant1`–`legalMerchant8` |

Every page also shows the shared operator block (`legalEntityPending`)
and the draft banner (`legalDraft` / `legalDesc`). Each string exists in
English and Telugu; **the bracketed placeholder token is identical in
both languages**, so one value fills both — replace the token in the EN
string and in the TE string with the same value (names, emails, dates,
numbers stay as-is; only surrounding prose is Telugu).

## Every placeholder — what to fill, exactly

17 unique placeholders. Counts are occurrences per language (EN = TE).

### A. Identity & contact (owner facts — only the owner can supply)

| # | Placeholder | Occurrences | Appears in | Fill instruction |
| --- | --- | --- | --- | --- |
| 1 | `[Proprietor legal name]` | 4 | Operator block, Terms §1, Privacy §1, Merchant §1 | Owner's full legal name exactly as on PAN / proprietorship records. This is the one place the owner's name belongs — legal operator identity only, never marketing UI. |
| 2 | `[Trade name, if any]` | 4 | Operator block, Terms §1, Privacy §1, Merchant §1 | Registered trade name if the proprietorship trades under one (e.g. the Viswatra/FixHub24 trade name as registered). If there is no separate trade name, rewrite the clause to remove "trading as …" in both languages — do not leave the bracket. |
| 3 | `[Address]` | 6 | Operator block, Terms §1 + §8, Privacy §1, Merchant §1 + §8 | Full registered business address for legal notices (door no., street, town, district, state, PIN). Use the address on the trade licence / GST registration once issued; it must match across all six places. |
| 4 | `[Support email]` | 9 | Operator block, Terms §2 + §8, Privacy §1 + §3 + §6, Cancellation §6, Merchant §6 + §8 | A monitored mailbox on the production domain (created after domain purchase). Must be staffed within the published support hours before publication; test-send before approving. |
| 5 | `[Support hours]` | 3 | Operator block, Terms §8, Cancellation §6 | Decided pilot hours: `07:00–21:00 IST, all days`. Publish only once that cover is actually staffed (owner + Muse initially). |
| 6 | `[Grievance officer name]` | 5 | Operator block, Terms §8, Privacy §1, Refund §6, Merchant §8 | Name of the person who will act as grievance officer. May be the owner. Must be a real, reachable person — not a role title alone. |
| 7 | `[Grievance email]` | 6 | Operator block, Terms §8, Privacy §1 + §6, Refund §6, Merchant §8 | Monitored grievance mailbox (may be the support mailbox only if the owner confirms it is monitored for grievances; a separate address is cleaner). |
| 8 | `[District]` | 2 | Terms §8, Merchant §8 | District for jurisdiction wording, confirmed by the owner (Tanuku is in West Godavari district — owner to confirm this is the intended jurisdiction before filling). |

### B. Registration & versioning

| # | Placeholder | Occurrences | Appears in | Fill instruction |
| --- | --- | --- | --- | --- |
| 9 | `[GSTIN, or "Not GST-registered" if that is the confirmed position]` | 1 | Operator block | **Only** the real GSTIN after the one-GST registration is issued (see [gst-registration-pack.md](gst-registration-pack.md)), or the exact words `Not GST-registered` if the CA confirms that is the correct position at publication. Never a sample/expected GSTIN. If registration is pending, publication of this block waits or uses the confirmed not-registered wording — owner + CA decision. |
| 10 | `[Effective date]` | 1 | Operator block | The date the approved version takes effect (publication/launch date), format `DD Month YYYY`. Must not predate the approval record below. |
| 11 | `[Version]` | 1 | Operator block | Version of the approved pack, e.g. `1.0`. Every later change increments the version, updates the effective date, and needs a new approval record. |

### C. Policy decisions (owner decides; defaults are proposals, not facts)

| # | Placeholder | Occurrences | Appears in | Fill instruction |
| --- | --- | --- | --- | --- |
| 12 | `[Processor list or location to be inserted before publication]` | 1 | Privacy §4 | List the actual processors in use at publication (e.g. hosting provider, Resend for email sign-in codes, and WhatsApp/Twilio only when activated) or point to the maintained list location. Must match reality at go-live — remove anything not yet active. |
| 13 | `[Dispute window, e.g. 7 days]` | 1 | Refund §4 | Owner-confirmed window for raising a dispute after completion. `7 days` is the draft example only — confirm or change; the support pack's ack/resolution targets must stay consistent with it. |
| 14 | `[Refund payment period, e.g. 7 business days]` | 1 | Refund §5 | Owner-confirmed period within which an approved cash refund/rework is settled. `7 business days` is the draft example only. |
| 15 | `[Commission notice period]` | 1 | Merchant §5 | Notice period before any future commission change takes effect (pilot commission is 0%). Owner picks a period merchants can rely on, e.g. `30 days`. |
| 16 | `[Merchant insurance requirement, if any]` | 1 | Merchant §7 | State the actual requirement, or rewrite to state plainly that no platform-mandated insurance is required at pilot. Do not imply cover that does not exist. |
| 17 | `[Termination notice period]` | 1 | Merchant §7 | Notice period for merchant/platform termination without cause, e.g. `15 days`. Owner confirms. |

### D. Related confirmations with no bracket (check before approving)

- **Retention schedule:** Privacy §5 and the retention/erasure executor
  (built, gated OFF) need owner-approved retention periods per data
  category before the executor is enabled. Record the periods in the
  approval record; do not enable erasure on unapproved periods.
- **Support SLA wording:** first response 4 working hours, safety
  1 hour in hours, dispute ack 1 business day / resolution target
  5 business days — publish only once staffed.
- **Telugu text:** internal review done (1,021 strings); native-speaker
  sign-off is **not** claimed. Owner may approve as-is or route the
  money/consent/safety strings to a native reviewer first.
- **Draft banner removal:** `legalDraft`/`legalDesc` wording ("owner
  self-approval pending") is replaced with the published status only in
  the same change that fills every placeholder and records approval —
  never before.

## Fill procedure (one sitting, ~30 minutes once facts exist)

1. Owner supplies/confirms A1–A8 and B9–B11 facts (privately; only the
   final published values enter the repo — no PAN/Aadhaar/bank details).
2. Owner decides C12–C17 and D items.
3. Replace every bracketed token in `locales.ts` EN **and** TE strings;
   verify zero `[` placeholders remain in legal keys
   (`grep -n "legal" src/features/fixhub24/locales.ts` + search for `[`).
4. Update the draft banner to published wording with version + date.
5. Run typecheck/lint/tests; check all five routes desktop + mobile,
   EN + TE.
6. Complete the approval record below and commit it with the change.

## Approval record template (copy, fill, commit with the publication change)

```text
FixHub24 legal pack — owner self-approval record
Version: [e.g. 1.0]
Effective date: [DD Month YYYY]
Policies approved: Terms / Privacy / Cancellation / Refund / Merchant terms (EN + TE)
Operator: [proprietor legal name], trading as [trade name or "—"]
GSTIN position at approval: [GSTIN / Not GST-registered (CA-confirmed)]
Support email & hours: [email] · [hours]
Grievance officer: [name] · [email]
Retention periods approved: [per-category periods or "executor stays OFF"]
Native Telugu review: [done by ___ on ___ / not done — owner accepts]
Licensed counsel review: not done — owner self-approval only, no counsel claim
Approved by (owner signature): ______________________
Date of approval: [DD Month YYYY]
```

## Checklist

- [ ] A1–A8 facts supplied by owner (no invented values)
- [ ] B9 GSTIN position CA-confirmed; B10/B11 date + version set
- [ ] C12–C17 decisions recorded
- [ ] D retention/SLA/Telugu/banner items confirmed
- [ ] All placeholders replaced EN + TE; zero brackets remain
- [ ] Five routes checked desktop + mobile, EN + TE
- [ ] Approval record completed, signed, committed
- [ ] Registration/sign-in enabled only after the above

Until every box is checked: drafts stay labelled proprietor drafts,
registration stays closed, and launch stays NO-GO on this gate.
