import { expect, test } from "@playwright/test";

test("preview admin health reports observed probe outcomes without inventing dependency health", async ({
  baseURL,
  page,
}) => {
  expect(baseURL, "The fictional preview must be served on loopback").toMatch(
    /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/,
  );
  // Browser fixtures exercise UI reporting, not real dependency health.
  await page.route("**/health/live", (route) =>
    route.fulfill({ json: { status: "alive", mode: "local-demo" } }),
  );
  const requestId = "11111111-2222-4333-8444-555555555555";
  let readinessProbes = 0;
  await page.route("**/health/ready", (route) => {
    readinessProbes++;
    if (readinessProbes === 1) {
      return route.fulfill({
        status: 503,
        headers: { "x-request-id": requestId },
        json: { status: "not_ready", reason: "production_release_gates_unverified" },
      });
    }
    return route.fulfill({ json: { status: "ready", mode: "local-demo" } });
  });

  await page.addInitScript(() => {
    // Stored English choice: these specs assert English copy; the
    // first-visit English default is covered in locale-booking-continuity.
    localStorage.setItem("fixhub24-locale", "en-IN");
  });
  await page.goto("/demo");
  await page.getByRole("link", { name: /Admin \(Me\)/ }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await page.goto("/admin/health");
  await expect(page.getByRole("heading", { name: "API health checks" })).toBeVisible();
  const live = page.locator("article").filter({
    has: page.getByRole("heading", { name: "Process liveness", exact: true }),
  });
  const ready = page.locator("article").filter({
    has: page.getByRole("heading", { name: "Request readiness", exact: true }),
  });
  await expect(live.getByRole("status")).toHaveText(/alive.*local-demo/);
  await expect(ready.getByRole("alert")).toHaveText("Check unavailable.");
  await expect(ready.getByText(requestId)).toBeVisible();
  await expect(page.getByText(/200 OK \(Ready\)|PostGIS|Redlock/)).toHaveCount(0);

  await page.getByRole("button", { name: "Refresh checks", exact: true }).click();
  await expect(ready.getByRole("status")).toHaveText(/ready.*local-demo/);
  await expect(ready.getByText(requestId)).toHaveCount(0);
  expect(readinessProbes).toBe(2);
});
