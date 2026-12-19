#!/usr/bin/env node
// Capture README screenshots from the local demo build (fictional data,
// labelled as demo in README). Requires: npx playwright install chromium
// Usage: node scripts/capture-screenshots.mjs
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { chromium, devices } from "@playwright/test";

const PORT = 5199;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.env.SCREENSHOT_OUT ?? "docs/images";
const desktop = { viewport: { width: 1440, height: 900 } };
const mobile = devices["Pixel 5"];

// One representative route per route group, desktop + mobile.
// Fixture personas are seeded so workspace rails render with sample data.
const groups = [
  { name: "home", path: "/", showCookie: true },
  { name: "services", path: "/services" },
  { name: "pricing", path: "/pricing" },
  { name: "help", path: "/help" },
  { name: "sign-in", path: "/sign-in" },
  { name: "customer", path: "/customer/bookings", persona: "sample-c1" },
  { name: "merchant", path: "/merchant/requests", persona: "sample-m1" },
  { name: "technician", path: "/technician/jobs", persona: "sample-t1" },
  { name: "admin", path: "/admin", persona: "sample-admin" },
  { name: "demo", path: "/demo", persona: "sample-c1" },
  { name: "app", path: "/app/home", persona: "sample-c1" },
];
// New-feature surfaces (provider profiles, export/favourites, rebook,
// chat/photos, earnings/CSV, capacity, push, admin CSV) live behind real
// role workspaces that demo mode intercepts, so their docs/images shots
// come from the mock-API-seeded baselines in
// e2e/visual-new-screens.spec.ts-snapshots/ instead of this script.
const shots = [
  ...groups.flatMap((g) => [
    { ...g, name: `${g.name}-desktop`, device: desktop },
    { ...g, name: `${g.name}-mobile`, device: mobile },
  ]),
  { name: "booking-mobile", path: "/customer/book/new", persona: "sample-c1", device: mobile },
  { name: "home-tablet", path: "/", device: { viewport: { width: 768, height: 1024 } } },
];

const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "dev",
    "--port",
    String(PORT),
    "--host",
    "127.0.0.1",
    "--strictPort",
  ],
  { env: { ...process.env, VITE_FIXHUB24_DEMO_MODE: "true" }, stdio: "pipe" },
);
let serverLog = "";
server.stdout.on("data", (d) => (serverLog += d));
server.stderr.on("data", (d) => (serverLog += d));

async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(BASE);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("Dev server did not start: " + serverLog);
}

try {
  await mkdir(OUT, { recursive: true });
  await waitForServer();
  const browser = await chromium.launch();
  for (const shot of shots) {
    const context = await browser.newContext(shot.device);
    await context.addInitScript(
      ({ persona, showCookie }) => {
        localStorage.setItem("fixhub24-locale", "en-IN");
        if (!showCookie)
          localStorage.setItem(
            "fixhub24-cookie-consent-v1",
            JSON.stringify({
              essential: true,
              analytics: false,
              savedAt: "2026-12-19T00:00:00.000Z",
            }),
          );
        if (persona) sessionStorage.setItem("fixhub24-demo-persona", persona);
      },
      { persona: shot.persona ?? "", showCookie: Boolean(shot.showCookie) },
    );
    const page = await context.newPage();
    await page.goto(`${BASE}${shot.path}`, { waitUntil: "domcontentloaded" });
    await page.locator("h1").first().waitFor({ state: "visible", timeout: 45000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${shot.name}.png` });
    console.log(`captured ${OUT}/${shot.name}.png`);
    await context.close();
  }
  await browser.close();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  server.kill("SIGKILL");
}
