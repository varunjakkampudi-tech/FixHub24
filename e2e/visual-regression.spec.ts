import { test, expect } from "@playwright/test";

// Visual-regression baselines for key public routes on the production
// build (fail-closed shell, no demo data). Baselines live beside this
// spec in visual-regression.spec.ts-snapshots/ per project
// (chromium + mobile-chromium). Regenerate only after an intentional UI
// change, against a fresh production build:
//   npm run build && npx playwright test e2e/visual-regression.spec.ts --update-snapshots
// Animations/caret and the diff tolerance are set in playwright.config.ts.
const routes: Array<[string, string]> = [
  ["home", "/"],
  ["services", "/services"],
  ["pricing", "/pricing"],
  ["help", "/help"],
  ["sign-in", "/sign-in"],
];

for (const [name, route] of routes) {
  test(`visual: ${name} (${route})`, async ({ page }) => {
    await page.goto(route);
    await page.waitForLoadState("domcontentloaded");
    await page.locator("main, #main").first().waitFor({ state: "visible", timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
  });
}
