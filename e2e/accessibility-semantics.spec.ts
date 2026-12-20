import { test, expect, type Page } from "@playwright/test";

// Automated document-semantics evidence for key public routes: heading
// order, landmarks, current-page marking, document language, duplicate
// ids, positive tabindex values, and tabbable elements hidden from
// assistive technology. This complements the axe checks in
// e2e/accessibility.spec.ts and the keyboard/zoom checks in
// e2e/accessibility-keyboard.spec.ts. It is NOT a manual screen-reader
// pass; that stays tracked separately and is not claimed here.

const routes = [
  "/",
  "/services",
  "/sign-in",
  "/help",
  "/faq",
  "/contact",
  "/pricing",
  "/how-it-works",
  "/accessibility",
  "/search",
];

async function seed(page: Page, locale = "en-IN") {
  await page.addInitScript((value) => {
    window.localStorage.setItem("fixhub24-locale", value);
    window.localStorage.setItem("fixhub24-cookie-consent-v1", "essential");
  }, locale);
}

async function gotoReady(page: Page, route: string) {
  await page.goto(route);
  await page.waitForLoadState("domcontentloaded");
  await page.locator("main").first().waitFor({ state: "visible", timeout: 15000 });
  await page.locator("main h1").first().waitFor({ state: "visible", timeout: 15000 });
}

type Semantics = {
  lang: string;
  mainCount: number;
  visibleH1Count: number;
  headingLevels: number[];
  navNames: string[];
  duplicateIds: string[];
  positiveTabindex: string[];
  tabbableInAriaHidden: string[];
};

async function collectSemantics(page: Page): Promise<Semantics> {
  return page.evaluate(() => {
    const isVisible = (el: Element) => {
      const style = window.getComputedStyle(el);
      return (
        style.display !== "none" && style.visibility !== "hidden" && el.getClientRects().length > 0
      );
    };
    const describe = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}`;
    const mains = new Set(document.querySelectorAll('main, [role="main"]'));
    const main = document.querySelector("main");
    const headings = main
      ? [...main.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter(isVisible)
      : [];
    const navs = [...new Set(document.querySelectorAll('nav, [role="navigation"]'))].filter(
      isVisible,
    );
    const navNames = navs.map((nav) => {
      const labelledBy = nav.getAttribute("aria-labelledby");
      const fromRefs = labelledBy
        ? labelledBy
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
            .filter(Boolean)
            .join(" ")
        : "";
      return (nav.getAttribute("aria-label")?.trim() || fromRefs).trim();
    });
    const idCounts = new Map<string, number>();
    for (const el of document.querySelectorAll("[id]")) {
      if (el.id) idCounts.set(el.id, (idCounts.get(el.id) ?? 0) + 1);
    }
    const duplicateIds = [...idCounts.entries()]
      .filter(([, count]) => count > 1)
      .map(([id, count]) => `${id} x${count}`);
    const positiveTabindex = [...document.querySelectorAll("[tabindex]")]
      .filter((el) => Number(el.getAttribute("tabindex")) > 0)
      .map((el) => `${describe(el)}[tabindex="${el.getAttribute("tabindex")}"]`);
    const tabbableSelector =
      'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';
    const tabbableInAriaHidden = [...document.querySelectorAll(tabbableSelector)]
      .filter((el) => {
        if (!isVisible(el)) return false;
        if ((el as HTMLButtonElement).disabled) return false;
        const tabindex = el.getAttribute("tabindex");
        if (tabindex !== null && Number(tabindex) < 0) return false;
        if (el instanceof HTMLInputElement && el.type === "hidden") return false;
        return el.closest('[aria-hidden="true"]') !== null;
      })
      .map(describe);
    return {
      lang: document.documentElement.lang,
      mainCount: mains.size,
      visibleH1Count: headings.filter((h) => h.tagName === "H1").length,
      headingLevels: headings.map((h) => Number(h.tagName.slice(1))),
      navNames,
      duplicateIds,
      positiveTabindex,
      tabbableInAriaHidden,
    };
  });
}

for (const route of routes) {
  test(`semantics: heading order, landmarks and ids on ${route}`, async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name === "demo-fixture",
      "Production routes only; the demo fixture build is covered separately.",
    );
    await seed(page);
    await gotoReady(page, route);
    const semantics = await collectSemantics(page);

    expect(semantics.lang, `${route}: document lang`).toMatch(/^en/i);
    expect(semantics.mainCount, `${route}: exactly one main landmark`).toBe(1);
    expect(semantics.visibleH1Count, `${route}: exactly one visible h1 in main`).toBe(1);
    expect(semantics.headingLevels[0], `${route}: first heading in main is the h1`).toBe(1);
    for (let i = 1; i < semantics.headingLevels.length; i += 1) {
      const previous = semantics.headingLevels[i - 1];
      const current = semantics.headingLevels[i];
      expect(
        current - previous,
        `${route}: heading level jumps h${previous} -> h${current} at position ${i} ` +
          `in [${semantics.headingLevels.join(", ")}]`,
      ).toBeLessThanOrEqual(1);
    }
    if (semantics.navNames.length > 1) {
      expect(
        semantics.navNames.filter((name) => name.length === 0),
        `${route}: every navigation landmark needs an accessible name ` +
          `(found ${JSON.stringify(semantics.navNames)})`,
      ).toEqual([]);
    }
    expect(semantics.duplicateIds, `${route}: duplicate id attributes`).toEqual([]);
    expect(semantics.positiveTabindex, `${route}: tabindex greater than 0`).toEqual([]);
    expect(
      semantics.tabbableInAriaHidden,
      `${route}: tabbable elements inside aria-hidden subtrees`,
    ).toEqual([]);
  });
}

for (const route of ["/services", "/help"]) {
  test(`semantics: current page is marked on ${route}`, async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name === "demo-fixture",
      "Production routes only; the demo fixture build is covered separately.",
    );
    await seed(page);
    await gotoReady(page, route);
    await expect(
      page.locator('[aria-current="page"]').first(),
      `${route}: at least one element carries aria-current="page"`,
    ).toBeAttached();
  });
}

test("semantics: Telugu locale sets document language on /", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name === "demo-fixture",
    "Production routes only; the demo fixture build is covered separately.",
  );
  await seed(page, "te-IN");
  await gotoReady(page, "/");
  const lang = await page.evaluate(() => document.documentElement.lang);
  expect(lang, "document lang for the te-IN locale").toMatch(/^te/i);
  await expect(page.locator("main h1").first()).toBeVisible();
});
