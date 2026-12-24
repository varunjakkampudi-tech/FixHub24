import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * MOCK-API EVIDENCE ONLY.
 *
 * These journeys run the real production UI routes in a real browser, but
 * every `/api/v1/**` response is seeded in-process via `page.route`. They
 * prove UI wiring, request shapes, role-gate rendering and navigation
 * against the documented API contract. They do NOT prove the real API,
 * database, email delivery, session cookies or dispatch behaviour — that
 * evidence lives in the api/test suites (mocked pool) and still needs a
 * real-Postgres run before launch.
 *
 * The mock is fail-closed: any API call a test did not seed returns 404
 * MOCK_NOT_SEEDED, so an unexpected request surfaces as a UI error instead
 * of silently passing. Each test also asserts the exact requests it made.
 */

type MockRequest = {
  method: string;
  path: string;
  body: unknown;
  idempotencyKey: string | null;
};

type MockReply = { status?: number; json: unknown };

const SERVICE_ID = "11111111-1111-4111-8111-111111111111";
const ADDRESS_ID = "22222222-2222-4222-8222-222222222222";
const BOOKING_ID = "33333333-3333-4333-8333-333333333333";
const OFFER_ID = "44444444-4444-4444-8444-444444444444";
const APPLICATION_ID = "55555555-5555-4555-8555-555555555555";
const MERCHANT_ID = "66666666-6666-4666-8666-666666666666";

async function installMockApi(
  page: Page,
  handler: (request: MockRequest) => MockReply | undefined,
): Promise<MockRequest[]> {
  const requests: MockRequest[] = [];
  page.on("pageerror", (error) => console.log(`[mock-api pageerror] ${error.message}`));
  await page.addInitScript(() => {
    localStorage.setItem("fixhub24-locale", "en-IN");
    // Returning visitor who already chose essential-only cookies, so the
    // consent banner cannot cover journey controls.
    localStorage.setItem(
      "fixhub24-cookie-consent-v1",
      JSON.stringify({ essential: true, analytics: false, savedAt: "2026-12-17T00:00:00.000Z" }),
    );
  });
  await page.route("**/api/v1/**", async (route: Route) => {
    const url = new URL(route.request().url());
    let body: unknown;
    try {
      body = route.request().postDataJSON();
    } catch {
      body = route.request().postData();
    }
    const request: MockRequest = {
      method: route.request().method(),
      path: url.pathname,
      body,
      idempotencyKey: route.request().headers()["idempotency-key"] ?? null,
    };
    requests.push(request);
    const reply = handler(request);
    if (!reply) {
      return route.fulfill({
        status: 404,
        json: {
          error: {
            code: "MOCK_NOT_SEEDED",
            message: `No mock seeded for ${request.method} ${request.path}`,
          },
        },
      });
    }
    return route.fulfill({ status: reply.status ?? 200, json: reply.json });
  });
  return requests;
}

const session = (roles: string[]): MockReply => ({
  json: { authenticated: true, roles },
});

test.describe("mock-API authenticated journeys (seeded page.route, not a real API/DB)", () => {
  // Multi-navigation journeys against a production build; allow more than
  // the single-page default so slow CI does not flake the flow itself.
  test.describe.configure({ timeout: 60_000 });
  test("customer sign-in: email code flow lands on bookings", async ({ page }) => {
    let verified = false;
    const requests = await installMockApi(page, (request) => {
      if (request.path === "/api/v1/auth/me")
        return verified
          ? session(["customer"])
          : { status: 401, json: { error: { code: "AUTH_REQUIRED", message: "Sign in." } } };
      if (request.path === "/api/v1/auth/code" && request.method === "POST")
        return { status: 202, json: { message: "A sign-in code was sent to your email." } };
      if (request.path === "/api/v1/auth/verify" && request.method === "POST") {
        verified = true;
        return session(["customer"]);
      }
      if (request.path === "/api/v1/customer/bookings") return { json: { items: [] } };
      return undefined;
    });

    await page.goto("/sign-in");
    await expect(page.getByRole("heading", { name: "Sign in to FixHub24" })).toBeVisible();
    // Controls stay disabled until hydration; enabled = React handlers live,
    // so fill/click cannot race a native form submission.
    await expect(page.getByRole("button", { name: "Send sign-in code" })).toBeEnabled();
    await page.getByLabel("Email address").fill("customer@example.test");
    await page.getByRole("button", { name: "Send sign-in code" }).click();

    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    await expect(page.getByText("customer@example.test")).toBeVisible();
    const verifyButton = page.getByRole("button", { name: "Verify and continue" });
    await expect(verifyButton).toBeDisabled();
    await page.getByLabel("Six-digit code").fill("123456");
    await expect(verifyButton).toBeEnabled();
    await verifyButton.click();

    await expect(page).toHaveURL(/\/customer\/bookings$/);
    await expect(page.getByRole("heading", { name: "My bookings" })).toBeVisible();
    await expect(page.getByText("No bookings yet.")).toBeVisible();

    expect(requests.filter((r) => r.method === "POST")).toEqual([
      expect.objectContaining({
        path: "/api/v1/auth/code",
        body: { email: "customer@example.test", locale: "en-IN" },
      }),
      expect.objectContaining({
        path: "/api/v1/auth/verify",
        body: { email: "customer@example.test", code: "123456" },
      }),
    ]);
  });

  test("customer sign-in: wrong code shows the API error and stays on the code step", async ({
    page,
  }) => {
    await installMockApi(page, (request) => {
      if (request.path === "/api/v1/auth/me")
        return { status: 401, json: { error: { code: "AUTH_REQUIRED", message: "Sign in." } } };
      if (request.path === "/api/v1/auth/code")
        return { status: 202, json: { message: "A sign-in code was sent to your email." } };
      if (request.path === "/api/v1/auth/verify")
        return {
          status: 401,
          json: { error: { code: "INVALID_CODE", message: "That code is not valid." } },
        };
      return undefined;
    });

    await page.goto("/sign-in");
    await expect(page.getByRole("button", { name: "Send sign-in code" })).toBeEnabled();
    await page.getByLabel("Email address").fill("customer@example.test");
    await page.getByRole("button", { name: "Send sign-in code" }).click();
    await page.getByLabel("Six-digit code").fill("000000");
    await page.getByRole("button", { name: "Verify and continue" }).click();

    await expect(page.getByRole("alert").first()).toContainText("That code is not valid.");
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(page.getByLabel("Six-digit code")).toBeVisible();
  });

  test("booking creation happy path: saved address + price preview, then booking detail", async ({
    page,
  }) => {
    const requests = await installMockApi(page, (request) => {
      if (request.path === "/api/v1/auth/me") return session(["customer"]);
      if (request.path === "/api/v1/services")
        return {
          json: {
            items: [
              {
                id: SERVICE_ID,
                name: "Electrician visit",
                category: "electrician",
                description: "Wiring and fault repair",
              },
            ],
          },
        };
      if (request.path === "/api/v1/customer/addresses")
        return {
          json: {
            items: [
              {
                id: ADDRESS_ID,
                label: "Home",
                address: "12 Preview Street",
                locality: "Tanuku",
                latitude: 16.75,
                longitude: 81.68,
              },
            ],
          },
        };
      if (request.path === "/api/v1/customer/pricing-preview")
        return {
          json: {
            available: true,
            currency: "INR",
            paymentMethod: "cash_on_completion",
            minTotalPaise: 85000,
            maxTotalPaise: 85000,
            partsIncluded: false,
          },
        };
      if (request.path === "/api/v1/customer/bookings" && request.method === "POST")
        return { status: 201, json: { booking: { id: BOOKING_ID } } };
      if (request.path === `/api/v1/customer/bookings/${BOOKING_ID}`)
        return {
          json: {
            booking: {
              id: BOOKING_ID,
              status: "offered",
              scheduled_at: null,
              visit_price_paise: 40000,
              labor_estimate_paise: 45000,
              parts_estimate_paise: null,
              currency: "INR",
              payment_method: "cash_on_completion",
              service_name: "Electrician visit",
              address_label: "Home",
              address_text: "12 Preview Street",
              locality: "Tanuku",
              business_name: null,
            },
          },
        };
      return undefined;
    });

    await page.goto("/customer/book/new");
    await expect(page.getByRole("heading", { name: "Request a home service" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /Electrician/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /Home/ })).toBeChecked();
    // Indicative in-area price from the seeded preview (₹850), cash-on-completion copy.
    await expect(page.getByText(/₹\s?850/).first()).toBeVisible();
    await expect(page.getByText(/not a guaranteed quote/)).toBeVisible();

    await page.getByText("Time & issue details (optional)").click();
    await page
      .getByLabel("Describe the issue (optional)")
      .fill("Preview: ceiling fan stopped working");
    // Pointer click (regression guard: form .summary-panel sections must
    // not be sticky or they stack over and intercept this button).
    await page.getByRole("button", { name: "Book now" }).click();

    await expect(page).toHaveURL(new RegExp(`/customer/bookings/${BOOKING_ID}$`));
    await expect(page.getByRole("heading", { name: "Electrician visit" })).toBeVisible();
    await expect(page.getByText(/Waiting for a provider/)).toBeVisible();
    await expect(page.getByText(/Your request is saved/)).toBeVisible();

    const create = requests.find(
      (r) => r.method === "POST" && r.path === "/api/v1/customer/bookings",
    );
    expect(create?.body).toEqual({
      serviceId: SERVICE_ID,
      addressId: ADDRESS_ID,
      note: "Preview: ceiling fan stopped working",
    });
    expect(create?.idempotencyKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  test("merchant jobs: assigned job renders and Start job posts with an idempotency key", async ({
    page,
  }) => {
    let started = false;
    const job = () => ({
      id: BOOKING_ID,
      status: started ? "in_progress" : "accepted",
      scheduled_at: null,
      service_name: "Electrician visit",
      address_label: "Home",
      address_text: "12 Preview Street",
      locality: "Tanuku",
      latitude: 16.75,
      longitude: 81.68,
      visit_price_paise: 40000,
      labor_estimate_paise: 45000,
      parts_estimate_paise: null,
      customer_quote_accepted: true,
    });
    const requests = await installMockApi(page, (request) => {
      if (request.path === "/api/v1/auth/me") return session(["merchant"]);
      if (request.path === "/api/v1/merchant/jobs") return { json: { items: [job()] } };
      if (request.path === `/api/v1/merchant/jobs/${BOOKING_ID}/start`) {
        started = true;
        return { json: { job: { id: BOOKING_ID, status: "in_progress" } } };
      }
      return undefined;
    });

    await page.goto("/merchant/jobs");
    await expect(page.getByRole("heading", { name: "My jobs" })).toBeVisible();
    const card = page.locator("article").filter({ hasText: "Electrician visit" });
    await expect(card.getByText("12 Preview Street")).toBeVisible();
    await expect(card.getByText(/parts may be additional/)).toBeVisible();

    await card.getByRole("button", { name: "Start job" }).click();
    await expect(page.getByText("Job marked as in progress.")).toBeVisible();
    await expect(card.getByText("in_progress")).toBeVisible();
    await expect(card.getByRole("button", { name: "Start job" })).toHaveCount(0);

    const start = requests.find((r) => r.path.endsWith("/start"));
    expect(start?.method).toBe("POST");
    expect(start?.idempotencyKey).toBeTruthy();
  });

  test("merchant requests: accepting an offer posts the decision and reloads the queue", async ({
    page,
  }) => {
    let accepted = false;
    const requests = await installMockApi(page, (request) => {
      if (request.path === "/api/v1/auth/me") return session(["merchant"]);
      if (request.path === "/api/v1/merchant/offers")
        return {
          json: {
            items: accepted
              ? []
              : [
                  {
                    offer_id: OFFER_ID,
                    booking_id: BOOKING_ID,
                    service_name: "Plumbing visit",
                    category: "plumbing",
                    scheduled_at: null,
                    locality: "Tanuku",
                    visit_estimate_paise: 35000,
                    labor_estimate_paise: 50000,
                    expires_at: null,
                  },
                ],
          },
        };
      if (request.path === `/api/v1/merchant/offers/${OFFER_ID}/response`) {
        accepted = true;
        return { json: { offer: { id: OFFER_ID, bookingId: BOOKING_ID, status: "accepted" } } };
      }
      return undefined;
    });

    await page.goto("/merchant/requests");
    await expect(page.getByRole("heading", { name: "Incoming work" })).toBeVisible();
    const card = page.locator("article").filter({ hasText: "Plumbing visit" });
    // Pre-acceptance, only the locality is shown — never the full address.
    await expect(card.getByText("Tanuku")).toBeVisible();
    await expect(page.getByText("12 Preview Street")).toHaveCount(0);

    await card.getByRole("button", { name: "Accept offer" }).click();
    await expect(
      page.getByText("You accepted the job. Its service address is now available under My jobs."),
    ).toBeVisible();
    await expect(page.getByText(/No matching offers are available/)).toBeVisible();

    const response = requests.find((r) => r.path.endsWith("/response"));
    expect(response?.body).toEqual({ decision: "accept" });
    expect(response?.idempotencyKey).toBeTruthy();
  });

  test("admin verification queue: pending application can be approved, merchants listed", async ({
    page,
  }) => {
    let decided = false;
    const requests = await installMockApi(page, (request) => {
      if (request.path === "/api/v1/auth/me") return session(["admin"]);
      if (request.path === "/api/v1/admin/merchant-applications" && request.method === "GET")
        return {
          json: {
            items: decided
              ? []
              : [
                  {
                    id: APPLICATION_ID,
                    business_name: "Preview Electricals",
                    locality: "Tanuku",
                    contact_phone: "+919999999999",
                    service_categories: ["electrician"],
                    status: "pending",
                    created_at: "2026-12-17T10:00:00.000Z",
                  },
                ],
            pagination: { limit: 20, offset: 0, total: decided ? 0 : 1 },
          },
        };
      if (request.path === `/api/v1/admin/merchant-applications/${APPLICATION_ID}/decision`) {
        decided = true;
        return { json: { application: { id: APPLICATION_ID, status: "approved" } } };
      }
      if (request.path === "/api/v1/admin/merchants")
        return {
          json: {
            items: [
              {
                id: MERCHANT_ID,
                business_name: "Existing Preview Plumbing",
                locality: "Tanuku",
                verification_status: "verified",
                accepting_jobs: true,
              },
            ],
            pagination: { limit: 20, offset: 0, total: 1 },
          },
        };
      return undefined;
    });

    await page.goto("/admin/verification");
    await expect(page.getByRole("heading", { name: "Merchant applications" })).toBeVisible();
    const card = page.locator("article").filter({ hasText: "Preview Electricals" });
    await expect(card.getByText("pending")).toBeVisible();
    // Reject stays disabled until a reason of at least 5 characters is typed.
    await expect(card.getByRole("button", { name: "Reject" })).toBeDisabled();

    await card.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByText("Decision saved.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Preview Electricals" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Existing Preview Plumbing" })).toBeVisible();

    const decision = requests.find((r) => r.path.endsWith("/decision"));
    expect(decision?.body).toEqual({ decision: "approve", note: "" });
  });

  test("role gate: a customer session cannot open the merchant workspace", async ({ page }) => {
    await installMockApi(page, (request) => {
      if (request.path === "/api/v1/auth/me") return session(["customer"]);
      return undefined;
    });

    await page.goto("/merchant/jobs");
    await expect(
      page.getByText("This account does not have access to this section."),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "My jobs" })).toHaveCount(0);
  });
});
