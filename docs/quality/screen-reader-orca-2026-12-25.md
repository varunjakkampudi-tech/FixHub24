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

What did **not** happen: Orca's locus of focus stayed in the browser
chrome (address bar) under Xvfb/openbox, so per-element page
announcements were not captured. That is a harness/window-focus
limitation, not evidence about the page — and it is not a screen-
reader pass. A11Y-01 stays PARTIAL; the real-device session
(NVDA/TalkBack/VoiceOver) remains the external gate. No score change
is claimed from this attempt.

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
