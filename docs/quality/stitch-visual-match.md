# Stitch visual match

Source: Stitch project 6484715619877983390 (68 screens, 214 routes),
route map held outside the repo; reference screenshots committed in `e2e/stitch-reference/`. Tokens extracted from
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

Measured 2026-12-23, re-verified 2026-12-24 (24/24 within budget, no skips) (production build, English, cookie banner seeded,
mock-API sample data for workspace routes, fixed clock). 24 cases:
every single-screen Stitch design that maps to one route, desktop
1280 / mobile 390. The other 44 of 68 Stitch entries are multi-panel
boards (cover, design system, components, grouped flows, states) or
board-rendered dashboards; a board cannot be pixel-diffed against one
route, so those routes are guarded by the own-baseline visual specs
(40 screens x desktop/mobile/tablet 834) and the 214-route responsive
sweep, not by a Stitch diff claim.

| Route | Diff vs Stitch | Budget |
| --- | ---: | ---: |
| Home desktop `/` | 48.86% | 54% |
| Home mobile `/` | 64.48% | 68% |
| Services `/services` | 36.35% | 43% |
| Category `/services/plumbing` | 54.58% | 61% |
| Service detail `/services/ac/home-service` | 51.53% | 58% |
| Search `/search` | 39.25% | 46% |
| Search mobile `/customer/services` | 51.69% | 59% |
| How it works `/how-it-works` | 33.12% | 40% |
| Sign-in desktop `/sign-in` | 40.98% | 48% |
| Sign-in mobile `/sign-in` | 35.78% | 43% |
| Register mobile `/register` | 36.47% | 43% |
| Provider onboarding `/merchant/onboarding` | 31.76% | 39% |
| Booking `/customer/book/new` | 13.87% | 21% |
| Booking mobile `/customer/book/new` | 20.35% | 28% |
| Booking schedule `/customer/book/schedule` | 12.09% | 20% |
| Booking address `/app/book/address` | 8.24% | 16% |
| Booking review `/customer/book/review` | 13.11% | 21% |
| My bookings `/customer/bookings` | 19.20% | 27% |
| Booking detail `/customer/bookings/:id` | 21.01% | 29% |
| Profile `/customer/profile` | 9.56% | 18% |
| Provider profile `/app/provider/:id` | 30.92% | 38% |
| Admin dashboard `/admin/dashboard` | 30.01% | 38% |
| Technician mobile `/technician` | 49.45% | 57% |
| Tracking mobile `/app/track/:id` | 34.84% | 42% |

The diff is not near zero and is not claimed as pixel identity:
honest pre-launch copy, real photography, the launch strip and the
full public navigation legitimately differ from the boards' dummy
content. The guard exists to catch layout/token drift; budgets
tighten as each route converges, and a budget is never raised
without a screenshot review. Header composition (search + Tanuku + EN/TE + My Bookings + Book a
Service), hero (eyebrow, title, search with location segment, quick
chips, mobile photo-first with badge and Book Now) and category photo
cards now match the Stitch home board on every route using the shared
shell. Remaining diff is dominated by the honest pre-launch strip and
real photography versus the boards' dummy imagery. Category/service detail now follows the Stitch board composition
(photo card with badge/title caption, booking summary panel with
selected service, cash-on-completion and Tanuku rows; no invented
price or verified claim). Remaining convergence, in diff order:
home mobile, category/service photography and copy, search mobile,
technician mobile. Tablet (834) has no single-screen Stitch
reference except a board-rendered dashboard, so tablet is guarded by
own baselines only.
