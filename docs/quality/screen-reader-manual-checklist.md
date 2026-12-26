# Manual screen-reader checklist (A11Y-01 — NOT yet passed)

Status: **PARTIAL / not passed.** Automated axe, semantics, keyboard and
simulated browse-mode checks run in CI, and a real Orca 46.1 session read
three public routes on 2026-12-25 (see
[screen-reader-orca-2026-12-25.md](screen-reader-orca-2026-12-25.md)).
No NVDA, VoiceOver or TalkBack session has been run. A11Y-01 must not be
marked PASS, and internal score must not move to 100, until every row
below is executed on a real device/browser combination and the evidence
(date, tester, OS, browser, screen-reader version, build/commit, result
per row, defects filed) is recorded in this file.

## Required combinations (all three)

| # | Screen reader | Browser / OS | Device |
| --- | --- | --- | --- |
| 1 | NVDA (current stable) | Chrome or Firefox, Windows | Desktop/laptop |
| 2 | VoiceOver | Safari, iOS (current) | iPhone |
| 3 | TalkBack | Chrome, Android (current) | Android phone |

Orca/Firefox on Linux is welcome extra evidence; it does not replace
any row above. Emulators and virtual/simulated readers do not count.

## Flows to complete by ear only (screen curtain / eyes off where safe)

Run each flow in English, then repeat rows 1–4 in Telugu (తెలుగు toggle).

1. Home `/`: page title, skip link, landmarks, heading order, language
   toggle pressed state, service links, footer navigation.
2. Services `/services` and `/services/appliances`: list announcement,
   category names/descriptions, breadcrumb.
3. Tanuku service page `/locations/tanuku/appliances`.
4. Sign-in `/sign-in`: email label, send-code button, error announcement
   for an invalid email and for a wrong code, code field label, success
   announcement. (Note the known Firefox/Orca "invalid entry" observation
   on the empty required email field — confirm NVDA/VoiceOver behaviour.)
5. Customer booking: start a booking, choose service/date/time, address
   fields and validation errors, quote approval, cash-on-completion
   wording, confirmation reference read back correctly.
6. Customer bookings list + booking detail: status announcements, cancel
   and dispute dialogs (focus moves in, Escape closes, focus returns).
7. Merchant workspace: offers list, accept/reject, quote form errors.
8. Technician workspace: assigned job, status updates.
9. Admin workspace: dashboard headings/tables (row/column headers),
   verification queue actions.
10. Help/FAQ accordion, pricing, legal pages: heading navigation only.
11. Keyboard-only (desktop): full Tab order on home, sign-in and booking;
    visible focus at all times; no keyboard trap in dialogs/menus;
    200% zoom reflow without horizontal scrolling or clipped controls.
12. Telugu pronunciation spot-check with a Telugu voice: home heading,
    sign-in labels, booking confirmation — words separated, no joined
    words, numbers/prices read sensibly.

## Pass criteria per row

- Every interactive element announces a meaningful name, role and state
  (pressed/expanded/selected/current where applicable).
- No unnamed, generic ("link"/"button" alone) or duplicated announcements.
- Form errors are announced and associated with their field; focus lands
  on the first error or an error summary.
- Dialogs trap focus, announce their title, close with Escape and return
  focus to the opener.
- Live regions announce booking/status changes without stealing focus.
- The flow can be completed end-to-end without sighted help.

## Evidence log

| Date | Tester | Combination | Build/commit | Rows passed | Defects | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-25 | Muse (automated session) | Orca 46.1 + Firefox, Linux/Xvfb | develop `fbad6c0` | Public `/`, `/services`, `/sign-in` browse-mode only; audio not listened to | Hero heading joined words — fixed + regression test | PARTIAL — does not satisfy rows 1–3 above |
