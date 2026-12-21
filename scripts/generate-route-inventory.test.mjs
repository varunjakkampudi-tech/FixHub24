import assert from "node:assert/strict";
import test from "node:test";

import {
  collectRoutes,
  publicPath,
  referencesRoute,
  surfaceOf,
} from "./generate-route-inventory.mjs";

test("publicPath strips TanStack layout underscores", () => {
  assert.equal(publicPath("/"), "/");
  assert.equal(publicPath("/admin_/access_/roles"), "/admin/access/roles");
  assert.equal(publicPath("/customer_/bookings_/$id_/cancel"), "/customer/bookings/$id/cancel");
  assert.equal(publicPath("/services_/$category_/$service"), "/services/$category/$service");
});

test("surfaceOf classifies every workspace", () => {
  assert.equal(surfaceOf("/"), "public");
  assert.equal(surfaceOf("/sign-in"), "auth");
  assert.equal(surfaceOf("/customer/bookings"), "customer");
  assert.equal(surfaceOf("/app/home"), "customer-app");
  assert.equal(surfaceOf("/merchant/requests"), "provider");
  assert.equal(surfaceOf("/technician/jobs"), "provider");
  assert.equal(surfaceOf("/admin/verification"), "admin");
  assert.equal(surfaceOf("/demo"), "demo-fixture");
  assert.equal(surfaceOf("/communications/preferences"), "communications");
});

test("referencesRoute matches concrete and template dynamic segments only", () => {
  const corpus = [
    'await page.goto("/customer/bookings");',
    "await page.goto(`/customer/bookings/${BOOKING_ID}/quote`);",
    'await page.goto("/services/electrician");',
  ].join("\n");
  assert.equal(referencesRoute(corpus, "/customer/bookings"), true);
  assert.equal(referencesRoute(corpus, "/customer/bookings/$id/quote"), true);
  assert.equal(referencesRoute(corpus, "/services/$category"), true);
  // A longer path must not claim its parent, and vice versa.
  assert.equal(referencesRoute(corpus, "/services"), false);
  assert.equal(referencesRoute(corpus, "/customer/bookings/$id"), false);
  assert.equal(referencesRoute(corpus, "/admin"), false);
});

test("collectRoutes finds a unique route for every route file", async () => {
  const routes = await collectRoutes();
  assert.ok(routes.length > 200, `expected the full route inventory, got ${routes.length}`);
  assert.equal(new Set(routes.map((entry) => entry.route)).size, routes.length);
  for (const expected of ["/", "/customer/bookings", "/merchant/requests", "/admin/verification"])
    assert.ok(
      routes.some((entry) => entry.route === expected),
      `missing ${expected}`,
    );
});
