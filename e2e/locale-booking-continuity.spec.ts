import { expect, test } from "@playwright/test";

// Flake root causes fixed here (no arbitrary sleeps; every step waits on
// observable state):
// 1. The fixed cookie-consent banner (bottom, z-50) could cover the footer
//    EN/TE toggle depending on scroll position, so toggle clicks were
//    intermittently intercepted. Seed an essential-only choice up front,
//    like mock-api-journeys.spec.ts does.
// 2. Saving the sample address is async (demo.act), but the old assertion
//    ("Use this address" visible) could already pass from a pre-existing
//    address card before the save landed. Continue then hit step-3
//    validation (no selected address yet) and never reached review. Now we
//    wait for the selected-address confirmation line with the new street,
//    which only renders after the save updates the draft.
// 3. Consecutive Continue clicks had no navigation assertion between them,
//    so the second click could land on the previous step's button. Each
//    step now asserts its URL before continuing, and each locale toggle
//    asserts aria-pressed + <html lang> before the next interaction.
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
    localStorage.setItem("fixhub24-locale", "en-IN");
    localStorage.setItem(
      "fixhub24-cookie-consent-v1",
      JSON.stringify({ essential: true, analytics: false, savedAt: "2026-12-17T00:00:00.000Z" }),
    );
  });

  const problem = "SAMPLE circuit breaker trips";
  const street = "SAMPLE Locale Test Street";
  const main = page.getByRole("main");
  const footer = page.getByRole("contentinfo");
  const en = footer.getByRole("button", { name: "English", exact: true });
  const te = footer.getByRole("button", { name: /^\p{Script=Telugu}+$/u });
  const continueButton = main.getByRole("button", { name: "Continue", exact: true });

  await page.goto("/customer/book/new");
  await expect(en).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  // Wait for the demo booking form itself (session check resolved), not
  // just the shell/footer that renders during "checking".
  await expect(continueButton).toBeVisible();
  await continueButton.click();
  await expect(page).toHaveURL(/\/customer\/book\/details$/);

  await main.getByRole("textbox", { name: "What needs attention?" }).fill(problem);
  await te.click();
  await expect(te).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/\/customer\/book\/details$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await expect(main.getByRole("textbox", { name: /\p{Script=Telugu}/u })).toHaveValue(problem);

  await en.click();
  await expect(en).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(main.getByRole("textbox", { name: "What needs attention?" })).toHaveValue(problem);
  await continueButton.click();
  await expect(page).toHaveURL(/\/customer\/book\/photos$/);
  await continueButton.click();
  await expect(page).toHaveURL(/\/customer\/book\/schedule$/);

  await main.getByRole("button", { name: /load.*sample/i }).click();
  await main.getByRole("textbox", { name: "Building / street" }).fill(street);
  const addressConsent = main.getByRole("checkbox", {
    name: /^I confirm this SAMPLE address/,
  });
  await addressConsent.check();
  const saveAddress = main.getByRole("button", { name: "Save sample address" });
  await saveAddress.click();
  // Deterministic save completion: the selected-address line only appears
  // once the async save has written the address into the draft, and the
  // editor resets its consent checkbox (disabling Save) in the same update.
  await expect(main.getByText(new RegExp(`✓.*${street}`))).toBeVisible();
  await expect(addressConsent).not.toBeChecked();
  await expect(saveAddress).toBeDisabled();

  // Local calendar date two days out; a UTC ISO slice can be off by one day
  // near midnight in IST and make the booking date invalid.
  const futureDate = new Date();
  futureDate.setDate(futureDate.getDate() + 2);
  const future = [
    futureDate.getFullYear(),
    String(futureDate.getMonth() + 1).padStart(2, "0"),
    String(futureDate.getDate()).padStart(2, "0"),
  ].join("-");
  await main.locator("input[type=date]").fill(future);
  const afternoon = main.getByRole("button", { name: /^Afternoon/ });
  await afternoon.click();
  await expect(afternoon).toHaveAttribute("aria-pressed", "true");
  await continueButton.click();
  await expect(page).toHaveURL(/\/customer\/book\/review$/);

  const summary = main.locator("form");
  // The review form has exactly one checkbox (the acknowledgment). Locate it
  // structurally: a name-based locator re-resolves after the locale switch,
  // so any wording change in either locale silently breaks the match.
  // The accessible name itself is asserted explicitly in both locales below.
  const consent = summary.getByRole("checkbox");
  await expect(consent).toHaveCount(1);
  await expect(consent).toHaveAccessibleName(/^I understand this is a demonstration/);
  await expect(consent).not.toBeChecked();
  await consent.check();
  await te.click();
  await expect(te).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await expect(page).toHaveURL(/\/customer\/book\/review$/);
  await expect(consent).toHaveAccessibleName(/^ఇది నమూనా.*నాకు తెలుసు\.?$/u);
  await expect(consent).toBeChecked();
  await expect(summary.getByText(problem, { exact: false })).toBeVisible();
  await expect(summary.getByText(street, { exact: false })).toBeVisible();

  await en.click();
  await expect(en).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(consent).toHaveAccessibleName(/^I understand this is a demonstration/);
  await expect(consent).toBeChecked();
  await expect(summary.getByText(problem, { exact: false })).toBeVisible();
  await expect(summary.getByText(street, { exact: false })).toBeVisible();
});

test("first visit starts in English; the Telugu toggle choice persists", async ({ page }) => {
  // No stored preference seeded: English (en-IN) default must apply.
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const banner = page.getByRole("banner");
  const te = banner.getByRole("button", { name: "తెలుగు", exact: true });
  const en = banner.getByRole("button", { name: "English", exact: true });
  await expect(en).toHaveAttribute("aria-pressed", "true");
  await expect(te).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => localStorage.getItem("fixhub24-locale"))).toBeNull();

  await te.click();
  await expect(te).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  expect(await page.evaluate(() => localStorage.getItem("fixhub24-locale"))).toBe("te-IN");

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await expect(
    page.getByRole("banner").getByRole("button", { name: "తెలుగు", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});
