#!/usr/bin/env node
// Capture README screenshots from the local demo build (fictional data,
// labelled as demo in README). Requires: npx playwright install chromium
// Usage: node scripts/capture-screenshots.mjs
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { chromium, devices } from "@playwright/test";

const PORT = 5199;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = "docs/images";

const shots = [
  { name: "home-desktop", path: "/", device: { viewport: { width: 1440, height: 900 } } },
  { name: "home-mobile", path: "/", device: devices["Pixel 5"] },
  {
    name: "services-desktop",
    path: "/services",
    device: { viewport: { width: 1440, height: 900 } },
  },
  { name: "booking-mobile", path: "/customer/book/new", device: devices["Pixel 5"] },
  {
    name: "merchant-desktop",
    path: "/merchant/requests",
    device: { viewport: { width: 1440, height: 900 } },
  },
  { name: "admin-desktop", path: "/admin", device: { viewport: { width: 1440, height: 900 } } },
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
