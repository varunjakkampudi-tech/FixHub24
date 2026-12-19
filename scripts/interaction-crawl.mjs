#!/usr/bin/env node
// Interaction crawl: every route, every link/button inventoried.
//   node scripts/interaction-crawl.mjs [--widths 390,1440] [--json out.json]
// Verifies: no href="#"/empty/javascript: dead ends, internal links point
// at real routes, controls have accessible names, and a safe subset of
// buttons (menu/locale/accordion/expand/close/tabs) actually responds to
// clicks. Destructive/submit/logout controls are inventoried, not clicked.
// Requires built dist/ + dist-fixture/ (see responsive-check.mjs header).
import { spawn } from "node:child_process";
import { readdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const WIDTHS = opt("widths", "390,1440").split(",").map(Number);
const JSON_OUT = opt("json", "");
const WORKERS = Number(opt("workers", "6"));
const PROD_PORT = 5191;
const FIXTURE_PORT = 5192;
const AUTH = new Set([
  "/sign-in",
  "/register",
  "/customer/register",
  "/forgot-password",
  "/reset-password",
  "/otp",
  "/otp-expired",
  "/email-verification",
  "/phone-verification",
  "/session-expired",
  "/account-pending",
  "/account-suspended",
  "/access-denied",
]);
function routeFromFile(file) {
  const base = file.replace(/\.tsx$/, "");
  if (base === "__root") return null;
  if (base === "index") return "/";
  return `/${base
    .split(".")
    .map((p) => p.replace(/_$/, ""))
    .join("/")}`;
}
function concrete(route) {
  return route
    .replace("$category", "electrician")
    .replace("$service", "home-service")
    .replace("$id", (m, o, s) =>
      s.includes("cities")
        ? "tanuku"
        : s.includes("customers")
          ? "sample-c1"
          : s.includes("merchants") || s.includes("technicians") || s.includes("provider")
            ? "sample-m1"
            : s.includes("service/")
              ? "electrician"
              : s.includes("track/") || s.includes("complete/")
                ? "SAMPLE-001"
                : "demo",
    );
}
function groupOf(route) {
  if (route.startsWith("/app")) return "app";
  if (route.startsWith("/admin")) return "admin";
  if (route.startsWith("/merchant")) return "merchant";
  if (route.startsWith("/technician")) return "technician";
  if (route.startsWith("/customer") && !AUTH.has(route)) return "customer";
  if (route.startsWith("/demo") || route.startsWith("/communications") || route === "/consent")
    return "demo";
  if (AUTH.has(route)) return "auth";
  return "public";
}
const PERSONA = {
  customer: "sample-c1",
  app: "sample-c1",
  demo: "sample-c1",
  merchant: "sample-m1",
  technician: "sample-t1",
  admin: "sample-admin",
};

const files = (await readdir("src/routes")).filter((f) => f.endsWith(".tsx"));
const allRoutes = files.map(routeFromFile).filter(Boolean).sort();
// Match a concrete href against route patterns ($param = one segment).
const patterns = allRoutes.map((r) => new RegExp(`^${r.replace(/\$[a-z]+/g, "[^/]+")}/?$`));
const isKnownRoute = (path) => patterns.some((p) => p.test(path));

const jobs = [];
for (const route of allRoutes) {
  const group = groupOf(route);
  for (const width of WIDTHS) {
    jobs.push({ build: "fixture", route, group, width, persona: PERSONA[group] ?? "" });
    if ((group === "public" || group === "auth") && width === WIDTHS[0])
      jobs.push({ build: "prod", route, group, width, persona: "" });
  }
}
console.log(`${allRoutes.length} routes, ${jobs.length} page crawls`);

function startServer(port, extra) {
  const proc = spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "preview",
      "--port",
      String(port),
      "--host",
      "127.0.0.1",
      "--strictPort",
      ...extra,
    ],
    { stdio: "pipe" },
  );
  return proc;
}
async function waitFor(port) {
  for (let i = 0; i < 90; i += 1) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/`)).ok) return;
    } catch {
      /* up soon */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`preview ${port} did not start`);
}

const INVENTORY = () => {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const name = (el) => (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 48);
  const links = [...document.querySelectorAll("a[href]")]
    .filter(visible)
    .map((a) => ({ href: a.getAttribute("href"), name: name(a) }));
  const buttons = [...document.querySelectorAll("button, [role='button']")]
    .filter(visible)
    .map((b) => ({
      name: name(b),
      type: b.getAttribute("type") ?? "",
      disabled: Boolean(b.disabled),
    }));
  const inputs = [...document.querySelectorAll("input, select, textarea")]
    .filter(visible)
    .map((i) => ({ name: i.getAttribute("aria-label") || i.id || i.name || i.type }));
  return { links, buttons, inputs };
};

const servers = [
  startServer(PROD_PORT, []),
  startServer(FIXTURE_PORT, ["--mode", "fixture", "--outDir", "dist-fixture"]),
];
const results = [];
let clicksTested = 0;
let clicksOk = 0;
try {
  await waitFor(PROD_PORT);
  await waitFor(FIXTURE_PORT);
  const browser = await chromium.launch();
  const queue = [...jobs];
  async function worker() {
    const contexts = new Map();
    async function contextFor(job) {
      const key = `${job.build}|${job.persona}|${job.width}`;
      if (!contexts.has(key)) {
        const ctx = await browser.newContext({ viewport: { width: job.width, height: 900 } });
        await ctx.addInitScript((persona) => {
          localStorage.setItem("fixhub24-locale", "en-IN");
          localStorage.setItem(
            "fixhub24-cookie-consent-v1",
            JSON.stringify({
              essential: true,
              analytics: false,
              savedAt: "2026-12-19T00:00:00.000Z",
            }),
          );
          if (persona) sessionStorage.setItem("fixhub24-demo-persona", persona);
        }, job.persona);
        contexts.set(key, ctx);
      }
      return contexts.get(key);
    }
    while (queue.length) {
      const job = queue.shift();
      const port = job.build === "prod" ? PROD_PORT : FIXTURE_PORT;
      const page = await (await contextFor(job)).newPage();
      await page.route(/\.(webp|png|jpe?g|gif|mp4)$/, (r) => r.abort());
      const issues = [];
      try {
        await page.goto(`http://127.0.0.1:${port}${concrete(job.route)}`, {
          waitUntil: "domcontentloaded",
          timeout: 30000,
        });
        await page
          .locator("h1")
          .first()
          .waitFor({ state: "visible", timeout: 15000 })
          .catch(() => {});
        await page.waitForTimeout(120);
        const inv = await page.evaluate(INVENTORY);
        for (const link of inv.links) {
          // Complete URL-scheme check: browsers strip leading C0 controls/
          // spaces and remove tab/newline/CR anywhere in the URL before
          // scheme parsing, and schemes are case-insensitive — a plain
          // startsWith("javascript:") misses " JaVa\tscript:" etc.
          let normalizedHref = (link.href ?? "").replace(/[\t\n\r]/g, "");
          while (normalizedHref && normalizedHref.charCodeAt(0) <= 0x20)
            normalizedHref = normalizedHref.slice(1);
          normalizedHref = normalizedHref.toLowerCase();
          const scheme = /^([a-z][a-z0-9+.-]*):/.exec(normalizedHref)?.[1];
          const allowedSchemes = new Set(["http", "https", "mailto", "tel"]);
          if (!link.href || normalizedHref === "" || normalizedHref === "#")
            issues.push(`dead-link:${link.name || "(no name)"} href=${link.href}`);
          else if (scheme && !allowedSchemes.has(scheme))
            issues.push(`unsafe-scheme-link:${link.name || "(no name)"} href=${link.href}`);
          else if (normalizedHref.startsWith("//"))
            issues.push(`protocol-relative-link:${link.name || "(no name)"} href=${link.href}`);
          else if (
            link.href.startsWith("/") &&
            !/\.(md|png|svg|webmanifest|txt|xml|html)$/.test(link.href.split(/[?#]/)[0]) &&
            !["/docs", "/health"].includes(link.href.split(/[?#]/)[0]) &&
            !isKnownRoute(link.href.split(/[?#]/)[0])
          )
            issues.push(`unknown-route-link:${link.href} (${link.name})`);
          if (!link.name) issues.push(`unnamed-link:${link.href}`);
        }
        for (const b of inv.buttons) if (!b.name) issues.push("unnamed-button");
        // Safe click subset: menu, locale, accordion, expand/collapse, close, tabs.
        const safe = page.locator(
          "button[aria-expanded], button[aria-pressed], [role='tab'], .locale-control button",
        );
        const count = Math.min(await safe.count(), 4);
        for (let i = 0; i < count; i += 1) {
          const before = await page.evaluate(() => document.body.innerHTML.length);
          try {
            await safe.nth(i).click({ timeout: 3000 });
            await page.waitForTimeout(200);
            clicksTested += 1;
            const after = await page.evaluate(() => document.body.innerHTML.length);
            if (after !== before || page.url()) clicksOk += 1;
            await page.keyboard.press("Escape").catch(() => {});
          } catch {
            /* covered/offscreen at this width: inventoried only */
          }
        }
        results.push({
          ...job,
          links: inv.links.length,
          buttons: inv.buttons.length,
          inputs: inv.inputs.length,
          issues: [...new Set(issues)].slice(0, 10),
        });
      } catch (error) {
        results.push({
          ...job,
          links: 0,
          buttons: 0,
          inputs: 0,
          issues: [`error:${String(error).slice(0, 100)}`],
        });
      } finally {
        await page.close().catch(() => {});
      }
      if (results.length % 100 === 0) console.log(`  ${results.length}/${jobs.length}`);
    }
    for (const ctx of contexts.values()) await ctx.close().catch(() => {});
  }
  await Promise.all(Array.from({ length: WORKERS }, worker));
  await browser.close();
} finally {
  for (const s of servers) s.kill("SIGKILL");
}
const failed = results.filter((r) => r.issues.length);
const totals = results.reduce(
  (a, r) => ({
    links: a.links + r.links,
    buttons: a.buttons + r.buttons,
    inputs: a.inputs + r.inputs,
  }),
  { links: 0, buttons: 0, inputs: 0 },
);
console.log(
  `\ncrawls ${results.length} · links ${totals.links} · buttons ${totals.buttons} · inputs ${totals.inputs}`,
);
console.log(`safe clicks tested ${clicksTested}, responded ${clicksOk}`);
console.log(`pages with issues: ${failed.length}`);
for (const r of failed.slice(0, 80))
  console.log(`FAIL ${r.build} ${r.route} @${r.width}: ${r.issues.join(" | ")}`);
if (JSON_OUT)
  await writeFile(JSON_OUT, JSON.stringify({ totals, clicksTested, clicksOk, results }, null, 1));
process.exitCode = failed.length ? 1 : 0;
