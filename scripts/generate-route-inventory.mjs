#!/usr/bin/env node
// Generated route inventory + evidence matrix.
//
// Source of truth is src/routes/*.tsx (TanStack file routes). This script
// derives every public route, classifies its surface, and records which
// automated evidence layers reference that route directly:
//
//   - responsive sweep (scripts/responsive-check.mjs derives the same file
//     list, so every route is swept in the fixture build; public/auth
//     routes are also swept in the production build)
//   - visual baselines (e2e/visual-*.spec.ts)
//   - accessibility specs (e2e/accessibility*.spec.ts)
//   - browser journeys / preview smoke (remaining e2e/*.spec.ts)
//   - unit/component tests (src/test/*)
//
// Direct-reference detection is deliberately literal: a route counts only
// when a spec/test names the path (dynamic segments may be a concrete
// value or a template expression). Indirect coverage through shared
// components is real but is NOT claimed here, so a "—" means "no direct
// reference found", not "untested". Regenerate with
// `npm run generate:route-inventory`; `npm run check:route-inventory`
// fails when the committed matrix is stale.
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const OUTPUT = "docs/quality/route-inventory-evidence-matrix.md";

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

/** TanStack file-route id -> public path (layout `_` suffixes stripped). */
export function publicPath(routeId) {
  if (routeId === "/" || routeId === "/index") return "/";
  const segments = routeId
    .split("/")
    .filter(Boolean)
    .map((segment) => segment.replace(/_$/, ""));
  return `/${segments.join("/")}`;
}

export function surfaceOf(route) {
  if (AUTH.has(route)) return "auth";
  if (route === "/admin" || route.startsWith("/admin/")) return "admin";
  if (route === "/merchant" || route.startsWith("/merchant/")) return "provider";
  if (route === "/technician" || route.startsWith("/technician/")) return "provider";
  if (route === "/customer" || route.startsWith("/customer/")) return "customer";
  if (route === "/app" || route.startsWith("/app/")) return "customer-app";
  if (route === "/demo" || route.startsWith("/demo/")) return "demo-fixture";
  if (route === "/communications" || route.startsWith("/communications/") || route === "/consent")
    return "communications";
  return "public";
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * True when `corpus` names `route` as a quoted/backticked path. Dynamic
 * `$param` segments may appear as a concrete value or `${expression}`.
 * An optional trailing `/`, then `?`, `#`, quote or backtick must
 * terminate the match so `/services/electrician` does not claim the
 * parent `/services` route.
 */
export function referencesRoute(corpus, route) {
  if (route === "/") return /["'`]\/["'`]/.test(corpus);
  const pattern = route
    .split("/")
    .map((segment) =>
      segment.startsWith("$") ? "(?:[^/\"'`?#\\s]+|\\$\\{[^}]+\\})" : escapeRegExp(segment),
    )
    .join("/");
  return new RegExp(`["'\`]${pattern}(?=\\/?["'\`?#\\s]|$)`).test(corpus);
}

async function readCorpus(relativeDir, filter) {
  const dir = path.join(ROOT, relativeDir);
  const names = (await readdir(dir)).filter(filter).sort();
  const parts = [];
  for (const name of names) parts.push(await readFile(path.join(dir, name), "utf8"));
  return parts.join("\n");
}

export async function collectRoutes() {
  const dir = path.join(ROOT, "src/routes");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".tsx")).sort();
  const routes = [];
  for (const file of files) {
    if (file === "__root.tsx") continue;
    const source = await readFile(path.join(dir, file), "utf8");
    const match = source.match(/createFileRoute\(\s*["']([^"']+)["']\s*\)/);
    const routeId = match ? match[1] : file === "index.tsx" ? "/" : null;
    if (!routeId) throw new Error(`src/routes/${file}: no createFileRoute id found`);
    const route = publicPath(routeId);
    routes.push({ route, file: `src/routes/${file}`, surface: surfaceOf(route) });
  }
  routes.sort((a, b) => a.route.localeCompare(b.route) || a.file.localeCompare(b.file));
  const seen = new Map();
  for (const entry of routes) {
    if (seen.has(entry.route))
      throw new Error(`duplicate public route ${entry.route}: ${seen.get(entry.route)} and ${entry.file}`);
    seen.set(entry.route, entry.file);
  }
  return routes;
}

export async function buildMatrix() {
  const routes = await collectRoutes();
  const [visual, accessibility, journeys, unit] = await Promise.all([
    readCorpus("e2e", (name) => name.startsWith("visual-") && name.endsWith(".spec.ts")),
    readCorpus("e2e", (name) => name.startsWith("accessibility") && name.endsWith(".spec.ts")),
    readCorpus(
      "e2e",
      (name) =>
        name.endsWith(".spec.ts") &&
        !name.startsWith("visual-") &&
        !name.startsWith("accessibility"),
    ),
    readCorpus("src/test", (name) => /\.test\.tsx?$/.test(name)),
  ]);

  const rows = routes.map((entry) => {
    const evidence = {
      responsive:
        entry.surface === "public" || entry.surface === "auth"
          ? "fixture+prod"
          : "fixture",
      visual: referencesRoute(visual, entry.route),
      accessibility: referencesRoute(accessibility, entry.route),
      journey: referencesRoute(journeys, entry.route),
      unit: referencesRoute(unit, entry.route),
    };
    return { ...entry, evidence };
  });

  const surfaces = [...new Set(rows.map((row) => row.surface))].sort();
  const count = (predicate) => rows.filter(predicate).length;
  const direct = (row) =>
    row.evidence.visual || row.evidence.accessibility || row.evidence.journey || row.evidence.unit;
  const mark = (value) => (value ? "yes" : "—");

  const lines = [
    "# Route inventory and evidence matrix",
    "",
    "<!-- GENERATED by scripts/generate-route-inventory.mjs — do not edit by hand.",
    "     Regenerate: npm run generate:route-inventory",
    "     Verify:     npm run check:route-inventory -->",
    "",
    "Every TanStack file route in `src/routes/`, its surface, and the",
    "automated evidence layers that reference the route directly. The",
    "responsive sweep (`scripts/responsive-check.mjs`) derives the same",
    "file list, so every route is swept in the fixture build and",
    "public/auth routes are also swept in the production build. Visual,",
    "accessibility, journey/preview-smoke and unit columns are literal",
    "path references in the named spec/test folders; indirect coverage",
    "through shared components is not claimed, so `—` means no direct",
    "reference was found, not that the route is untested. This matrix is",
    "inventory evidence only: it does not claim staging, provider,",
    "manual screen-reader or launch readiness.",
    "",
    "## Summary",
    "",
    `- Routes: **${rows.length}** (${surfaces
      .map((surface) => `${surface} ${count((row) => row.surface === surface)}`)
      .join(", ")})`,
    `- Direct visual-baseline reference: **${count((row) => row.evidence.visual)}**`,
    `- Direct accessibility-spec reference: **${count((row) => row.evidence.accessibility)}**`,
    `- Direct browser-journey / preview-smoke reference: **${count((row) => row.evidence.journey)}**`,
    `- Direct unit/component-test reference: **${count((row) => row.evidence.unit)}**`,
    `- At least one direct reference beyond the responsive sweep: **${count(direct)}**`,
    `- Responsive sweep only (no direct reference): **${count((row) => !direct(row))}**`,
    "",
    "## Matrix",
    "",
    "| Route | Surface | Source | Responsive | Visual | Accessibility | Journey/smoke | Unit |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map(
      (row) =>
        `| \`${row.route}\` | ${row.surface} | \`${row.file}\` | ${row.evidence.responsive} | ${mark(row.evidence.visual)} | ${mark(row.evidence.accessibility)} | ${mark(row.evidence.journey)} | ${mark(row.evidence.unit)} |`,
    ),
    "",
  ];
  return { markdown: lines.join("\n"), rows };
}

async function main() {
  const check = process.argv.includes("--check");
  const { markdown, rows } = await buildMatrix();
  const outputPath = path.join(ROOT, OUTPUT);
  if (check) {
    const current = await readFile(outputPath, "utf8").catch(() => "");
    if (current !== markdown) {
      console.error(
        `${OUTPUT} is stale (${rows.length} routes). Run: npm run generate:route-inventory`,
      );
      process.exit(1);
    }
    console.log(`Route inventory current: ${rows.length} routes in ${OUTPUT}.`);
    return;
  }
  await writeFile(outputPath, markdown);
  console.log(`Wrote ${OUTPUT}: ${rows.length} routes.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
