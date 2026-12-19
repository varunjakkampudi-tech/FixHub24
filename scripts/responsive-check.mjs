#!/usr/bin/env node
// Responsive sweep: every route x breakpoint, overflow / clipping /
// horizontal-scroll / touch-target (<44px) checks.
//
//   npm run build && VITE_FIXHUB24_DEMO_MODE=true npm run build -- --mode fixture --outDir dist-fixture
//   node scripts/responsive-check.mjs                # all 213 routes x 5 widths (fixture)
//                                                    # + public/auth routes x 5 widths (prod)
//   node scripts/responsive-check.mjs --sample       # one route per group x 5 widths (CI-fast)
//   node scripts/responsive-check.mjs --widths 360,1440 --filter merchant
//   node scripts/responsive-check.mjs --screenshots /tmp/responsive --json /tmp/responsive.json
//
// Exit code 1 when any check fails. Inline prose links are reported as
// warnings only (WCAG 2.5.8 inline exception); standalone controls fail.
import { spawn } from "node:child_process";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const WIDTHS = opt("widths", "360,390,768,1024,1440").split(",").map(Number);
const SAMPLE = args.includes("--sample");
const FILTER = opt("filter", "");
const SHOT_DIR = opt("screenshots", "");
const JSON_OUT = opt("json", "");
const WORKERS = Number(opt("workers", "4"));
const PROD_PORT = 5181;
const FIXTURE_PORT = 5182;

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
  const parts = base.split(".").map((p) => p.replace(/_$/, ""));
  return `/${parts.join("/")}`;
}
function concrete(route) {
  return route
    .replace("$category", "electrician")
    .replace("$service", "home-service")
    .replace("$id", (m, offset, s) =>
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
const SAMPLE_ROUTES = [
  "/",
  "/services",
  "/pricing",
  "/help",
  "/sign-in",
  "/customer/bookings",
  "/merchant/requests",
  "/technician/jobs",
  "/admin",
  "/demo",
  "/app/home",
];

const files = (await readdir("src/routes")).filter((f) => f.endsWith(".tsx"));
const allRoutes = files.map(routeFromFile).filter(Boolean).sort();
const jobs = [];
for (const route of allRoutes) {
  const group = groupOf(route);
  if (FILTER && !route.includes(FILTER)) continue;
  if (SAMPLE && !SAMPLE_ROUTES.includes(route)) continue;
  for (const width of WIDTHS) {
    jobs.push({ build: "fixture", route, group, width, persona: PERSONA[group] ?? "" });
    if (group === "public" || group === "auth")
      jobs.push({ build: "prod", route, group, width, persona: "" });
  }
}
console.log(`${allRoutes.length} routes, ${jobs.length} route x width x build checks`);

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
  let log = "";
  proc.stdout.on("data", (d) => (log += d));
  proc.stderr.on("data", (d) => (log += d));
  return { proc, log: () => log };
}
async function waitFor(port, server) {
  for (let i = 0; i < 90; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`preview on ${port} did not start: ${server.log()}`);
}

const CHECK = () => {
  const vw = document.documentElement.clientWidth;
  const issues = [];
  const warnings = [];
  const docOverflow =
    Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0) - vw;
  if (docOverflow > 1) issues.push(`horizontal-scroll:+${docOverflow}px`);
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const inScroller = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === "auto" || o === "scroll") return true;
    }
    return false;
  };
  const label = (el) =>
    `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(/\s+/).slice(0, 2).join(".") : ""}:${(el.textContent ?? "").trim().slice(0, 32)}`;
  let clipped = 0;
  for (const el of document.querySelectorAll("main *, header *, footer *, nav *")) {
    if (!visible(el) || el.closest(".skip-link, .sr-only")) continue;
    const r = el.getBoundingClientRect();
    if (
      (r.right > vw + 1 || r.left < -1) &&
      !inScroller(el) &&
      getComputedStyle(el).position !== "fixed"
    ) {
      if (clipped < 6)
        issues.push(`overflow-x:${label(el)}@${Math.round(r.left)}..${Math.round(r.right)}>${vw}`);
      clipped += 1;
    }
    const s = getComputedStyle(el);
    if (
      s.overflow === "hidden" &&
      el.scrollHeight > el.clientHeight + 2 &&
      el.children.length === 0 &&
      (el.textContent ?? "").trim()
    )
      issues.push(`clipped-text:${label(el)}`);
  }
  if (clipped > 6) issues.push(`overflow-x:+${clipped - 6} more`);
  for (const el of document.querySelectorAll(
    "a, button, input, select, textarea, [role='button']",
  )) {
    if (!visible(el) || el.closest(".skip-link")) continue;
    const r = el.getBoundingClientRect();
    if (r.height >= 43.5 && r.width >= 24) continue;
    if (
      (el.type === "checkbox" || el.type === "radio") &&
      el.closest("label")?.getBoundingClientRect().height >= 43.5
    )
      continue;
    const inlineProse =
      el.tagName === "A" && el.closest("p, li, td") && !el.className.includes("text-link");
    const msg = `target:${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`;
    if (inlineProse) warnings.push(msg);
    else if (r.height < 43.5 || (el.tagName === "BUTTON" && r.width < 43.5)) issues.push(msg);
  }
  return {
    issues: [...new Set(issues)].slice(0, 12),
    warnings: [...new Set(warnings)].slice(0, 6),
    h1: document.querySelector("h1")?.textContent?.trim().slice(0, 60) ?? "",
  };
};

const servers = [
  startServer(PROD_PORT, []),
  startServer(FIXTURE_PORT, ["--mode", "fixture", "--outDir", "dist-fixture"]),
];
const results = [];
try {
  await waitFor(PROD_PORT, servers[0]);
  await waitFor(FIXTURE_PORT, servers[1]);
  if (SHOT_DIR) await mkdir(SHOT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const queue = [...jobs];
  const shotDone = new Set();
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
      const url = `http://127.0.0.1:${port}${concrete(job.route)}`;
      const ctx = await contextFor(job);
      const page = await ctx.newPage();
      await page.route(/\.(webp|png|jpe?g|gif|mp4)$/, (r) => r.abort());
      try {
        const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
        await page
          .locator("h1")
          .first()
          .waitFor({ state: "visible", timeout: 15000 })
          .catch(() => {});
        await page.waitForTimeout(120);
        const check = await page.evaluate(CHECK);
        const issues = [...check.issues];
        if (!res || res.status() >= 400) issues.push(`http:${res?.status()}`);
        if (!check.h1) issues.push("no-h1");
        results.push({
          ...job,
          status: res?.status() ?? 0,
          h1: check.h1,
          issues,
          warnings: check.warnings,
        });
        if (SHOT_DIR) {
          const shotKey = `${job.group}-${job.width}`;
          const isSample = SAMPLE_ROUTES.includes(job.route);
          if ((isSample && !shotDone.has(shotKey)) || issues.length) {
            shotDone.add(shotKey);
            const name = `${job.group}-${job.width}-${job.route.replaceAll("/", "_") || "root"}-${job.build}.png`;
            await page.screenshot({ path: `${SHOT_DIR}/${name}` }).catch(() => {});
          }
        }
      } catch (error) {
        results.push({
          ...job,
          status: 0,
          h1: "",
          issues: [`error:${String(error).slice(0, 120)}`],
          warnings: [],
        });
      } finally {
        await page.close().catch(() => {});
      }
      if (results.length % 100 === 0) {
        console.log(`  ${results.length}/${jobs.length}`);
        if (JSON_OUT)
          await writeFile(
            JSON_OUT,
            JSON.stringify({ widths: WIDTHS, partial: results.length, results }, null, 1),
          ).catch(() => {});
      }
    }
    for (const ctx of contexts.values()) await ctx.close().catch(() => {});
  }
  await Promise.all(Array.from({ length: WORKERS }, worker));
  await browser.close();
} finally {
  for (const s of servers) s.proc.kill("SIGKILL");
}

results.sort((a, b) => a.route.localeCompare(b.route) || a.width - b.width);
const failed = results.filter((r) => r.issues.length);
const byGroup = {};
for (const r of results) {
  byGroup[r.group] ??= { total: 0, failed: 0 };
  byGroup[r.group].total += 1;
  if (r.issues.length) byGroup[r.group].failed += 1;
}
console.log("\ngroup        checks  failed");
for (const [g, v] of Object.entries(byGroup).sort())
  console.log(`${g.padEnd(12)} ${String(v.total).padStart(6)}  ${v.failed}`);
console.log(`TOTAL        ${String(results.length).padStart(6)}  ${failed.length}`);
for (const r of failed.slice(0, 120))
  console.log(`FAIL ${r.build} ${r.route} @${r.width}: ${r.issues.join(" | ")}`);
if (failed.length > 120) console.log(`… and ${failed.length - 120} more failures`);
if (JSON_OUT) await writeFile(JSON_OUT, JSON.stringify({ widths: WIDTHS, results }, null, 1));
process.exitCode = failed.length ? 1 : 0;
