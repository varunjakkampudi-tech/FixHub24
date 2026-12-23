# Stitch visual match

Source: Stitch project 6484715619877983390 (68 screens, 214 routes),
route map and screenshots held outside the repo. Tokens extracted from
the design-system board and screen HTML: background `#faf9f5`, surface
`#ffffff`, surface-low `#f5f4f0`, charcoal `#1b1e23`, text `#1b1c1a`,
muted `#45474b`, border `#c6c6cb`, orange `#fd5900`, orange-ink
`#a83900`, error `#ba1a1a`; Inter + Noto Sans Telugu; type scale
40/44, 32/36, 24/28, 18/24, 16/24, 14/20, 12/16, 11/14; square
corners, 1px borders, no shadows. Implemented as
`src/styles/stitch.css`, imported last so every route inherits it;
error page, offline page, favicon and manifest synced to the same
tokens. Dummy names, prices, ratings and phone numbers from the
design boards are not shipped.

## Regression guard

`e2e/stitch-visual.spec.ts` screenshots key routes at the Stitch
viewport (1280 desktop / 390 mobile), compares against the reference
PNGs in `e2e/stitch-reference/`, reports the % of pixels differing
by more than 32/255 per channel, attaches actual + reference images,
and fails above the per-route budget. It runs in CI as part of
`npm run test:playwright`; locally: `npm run test:stitch-visual`.

Measured 2026-12-23 (production build, English, cookie banner seeded):

| Route | Diff vs Stitch | Budget |
| --- | ---: | ---: |
| Home desktop `/` | 52.47% | 60% |
| Home mobile `/` | 62.08% | 70% |
| Services `/services` | 40.65% | 49% |
| Sign-in desktop `/sign-in` | 44.20% | 52% |
| Sign-in mobile `/sign-in` | 38.66% | 47% |
| Booking `/customer/book/new` | 22.29% | 30% |

The diff is not near zero and is not claimed as pixel identity:
honest pre-launch copy, real photography, the launch strip and the
full public navigation legitimately differ from the boards' dummy
content. The guard exists to catch layout/token drift; budgets
tighten as each route converges, and a budget is never raised
without a screenshot review. Remaining convergence work: header
composition (Stitch search + location + EN/TE + My Bookings + Book a
Service), hero copy/imagery alignment, category photo cards, and
per-route comparison for the remaining screens.
