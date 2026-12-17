import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// WCAG 2.1 A/AA automated checks on key public routes. Automated axe
// coverage complements, and does not replace, manual keyboard/screen-reader
// review (tracked in docs/PRODUCTION_CHECKLIST.md A11Y-01).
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
  test(`axe: no serious/critical violations on ${route}`, async ({ page }) => {
    await page.goto(route);
    await page.waitForLoadState("domcontentloaded");
    await page.locator("main, #main").first().waitFor({ state: "visible", timeout: 15000 });
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(
      blocking,
      blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`).join("\n"),
    ).toEqual([]);
  });
}
