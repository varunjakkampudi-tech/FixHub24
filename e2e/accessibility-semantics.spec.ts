import { test, expect, type Page } from "@playwright/test";

// Automated document-semantics evidence for key public routes and for
// authenticated customer, merchant, technician and admin routes: heading
// order across the whole document (header/main/footer, not main alone —
// a footer heading skip previously passed), landmarks, current-page
// marking, document language, duplicate ids, positive tabindex values,
// tabbable elements hidden from assistive technology, new-tab link
// warnings, decorative SVGs hidden from assistive technology, wrong or
// competing aria-current="page" links (a section root claiming every
// subpage), unnamed complementary landmarks, duplicate breadcrumb
// landmarks, indistinguishable repeated action buttons on seeded lists,
// and duplicate search-input names. This complements the axe checks in
// e2e/accessibility.spec.ts and the keyboard/zoom checks in
// e2e/accessibility-keyboard.spec.ts. It is NOT a manual screen-reader
// pass; that stays tracked separately and is not claimed here.

const routes = [
  "/",
  "/services",
  "/sign-in",
  "/help",
  "/faq",
  "/contact",
  "/pricing",
  "/how-it-works",
  "/accessibility",
  "/search",
];

async function seed(page: Page, locale = "en-IN") {
  await page.addInitScript((value) => {
    window.localStorage.setItem("fixhub24-locale", value);
    window.localStorage.setItem(
      "fixhub24-cookie-consent-v1",
      JSON.stringify({ essential: true, analytics: false, savedAt: "2026-12-17T00:00:00.000Z" }),
    );
  }, locale);
}

async function gotoReady(page: Page, route: string) {
  await page.goto(route);
  await page.waitForLoadState("domcontentloaded");
  await expect(page.locator("main")).toHaveCount(1, { timeout: 15000 });
  await page.locator("main h1").first().waitFor({ state: "visible", timeout: 15000 });
}

type Semantics = {
  lang: string;
  mainCount: number;
  visibleH1Count: number;
  headingLevels: number[];
  navNames: string[];
  duplicateIds: string[];
  positiveTabindex: string[];
  tabbableInAriaHidden: string[];
  newTabLinksWithoutWarning: string[];
  exposedDecorativeSvgs: string[];
  currentPageHrefs: string[];
  unnamedComplementary: number;
  duplicateButtonNames: string[];
  searchInputNames: string[];
};

async function collectSemantics(page: Page): Promise<Semantics> {
  return page.evaluate(() => {
    const isVisible = (el: Element) => {
      const style = window.getComputedStyle(el);
      return (
        style.display !== "none" && style.visibility !== "hidden" && el.getClientRects().length > 0
      );
    };
    const describe = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}`;
    const mains = new Set(document.querySelectorAll('main, [role="main"]'));
    // Whole document, in DOM order: a heading skip in the header or
    // footer is the same screen-reader defect as one inside main.
    const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter(isVisible);
    const navs = [...new Set(document.querySelectorAll('nav, [role="navigation"]'))].filter(
      isVisible,
    );
    const navNames = navs.map((nav) => {
      const labelledBy = nav.getAttribute("aria-labelledby");
      const fromRefs = labelledBy
        ? labelledBy
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
            .filter(Boolean)
            .join(" ")
        : "";
      return (nav.getAttribute("aria-label")?.trim() || fromRefs).trim();
    });
    const idCounts = new Map<string, number>();
    for (const el of document.querySelectorAll("[id]")) {
      if (el.id) idCounts.set(el.id, (idCounts.get(el.id) ?? 0) + 1);
    }
    const duplicateIds = [...idCounts.entries()]
      .filter(([, count]) => count > 1)
      .map(([id, count]) => `${id} x${count}`);
    const positiveTabindex = [...document.querySelectorAll("[tabindex]")]
      .filter((el) => Number(el.getAttribute("tabindex")) > 0)
      .map((el) => `${describe(el)}[tabindex="${el.getAttribute("tabindex")}"]`);
    const tabbableSelector =
      'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';
    const tabbableInAriaHidden = [...document.querySelectorAll(tabbableSelector)]
      .filter((el) => {
        if (!isVisible(el)) return false;
        if ((el as HTMLButtonElement).disabled) return false;
        const tabindex = el.getAttribute("tabindex");
        if (tabindex !== null && Number(tabindex) < 0) return false;
        if (el instanceof HTMLInputElement && el.type === "hidden") return false;
        return el.closest('[aria-hidden="true"]') !== null;
      })
      .map(describe);
    const newTabLinksWithoutWarning = [...document.querySelectorAll('a[target="_blank"]')]
      .filter(isVisible)
      .filter((link) => {
        const describedBy = link.getAttribute("aria-describedby");
        const describedText = describedBy
          ? describedBy
              .split(/\s+/)
              .map((id) => document.getElementById(id)?.textContent ?? "")
              .join(" ")
          : "";
        const name = `${link.getAttribute("aria-label") ?? ""} ${link.textContent ?? ""} ${describedText}`;
        return !/new tab|కొత్త ట్యాబ్/.test(name);
      })
      .map((link) => (link.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 60));
    const exposedDecorativeSvgs = [...document.querySelectorAll("svg")]
      .filter(isVisible)
      .filter((svg) => {
        if (svg.closest('[aria-hidden="true"]')) return false;
        if (svg.getAttribute("aria-hidden") === "true") return false;
        // A labelled graphic is legitimate: role=img with a name, or a
        // <title> child naming it.
        const labelled =
          (svg.getAttribute("aria-label")?.trim() ?? "") !== "" ||
          svg.querySelector("title") !== null;
        return !labelled;
      })
      .map((svg) => svg.getAttribute("class") ?? "svg");
    const currentPageHrefs = [
      ...new Set(
        [...document.querySelectorAll('a[aria-current="page"]')]
          .filter(isVisible)
          .map((a) => new URL((a as HTMLAnchorElement).href).pathname),
      ),
    ];
    const unnamedComplementary = [
      ...new Set(document.querySelectorAll('aside, [role="complementary"]')),
    ]
      .filter(isVisible)
      .filter(
        (el) =>
          !(el.getAttribute("aria-label")?.trim() || el.getAttribute("aria-labelledby")?.trim()),
      ).length;
    const buttonNames = [...document.querySelectorAll("button")]
      .filter(isVisible)
      .map((b) =>
        (b.getAttribute("aria-label")?.trim() || (b.textContent ?? "").trim().replace(/\s+/g, " ")).trim(),
      )
      .filter(Boolean);
    // Header + footer locale toggles intentionally share a name and action.
    const duplicateButtonNames = [...new Set(buttonNames)].filter(
      (name) =>
        name !== "English" &&
        name !== "తెలుగు" &&
        buttonNames.filter((n) => n === name).length > 1,
    );
    const searchInputNames = [...document.querySelectorAll('input[type="search"]')]
      .filter(isVisible)
      .map((i) => i.getAttribute("aria-label")?.trim() ?? "");
    return {
      lang: document.documentElement.lang,
      mainCount: mains.size,
      visibleH1Count: headings.filter((h) => h.tagName === "H1").length,
      headingLevels: headings.map((h) => Number(h.tagName.slice(1))),
      navNames,
      duplicateIds,
      positiveTabindex,
      tabbableInAriaHidden,
      newTabLinksWithoutWarning,
      exposedDecorativeSvgs,
      currentPageHrefs,
      unnamedComplementary,
      duplicateButtonNames,
      searchInputNames,
    };
  });
}

async function expectSemantics(page: Page, route: string, options: { ariaCurrent?: boolean } = {}) {
  // Hydration applies the seeded en-IN locale over the English-default SSR
  // paint; wait for that settle (lang + visible h1) before collecting,
  // otherwise a slow machine collects the transient SSR state.
  await page.waitForFunction(
    () =>
      /^en/i.test(document.documentElement.lang) &&
      [...document.querySelectorAll("main h1")].some(
        (h) => h.getClientRects().length > 0 && getComputedStyle(h).visibility !== "hidden",
      ),
    undefined,
    { timeout: 15000 },
  );
  const semantics = await collectSemantics(page);

  expect(semantics.lang, `${route}: document lang`).toMatch(/^en/i);
  expect(semantics.mainCount, `${route}: exactly one main landmark`).toBe(1);
  expect(semantics.visibleH1Count, `${route}: exactly one visible h1 in the document`).toBe(1);
  expect(semantics.headingLevels[0], `${route}: first heading in the document is the h1`).toBe(1);
  for (let i = 1; i < semantics.headingLevels.length; i += 1) {
    const previous = semantics.headingLevels[i - 1];
    const current = semantics.headingLevels[i];
    expect(
      current - previous,
      `${route}: heading level jumps h${previous} -> h${current} at position ${i} ` +
        `in [${semantics.headingLevels.join(", ")}]`,
    ).toBeLessThanOrEqual(1);
  }
  // Every navigation landmark is named, even a lone one: an unnamed nav
  // is announced as bare "navigation" with no purpose.
  expect(
    semantics.navNames.filter((name) => name.length === 0),
    `${route}: every navigation landmark needs an accessible name ` +
      `(found ${JSON.stringify(semantics.navNames)})`,
  ).toEqual([]);
  expect(
    semantics.navNames.filter((name, i) => semantics.navNames.indexOf(name) !== i),
    `${route}: navigation landmark names must be unique (found ${JSON.stringify(semantics.navNames)})`,
  ).toEqual([]);
  expect(semantics.duplicateIds, `${route}: duplicate id attributes`).toEqual([]);
  expect(semantics.positiveTabindex, `${route}: tabindex greater than 0`).toEqual([]);
  expect(
    semantics.tabbableInAriaHidden,
    `${route}: tabbable elements inside aria-hidden subtrees`,
  ).toEqual([]);
  expect(
    semantics.newTabLinksWithoutWarning,
    `${route}: target="_blank" links must warn in their accessible name/description`,
  ).toEqual([]);
  expect(
    semantics.exposedDecorativeSvgs,
    `${route}: decorative SVGs must be aria-hidden (or labelled graphics)`,
  ).toEqual([]);
  // No two current-page links may compete: a section root (/merchant)
  // marked current alongside its subpage (/merchant/requests) announces
  // two different "current pages" to a screen reader.
  for (const href of semantics.currentPageHrefs) {
    for (const other of semantics.currentPageHrefs) {
      if (href !== other) {
        expect(
          other.startsWith(`${href}/`),
          `${route}: aria-current="page" on both ${href} and ${other}`,
        ).toBe(false);
      }
    }
  }
  expect(
    semantics.navNames.filter((name) => name.startsWith("Breadcrumb")).length,
    `${route}: at most one breadcrumb landmark (found ${JSON.stringify(semantics.navNames)})`,
  ).toBeLessThanOrEqual(1);
  expect(
    semantics.unnamedComplementary,
    `${route}: complementary landmarks must be named`,
  ).toBe(0);
  expect(
    semantics.duplicateButtonNames,
    `${route}: repeated action buttons must carry distinguishing names`,
  ).toEqual([]);
  expect(
    semantics.searchInputNames.filter(
      (name, i) => !name || semantics.searchInputNames.indexOf(name) !== i,
    ),
    `${route}: search inputs need unique accessible names ` +
      `(found ${JSON.stringify(semantics.searchInputNames)})`,
  ).toEqual([]);
  if (options.ariaCurrent) {
    await expect(
      page.locator('[aria-current="page"]:visible').first(),
      `${route}: at least one visible element carries aria-current="page"`,
    ).toBeVisible();
  }
}

for (const route of routes) {
  test(`semantics: heading order, landmarks and ids on ${route}`, async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name === "demo-fixture",
      "Production build only; the fixture build is covered separately.",
    );
    await seed(page);
    await gotoReady(page, route);
    await expectSemantics(page, route);
  });
}

for (const route of ["/services", "/help"]) {
  test(`semantics: current page is marked on ${route}`, async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name === "demo-fixture",
      "Production build only; the fixture build is covered separately.",
    );
    await seed(page);
    await gotoReady(page, route);
    await expectSemantics(page, route, { ariaCurrent: true });
  });
}

test("semantics: Telugu locale sets document language on /", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name === "demo-fixture",
    "Production build only; the fixture build is covered separately.",
  );
  await seed(page, "te-IN");
  await gotoReady(page, "/");
  const lang = await page.evaluate(() => document.documentElement.lang);
  expect(lang, "document lang for the te-IN locale").toMatch(/^te/i);
  await expect(page.locator("main h1").first()).toBeVisible();
});

/**
 * Authenticated routes, same seeded-API approach as the authenticated axe
 * checks in e2e/accessibility.spec.ts and the role screens in the visual
 * specs: the real production UI in a real browser, every /api/v1/**
 * response seeded via page.route (fail-closed: an unseeded call is
 * recorded and fails the test, so the semantics checks never silently run
 * on an error or empty shell instead of the populated authenticated
 * surface). This proves the rendered UI only, not the real API, database
 * or session. The route list mirrors the authenticated axe list so both
 * suites cover the same customer, merchant, technician and admin screens;
 * ariaCurrent is asserted only where the route is a navigation destination
 * (or a detail route beneath one).
 */
const SERVICE_ID = "11111111-1111-4111-8111-111111111111";
const ADDRESS_ID = "22222222-2222-4222-8222-222222222222";
const BOOKING_ID = "33333333-3333-4333-8333-333333333333";
const pagination = { limit: 20, offset: 0, total: 2 };
const service = {
  id: SERVICE_ID,
  service_id: SERVICE_ID,
  name: "Electrician visit",
  category: "electrician",
  description: "Wiring and fault repair",
  visit_price_paise: 40000,
  labor_estimate_paise: 45000,
  parts_estimate_paise: null,
  active: true,
};
const address = {
  id: ADDRESS_ID,
  label: "Home",
  address: "12 Preview Street",
  locality: "Tanuku",
  latitude: 16.75,
  longitude: 81.68,
};
const address2 = { ...address, id: "22222222-2222-4222-8222-222222222223", label: "Office" };
const booking = {
  id: BOOKING_ID,
  booking_id: BOOKING_ID,
  offer_id: "44444444-4444-4444-8444-444444444444",
  status: "accepted",
  scheduled_at: "2026-12-20T10:00:00.000Z",
  created_at: "2026-12-17T10:00:00.000Z",
  expires_at: null,
  visit_price_paise: 40000,
  labor_estimate_paise: 45000,
  parts_estimate_paise: null,
  visit_estimate_paise: 40000,
  currency: "INR",
  payment_method: "cash_on_completion",
  service_name: "Electrician visit",
  category: "electrician",
  address_label: "Home",
  address_text: "12 Preview Street",
  locality: "Tanuku",
  latitude: 16.75,
  longitude: 81.68,
  business_name: "Preview Electricals",
  customer_quote_accepted: true,
};
const booking2 = {
  ...booking,
  id: "33333333-3333-4333-8333-333333333334",
  booking_id: "33333333-3333-4333-8333-333333333334",
  offer_id: "44444444-4444-4444-8444-444444444445",
  service_name: "Plumber visit",
  category: "plumbing",
  business_name: "Preview Plumbing",
};
const dispute = {
  id: "77777777-7777-4777-8777-777777777777",
  booking_id: BOOKING_ID,
  category: "service_quality",
  description: "Preview dispute description for accessibility checks.",
  status: "open",
  created_at: "2026-12-17T10:00:00.000Z",
};
const ticket = {
  id: "88888888-8888-4888-8888-888888888888",
  booking_id: null,
  subject: "Preview support subject",
  description: "Preview support description.",
  status: "open",
  response_text: null,
  version: 1,
  created_at: "2026-12-17T10:00:00.000Z",
};

function seedFor(path: string, role: string): unknown {
  if (path === "/api/v1/auth/me") return { authenticated: true, roles: [role] };
  if (path === "/api/v1/services") return { items: [service], pagination };
  if (path === "/api/v1/customer/addresses") return { items: [address, address2], pagination };
  if (path === "/api/v1/customer/pricing-preview")
    return {
      available: true,
      currency: "INR",
      paymentMethod: "cash_on_completion",
      minTotalPaise: 85000,
      maxTotalPaise: 85000,
      partsIncluded: false,
    };
  if (path === "/api/v1/customer/bookings") return { items: [booking, booking2], pagination };
  if (path === `/api/v1/customer/bookings/${BOOKING_ID}`) return { booking };
  if (path === "/api/v1/profile")
    return {
      profile: {
        displayName: "Preview Customer",
        email: "customer@example.test",
        phone: "+919999999999",
        locale: "en-IN",
      },
    };
  if (path === "/api/v1/notifications")
    return {
      items: [
        {
          id: "99999999-9999-4999-8999-999999999999",
          title: "Booking update",
          body: "Your preview booking was accepted.",
          read: false,
          created_at: "2026-12-17T10:00:00.000Z",
        },
        {
          id: "99999999-9999-4999-8999-999999999998",
          title: "Quote ready",
          body: "Your preview quote is ready.",
          read: false,
          created_at: "2026-12-17T10:00:00.000Z",
        },
      ],
      unreadCount: 2,
      pagination,
    };
  if (path === "/api/v1/notification-preferences")
    return { preferences: { emailEnabled: true, whatsappEnabled: false } };
  if (path === "/api/v1/account/whatsapp") return { contact: null };
  if (
    path === "/api/v1/customer/disputes" ||
    path === "/api/v1/merchant/disputes" ||
    path === "/api/v1/admin/disputes"
  )
    return { items: [dispute], pagination };
  if (path === "/api/v1/merchant/offers" || path === "/api/v1/merchant/jobs")
    return { items: [booking, booking2], pagination };
  if (path === "/api/v1/technician/jobs") return { items: [booking, booking2], pagination };
  if (path === "/api/v1/merchant/profile")
    return {
      profile: {
        business_name: "Preview Electricals",
        public_phone: "+919999999999",
        service_radius_km: 5,
        latitude: 16.75,
        longitude: 81.68,
        verification_status: "verified",
        accepting_jobs: true,
      },
      services: [service],
    };
  if (path === "/api/v1/merchant/services") return { items: [service], pagination };
  if (path === "/api/v1/merchant/technicians")
    return {
      items: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          display_name: "Preview Technician",
          phone: "+919999999998",
          email: "technician@example.test",
          status: "active",
        },
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab",
          display_name: "Second Technician",
          phone: "+919999999997",
          email: "technician2@example.test",
          status: "active",
        },
      ],
      pagination,
    };
  if (path === "/api/v1/merchant/analytics")
    return { analytics: { totalJobs: 3, completedJobs: 2, openJobs: 1 } };
  if (path === "/api/v1/customer/favourites") return { items: [], pagination };
  if (path === "/api/v1/providers") return { items: [], pagination };
  if (path === "/api/v1/merchant/earnings")
    return {
      items: [],
      totals: { entries: 0, grossPaise: 0, commissionPaise: 0, netPaise: 0 },
      pagination,
    };
  if (/^\/api\/v1\/bookings\/[^/]+\/chat\/messages$/.test(path))
    return { items: [], pagination, bookingStatus: "accepted", canSend: true };
  if (/^\/api\/v1\/bookings\/[^/]+\/chat\/read$/.test(path)) return { unreadCount: 0 };
  if (path.includes("/chat/unread-count")) return { unreadCount: 0 };
  if (/^\/api\/v1\/bookings\/[^/]+\/photos$/.test(path))
    return { items: [], maxPhotosPerBooking: 10, maxPhotoBytes: 5242880 };
  if (path === "/api/v1/push/status") return { enabled: false, publicKey: null };
  if (path === "/api/v1/push/subscriptions") return { items: [] };
  if (path === "/api/v1/merchant/capacity")
    return {
      capacity: {
        maxConcurrentBookings: 3,
        maxDailyBookings: 10,
        activeBookings: 1,
        dayBookings: 1,
        remainingConcurrent: 2,
        remainingDaily: 9,
        hasCapacity: true,
      },
    };
  if (path === "/api/v1/merchant-application") return { application: null };
  if (path === "/api/v1/admin/merchant-applications")
    return {
      items: [
        {
          id: "55555555-5555-4555-8555-555555555555",
          business_name: "Preview Electricals",
          locality: "Tanuku",
          contact_phone: "+919999999999",
          service_categories: ["electrician"],
          status: "pending",
          created_at: "2026-12-17T10:00:00.000Z",
        },
        {
          id: "55555555-5555-4555-8555-555555555556",
          business_name: "Preview Plumbing",
          locality: "Tanuku",
          contact_phone: "+919999999996",
          service_categories: ["plumbing"],
          status: "pending",
          created_at: "2026-12-17T10:00:00.000Z",
        },
      ],
      pagination,
    };
  if (path === "/api/v1/admin/merchants")
    return {
      items: [
        {
          id: "66666666-6666-4666-8666-666666666666",
          business_name: "Preview Electricals",
          locality: "Tanuku",
          verification_status: "verified",
          accepting_jobs: true,
        },
        {
          id: "66666666-6666-4666-8666-666666666667",
          business_name: "Preview Plumbing",
          locality: "Tanuku",
          verification_status: "verified",
          accepting_jobs: true,
        },
      ],
      pagination,
    };
  if (path === "/api/v1/admin/bookings") return { items: [booking, booking2], pagination };
  if (path === "/api/v1/admin/audit-log")
    return {
      items: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          actor_role: "admin",
          actor_id: "sample-admin",
          action: "merchant.approved",
          entity_type: "merchant",
          entity_id: "66666666-6666-4666-8666-666666666666",
          created_at: "2026-12-17T10:00:00.000Z",
        },
      ],
      pagination,
    };
  if (path === "/api/v1/support/requests" || path === "/api/v1/support/inbox")
    return { items: [ticket], nextCursor: null };
  return undefined;
}

type AuthenticatedRoute = { path: string; ariaCurrent?: boolean };

const authenticatedRoutes: { role: string; routes: AuthenticatedRoute[] }[] = [
  {
    role: "customer",
    routes: [
      { path: "/customer/book/new" },
      { path: "/customer/bookings", ariaCurrent: true },
      { path: `/customer/bookings/${BOOKING_ID}`, ariaCurrent: true },
      { path: "/customer/addresses", ariaCurrent: true },
      { path: "/customer/addresses/new", ariaCurrent: true },
      { path: "/customer/profile", ariaCurrent: true },
      { path: "/customer/notifications", ariaCurrent: true },
      { path: "/customer/disputes" },
      { path: "/customer/settings/language" },
      { path: "/customer/settings/privacy" },
      { path: "/customer/settings/delete-account" },
      { path: "/customer/support", ariaCurrent: true },
      { path: "/merchant/onboarding" },
    ],
  },
  {
    role: "merchant",
    routes: [
      { path: "/merchant", ariaCurrent: true },
      { path: "/merchant/requests", ariaCurrent: true },
      { path: "/merchant/jobs", ariaCurrent: true },
      { path: "/merchant/technicians", ariaCurrent: true },
      { path: "/merchant/availability", ariaCurrent: true },
      { path: "/merchant/verification", ariaCurrent: true },
      { path: "/merchant/pricing", ariaCurrent: true },
      { path: "/merchant/analytics", ariaCurrent: true },
      { path: "/merchant/disputes", ariaCurrent: true },
      { path: "/merchant/notifications", ariaCurrent: true },
      { path: "/merchant/profile", ariaCurrent: true },
      { path: "/merchant/support", ariaCurrent: true },
    ],
  },
  {
    role: "technician",
    routes: [
      { path: "/technician", ariaCurrent: true },
      { path: "/technician/upcoming", ariaCurrent: true },
      { path: "/technician/notifications", ariaCurrent: true },
      { path: "/technician/profile", ariaCurrent: true },
      { path: "/technician/support", ariaCurrent: true },
    ],
  },
  {
    role: "admin",
    routes: [
      { path: "/admin", ariaCurrent: true },
      { path: "/admin/bookings", ariaCurrent: true },
      { path: "/admin/merchants", ariaCurrent: true },
      { path: "/admin/verification", ariaCurrent: true },
      { path: "/admin/complaints", ariaCurrent: true },
      { path: "/admin/access/roles", ariaCurrent: true },
      { path: "/admin/audit", ariaCurrent: true },
      { path: "/admin/health", ariaCurrent: true },
      { path: "/admin/notifications", ariaCurrent: true },
      { path: "/admin/settings", ariaCurrent: true },
      { path: "/admin/support", ariaCurrent: true },
    ],
  },
];

for (const { role, routes: roleRoutes } of authenticatedRoutes) {
  for (const { path: route, ariaCurrent } of roleRoutes) {
    test(`semantics: heading order, landmarks and ids on authenticated ${role} ${route}`, async ({
      page,
    }, testInfo) => {
      test.skip(
        testInfo.project.name === "demo-fixture",
        "Production build only; the fixture build is covered separately.",
      );
      const unseeded: string[] = [];
      // Deterministic sampling: no colour or opacity transitions mid-flight.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(() => {
        localStorage.setItem("fixhub24-locale", "en-IN");
        localStorage.setItem(
          "fixhub24-cookie-consent-v1",
          JSON.stringify({
            essential: true,
            analytics: false,
            savedAt: "2026-12-17T00:00:00.000Z",
          }),
        );
      });
      await page.route("**/api/v1/**", async (routeHandler) => {
        const path = new URL(routeHandler.request().url()).pathname;
        const seed = seedFor(path, role);
        if (seed === undefined) {
          unseeded.push(`${routeHandler.request().method()} ${path}`);
          return routeHandler.fulfill({
            status: 404,
            json: { error: { code: "MOCK_NOT_SEEDED", message: `No mock seeded for ${path}` } },
          });
        }
        return routeHandler.fulfill({ status: 200, json: seed as Record<string, unknown> });
      });
      await page.route("**/health/**", (routeHandler) =>
        routeHandler.fulfill({ status: 200, json: { status: "ok" } }),
      );

      await gotoReady(page, route);
      // Settled, populated surface: session check done, no loading state,
      // no error alert, and every API call was seeded above.
      await expect(page.getByText("Checking access…")).toHaveCount(0);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
      expect(unseeded, `unseeded API calls on ${route}`).toEqual([]);

      await expectSemantics(page, route, { ariaCurrent });
    });
  }
}
