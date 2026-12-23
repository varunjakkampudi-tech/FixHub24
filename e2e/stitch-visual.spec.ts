import { test, expect } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Visual regression vs Stitch design screenshots (project
// 6484715619877983390). Reference PNGs in e2e/stitch-reference/ are the
// Stitch screens downscaled to CSS width (1280 desktop / 390 mobile),
// top 800px. Each test screenshots the route at the same viewport,
// computes the % of pixels differing by >32/255 per channel in-page
// (canvas decode, no extra dependency), attaches the diff % and both
// images, and fails above the per-route budget. Budgets are measured
// baselines + headroom: content legitimately differs (honest pre-launch
// copy, real photos vs Stitch dummy data), so this guards layout/token
// drift, it does not claim pixel identity. Tighten budgets as routes
// converge; never raise one without a screenshot review.
const cases = [
  { name: "home-desktop", route: "/", width: 1280, height: 750, budget: 54 },
  { name: "home-mobile", route: "/", width: 390, height: 750, budget: 68 },
  { name: "services-desktop", route: "/services", width: 1280, height: 800, budget: 43 },
  { name: "signin-desktop", route: "/sign-in", width: 1280, height: 800, budget: 42 },
  { name: "signin-mobile", route: "/sign-in", width: 390, height: 800, budget: 47 },
  { name: "book-desktop", route: "/customer/book/new", width: 1280, height: 800, budget: 25 },
] as const;

for (const c of cases) {
  test(`stitch visual: ${c.name} (${c.route})`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "stitch diff runs once on chromium");
    // Authentic Stitch reference PNGs are held locally, not in the repo;
    // skip (e.g. in CI) when the reference for this case is absent.
    test.skip(
      !existsSync(join(process.cwd(), "e2e/stitch-reference", `${c.name}.png`)),
      "stitch reference PNG absent (held locally); skipping",
    );
    await page.setViewportSize({ width: c.width, height: c.height });
    await page.addInitScript(() => {
      localStorage.setItem("fixhub24-locale", "en-IN");
      localStorage.setItem(
        "fixhub24-cookie-consent-v1",
        JSON.stringify({ essential: true, analytics: false, savedAt: "2026-12-17T00:00:00.000Z" }),
      );
    });
    await page.goto(c.route);
    await page.locator("main, #main").first().waitFor({ state: "visible", timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    const shot = await page.screenshot({ animations: "disabled", caret: "hide" });
    const reference = readFileSync(join(process.cwd(), "e2e/stitch-reference", `${c.name}.png`));
    const diffPercent = await page.evaluate(
      async ({ shotB64, refB64, width, height }) => {
        const load = (b64: string) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = `data:image/png;base64,${b64}`;
          });
        const [a, b] = await Promise.all([load(shotB64), load(refB64)]);
        const pixels = (img: HTMLImageElement) => {
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d")!;
          ctx.drawImage(img, 0, 0, width, height);
          return ctx.getImageData(0, 0, width, height).data;
        };
        const pa = pixels(a);
        const pb = pixels(b);
        let differing = 0;
        for (let i = 0; i < pa.length; i += 4) {
          if (
            Math.abs(pa[i] - pb[i]) > 32 ||
            Math.abs(pa[i + 1] - pb[i + 1]) > 32 ||
            Math.abs(pa[i + 2] - pb[i + 2]) > 32
          ) {
            differing += 1;
          }
        }
        return (differing / (width * height)) * 100;
      },
      { shotB64: shot.toString("base64"), refB64: reference.toString("base64"), width: c.width, height: c.height },
    );
    await testInfo.attach(`${c.name}-actual.png`, { body: shot, contentType: "image/png" });
    await testInfo.attach(`${c.name}-stitch-reference.png`, {
      body: reference,
      contentType: "image/png",
    });
    testInfo.annotations.push({
      type: "stitch-diff-percent",
      description: `${c.name}: ${diffPercent.toFixed(2)}% pixels differ (budget ${c.budget}%)`,
    });
    console.log(`STITCH_DIFF ${c.name} ${diffPercent.toFixed(2)}% budget ${c.budget}%`);
    expect(diffPercent, `${c.name} diff vs Stitch`).toBeLessThanOrEqual(c.budget);
  });
}
