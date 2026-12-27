# Screen-reader pass — Orca attempt, 2026-12-25

## Honest scope: PARTIAL, not a pass

A real screen reader was run locally: Orca 46.1 (AT-SPI2 2.52.0,
speech-dispatcher/espeak-ng) under Xvfb + openbox, against the
production build served on 127.0.0.1:5173, in headed Chromium
(`--force-renderer-accessibility`) and headed Firefox.

What Orca actually announced (speech-output log):

- "Screen reader on."
- "Google Chrome for Testing frame." / "Local service experts in
  Tanuku | FixHub24 — Nightly frame." (Firefox)

The AT-SPI tree exposed the web document with the correct title, and
real X11 Tab keypresses moved DOM focus in the expected order on `/`
(Skip to content → FixHub24 → Home → Services → How It Works → For
Partners → Support → తెలుగు → English → Sign in → Search services …)
and `/sign-in` (… → Email address input → Send sign-in code → Terms →
Privacy information …).

What did **not** happen in that first attempt: Orca's locus of focus
stayed in the browser chrome (address bar) under Xvfb/openbox, so
per-element page announcements were not captured.

## Second attempt, same day: full page announcements captured

Re-running with the page body clicked into focus and real X11 keys
(xdotool Down / H / Tab) in headed Firefox, Orca 46.1 read the pages
in browse mode. 631 speech-output lines were captured across `/`,
`/services` and `/sign-in`, including:

- "Finished loading Local service experts in Tanuku · తణుకులో
  స్థానిక సేవా నిపుణులు | FixHub24." / "Page has 11 landmarks, 22
  headings, 3 visited links, 27 unvisited links."
- Skip link first, banner, "English toggle button pressed",
  "తెలుగు toggle button not pressed", named links, heading levels,
  list item counts, image alt text, footer navigation landmarks.
- `/services`: "Page has 12 landmarks, 6 headings …", breadcrumb
  list, service links with descriptions.
- `/sign-in`: "Page has 10 landmarks, 5 headings, 1 form …",
  "Sign in to FixHub24 heading level 1", email field announced with
  its label, "Send sign-in code push button", Terms/Privacy links.
  Observation: Firefox/Orca also announces "invalid entry" for the
  empty required email field before interaction (native `:invalid`
  state; the form is `noValidate` and the app validates itself).
  Recorded, not hidden; `required` semantics kept.

Honest limits of this session: announcements come from Orca's
speech-output debug log — the speech-dispatcher espeak-ng module was
missing in the successful run, and with it installed Orca hung after
the Firefox frame under Xvfb, so synthesized audio was **not**
listened to and Telugu voice pronunciation is unverified. Only
three public routes were read with Orca; authenticated/booking
flows were not. NVDA, TalkBack and VoiceOver were not run. This is
real-Orca evidence, not a complete screen-reader pass: A11Y-01 stays
PARTIAL, internal stays 99/100, launch stays NO-GO.

## Virtual screen reader walk + defect fixed

Guidepup Virtual Screen Reader 0.33.0 (a simulator, explicitly not a
substitute for a real screen reader) walked the full accessibility
tree in Chromium: `/` 212 phrases, `/services` 149, `/sign-in` 100,
`/help` 113, `/search` 149, Telugu home 81 — zero empty or generic
("link"/"button" alone) announcements, zero unnamed controls.

It found one defect: the hero heading announced joined words
("Trusted HomeServices in Tanuku", joined Telugu equivalent)
because the `<br />` carried no word separation. Fixed with explicit
spaces in `src/features/fixhub24/home.tsx`; re-walk announces
"Trusted Home Services in Tanuku" and the separated Telugu heading.
Regression test added to `e2e/accessibility-screen-reader.spec.ts`
(14 passed, desktop Chromium). Note: Chromium's CDP AX tree still
reports "inTanuku" while Playwright's accessible-name computation
and the virtual reader report the separated name — recorded as a
browser AX quirk, not claimed fixed.

## Verification in this batch

- Production + fixture builds: pass.
- `accessibility-screen-reader` + `preview-smoke`, desktop + mobile
  Chromium: 66 passed. Screen-reader spec alone after the fix:
  14 passed.
- Axe + semantics + keyboard + mock-API journeys + browser
  validation, desktop Chromium: 152 passed, 10 project-gated skips.
- Typecheck: clean.
- CI at develop head `93c52c2`: CI, CodeQL and GitHub Pages preview
  all success (an earlier CI run at the same head failed
  docs-validation, and a later main run failed the Playwright step —
  flakiness recorded, not hidden). Preview
  https://varunjakkampudi-tech.github.io/FixHub24/ returns 200.
  The heading fix above is local at time of writing and still needs
  push + exact-head CI + preview re-verification.

## Related fixes in the same batch

- OTP sign-in hydration race: controls now stay disabled until React
  hydration, so an early fill/Enter/click cannot native-submit and
  lose the email/code. Mock-API sign-in journeys wait for that ready
  signal; 10/10 repeat runs passed locally with no retries.
- Playwright CI: `failOnFlakyTests` on, retries reduced to 1
  (diagnostic trace/screenshot only) — a flaky pass now fails CI.
- Real-backend auth journey added to the real-PostgreSQL integration
  suite (code → wrong code rejected → verify → session cookie →
  `/auth/me` → replay rejected); verified locally against a real
  PostgreSQL 16 instance, 4/4 integration tests passed. It runs in
  CI's `integration-postgres` job.
