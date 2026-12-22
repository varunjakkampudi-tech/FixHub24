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
