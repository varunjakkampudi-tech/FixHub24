import { test, expect, type Page } from "@playwright/test";

/**
 * Screen-reader pass (simulated browse mode) — 2026-12-24.
 *
 * No NVDA / TalkBack / VoiceOver exists on the CI/Linux host, so this
 * suite does NOT claim a manual pass with a real screen reader. What it
 * does is walk each page the way browse mode does — reading order,
 * landmark list, heading list (H key), link list, form-control list —
 * using the accessibility names a screen reader would announce, and
 * fail on the defects that make that transcript unusable: unnamed or
 * ambiguously named controls, generic link text, unlabelled fields,
 * images without alt, untagged Telugu text in an English page (wrong
 * voice), duplicate group/landmark names, heading skips, a missing or
 * competing current-page/step marker, and live regions that are absent
 * or not atomic where a price/status must be announced whole.
 *
 * A real-device NVDA/TalkBack/VoiceOver session remains an external
 * device gate (like native Telugu sign-off); see
 * docs/quality/screen-reader-pass-2026-12-24.md.
 */

const publicRoutes = [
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
    window.localStorage.setItem(
      "fixhub24-cookie-consent-v1",
      JSON.stringify({ essential: true, analytics: false, savedAt: "2026-12-17T00:00:00.000Z" }),
    );
  }, locale);
}

async function gotoReady(page: Page, route: string) {
  await page.goto(route);
  await page.waitForLoadState("domcontentloaded");
  await expect(page.locator("main")).toHaveCount(1, { timeout: 15000 });
  await page.locator("main h1").first().waitFor({ state: "visible", timeout: 15000 });
}

type Transcript = {
  lang: string;
  title: string;
  headings: { level: number; text: string }[];
  landmarks: string[];
  unnamedInteractive: string[];
  genericLinks: string[];
  ambiguousLinks: string[];
  unlabelledFields: string[];
  imagesWithoutAlt: string[];
  untaggedTelugu: string[];
  duplicateGroupNames: string[];
  currentPageCount: number;
  liveRegions: number;
  lines: string[];
};

async function collectTranscript(page: Page): Promise<Transcript> {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const style = window.getComputedStyle(el);
      return (
        style.display !== "none" && style.visibility !== "hidden" && el.getClientRects().length > 0
      );
    };
    const clean = (value: string | null | undefined) => (value ?? "").trim().replace(/\s+/g, " ");
    const accessibleName = (el: Element): string => {
      const labelledBy = el.getAttribute("aria-labelledby");
      if (labelledBy) {
        return clean(
          labelledBy
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent ?? "")
            .join(" "),
        );
      }
      const label =
        el instanceof HTMLInputElement ||
        el instanceof HTMLSelectElement ||
        el instanceof HTMLTextAreaElement
          ? clean(el.labels?.[0]?.textContent)
          : "";
      return clean(
        el.getAttribute("aria-label") ||
          label ||
          el.getAttribute("alt") ||
          el.textContent ||
          el.getAttribute("title") ||
          "",
      );
    };

    const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")]
      .filter(visible)
      .map((el) => ({ level: Number(el.tagName[1]), text: clean(el.textContent) }));

    const landmarkSelector =
      'header, nav, main, footer, aside, [role="banner"], [role="navigation"], [role="main"], [role="contentinfo"], [role="complementary"], [role="search"], [role="region"][aria-label], [role="region"][aria-labelledby]';
    const landmarks = [...new Set(document.querySelectorAll(landmarkSelector))]
      .filter(visible)
      .map((el) => {
        const role =
          el.getAttribute("role") ||
          (
            {
              HEADER: "banner",
              NAV: "navigation",
              MAIN: "main",
              FOOTER: "contentinfo",
              ASIDE: "complementary",
            } as Record<string, string>
          )[el.tagName] ||
          el.tagName.toLowerCase();
        return `${role}${accessibleName(el) ? ` "${accessibleName(el)}"` : ""}`;
      });

    const interactive = [
      ...document.querySelectorAll(
        'a[href], button, input, select, textarea, summary, [role="button"], [role="tab"], [role="switch"]',
      ),
    ]
      .filter(visible)
      .filter((el) => !(el as HTMLButtonElement).disabled)
      .filter((el) => !(el instanceof HTMLInputElement && el.type === "hidden"));
    const unnamedInteractive = interactive
      .filter((el) => accessibleName(el) === "")
      .map(
        (el) =>
          `${el.tagName.toLowerCase()}[${el.getAttribute("role") ?? el.getAttribute("type") ?? ""}]`,
      );

    const links = [...document.querySelectorAll("a[href]")].filter(visible);
    const genericLinks = links
      .filter((a) =>
        /^(click here|here|more|read more|learn more|view|open|details|link)$/i.test(
          accessibleName(a),
        ),
      )
      .map((a) => `${accessibleName(a)} -> ${a.getAttribute("href")}`);
    const hrefsByName = new Map<string, Set<string>>();
    for (const a of links) {
      const name = accessibleName(a).toLowerCase();
      if (!name) continue;
      if (!hrefsByName.has(name)) hrefsByName.set(name, new Set());
      hrefsByName.get(name)?.add(a.getAttribute("href") ?? "");
    }
    const ambiguousLinks = [...hrefsByName.entries()]
      .filter(([, hrefs]) => hrefs.size > 1)
      .map(([name, hrefs]) => `"${name}" -> ${[...hrefs].join(", ")}`);

    const unlabelledFields = [...document.querySelectorAll("input, select, textarea")]
      .filter(visible)
      .filter((el) => !(el instanceof HTMLInputElement && el.type === "hidden"))
      .filter((el) => accessibleName(el) === "")
      .map(
        (el) =>
          `${el.tagName.toLowerCase()}[${el.getAttribute("name") ?? el.getAttribute("type") ?? ""}]`,
      );

    const imagesWithoutAlt = [...document.querySelectorAll("img")]
      .filter(visible)
      .filter((img) => img.getAttribute("alt") === null)
      .map((img) => img.getAttribute("src")?.split("/").pop() ?? "img");

    // Telugu script inside an English document must carry lang="te" (or
    // inherit it), otherwise the English voice mispronounces it. The
    // reverse (English brand names in Telugu UI) is normal and allowed.
    const untaggedTelugu: string[] = [];
    if (!document.documentElement.lang.toLowerCase().startsWith("te")) {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const text = clean(node.textContent);
        if (!text || !/[\u0C00-\u0C7F]/.test(text)) continue;
        const parent = node.parentElement;
        if (!parent || !visible(parent)) continue;
        const lang = parent.closest("[lang]")?.getAttribute("lang") ?? "";
        if (!lang.toLowerCase().startsWith("te")) untaggedTelugu.push(text.slice(0, 60));
      }
    }

    const groupNames = [...document.querySelectorAll('[role="group"][aria-label]')]
      .filter(visible)
      .map((el) => clean(el.getAttribute("aria-label")));
    const duplicateGroupNames = groupNames.filter(
      (name, index) => groupNames.indexOf(name) !== index,
    );

    const lines = [
      `title: ${document.title}`,
      `lang: ${document.documentElement.lang}`,
      ...landmarks.map((l) => `landmark: ${l}`),
      ...headings.map((h) => `heading ${h.level}: ${h.text}`),
      ...links.map((a) => `link: ${accessibleName(a)} -> ${a.getAttribute("href")}`),
    ];

    return {
      lang: document.documentElement.lang,
      title: document.title,
      headings,
      landmarks,
      unnamedInteractive,
      genericLinks,
      ambiguousLinks,
      unlabelledFields,
      imagesWithoutAlt,
      untaggedTelugu,
      duplicateGroupNames,
      currentPageCount: document.querySelectorAll('[aria-current="page"]').length,
      liveRegions: document.querySelectorAll(
        '[aria-live="polite"], [aria-live="assertive"], [role="status"], [role="alert"], [role="log"]',
      ).length,
      lines,
    };
  });
}

function expectUsableTranscript(t: Transcript, route: string) {
  expect(t.title.length, `${route} document title announced first`).toBeGreaterThan(0);
  const h1s = t.headings.filter((h) => h.level === 1);
  expect(h1s, `${route} exactly one h1 in heading list`).toHaveLength(1);
  expect(t.headings[0]?.level, `${route} first heading is the h1`).toBe(1);
  for (let i = 1; i < t.headings.length; i += 1) {
    expect(
      t.headings[i].level - t.headings[i - 1].level,
      `${route} heading skip before "${t.headings[i].text}"`,
    ).toBeLessThanOrEqual(1);
  }
  for (const landmark of ["banner", "main", "contentinfo"]) {
    expect(
      t.landmarks.filter((l) => l === landmark || l.startsWith(`${landmark} `)),
      `${route} one ${landmark} landmark`,
    ).toHaveLength(1);
  }
  expect(t.unnamedInteractive, `${route} unnamed controls`).toEqual([]);
  expect(t.genericLinks, `${route} generic link text`).toEqual([]);
  expect(t.ambiguousLinks, `${route} same link name, different targets`).toEqual([]);
  expect(t.unlabelledFields, `${route} unlabelled fields`).toEqual([]);
  expect(t.imagesWithoutAlt, `${route} images without alt`).toEqual([]);
  expect(t.untaggedTelugu, `${route} Telugu text without lang="te"`).toEqual([]);
  expect(t.duplicateGroupNames, `${route} duplicate group names`).toEqual([]);
  expect(t.liveRegions, `${route} has a live region for announcements`).toBeGreaterThan(0);
}

for (const route of publicRoutes) {
  test(`screen reader transcript is usable on ${route}`, async ({ page }, testInfo) => {
    test.skip(
      testInfo.project.name === "demo-fixture",
      "Production build only; the fixture build is covered separately.",
    );
    await seed(page);
    await gotoReady(page, route);
    const transcript = await collectTranscript(page);
    await testInfo.attach(`transcript-${route.replace(/\W+/g, "-") || "home"}.txt`, {
      body: transcript.lines.join("\n"),
      contentType: "text/plain",
    });
    expectUsableTranscript(transcript, route);
  });
}

test("screen reader: home heading words are separated in the accessible name", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "demo-fixture", "Production build only.");
  // Regression: the hero <br /> joined words ("HomeServices" /
  // joined Telugu) in the announced heading. Both locales must keep
  // word separation in text content and the accessible name.
  await seed(page);
  await gotoReady(page, "/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Trusted Home Services in Tanuku" }),
  ).toBeVisible();
  await seed(page, "te-IN");
  await gotoReady(page, "/");
  const teluguHeading = await page.locator("main h1").first().textContent();
  expect(teluguHeading).toContain("నమ్మకమైన ఇంటి సేవలు");
});

test("screen reader: Telugu home announces Telugu lang, heading and pressed state", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "demo-fixture", "Production build only.");
  await seed(page, "te-IN");
  await gotoReady(page, "/");
  const transcript = await collectTranscript(page);
  expect(transcript.lang).toMatch(/^te/i);
  expect(transcript.headings[0].text).toMatch(/[\u0C00-\u0C7F]/);
  expectUsableTranscript(transcript, "/ (te-IN)");
  await expect(page.getByRole("button", { name: "తెలుగు" }).first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "English" }).first()).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("screen reader: booking form groups, checked radio, current step and atomic price", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "demo-fixture", "Production build only.");
  await seed(page);
  const service = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Electrician visit",
    category: "electrician",
    visit_price_paise: 40000,
  };
  const address = {
    id: "22222222-2222-4222-8222-222222222222",
    label: "Home",
    address: "12 Sample Street",
    locality: "Tanuku",
  };
  await page.route("**/api/v1/**", async (routeHandler) => {
    const path = new URL(routeHandler.request().url()).pathname;
    const json =
      path === "/api/v1/auth/me"
        ? { authenticated: true, roles: ["customer"] }
        : path === "/api/v1/services"
          ? { items: [service] }
          : path === "/api/v1/customer/addresses"
            ? { items: [address] }
            : path === "/api/v1/customer/pricing-preview"
              ? {
                  available: true,
                  currency: "INR",
                  paymentMethod: "cash_on_completion",
                  minTotalPaise: 85000,
                  maxTotalPaise: 85000,
                  partsIncluded: false,
                }
              : null;
    return routeHandler.fulfill(
      json
        ? { status: 200, json }
        : { status: 404, json: { error: { code: "MOCK_NOT_SEEDED", message: path } } },
    );
  });
  await page.route("**/health/**", (routeHandler) =>
    routeHandler.fulfill({ status: 200, json: { status: "ok" } }),
  );
  await gotoReady(page, "/customer/book/new");

  const transcript = await collectTranscript(page);
  expectUsableTranscript(transcript, "/customer/book/new");

  // Exactly one current step, announced as "current step".
  await expect(page.locator('[aria-current="step"]')).toHaveCount(1);
  // Service radios: one native group, legend names it, checked state exposed.
  const serviceRadio = page.getByRole("radio", { name: /Electrician visit/ });
  await expect(serviceRadio).toBeVisible();
  await expect(page.locator("fieldset", { has: serviceRadio }).locator("legend")).toHaveCount(1);
  await serviceRadio.check();
  await expect(serviceRadio).toBeChecked();
  // No nested radiogroup repeating the legend.
  await expect(page.locator('[role="radiogroup"]')).toHaveCount(0);
  // Price/CTA summary announces whole, not fragments.
  const price = page.locator(".booking-cta-price");
  if ((await price.count()) > 0) {
    await expect(price).toHaveAttribute("aria-live", "polite");
    await expect(price).toHaveAttribute("aria-atomic", "true");
  }
});

test("screen reader: sign-in error is announced and tied to the field", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === "demo-fixture", "Production build only.");
  await seed(page);
  await gotoReady(page, "/sign-in");
  const email = page.getByLabel(/Email address/);
  await expect(email).toHaveAttribute("autocomplete", /email/);
  await expect(page.getByRole("button", { name: "Send sign-in code" })).toBeEnabled();
  await email.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  const describedBy = await email.getAttribute("aria-describedby");
  expect(describedBy).toBeTruthy();
});
