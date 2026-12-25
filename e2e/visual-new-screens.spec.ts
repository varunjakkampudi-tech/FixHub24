import { test, expect, type Page } from "@playwright/test";

// Visual baselines for the 2026-12-19 feature surfaces (provider profiles,
// data export/favourites, rebook, booking chat/photos, merchant
// earnings/CSV, slot capacity, web push, admin CSV). Same mock-API
// approach as accessibility.spec.ts: real production UI, every /api/v1/**
// response seeded via page.route with fictional sample data. This proves
// rendered layout only — not the real API/DB. Baselines per project
// (chromium + mobile-chromium + tablet-chromium at 834px); regenerate after intentional UI change:
//   npm run build && npx playwright test e2e/visual-new-screens.spec.ts --update-snapshots

const BOOKING_ID = "33333333-3333-4333-8333-333333333333";
const MERCHANT_ID = "66666666-6666-4666-8666-666666666666";
const pagination = { limit: 20, offset: 0, total: 1 };
const booking = {
  id: BOOKING_ID,
  booking_id: BOOKING_ID,
  status: "completed",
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
const address = {
  id: "22222222-2222-4222-8222-222222222222",
  label: "Home",
  address: "12 Preview Street",
  locality: "Tanuku",
  latitude: 16.75,
  longitude: 81.68,
};
const dispute = {
  id: "77777777-7777-4777-8777-777777777777",
  booking_id: BOOKING_ID,
  category: "service_quality",
  description: "Preview dispute description for visual checks.",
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
  updated_at: "2026-12-17T10:00:00.000Z",
};
const application = {
  id: "99999999-9999-4999-8999-999999999999",
  business_name: "Preview Electricals",
  owner_name: "Preview Owner",
  phone: "+919999999999",
  category: "electrician",
  locality: "Tanuku",
  status: "pending",
  documents: [],
  created_at: "2026-12-17T10:00:00.000Z",
};
const service = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Electrician visit",
  category: "electrician",
  description: "Wiring and fault repair",
  visit_price_paise: 40000,
  labor_estimate_paise: 45000,
  parts_estimate_paise: null,
  active: true,
};

function seedFor(path: string, role: string, query = ""): unknown {
  if (path === "/api/v1/auth/me") return { authenticated: true, roles: [role] };
  if (path === "/api/v1/services") return { items: [service], pagination };
  if (path === "/api/v1/providers")
    return {
      items: [
        {
          id: MERCHANT_ID,
          businessName: "Preview Electricals",
          acceptingJobs: true,
          coverage: { serviceRadiusKm: 8 },
          services: [
            {
              id: service.id,
              slug: "electrician-visit",
              name: "Electrician visit",
              category: "electrician",
              description: "Wiring and fault repair",
              visitPricePaise: 40000,
              laborFromPaise: 45000,
            },
          ],
          rating: { average: 4.5, count: 12 },
          currency: "INR",
        },
      ],
      pagination,
    };
  if (path === "/api/v1/profile")
    return {
      profile: {
        displayName: "Preview Customer",
        email: "customer@example.test",
        phone: "+919999999999",
        locale: "en-IN",
      },
    };
  if (path === "/api/v1/customer/favourites" && query.includes("kind=service"))
    return {
      items: [
        {
          kind: "service",
          serviceId: service.id,
          slug: "electrician-visit",
          name: "Electrician visit",
          category: "electrician",
          description: "Wiring and fault repair",
          active: true,
          favouritedAt: "2026-12-18T10:00:00.000Z",
        },
      ],
      pagination,
    };
  if (path === "/api/v1/customer/favourites")
    return {
      items: [
        {
          kind: "merchant",
          merchantId: MERCHANT_ID,
          businessName: "Preview Electricals",
          verificationStatus: "verified",
          acceptingJobs: true,
          serviceRadiusKm: 8,
          rating: { average: 4.5, count: 12 },
          favouritedAt: "2026-12-18T10:00:00.000Z",
        },
      ],
      pagination,
    };
  if (path === "/api/v1/customer/bookings") return { items: [booking], pagination };
  if (path === `/api/v1/customer/bookings/${BOOKING_ID}`) return { booking };
  if (path === "/api/v1/merchant/jobs" || path === "/api/v1/merchant/offers")
    return { items: [{ ...booking, status: "accepted" }], pagination };
  if (path === "/api/v1/merchant/analytics")
    return { analytics: { totalJobs: 3, completedJobs: 2, openJobs: 1 } };
  if (path === "/api/v1/merchant/earnings")
    return {
      items: [
        {
          bookingId: BOOKING_ID,
          paymentId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          serviceName: "Electrician visit",
          serviceCategory: "electrician",
          completedAt: "2026-12-18T12:00:00.000Z",
          customerConfirmedAt: "2026-12-18T12:05:00.000Z",
          cashConfirmedAt: "2026-12-18T12:05:00.000Z",
          paymentMethod: "cash",
          paymentStatus: "confirmed",
          currency: "INR",
          grossPaise: 85000,
          commissionRateBps: 0,
          commissionPaise: 0,
          netPaise: 85000,
          invoiceNumber: "INV-2026-0001",
          invoiceTotalPaise: 85000,
        },
      ],
      totals: {
        entries: 1,
        grossPaise: 85000,
        commissionPaise: 0,
        netPaise: 85000,
        currency: "INR",
        commissionRateBps: 0,
      },
      range: { from: null, to: null },
      pagination,
    };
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
  if (path === "/api/v1/merchant/profile")
    return {
      profile: {
        business_name: "Preview Electricals",
        public_phone: "+919999999999",
        service_radius_km: 8,
        verification_status: "verified",
        accepting_jobs: true,
      },
      services: [service],
    };
  if (path === "/api/v1/notifications") return { items: [], unreadCount: 0, pagination };
  if (path === "/api/v1/notification-preferences")
    return { preferences: { emailEnabled: true, whatsappEnabled: false } };
  if (path === "/api/v1/push/status") return { enabled: false, publicKey: null };
  if (path === "/api/v1/push/subscriptions") return { enabled: false, items: [] };
  if (/^\/api\/v1\/bookings\/[^/]+\/chat\/messages$/.test(path))
    return {
      items: [
        {
          id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          bookingId: BOOKING_ID,
          senderRole: "customer",
          mine: false,
          body: "Preview message: the switchboard sparks when switched on.",
          createdAt: "2026-12-18T11:00:00.000Z",
        },
      ],
      pagination,
      bookingStatus: "accepted",
      canSend: true,
    };
  if (path.includes("/chat/read") || path.includes("/chat/unread-count"))
    return { bookingId: BOOKING_ID, readAt: "2026-12-18T11:01:00.000Z", unreadCount: 0 };
  if (/^\/api\/v1\/bookings\/[^/]+\/photos$/.test(path))
    return { items: [], maxPhotosPerBooking: 10, maxPhotoBytes: 5242880 };
  if (path === "/api/v1/customer/addresses") return { items: [address], pagination };
  if (path === "/api/v1/disputes" || path === "/api/v1/customer/disputes")
    return { items: [dispute], pagination };
  if (path === "/api/v1/technician/jobs") return { items: [booking], pagination };
  if (path === "/api/v1/merchant/services") return { items: [service], pagination };
  if (path === "/api/v1/merchant/technicians")
    return {
      items: [
        {
          id: "55555555-5555-4555-8555-555555555555",
          display_name: "Preview Technician",
          phone: "+919999999999",
          status: "active",
          created_at: "2026-12-17T10:00:00.000Z",
        },
      ],
      pagination,
    };
  if (path === "/api/v1/merchant-application") return { application: null };
  if (path === "/api/v1/admin/merchant-applications")
    return {
      items: [
        {
          ...application,
          contact_phone: application.phone,
          service_categories: [application.category],
        },
      ],
      pagination,
    };
  if (path === "/api/v1/admin/merchants")
    return {
      items: [
        {
          id: MERCHANT_ID,
          business_name: "Preview Electricals",
          category: "electrician",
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
          entity_id: MERCHANT_ID,
          created_at: "2026-12-17T10:00:00.000Z",
        },
      ],
      pagination,
    };
  if (path === "/api/v1/support/requests" || path === "/api/v1/support/inbox")
    return { items: [ticket], nextCursor: null };
  if (path.startsWith("/api/v1/admin/")) return { items: [], pagination };
  if (path === "/api/v1/account/whatsapp") return { contact: null };
  return undefined;
}

async function installSeed(page: Page, role: string) {
  await page.addInitScript(() => {
    localStorage.setItem("fixhub24-locale", "en-IN");
    localStorage.setItem(
      "fixhub24-cookie-consent-v1",
      JSON.stringify({ essential: true, analytics: false, savedAt: "2026-12-19T00:00:00.000Z" }),
    );
  });
  const unseeded: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const json = seedFor(path, role, url.search);
    if (json === undefined) {
      unseeded.push(`${route.request().method()} ${path}`);
      return route.fulfill({
        status: 404,
        json: { error: { code: "MOCK_NOT_SEEDED", message: `No mock seeded for ${path}` } },
      });
    }
    return route.fulfill({ status: 200, json });
  });
  return unseeded;
}

const screens: Array<[string, string, string]> = [
  ["provider-profiles", "customer", "/services"],
  ["privacy-export-favourites", "customer", "/customer/settings/privacy"],
  ["customer-rebook", "customer", "/customer/bookings"],
  ["merchant-chat-photos", "merchant", `/merchant/jobs/${BOOKING_ID}`],
  ["merchant-earnings-csv", "merchant", "/merchant/analytics"],
  ["merchant-capacity", "merchant", "/merchant/availability"],
  ["merchant-push", "merchant", "/merchant/notifications"],
  ["admin-csv", "admin", "/admin/reports"],
  ["customer-addresses", "customer", "/customer/addresses"],
  ["customer-profile", "customer", "/customer/profile"],
  ["customer-notifications", "customer", "/customer/notifications"],
  ["customer-disputes", "customer", "/customer/disputes"],
  ["merchant-dashboard", "merchant", "/merchant"],
  ["merchant-requests", "merchant", "/merchant/requests"],
  ["merchant-jobs", "merchant", "/merchant/jobs"],
  ["merchant-technicians", "merchant", "/merchant/technicians"],
  ["merchant-profile", "merchant", "/merchant/profile"],
  ["technician-dashboard", "technician", "/technician"],
  ["technician-upcoming", "technician", "/technician/upcoming"],
  ["admin-dashboard", "admin", "/admin"],
  ["admin-bookings", "admin", "/admin/bookings"],
  ["admin-merchants", "admin", "/admin/merchants"],
  ["admin-audit", "admin", "/admin/audit"],
];

for (const [name, role, route] of screens) {
  test(`visual new screen: ${name} (${route})`, async ({ page }) => {
    // Fixed clock: screens render live relative times (e.g. merchant
    // requests "Updated HH:MM"), which otherwise change screenshot height.
    await page.clock.setFixedTime(new Date("2026-12-17T10:00:00.000Z"));
    const unseeded = await installSeed(page, role);
    await page.goto(route);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.waitForLoadState("domcontentloaded");
    await page.locator("main, #main").first().waitFor({ state: "visible", timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState("networkidle");
    await page.evaluate(() =>
      Promise.all(Array.from(document.images, (img) => img.decode().catch(() => undefined))),
    );
    expect(unseeded, `unseeded API calls on ${route}`).toEqual([]);
    await expect(page.getByRole("heading", { name: /did not load/i })).toHaveCount(0);
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
  });
}
