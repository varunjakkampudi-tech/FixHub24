# Screen-reader pass — 2026-12-24

## Honest scope

No NVDA, TalkBack or VoiceOver is available on the Linux/CI host, so
this pass does **not** claim a manual session with a real screen
reader. It is a simulated browse-mode pass: each page is walked in
reading order and checked through the lists a screen-reader user
actually navigates by — landmarks, headings (H key), links, and form
controls — using the accessible names that would be announced.

A short real-device session (NVDA + Chrome, TalkBack + Chrome,
VoiceOver + Safari) remains an **external device gate**, in the same
class as native Telugu sign-off: it needs hardware/human access, not
code. It stays on the launch gate list and is not hidden by this pass.

## What was checked

New suite: `e2e/accessibility-screen-reader.spec.ts` (runs in CI on
desktop + mobile Chromium; transcript attached per route).

- 10 public routes (`/`, `/services`, `/sign-in`, `/help`, `/faq`,
  `/contact`, `/pricing`, `/how-it-works`, `/accessibility`,
  `/search`): document title, exactly one `h1` and it is the first
  heading, no heading-level skips, one banner/main/contentinfo
  landmark, no unnamed interactive controls, no generic link text
  ("click here" etc.), no same-name links to different targets, no
  unlabelled fields, no images without `alt`, no Telugu script without
  `lang="te"` inside the English UI (wrong-voice defect), no duplicate
  group names, at least one live region for announcements.
- Telugu home: `lang="te"`, Telugu `h1`, locale buttons expose
  `aria-pressed` true/false correctly.
- Booking (`/customer/book/new`, seeded API): exactly one
  `aria-current="step"`, service radios form one native group named by
  its legend with checked state exposed, no nested `radiogroup`
  repeating the legend, price summary is `aria-live="polite"` +
  `aria-atomic="true"` so it announces whole.
- Sign-in: email field has label + `autocomplete="email"`; validation
  error is a `role="alert"`, sets `aria-invalid`, and is tied to the
  field with `aria-describedby`.

This sits on top of the existing evidence: axe on public +
authenticated routes, keyboard/focus/skip-link/Escape/200%-zoom
(`e2e/accessibility-keyboard.spec.ts`), and document semantics on
public + 41 authenticated routes across desktop/mobile/tablet
(`e2e/accessibility-semantics.spec.ts`).

## Defects found and fixed in this pass

1. Locale switcher group was named `భాష / Language` — a mixed-language
   label read in one voice, and identical in header and footer, so the
   two groups were indistinguishable in a group list. Now named in the
   active UI language with placement (`Language, header` /
   `Language, footer`; Telugu equivalents added).
2. Breadcrumb current page carried `aria-current="page"` on the `li`,
   which several screen readers do not announce. Moved to a `span`
   inside the item.
3. "How it works" steps and trust items were plain `div`s: step numbers
   were announced as bare text and trust items ran together as one
   string. Now an ordered list (number decorative, list position gives
   order) and an unordered list, both with explicit `role="list"` so
   Safari/VoiceOver keeps list semantics under `list-style: none`.
   Booking steps list got the same `role="list"` guard.
4. Booking service radios had a nested `role="radiogroup"` with the
   same name as the fieldset legend, announcing the group twice.
   Removed; native radios + legend already form one named group.
5. Booking price summary live region was not atomic, so updates could
   announce fragments. Added `aria-atomic="true"`.

## Evidence (2026-12-24, local, production + fixture builds)

- `accessibility-screen-reader.spec.ts`: **26 passed** (13 tests ×
  desktop + mobile Chromium).
- `accessibility-keyboard.spec.ts` (desktop): 12 passed, 10 skipped
  (project-gated), 1 failure on first run under load
  (sign-in focus-return) that passed **2/2 on repeat** — recorded as
  flaky, not hidden.
- `accessibility-semantics.spec.ts` public subset (desktop):
  **11 passed**.
- Vitest `public-surfaces` + `locale-parity`: **39 passed**.
- `npm run typecheck`: clean. `npm run lint`: PASS (480 files).
- Full suite / CI exact-head remains the authority after push;
  visual baselines may need regeneration only if list markup changed
  rendering (no visual change intended).

## Status effect

A11Y-01 remains PARTIAL: automated axe, keyboard, semantics
and now browse-mode transcript evidence all pass, with the defects
above fixed. Internal score stays **99/100**; owner cannot test VoiceOver and directed proceeding without it, so no 100 claim. Overall stays
**72/100**, launch **NO-GO**: external gates unchanged (domain,
GST/entity, verified Tanuku merchants/pricing, WhatsApp Business,
Resend domain, legal self-approval, native Telugu sign-off,
real-device screen-reader session, sales hire, pilot, launch GO).

## Additional accessibility-tree pass

Home/services/sign-in/booking: single main/h1, zero unnamed interactive nodes or tab stops (30-38 stops/route), skip link first, live regions present. Axe+keyboard+semantics: 141 passed, 20 gated skips; 2 hydration-race failures passed on rerun. No screen reader available in build environment.
