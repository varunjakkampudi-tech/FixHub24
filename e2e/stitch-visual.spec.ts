import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Visual regression vs Stitch design screenshots (project
// 6484715619877983390, 68 screens / 214 routes). Reference PNGs in
// e2e/stitch-reference/ are the single-screen Stitch designs downscaled
// to CSS width (1280 desktop / 390 mobile), top 800px (home 750px).
// Multi-panel boards (39 of 68) cannot be pixel-diffed against one
// route; they are covered by the own-baseline visual specs instead.
// Each test screenshots the route at the Stitch viewport, computes the
// % of pixels differing by >32/255 per channel in-page (canvas decode,
// no extra dependency), attaches the diff % and both images, and fails
// above the per-route budget. Budgets are measured 2026-12-23 baselines
// + headroom: content legitimately differs (honest pre-launch copy,
// real photos vs Stitch dummy names/prices/ratings), so this guards
// layout/token drift, it does not claim pixel identity. Tighten budgets
// as routes converge; never raise one without a screenshot review.
const BOOKING_ID = "33333333-3333-4333-8333-333333333333";
const MERCHANT_ID = "66666666-6666-4666-8666-666666666666";
type Case = {
  name: string;
  ref?: string;
  route: string;
  width: number;
  height: number;
  budget: number;
  role?: string;
};
const cases: Case[] = [
  { name: "home-desktop", route: "/", width: 1280, height: 750, budget: 54 },
  { name: "home-mobile", route: "/", width: 390, height: 750, budget: 68 },
  { name: "services-desktop", route: "/services", width: 1280, height: 800, budget: 43 },
  { name: "public-category", route: "/services/plumbing", width: 1280, height: 800, budget: 61 },
  {
    name: "public-service-detail",
    route: "/services/ac/home-service",
    width: 1280,
    height: 800,
    budget: 58,
  },
  { name: "search-desktop", route: "/search", width: 1280, height: 800, budget: 46 },
  { name: "search-mobile", route: "/customer/services", width: 390, height: 800, budget: 59 },
  { name: "public-how-pricing", route: "/how-it-works", width: 1280, height: 800, budget: 40 },
  { name: "signin-desktop", route: "/sign-in", width: 1280, height: 800, budget: 48 },
  { name: "signin-mobile", route: "/sign-in", width: 390, height: 800, budget: 43 },
  // Stitch entry 16 is "Sign In and Register (Mobile)"; the same
  // reference guards the register route it was mapped to.
  {
    name: "register-mobile",
    ref: "signin-mobile",
    route: "/register",
    width: 390,
    height: 800,
    budget: 43,
  },
  {
    name: "onboard-provider-desktop",
    route: "/merchant/onboarding",
    width: 1280,
    height: 800,
    budget: 39,
    role: "merchant",
  },
  { name: "book-desktop", route: "/customer/book/new", width: 1280, height: 800, budget: 21 },
  { name: "book-mobile-flow", route: "/customer/book/new", width: 390, height: 800, budget: 28 },
  {
    name: "book-schedule",
    route: "/customer/book/schedule",
    width: 1280,
    height: 800,
    budget: 20,
    role: "customer",
  },
  {
    name: "book-address",
    route: "/app/book/address",
    width: 1280,
    height: 800,
    budget: 16,
    role: "customer",
  },
  {
    name: "book-review-confirm",
    route: "/customer/book/review",
    width: 1280,
    height: 800,
    budget: 21,
    role: "customer",
  },
  {
    name: "cust-bookings",
    route: "/customer/bookings",
    width: 1280,
    height: 800,
    budget: 27,
    role: "customer",
  },
  {
    name: "booking-detail",
    route: `/customer/bookings/${BOOKING_ID}`,
    width: 1280,
    height: 800,
    budget: 29,
    role: "customer",
  },
  {
    name: "cust-profile-settings",
    route: "/customer/profile",
    width: 1280,
    height: 800,
    budget: 18,
    role: "customer",
  },
  {
    name: "provider-profile",
    route: `/app/provider/${MERCHANT_ID}`,
    width: 1280,
    height: 800,
    budget: 38,
    role: "customer",
  },
  {
    name: "admin-dashboard",
    route: "/admin/dashboard",
    width: 1280,
    height: 800,
    budget: 38,
    role: "admin",
  },
  { name: "tech-mobile-jobs", route: "/technician", width: 390, height: 800, budget: 57, role: "technician" },
  {
    name: "tracking-mobile",
    route: `/app/track/${BOOKING_ID}`,
    width: 390,
    height: 800,
    budget: 42,
    role: "customer",
  },
];

const pagination = { limit: 20, offset: 0, total: 1 };
const booking = {
  id: BOOKING_ID,
  booking_id: BOOKING_ID,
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
  address_text: "12 Sample Street",
  locality: "Tanuku",
  latitude: 16.75,
  longitude: 81.68,
  business_name: "Sample Electricals",
  customer_quote_accepted: true,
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

// Same mock-API approach as visual-new-screens.spec.ts: real production
// UI, fictional sample data, fixed clock. Proves rendered layout only.
function seedFor(path: string, role: string): unknown {
  if (path === "/api/v1/auth/me") return { authenticated: true, roles: [role] };
  if (path === "/api/v1/services") return { items: [service], pagination };
  if (path === "/api/v1/providers" || path.startsWith("/api/v1/providers/")) {
    const provider = {
      id: MERCHANT_ID,
      businessName: "Sample Electricals",
      acceptingJobs: true,
      coverage: { serviceRadiusKm: 8 },
      services: [
        {
          id: service.id,
          slug: "electrician-visit",
          name: service.name,
          category: "electrician",
          description: service.description,
          visitPricePaise: 40000,
          laborFromPaise: 45000,
        },
      ],
      rating: { average: 4.5, count: 12 },
      currency: "INR",
    };
    return path === "/api/v1/providers" ? { items: [provider], pagination } : { provider };
  }
  if (path === "/api/v1/profile")
    return {
      profile: {
        displayName: "Sample Customer",
        email: "customer@example.test",
        phone: "+919999999999",
        locale: "en-IN",
      },
    };
  if (path === "/api/v1/customer/bookings") return { items: [booking], pagination };
  if (path === `/api/v1/customer/bookings/${BOOKING_ID}`) return { booking };
  if (path === "/api/v1/customer/addresses")
    return {
      items: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          label: "Home",
          address: "12 Sample Street",
          locality: "Tanuku",
          latitude: 16.75,
          longitude: 81.68,
        },
      ],
      pagination,
    };
  if (path === "/api/v1/technician/jobs") return { items: [booking], pagination };
  if (path === "/api/v1/merchant-application") return { application: null };
  if (path === "/api/v1/notifications") return { items: [], unreadCount: 0, pagination };
  if (path.includes("/chat"))
    return { items: [], pagination, bookingStatus: "accepted", canSend: true, unreadCount: 0 };
  if (path.includes("/photos")) return { items: [], maxPhotosPerBooking: 10, maxPhotoBytes: 5242880 };
  return { items: [], pagination };
}

async function prepare(page: Page, c: Case) {
  await page.setViewportSize({ width: c.width, height: c.height });
  await page.clock.setFixedTime(new Date("2026-12-17T10:00:00.000Z"));
  await page.addInitScript(() => {
    localStorage.setItem("fixhub24-locale", "en-IN");
    localStorage.setItem(
      "fixhub24-cookie-consent-v1",
      JSON.stringify({ essential: true, analytics: false, savedAt: "2026-12-17T00:00:00.000Z" }),
    );
  });
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    await route.fulfill({ status: 200, json: seedFor(url.pathname, c.role ?? "customer") });
  });
  await page.goto(c.route);
  await page.locator("main, #main").first().waitFor({ state: "visible", timeout: 15000 });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() =>
    Promise.all(Array.from(document.images, (img) => img.decode().catch(() => undefined))),
  );
}

for (const c of cases) {
  test(`stitch visual: ${c.name} (${c.route})`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "stitch diff runs once on chromium");
    // Authentic Stitch reference PNGs are held locally, not in the repo;
    // skip (e.g. in CI) when the reference for this case is absent.
    test.skip(
      !existsSync(join(process.cwd(), "e2e/stitch-reference", `${c.ref ?? c.name}.png`)),
      "stitch reference PNG absent (held locally); skipping",
    );
    await prepare(page, c);
    const shot = await page.screenshot({ animations: "disabled", caret: "hide" });
    const reference = readFileSync(
      join(process.cwd(), "e2e/stitch-reference", `${c.ref ?? c.name}.png`),
    );
    const diffPercent = await page.evaluate(
      async ({ shotB64, refB64, width, height }) => {
        const load = (b64: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = `data:image/png;base64,${b64}`;
          });
        const [a, b] = await Promise.all([load(shotB64), load(refB64)]);
        const pixels = (img: HTMLImageElement) => {
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d")!;
          ctx.drawImage(img, 0, 0, width, height);
          return ctx.getImageData(0, 0, width, height).data;
        };
        const pa = pixels(a);
        const pb = pixels(b);
        let differing = 0;
        for (let i = 0; i < pa.length; i += 4) {
          if (
            Math.abs(pa[i] - pb[i]) > 32 ||
            Math.abs(pa[i + 1] - pb[i + 1]) > 32 ||
            Math.abs(pa[i + 2] - pb[i + 2]) > 32
          ) {
            differing += 1;
          }
        }
        return (differing / (width * height)) * 100;
      },
      { shotB64: shot.toString("base64"), refB64: reference.toString("base64"), width: c.width, height: c.height },
    );
    await testInfo.attach(`${c.name}-actual.png`, { body: shot, contentType: "image/png" });
    await testInfo.attach(`${c.name}-stitch-reference.png`, {
      body: reference,
      contentType: "image/png",
    });
    testInfo.annotations.push({
      type: "stitch-diff-percent",
      description: `${c.name}: ${diffPercent.toFixed(2)}% pixels differ (budget ${c.budget}%)`,
    });
    console.log(`STITCH_DIFF ${c.name} ${diffPercent.toFixed(2)}% budget ${c.budget}%`);
    expect(diffPercent, `${c.name} diff vs Stitch`).toBeLessThanOrEqual(c.budget);
  });
}
