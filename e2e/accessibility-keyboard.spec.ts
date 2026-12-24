import { test, expect, type Page, type TestInfo } from "@playwright/test";

/**
 * Automated keyboard / reflow evidence (Playwright, real Chromium).
 *
 * Honest scope: this proves tab order, visible focus, skip link, landmarks,
 * Enter/Space activation, Escape dismissal and 200%-zoom-equivalent reflow
 * on representative routes. It is NOT a manual screen-reader pass and does
 * not claim one (manual review stays tracked separately); axe coverage
 * lives in accessibility.spec.ts.
 *
 * Projects (playwright.config.ts): chromium + mobile-chromium run against
 * the production build (5173, fail-closed, no demo UI); demo-fixture runs
 * the same file against the explicit fixture build (5174) for the demo
 * booking route and preview-persona entry. Tests gate on project name so
 * each surface is only asserted where it legitimately exists.
 */
const isDemo = (info: TestInfo) => info.project.name === "demo-fixture";

async function seed(page: Page, opts: { persona?: string; locale?: string } = {}) {
  await page.addInitScript(
    ({ persona, locale }) => {
      localStorage.setItem("fixhub24-locale", locale);
      localStorage.setItem(
        "fixhub24-cookie-consent-v1",
        JSON.stringify({ essential: true, analytics: false, savedAt: "2026-12-17T00:00:00.000Z" }),
      );
      if (persona) sessionStorage.setItem("fixhub24-demo-persona", persona);
      else sessionStorage.removeItem("fixhub24-demo-persona");
    },
    { persona: opts.persona ?? "", locale: opts.locale ?? "en-IN" },
  );
}

async function gotoReady(page: Page, route: string) {
  await page.goto(route);
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByRole("main").getByRole("heading", { level: 1 }).first()).toBeVisible();
}

type FocusInfo = {
  tag: string;
  label: string;
  inMain: boolean;
  visible: boolean;
  focusIndicator: boolean;
};

async function focusInfo(page: Page): Promise<FocusInfo> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) {
      return { tag: "BODY", label: "", inMain: false, visible: false, focusIndicator: false };
    }
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    // The search box draws its ring on the wrapper via :focus-within.
    const wrap = el.closest(".search-box");
    const wrapStyle = wrap ? getComputedStyle(wrap) : null;
    const outline = (s: CSSStyleDeclaration | null) =>
      !!s && s.outlineStyle !== "none" && Number.parseFloat(s.outlineWidth) >= 2;
    return {
      tag: el.tagName,
      label: (el.getAttribute("aria-label") || el.textContent || "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 60),
      inMain: !!el.closest("main"),
      visible:
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== "hidden" &&
        style.display !== "none",
      focusIndicator: outline(style) || outline(wrapStyle) || style.boxShadow !== "none",
    };
  });
}

/**
 * Landmarks + skip link + tab order with visible focus, shared by the
 * representative routes. Asserts focus never falls back to <body> mid-order,
 * every stop is visible with a focus indicator, and keyboard focus reaches
 * main-content controls without a trap.
 */
async function assertKeyboardRoute(page: Page, route: string) {
  await gotoReady(page, route);

  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("contentinfo")).toHaveCount(1);
  expect(await page.getByRole("navigation").count()).toBeGreaterThan(0);

  // First Tab stop is the skip link, visible on focus with an indicator.
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  const skipFocus = await focusInfo(page);
  expect(skipFocus.focusIndicator, "skip link focus indicator").toBe(true);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  // Activating the skip link must move the sequential focus position
  // into main: the next Tab lands on a main-content control, not back
  // in the header.
  await page.keyboard.press("Tab");
  const afterSkip = await focusInfo(page);
  expect(
    afterSkip.inMain,
    `Tab after skip link on ${route} landed on ${afterSkip.tag} "${afterSkip.label}"`,
  ).toBe(true);

  // Fresh tab order from the top of the document.
  await gotoReady(page, route);
  const stops: FocusInfo[] = [];
  for (let i = 0; i < 30 && !stops.some((s) => s.inMain); i++) {
    await page.keyboard.press("Tab");
    stops.push(await focusInfo(page));
  }
  expect(stops.length, `tab stops before main on ${route}`).toBeGreaterThan(2);
  for (const [i, stop] of stops.entries()) {
    expect(stop.tag, `tab stop ${i} on ${route} lost focus to body`).not.toBe("BODY");
    expect(stop.visible, `tab stop ${i} (${stop.label}) on ${route} not visible`).toBe(true);
    expect(
      stop.focusIndicator,
      `tab stop ${i} (${stop.tag} "${stop.label}") on ${route} has no visible focus indicator`,
    ).toBe(true);
  }
  expect(
    stops.some((s) => s.inMain),
    `keyboard focus never reached main content on ${route}: ${stops.map((s) => s.label).join(" > ")}`,
  ).toBe(true);
  // No immediate focus trap / duplicate consecutive stop.
  for (let i = 1; i < stops.length; i++) {
    expect(
      `${stops[i]?.tag}:${stops[i]?.label}`,
      `consecutive duplicate tab stop on ${route}`,
    ).not.toBe(`${stops[i - 1]?.tag}:${stops[i - 1]?.label}`);
  }
}

for (const route of ["/", "/services", "/sign-in"]) {
  test(`keyboard: skip link, landmarks, tab order and visible focus on ${route}`, async ({
    page,
  }, info) => {
    test.skip(isDemo(info), "production routes run on chromium/mobile projects");
    await seed(page);
    await assertKeyboardRoute(page, route);
  });
}

test("keyboard: Enter activates a link and Space activates locale buttons", async ({
  page,
}, info) => {
  test.skip(isDemo(info), "production routes run on chromium/mobile projects");
  await seed(page);
  await gotoReady(page, "/");

  // Space on the Telugu locale toggle (header), then back to English.
  const te = page.getByRole("banner").getByRole("button", { name: /^\p{Script=Telugu}+$/u });
  await te.focus();
  await page.keyboard.press("Space");
  await expect(te).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  const en = page.getByRole("banner").getByRole("button", { name: "English", exact: true });
  await en.focus();
  await page.keyboard.press("Space");
  await expect(en).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  // Enter on a visible Services link navigates.
  const services = page
    .getByRole("link", { name: "Services", exact: true })
    .filter({ visible: true })
    .first();
  await services.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/services$/);
  const heading = page.getByRole("main").getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  // SPA navigation moves focus to the new page heading and announces
  // that heading via the polite live region (the document title is the
  // same site-wide string on every route, so it cannot be the cue).
  await expect(heading).toBeFocused();
  const headingText = (await heading.textContent())?.trim() ?? "";
  expect(headingText.length).toBeGreaterThan(0);
  await expect(page.locator('[role="status"][aria-live="polite"].sr-only')).toHaveText(headingText);
});

test("keyboard: sign-in form is operable and reports validation without a pointer", async ({
  page,
}, info) => {
  test.skip(isDemo(info), "production routes run on chromium/mobile projects");
  await seed(page);
  await gotoReady(page, "/sign-in");
  const email = page.getByLabel("Email address");
  // Submit stays disabled until hydration, so an early Enter cannot do a
  // native GET submission; wait for that ready signal first.
  await expect(page.getByRole("button", { name: "Send sign-in code" })).toBeEnabled();
  await email.focus();
  await expect(email).toBeFocused();
  await page.keyboard.press("Enter");
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(email).toHaveAttribute("aria-invalid", "true");
  // The error is programmatically associated with the field, so a screen
  // reader announces it when the field is focused, not only as an alert.
  const describedBy = await email.getAttribute("aria-describedby");
  expect(describedBy, "email aria-describedby").toBeTruthy();
  const errorText = await page.evaluate(
    (id) => document.getElementById(id ?? "")?.textContent?.trim() ?? "",
    describedBy,
  );
  expect(errorText.length).toBeGreaterThan(0);
  await expect(alert).toContainText(errorText);
});

test("keyboard: Escape closes the navigation menu dialog and returns focus", async ({
  page,
}, info) => {
  test.skip(isDemo(info), "production routes run on chromium/mobile projects");
  await seed(page);
  // Narrow viewport so the menu button is present on desktop too.
  await page.setViewportSize({ width: 640, height: 800 });
  await gotoReady(page, "/");
  const menuButton = page.getByRole("button", { name: "Open navigation" });
  await expect(menuButton).toBeVisible();
  await menuButton.focus();
  await page.keyboard.press("Space");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // The dialog has an accessible name (its title), not just role=dialog.
  const dialogName = await dialog.evaluate((el) => {
    const labelledBy = el.getAttribute("aria-labelledby");
    const fromRefs = labelledBy
      ? labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
          .filter(Boolean)
          .join(" ")
      : "";
    return (el.getAttribute("aria-label")?.trim() || fromRefs).trim();
  });
  expect(dialogName.length, "navigation dialog accessible name").toBeGreaterThan(0);
  // Focus moved inside the dialog (Radix), Escape dismisses it.
  expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(
    true,
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(menuButton).toBeFocused();
});

/**
 * 200% zoom equivalent: a 1280x800 display at 200% gives a 640x400 CSS
 * viewport. Content must reflow with no page-level horizontal overflow and
 * the heading + a main control must remain reachable.
 */
async function assertZoomReflow(page: Page, route: string) {
  await page.setViewportSize({ width: 640, height: 400 });
  await gotoReady(page, route);
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
  }));
  expect(
    overflow.scrollWidth,
    `horizontal overflow on ${route} at 640x400: ${JSON.stringify(overflow)}`,
  ).toBeLessThanOrEqual(overflow.clientWidth + 1);
  expect(overflow.bodyScrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);

  const heading = page.getByRole("main").getByRole("heading", { level: 1 }).first();
  await expect(heading).toBeVisible();
  const headingBox = await heading.boundingBox();
  expect(headingBox, `heading box on ${route}`).not.toBeNull();
  expect((headingBox?.x ?? 0) + (headingBox?.width ?? 0)).toBeLessThanOrEqual(641);

  // A main-content control can take keyboard focus inside the viewport width.
  const control = page
    .getByRole("main")
    .locator("a[href], button:not([disabled]), input, select, textarea")
    .filter({ visible: true })
    .first();
  await control.focus();
  await expect(control).toBeFocused();
  const box = await control.boundingBox();
  expect(box, `focused control box on ${route}`).not.toBeNull();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(-1);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(641);
}

for (const route of ["/", "/services", "/sign-in"]) {
  test(`zoom 200% (640x400): no horizontal overflow, content reachable on ${route}`, async ({
    page,
  }, info) => {
    test.skip(isDemo(info), "production routes run on chromium/mobile projects");
    await seed(page);
    await assertZoomReflow(page, route);
  });
}

test("production: no PREVIEW persona entry or switch on booking/workspace routes", async ({
  page,
}, info) => {
  test.skip(isDemo(info), "production absence is asserted on chromium/mobile projects");
  await seed(page);
  for (const route of ["/customer/book/new", "/customer", "/merchant", "/technician", "/admin"]) {
    await page.goto(route);
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByTestId("demo-persona-entry")).toHaveCount(0);
    await expect(page.getByTestId("demo-persona-switch")).toHaveCount(0);
    await expect(page.getByText(/Choose a preview persona/)).toHaveCount(0);
  }
});

test("keyboard: cookie banner choice does not drop focus to body", async ({ page }, info) => {
  test.skip(isDemo(info), "production routes run on chromium/mobile projects");
  // No consent seeded: the banner shows. Choosing unmounts the focused
  // button, so focus must be moved deliberately (to the page heading).
  await page.addInitScript(() => {
    localStorage.setItem("fixhub24-locale", "en-IN");
    localStorage.removeItem("fixhub24-cookie-consent-v1");
  });
  await gotoReady(page, "/");
  const banner = page.getByRole("region", { name: /cookie/i });
  await expect(banner).toBeVisible();
  const essentialOnly = banner.getByRole("button", { name: "Essential only" });
  await essentialOnly.focus();
  await page.keyboard.press("Space");
  await expect(banner).toBeHidden();
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeFocused();
});

test("keyboard: sign-in API error returns focus to the email field", async ({ page }, info) => {
  test.skip(isDemo(info), "production routes run on chromium/mobile projects");
  await seed(page);
  await page.route("**/api/v1/auth/code", (route) =>
    route.fulfill({
      status: 400,
      json: { error: { code: "BAD_REQUEST", message: "That email cannot receive a code." } },
    }),
  );
  await gotoReady(page, "/sign-in");
  const email = page.getByLabel("Email address");
  await expect(page.getByRole("button", { name: "Send sign-in code" })).toBeEnabled();
  await email.fill("customer@example.test");
  const submit = page.getByRole("button", { name: "Send sign-in code" });
  await submit.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert")).toContainText("That email cannot receive a code.");
  // Busy state disables the focused submit button; focus must land back
  // on the field the error describes, not on <body>.
  await expect(email).toBeFocused();
  await expect(email).toHaveAttribute("aria-invalid", "true");
});

test("keyboard: marking a notification read keeps focus in the inbox", async ({ page }, info) => {
  test.skip(isDemo(info), "production routes run on chromium/mobile projects");
  await seed(page);
  const pagination = { limit: 20, offset: 0, total: 1 };
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const seedBody =
      path === "/api/v1/auth/me"
        ? { authenticated: true, roles: ["customer"] }
        : path === "/api/v1/notifications"
          ? {
              items: [
                {
                  id: "99999999-9999-4999-8999-999999999999",
                  title: "Booking update",
                  body: "Your preview booking was accepted.",
                  read: false,
                  created_at: "2026-12-17T10:00:00.000Z",
                },
              ],
              unreadCount: 1,
              pagination,
            }
          : path === "/api/v1/notifications/99999999-9999-4999-8999-999999999999/read"
            ? { ok: true }
            : path === "/api/v1/notification-preferences"
              ? { preferences: { emailEnabled: true, whatsappEnabled: false } }
              : path === "/api/v1/account/whatsapp"
                ? { contact: null }
                : path === "/api/v1/push/status"
                  ? { enabled: false, publicKey: null }
                  : path === "/api/v1/push/subscriptions"
                    ? { items: [] }
                    : path.includes("/chat/unread-count")
                      ? { unreadCount: 0 }
                      : undefined;
    return route.fulfill(
      seedBody === undefined
        ? { status: 404, json: { error: { code: "MOCK_NOT_SEEDED", message: path } } }
        : { status: 200, json: seedBody },
    );
  });
  await gotoReady(page, "/customer/notifications");
  const markRead = page.getByRole("button", { name: "Mark as read: Booking update" });
  await expect(markRead).toBeVisible();
  await markRead.focus();
  await page.keyboard.press("Enter");
  await expect(markRead).toHaveCount(0);
  // The button unmounts on success; focus moves to the inbox heading.
  await expect(page.getByRole("heading", { name: /Notifications inbox/ })).toBeFocused();
});

// ---------------------------------------------------------------- demo only

test("preview keyboard: skip link, landmarks, tab order and visible focus on booking", async ({
  page,
}, info) => {
  test.skip(!isDemo(info), "preview booking runs on the demo-fixture project");
  await seed(page, { persona: "sample-c1" });
  await assertKeyboardRoute(page, "/customer/book/new");
  // Signed-in demo booking also exposes the labelled persona switch.
  await expect(page.getByTestId("demo-persona-switch").first()).toBeVisible();
});

test("preview keyboard: Enter on Continue advances the booking wizard", async ({ page }, info) => {
  test.skip(!isDemo(info), "preview booking runs on the demo-fixture project");
  await seed(page, { persona: "sample-c1" });
  await gotoReady(page, "/customer/book/new");
  const continueButton = page
    .getByRole("main")
    .getByRole("button", { name: "Continue", exact: true });
  await expect(continueButton).toBeVisible();
  await continueButton.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/customer\/book\/details$/);
});

test("preview keyboard: Escape closes the persona switcher dialog and returns focus", async ({
  page,
}, info) => {
  test.skip(!isDemo(info), "preview switcher runs on the demo-fixture project");
  await seed(page);
  await gotoReady(page, "/customer/book/new");
  const switcher = page.getByRole("button", { name: "Preview switcher" });
  await expect(switcher).toBeVisible();
  await switcher.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Sign in as PREVIEW persona")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(switcher).toBeFocused();
});

test("preview zoom 200% (640x400): no horizontal overflow on booking", async ({ page }, info) => {
  test.skip(!isDemo(info), "preview booking runs on the demo-fixture project");
  await seed(page, { persona: "sample-c1" });
  await assertZoomReflow(page, "/customer/book/new");
});

const personaRoutes: { route: string; role: string; persona: string }[] = [
  { route: "/customer/book/new", role: "Customer", persona: "sample-c1" },
  { route: "/customer", role: "Customer", persona: "sample-c1" },
  { route: "/merchant", role: "Merchant", persona: "sample-m1" },
  { route: "/technician", role: "Technician", persona: "sample-t1" },
  { route: "/admin", role: "Super Admin", persona: "sample-admin" },
];

for (const { route, role, persona } of personaRoutes) {
  test(`preview persona entry is discoverable on ${route} and opens the workspace`, async ({
    page,
  }, info) => {
    test.skip(!isDemo(info), "preview persona entry runs on the demo-fixture project");
    await seed(page);
    await page.goto(route);
    const entry = page.getByTestId("demo-persona-entry");
    await expect(entry).toBeVisible();
    await expect(
      entry.getByRole("heading", {
        name: `Choose a preview persona to explore · ${role}`,
      }),
    ).toBeVisible();
    // Explicit demo / no-dispatch disclosure stays with the entry.
    await expect(entry.getByText(/no professional is dispatched/i)).toBeVisible();
    const picker = entry.getByLabel("PREVIEW persona");
    await expect(picker).toHaveValue(persona);
    await expect(entry.getByRole("link", { name: "Preview switcher" })).toHaveAttribute(
      "href",
      "/demo",
    );
    // Keyboard-only: focus the continue button and activate with Enter.
    const continueButton = entry.getByRole("button", {
      name: "Continue as selected PREVIEW persona",
    });
    await continueButton.focus();
    await page.keyboard.press("Enter");
    await expect(entry).toBeHidden();
    await expect(page.getByRole("main").getByRole("heading", { level: 1 }).first()).toBeVisible();
  });
}

test("preview persona entry is labelled in Telugu", async ({ page }, info) => {
  test.skip(!isDemo(info), "preview persona entry runs on the demo-fixture project");
  await seed(page, { locale: "te-IN" });
  await page.goto("/technician");
  const entry = page.getByTestId("demo-persona-entry");
  await expect(entry).toBeVisible();
  await expect(entry.getByLabel("ప్రివ్యూ ఖాతా")).toHaveValue("sample-t1");
  await expect(entry.getByRole("button", { name: "ఎంచుకున్న ప్రివ్యూ ఖాతాతో కొనసాగించండి" })).toBeVisible();
});
