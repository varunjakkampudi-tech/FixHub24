import { expect, test } from "@playwright/test";

test("demo booking retains details, selected address and acknowledgment when switching EN and TE", async ({
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL ?? "http://127.0.0.1:5173").origin;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/v1/auth/me" && route.request().method() === "GET") {
      return route.fulfill({ status: 404 }); // Deliberately use the fictional browser-only preview.
    }
    if (url.pathname.startsWith("/api/") || route.request().method() !== "GET") {
      return route.abort();
    }
    return route.continue();
  });
  await page.addInitScript(() => {
    sessionStorage.setItem("fixhub24-demo-persona", "sample-c1");
  });

  const problem = "SAMPLE circuit breaker trips";
  const street = "SAMPLE Locale Test Street";
  const main = page.getByRole("main");
  const footer = page.getByRole("contentinfo");
  const en = footer.getByRole("button", { name: "EN", exact: true });
  const te = footer.getByRole("button", { name: /^\p{Script=Telugu}+$/u });
  const next = () => main.getByRole("button", { name: "Continue", exact: true }).click();

  await page.goto("/customer/book/new");
  await expect(en).toHaveAttribute("aria-pressed", "true");
  await next();
  await main.getByRole("textbox", { name: "What needs attention?" }).fill(problem);
  await te.click();
  await expect(page).toHaveURL(/\/customer\/book\/details$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await expect(main.getByRole("textbox", { name: /\p{Script=Telugu}/u })).toHaveValue(problem);
  await en.click();
  await next();
  await next();

  await main.getByRole("button", { name: /load.*sample/i }).click();
  await main.getByRole("textbox", { name: "Building / street" }).fill(street);
  await main.getByRole("checkbox", { name: /^I confirm this SAMPLE address/ }).check();
  await main.getByRole("button", { name: "Save sample address" }).click();
  await expect(main.getByRole("button", { name: "Use this address" })).toBeVisible();
  const future = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  await main.locator("input[type=date]").fill(future);
  await main.getByRole("button", { name: /^Afternoon/ }).click();
  await next();

  const summary = main.locator("form");
  const consent = summary.getByRole("checkbox", {
    name: /I understand this is a demonstration|ఇది నమూనా అని/,
  });
  await expect(page).toHaveURL(/\/customer\/book\/review$/);
  await expect(consent).toHaveAccessibleName(/^I understand this is a demonstration/);
  await expect(consent).not.toBeChecked();
  await consent.check();
  await te.click();
  await expect(te).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await expect(page).toHaveURL(/\/customer\/book\/review$/);
  await expect(consent).toHaveAccessibleName(/\p{Script=Telugu}/u);
  await expect(consent).toBeChecked();
  await expect(summary.getByText(problem, { exact: false })).toBeVisible();
  await expect(summary.getByText(street, { exact: false })).toBeVisible();

  await en.click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(consent).toHaveAccessibleName(/^I understand this is a demonstration/);
  await expect(consent).toBeChecked();
  await expect(summary.getByText(problem, { exact: false })).toBeVisible();
  await expect(summary.getByText(street, { exact: false })).toBeVisible();
});
