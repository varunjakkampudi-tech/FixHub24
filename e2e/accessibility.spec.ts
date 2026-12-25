import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// WCAG 2.1/2.2 A/AA + axe best-practice automated checks on key public
// routes. Every violation blocks, not only serious/critical: moderate
// best-practice findings (content outside landmarks, heading-order skips
// in the footer) are real screen-reader defects and previously passed
// silently. Automated axe coverage complements, and does not replace,
// manual keyboard/screen-reader review (docs/PRODUCTION_CHECKLIST.md
// A11Y-01 stays PARTIAL until that manual pass is done).
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

function expectNoViolations(violations: { id: string; impact?: string | null; help: string; nodes: unknown[] }[]) {
  expect(
    violations,
    violations
      .map((v) => `${v.id} (${v.impact ?? "unknown"}): ${v.help} (${v.nodes.length} nodes)`)
      .join("\n"),
  ).toEqual([]);
}
const routes = [
  "/",
  "/services",
  "/sign-in",
  "/help",
  "/faq",
  "/contact",
  "/pricing",
  "/how-it-works",
  "/service-areas",
  "/terms",
  "/privacy",
  "/cancellation-policy",
  "/refund-policy",
  "/accessibility",
  "/about",
  "/categories",
  "/cookies",
  "/download",
  "/forgot-password",
  "/locations/tanuku",
  "/merchant-terms",
  "/partners",
  "/partners/benefits",
  "/partners/faq",
  "/register",
  "/safety",
  "/search",
  "/why-fixhub24",
];

for (const route of routes) {
  test(`axe: no violations on ${route}`, async ({ page }) => {
    // Deterministic sampling, same as the authenticated checks: settled
    // locale, no cookie banner, no colour/opacity transitions mid-flight.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      localStorage.setItem("fixhub24-locale", "en-IN");
      localStorage.setItem(
        "fixhub24-cookie-consent-v1",
        JSON.stringify({ essential: true, analytics: false, savedAt: "2026-12-17T00:00:00.000Z" }),
      );
    });
    await page.goto(route);
    await page.waitForLoadState("domcontentloaded");
    await page.locator("main, #main").first().waitFor({ state: "visible", timeout: 15000 });
    await page.locator("main h1").first().waitFor({ state: "visible", timeout: 15000 });
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expectNoViolations(results.violations);
  });
}

// The seeded checks above never render the cookie banner, so its
// contrast/labels/landmark were previously unchecked by axe.
test("axe: no violations on / with the cookie banner showing", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("fixhub24-locale", "en-IN");
    localStorage.removeItem("fixhub24-cookie-consent-v1");
  });
  await page.goto("/");
  await page.locator("main h1").first().waitFor({ state: "visible", timeout: 15000 });
  await expect(page.getByRole("region", { name: /cookie/i })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expectNoViolations(results.violations);
});

/**
 * Authenticated routes, same mock-API approach as mock-api-journeys.spec.ts:
 * the real production UI in a real browser, every /api/v1/** response
 * seeded via page.route (fail-closed: an unseeded call is recorded and
 * fails the test, so axe never silently runs on an error/empty shell
 * instead of the populated authenticated surface). This proves axe on the
 * rendered UI only — not the real API/DB/session.
 */
const SERVICE_ID = "11111111-1111-4111-8111-111111111111";
const ADDRESS_ID = "22222222-2222-4222-8222-222222222222";
const BOOKING_ID = "33333333-3333-4333-8333-333333333333";
const pagination = { limit: 20, offset: 0, total: 1 };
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
  if (path === "/api/v1/customer/addresses") return { items: [address], pagination };
  if (path === "/api/v1/customer/pricing-preview")
    return {
      available: true,
      currency: "INR",
      paymentMethod: "cash_on_completion",
      minTotalPaise: 85000,
      maxTotalPaise: 85000,
      partsIncluded: false,
    };
  if (path === "/api/v1/customer/bookings") return { items: [booking], pagination };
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
      ],
      unreadCount: 1,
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
    return { items: [booking], pagination };
  if (path === "/api/v1/technician/jobs") return { items: [booking], pagination };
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
      ],
      pagination,
    };
  if (path === "/api/v1/merchant/analytics")
    return { analytics: { totalJobs: 3, completedJobs: 2, openJobs: 1 } };
  if (path === "/api/v1/customer/favourites") return { items: [], pagination };
  if (path === "/api/v1/providers") return { items: [], pagination };
  if (path === "/api/v1/merchant/earnings")
    return { items: [], totals: { entries: 0, grossPaise: 0, commissionPaise: 0, netPaise: 0 }, pagination };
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
      ],
      pagination,
    };
  if (path === "/api/v1/admin/bookings") return { items: [booking], pagination };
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

const authenticatedRoutes: { role: string; routes: string[] }[] = [
  {
    role: "customer",
    routes: [
      "/customer/book/new",
      "/customer/bookings",
      `/customer/bookings/${BOOKING_ID}`,
      "/customer/addresses",
      "/customer/addresses/new",
      "/customer/profile",
      "/customer/notifications",
      "/customer/disputes",
      "/customer/settings/language",
      "/customer/settings/privacy",
      "/customer/settings/delete-account",
      "/customer/support",
      "/merchant/onboarding",
    ],
  },
  {
    role: "merchant",
    routes: [
      "/merchant",
      "/merchant/requests",
      "/merchant/jobs",
      "/merchant/technicians",
      "/merchant/availability",
      "/merchant/verification",
      "/merchant/pricing",
      "/merchant/analytics",
      "/merchant/disputes",
      "/merchant/notifications",
      "/merchant/profile",
      "/merchant/support",
    ],
  },
  {
    role: "technician",
    routes: [
      "/technician",
      "/technician/upcoming",
      "/technician/notifications",
      "/technician/profile",
      "/technician/support",
    ],
  },
  {
    role: "admin",
    routes: [
      "/admin",
      "/admin/bookings",
      "/admin/merchants",
      "/admin/verification",
      "/admin/complaints",
      "/admin/access/roles",
      "/admin/audit",
      "/admin/health",
      "/admin/notifications",
      "/admin/settings",
      "/admin/support",
    ],
  },
];

for (const { role, routes: roleRoutes } of authenticatedRoutes) {
  for (const route of roleRoutes) {
    test(`axe: no violations on authenticated ${role} ${route}`, async ({
      page,
    }) => {
      const unseeded: string[] = [];
      // Deterministic axe sampling: no colour/opacity transitions mid-flight.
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

      await page.goto(route);
      const main = page.locator("main, #main").first();
      await main.waitFor({ state: "visible", timeout: 15000 });
      await expect(main.locator("h1").first()).toBeVisible();
      // Settled, populated surface: session check done, no loading state,
      // no error alert, and every API call was seeded above.
      await expect(page.getByText("Checking access…")).toHaveCount(0);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      await expect(main.getByRole("alert")).toHaveCount(0);
      expect(unseeded, `unseeded API calls on ${route}`).toEqual([]);

      // No exclusions: the disabled-button contrast defect this suite
      // once excluded (opacity-50, 3.28:1) is fixed in CSS (full-opacity
      // AA label), so disabled controls are checked like enabled ones.
      const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expectNoViolations(results.violations);
    });
  }
}
