# FixHub24 — Resend email activation pack (D-07)

Prepared 2026-12-18. Launch item D-07 in the
[launch readiness pack](../launch-readiness-pack.md); domain decision in
the [decision delegation record](../governance/decision-delegation-2026-12-18.md)
(D-02: `fixhub24.in` recommended, purchase is a spend blocker, availability
not claimed); status in the
[production checklist](../PRODUCTION_CHECKLIST.md) (CHN-01, SEC-02).
Email sign-in codes are on the launch critical path: auth is email-code
based, so D-07 cannot be waived without changing the auth design.
WhatsApp is phase 2 under the D-08 launch waiver.

> **Secrets rule.** This pack names environment keys only. API keys,
> sign-in codes and provider credentials go only into the host
> environment / provider dashboard — never into this public repository,
> chat, or documents.

## What the codebase actually sends today (verified by grep)

Exactly **one** live email template exists, in
[`api/email.ts`](../../api/email.ts):

| Item              | Current implementation                                                                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Trigger           | `POST /api/v1/auth/code` — customer/merchant/technician/support/admin email sign-in                                                                                                                                |
| Transport         | `POST https://api.resend.com/emails` (base URL overridable, see env keys)                                                                                                                                          |
| From              | `RESEND_FROM_EMAIL` value, format `Name <address@domain>` enforced in code                                                                                                                                         |
| Subject           | `Your FixHub24 sign-in code`                                                                                                                                                                                       |
| Body              | Plain text only: code, 10-minute expiry, ignore-if-not-requested line. No HTML part, no reply-to, no attachments                                                                                                   |
| Tag               | `purpose: sign-in`                                                                                                                                                                                                 |
| Failure behaviour | Non-OK provider response or malformed body → `Email delivery failed`; 8-second timeout; production fails closed on placeholder sender domains, short/placeholder API keys, and non-HTTPS or loopback API base URLs |
| Rate limiting     | Code requests are rate-limited in the auth handlers; a failed send does not create a usable code                                                                                                                   |

Everything else is **not** email today, and this pack does not pretend
otherwise:

- Booking, quote, dispute and support updates are **in-app notifications**
  (`api/notifications.ts`); the notification-preference record has an
  `emailEnabled` flag, but no booking-email dispatcher or templates exist
  in code.
- WhatsApp verification/notifications exist behind explicit enablement
  flags and stay **off** for launch (D-08 waiver).
- Support requests are recorded in-app; support does not send email
  (`api/openapi.ts` states this explicitly).

Future email templates (booking confirmed, quote ready, job completed/
invoice, dispute update, support reply, merchant verification outcome)
are a post-launch product decision. If they are ever built, each needs:
EN+TE copy through native review (D-11), plain-text + HTML parts,
reply-to/support routing, unsubscribe handling for anything
non-transactional, and tests — none of that is claimed here.

## Sender decision (recommendation)

- **Send from a dedicated subdomain: `mail.<domain>`**
  (for example `mail.fixhub24.in` once D-02 purchase completes).
  Rationale: transactional reputation (sign-in codes) is isolated from
  the root domain used for the website and human mailboxes; SPF/DKIM/
  DMARC for sending can be tightened without breaking office email; if
  the subdomain's reputation is ever damaged, the root domain survives.
- **From address:** `FixHub24 <noreply@mail.<domain>>`. The display name
  matches the product; `noreply@` is honest because the code sets no
  reply-to and nobody monitors that mailbox. Support contact is published
  separately (in-app support + support email once D-10 staffing names a
  monitored address) — do not point customers at an unmonitored inbox.
- **Human/support mailboxes live on the root domain** (for example
  `support@<domain>`) with the mailbox provider's own SPF/DKIM; they are
  not sent through Resend and must not share the transactional subdomain.
- **One sending subdomain for all environments that send real mail.**
  Staging sends to owner-controlled inboxes only, from the same verified
  subdomain, so staging tests prove the real DNS. Never send staging mail
  to customers/merchants.
- If `fixhub24.in` is unavailable and a fallback domain is bought
  (`fixhub24.com`, then `getfixhub24.in`), substitute it everywhere in
  this pack before creating DNS records; do not verify a domain that
  will not launch.

## DNS record templates (placeholders — copy exact values from Resend)

Create the domain in Resend first (surface-only, below); Resend then
shows the exact DKIM/SPF values for the account's region. The templates
below show the shape and where each record goes. **Values marked
`<from Resend dashboard>` must be copied verbatim — never typed from
memory or from this document.** Replace `<domain>` with the purchased
domain. TTL 3600 (or provider default) unless the DNS host requires
otherwise.

| #   | Host / name                       | Type             | Value template                                                                                             | Purpose                                                                                                                    |
| --- | --------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 1   | `resend._domainkey.mail.<domain>` | TXT              | `<DKIM public key record from Resend dashboard>`                                                           | DKIM signing for `mail.<domain>`; selector is whatever Resend shows — if Resend shows a different host, use theirs exactly |
| 2   | `send.mail.<domain>`              | MX (priority 10) | `feedback-smtp.<region>.amazonses.com` — `<region>` exactly as shown in Resend dashboard                   | Return-path / bounce handling for the sending subdomain                                                                    |
| 3   | `send.mail.<domain>`              | TXT              | `v=spf1 include:amazonses.com ~all` — confirm the include value against the Resend dashboard before saving | SPF authorising the sending service for the return-path subdomain                                                          |
| 4   | `_dmarc.<domain>`                 | TXT              | `v=DMARC1; p=none; rua=mailto:dmarc@<domain>; fo=1`                                                        | DMARC monitoring at the organisational domain; covers subdomains including `mail.<domain>`                                 |

Rules that prevent the usual failures:

- **One SPF record per host.** If a host already has an SPF TXT, merge
  includes into that single record; two SPF records invalidate both.
  Root-domain SPF (for human mailboxes) and `send.mail.<domain>` SPF are
  different hosts and stay separate.
- **DMARC starts at `p=none`** with aggregate reports to a mailbox
  someone actually reads (`dmarc@<domain>` must exist or reports bounce).
  Tighten to `p=quarantine`, then `p=reject`, only after reports show
  legitimate mail (Resend + mailbox provider) passing alignment. Record
  each change date; do not jump straight to `reject` before launch mail
  is proven.
- **Alignment:** with From on `mail.<domain>`, DKIM signing domain and
  SPF return-path under the same organisational domain give DMARC
  alignment in relaxed mode (the default). Do not add `aspf=s`/`adkim=s`
  strict tags unless counsel/provider advise and testing proves it.
- **No CNAME flattening tricks** on `_dmarc` or DKIM hosts; plain TXT/MX
  as tabled. If the DNS host auto-appends the domain to host names, enter
  only the relative part (`resend._domainkey.mail`, `send.mail`,
  `_dmarc`) and verify the resulting fully-qualified name before saving.
- After saving, wait for Resend to show the domain **Verified** (DKIM +
  SPF green) before any live send test. Propagation time is whatever DNS
  takes; a failed check minutes after saving is not proof of error —
  re-check the exact host/value first, then wait.

## Environment keys (names only)

Set in the host environment only (staging and production separately).
Names verified against `api/email.ts`, `api/config.ts` and
`.env.example`:

| Key                   | Required         | Notes                                                                                                                                                                                   |
| --------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RESEND_API_KEY`      | Yes, production  | Real Resend key; code rejects placeholder-length keys in production. Scope the key to sending only if Resend offers that scope                                                          |
| `RESEND_FROM_EMAIL`   | Yes, production  | Exactly `FixHub24 <noreply@mail.<domain>>` format; code rejects placeholder/test domains in production. Must be set together with the API key — one without the other throws at startup |
| `RESEND_API_BASE_URL` | No — leave unset | Defaults to `https://api.resend.com`. Only for approved non-default endpoints; production rejects non-HTTPS/loopback values. Do not set it to "fix" a delivery problem                  |

Rotation: create the new key in Resend, update the host environment,
restart/redeploy, run the live-send test below, then revoke the old key.
Record date + tester only — never the key value.

## Live-send test plan

Preconditions: domain purchased and DNS pointed (D-02/D-09), Resend
domain shows Verified, env keys set on **staging**, staging deployed from
`develop` with the real stack. Tester uses only owner-controlled inboxes.

1. **Happy path:** request a sign-in code for an owner-controlled inbox;
   confirm arrival, sender shows `FixHub24 <noreply@mail.<domain>>`,
   subject and 10-minute-expiry wording match `api/email.ts`, and the
   code signs in successfully.
2. **Authentication headers:** in the received message's authentication
   results, confirm SPF pass, DKIM pass with the sending domain, and
   DMARC pass. Screenshot/export the header summary as CHN-01 evidence
   (no code, no key visible).
3. **Placement:** check inbox vs spam/promotions on at least one Gmail
   and one non-Gmail owner inbox; record placement honestly. A spam
   landing is a finding to fix (DNS alignment, domain warm-up), not to
   hide.
4. **Expiry and misuse:** wait out or simulate expiry and confirm the
   code is rejected; confirm a wrong code is rejected; confirm resend
   issues a fresh code and rate limiting engages after repeated requests
   without sending further mail.
5. **Failure honesty:** with the API key temporarily invalid **on
   staging only**, confirm the user sees a failure (no silent success, no
   demo fallback) and logs contain no code or key. Restore the real key
   and repeat step 1.
6. **Provider record:** confirm the sends appear in Resend's dashboard
   with delivered status and the `purpose: sign-in` tag; note bounce/
   complaint handling and confirm no bounce is generated by the
   `noreply@` sender itself.
7. **Production repeat:** after production env keys are set and
   production is deployed from `main`, repeat steps 1–3 once against an
   owner-controlled inbox before any customer invite. Record date,
   environment, tester and result as SEC-02/CHN-01 evidence.

Rollback if live mail fails at launch: keep sign-in closed rather than
falling back to demo codes; fix DNS/key, re-run this plan, and only then
open invites. Removing `RESEND_API_KEY`/`RESEND_FROM_EMAIL` disables
real sending and production startup will refuse the incomplete config —
that fail-closed behaviour is intentional.

## Surface-only Varun actions (exact)

1. Approve spend and buy the domain (D-02: `fixhub24.in` first choice;
   check availability at purchase — not claimed here), and point DNS to
   the chosen host (D-09).
2. Create/approve the Resend account in the entity's name once D-04
   allows; accept provider terms and any paid-plan spend personally.
3. Add `mail.<domain>` in Resend; create the DNS records above copying
   DKIM/SPF values verbatim from the dashboard; create the `dmarc@`
   mailbox (or alias to a monitored inbox) before publishing DMARC.
4. Set `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in the host environment
   (staging, then production); leave `RESEND_API_BASE_URL` unset.
5. Run/approve the live-send test plan with owner-controlled inboxes and
   record dated results as CHN-01/SEC-02 evidence. No agent can verify a
   domain, accept provider terms, or spend on the account for you.

## Global account decision (2026-12-18 23:07 IST)

One global Resend account under the owner's Gmail serves all projects, including FixHub24. No separate FixHub24 Resend account. Domain not yet purchased — no domain invented, no spend.

Ready-at-domain-purchase plan:
1. Purchase `fixhub24.in` (fallback `fixhub24.com`, then `getfixhub24.in`) after spend ceiling approval.
2. In the global Resend account, add sending domain `mail.<domain>`; copy exact SPF/DKIM/DMARC records Resend generates into DNS (templates in this pack; values come from Resend, never invented).
3. Wait for Resend domain verification (all records green).
4. Create a FixHub24-only API key (sending access, restricted to this domain) via Secure Vault flow; store as `RESEND_API_KEY` in production env only — never commit, never print.
5. Set `RESEND_FROM_EMAIL` to the verified sender (e.g. `no-reply@mail.<domain>` pattern finalised at verification) and enable the sign-in-code template — the one live template at launch.
6. Run the 7-step live-send test in this pack (sign-in code to owner inbox, check SPF/DKIM/DMARC pass, bounce handling, rate limits).
7. Only then enable email OTP in production config; until verification, email features stay off (fail-closed).

Correction: this global Resend account is the personal Gmail account, separate from OraOne/CareerScope logins. Do not overwrite the OraOne saved login; FixHub24 keys/domains live only in the personal-Gmail global account.

## Account map (organised, 2026-12-18 23:18 IST)

- FixHub24 domain: NOT ready/purchased yet. No domain to add in Resend until purchased.
- Hostinger panel (domains): https://hpanel.hostinger.com/domains — sign in with personal Gmail account.
- Hostinger virtual email: https://mail.hostinger.com/mailboxes/INBOX — credentials shared by owner today (Secure Vault), for OraOne/CareerScope mailboxes.
- Resend FixHub24: personal Gmail global account, API key "FixHub24" (Sending access) — value in private secure storage only, never in repo/chat.
- OraOne Resend and CareerScope Resend: separate logins, do not confuse/overwrite.
- Login approvals: owner authorised proceeding without waiting for approval; system approval cards/OTP prompts still surface when forced.
