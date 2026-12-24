# SEO and Search Console launch pack

Status: prepared, not submitted. FixHub24 is pre-launch; no ranking,
indexing or traffic claim is made.

## Already in the app

- English-first bilingual titles/descriptions (og:locale en_IN, alternate te_IN), Open Graph and Twitter cards
  kept in sync from one `meta()` source (`src/features/fixhub24/context.tsx`).
- Structured data (`src/features/fixhub24/seo.ts`): `Organization` and
  `LocalBusiness` on every page, `Service` + `BreadcrumbList` on service
  and Tanuku service pages. Honest pre-launch: no invented address, phone,
  ratings, reviews, prices or opening hours; offers are `PreOrder` with
  cash on completion.
- Service + area landing pages: `/services/<category>` and
  `/locations/tanuku/<category>` for the four launch categories only
  (electrician, plumbing, AC service, appliances).
- `public/sitemap.xml` lists public routes only; `public/robots.txt`
  blocks admin/merchant/customer/app/demo/auth/search/API paths.
- Canonical, `og:url` and absolute schema URLs are canonical-ready: they
  switch on when `VITE_FIXHUB24_SITE_URL` is set to the approved
  production domain at build time. No domain is guessed before approval.

## At domain launch (owner-gated)

1. Buy/approve the production domain and deploy from `main`.
2. Set `VITE_FIXHUB24_SITE_URL=https://<approved-domain>` for the build.
3. Rewrite `public/sitemap.xml` `<loc>` values and the `Sitemap:` line in
   `public/robots.txt` to absolute URLs on that domain.
4. Verify the domain in Google Search Console (DNS TXT), submit the
   sitemap, and request indexing for `/`, `/services`,
   `/locations/tanuku` and the four Tanuku service pages.
5. Add real business details to structured data only when they exist:
   address, phone/WhatsApp number, opening hours, and merchant pricing.
   Ratings schema only from real completed-booking reviews.
6. Create/claim the Google Business Profile for Tanuku once the entity,
   address and support number are real and approved.

## Guardrails

- Never publish a WhatsApp number, price, rating or review that is not real.
- WhatsApp updates are described as consent-based and approval-gated until
  WhatsApp Business is active.
- Keep private/auth/demo routes `noindex` and out of the sitemap.

## Decisions to record at domain launch

- Canonical host: apex or `www` (pick one, 301 the other); trailing
  slash policy follows the app router, no duplicate variants indexed.
- Redirect the GitHub Pages preview to the production domain once live;
  do not keep two indexable copies.
- Also verify in Bing Webmaster Tools and submit the same sitemap.
- Validate with Rich Results Test + PageSpeed (mobile) on `/`,
  `/services`, `/locations/tanuku` and one Tanuku service page before
  requesting indexing; record results in the launch log.
- Weekly after launch (Muse): Search Console queries/coverage review,
  fix indexing errors, no ranking guarantees to anyone.

## Google Business Profile — preparation (no listing yet)

- Type: service-area business (marketplace, no walk-in premises);
  address hidden, service area Tanuku + ~8 km only when coverage is
  real. Never invent an address to pass verification.
- Primary category and services list (4 launch trades), EN + TE
  description draft, logo/cover from approved brand assets, real
  photos only after real work with consent.
- Hours: publish only hours actually staffed. Phone: only the real
  approved support/WhatsApp Business number.
- Q&A seed from real FAQs (quote approval, cash on completion,
  service area); review requests only after completed bookings,
  never incentivised or fake.
- Before creating: duplicate-listing check, name/address/phone
  consistency with the website and legal entity.
