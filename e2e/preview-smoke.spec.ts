import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Preview smoke: customer, provider (merchant) and admin workspaces on
 * the production preview build (playwright.config.ts serves dist/ on
 * 5173). API responses are seeded in-process via page.route, exactly as
 * in mock-api-journeys.spec.ts: this proves the preview shell renders
 * each role workspace against the documented API contract, fails on any
 * unseeded API call, and surfaces page errors. It does not prove the
 * real API, database, email delivery or dispatch behaviour.
 */

type MockReply = { status?: number; json: unknown };

async function installPreviewApi(
  page: Page,
  handler: (method: string, path: string) => MockReply | undefined,
): Promise<{ pageErrors: string[]; unseeded: string[] }> {
  const pageErrors: string[] = [];
  const unseeded: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem("fixhub24-locale", "en-IN");
    localStorage.setItem(
      "fixhub24-cookie-consent-v1",
      JSON.stringify({ essential: true, analytics: false, savedAt: "2026-12-17T00:00:00.000Z" }),
    );
  });
  await page.route("**/api/v1/**", async (route: Route) => {
    const url = new URL(route.request().url());
    const reply = handler(route.request().method(), url.pathname);
    if (!reply) {
      unseeded.push(`${route.request().method()} ${url.pathname}`);
      return route.fulfill({
        status: 404,
        json: { error: { code: "MOCK_NOT_SEEDED", message: "No mock seeded for this call." } },
      });
    }
    return route.fulfill({ status: reply.status ?? 200, json: reply.json });
  });
  return { pageErrors, unseeded };
}

const session = (roles: string[]): MockReply => ({ json: { authenticated: true, roles } });

async function expectCleanSmoke(
  page: Page,
  signals: { pageErrors: string[]; unseeded: string[] },
): Promise<void> {
  await expect(page.locator("main")).toHaveCount(1);
  await expect(page.locator("main h1").first()).toBeVisible();
  expect(signals.unseeded, "preview smoke made an unseeded API call").toEqual([]);
  expect(signals.pageErrors, "preview smoke raised a page error").toEqual([]);
}

test.describe("preview smoke (production preview, seeded API)", () => {
  test("customer workspace renders bookings", async ({ page }) => {
    const signals = await installPreviewApi(page, (_method, path) => {
      if (path === "/api/v1/auth/me") return session(["customer"]);
      if (path === "/api/v1/customer/bookings") return { json: { items: [] } };
      return undefined;
    });

    const response = await page.goto("/customer/bookings");
    expect(response?.ok()).toBe(true);
    await expect(page.getByRole("heading", { name: "My bookings" })).toBeVisible();
    await expect(page.getByText("No bookings yet.")).toBeVisible();
    await expectCleanSmoke(page, signals);
  });

  test("provider workspace renders incoming work", async ({ page }) => {
    const signals = await installPreviewApi(page, (_method, path) => {
      if (path === "/api/v1/auth/me") return session(["merchant"]);
      if (path === "/api/v1/merchant/offers") return { json: { items: [] } };
      return undefined;
    });

    const response = await page.goto("/merchant/requests");
    expect(response?.ok()).toBe(true);
    await expect(page.getByRole("heading", { name: "Incoming work" })).toBeVisible();
    await expect(page.getByText(/No matching offers are available/)).toBeVisible();
    await expectCleanSmoke(page, signals);
  });

  test("admin workspace renders the verification queue", async ({ page }) => {
    const signals = await installPreviewApi(page, (_method, path) => {
      if (path === "/api/v1/auth/me") return session(["admin"]);
      if (path === "/api/v1/admin/merchant-applications")
        return { json: { items: [], pagination: { limit: 20, offset: 0, total: 0 } } };
      if (path === "/api/v1/admin/merchants")
        return { json: { items: [], pagination: { limit: 20, offset: 0, total: 0 } } };
      return undefined;
    });

    const response = await page.goto("/admin/verification");
    expect(response?.ok()).toBe(true);
    await expect(page.getByRole("heading", { name: "Merchant applications" })).toBeVisible();
    await expectCleanSmoke(page, signals);
  });

  // Public/auth status and recovery routes: these render without a
  // session, so the only seeded reply is the unauthenticated session
  // probe (plus the public service list for the category pages). Any
  // other API call is unseeded and fails the test, exactly as above.
  const publicStatusRoutes = [
    "/access-denied",
    "/account-pending",
    "/account-suspended",
    "/customer/register",
    "/email-verification",
    "/maintenance",
    "/notification-preferences",
    "/offline",
    "/otp",
    "/otp-expired",
    "/phone-verification",
    "/reset-password",
    "/server-error",
    "/service-unavailable",
    "/session-expired",
    "/services/electrician",
    "/services/electrician/home-service",
  ];

  for (const route of publicStatusRoutes) {
    test(`public status route renders: ${route}`, async ({ page }) => {
      const signals = await installPreviewApi(page, (_method, path) => {
        if (path === "/api/v1/auth/me")
          return {
            status: 401,
            json: { error: { code: "AUTH_REQUIRED", message: "Sign in." } },
          };
        if (path === "/api/v1/services" || path === "/api/v1/providers")
          return { json: { items: [], pagination: { limit: 20, offset: 0, total: 0 } } };
        return undefined;
      });

      const response = await page.goto(route);
      expect(response?.ok()).toBe(true);
      await expect(page).toHaveURL(new RegExp(`${route}$`));
      // Hydration can lag on a cold preview server; allow the same
      // settle time the accessibility specs use before the clean check.
      await expect(page.locator("main h1").first()).toBeVisible({ timeout: 15_000 });
      await expectCleanSmoke(page, signals);
    });
  }
});
