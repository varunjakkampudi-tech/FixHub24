// @vitest-environment node
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { mockApp, signIn } from "./helpers";

/**
 * FR-1 security quarantine, post single-stack consolidation: the in-memory
 * demo backend (self-assigned roles, fake OTP/payment, IDOR-prone routers,
 * fake Redis/webhook) is deleted, not gated. These tests pin that it cannot
 * be reached and that privileged roles cannot be self-assigned through the
 * real PostgreSQL-backed API.
 */
describe("FR-1 security quarantine (demo stack deleted)", () => {
  it("prevents unauthenticated callers from self-assigning admin or merchant roles", async () => {
    const { app } = mockApp("customer");
    for (const [method, path] of [
      ["post", "/api/v1/auth/request-otp"],
      ["post", "/api/v1/auth/verify-otp"],
      ["post", "/api/v1/merchants/onboard"],
      ["post", "/api/v1/admin/roles/grant"],
      ["post", "/api/v1/admin/roles/revoke"],
    ] as const) {
      const result = await request(app)[method](path).send({
        email: "attacker@example.test",
        role: "admin",
        subjectId: randomUUID(),
      });
      expect([401, 404], `${method} ${path}`).toContain(result.status);
    }
  });

  it("a signed-in customer cannot reach admin, merchant, or technician workspaces", async () => {
    const { app } = mockApp("customer");
    const session = await signIn(app);
    const attempts: Array<["get" | "post" | "patch" | "put", string]> = [
      ["get", "/api/v1/admin/merchant-applications"],
      ["post", `/api/v1/admin/merchant-applications/${randomUUID()}/decision`],
      ["post", `/api/v1/admin/merchants/${randomUUID()}/verification`],
      ["post", "/api/v1/admin/roles/grant"],
      ["get", "/api/v1/admin/audit-log"],
      ["get", "/api/v1/admin/disputes"],
      ["get", "/api/v1/merchant/offers"],
      ["get", "/api/v1/merchant/profile"],
      ["get", "/api/v1/merchant/technicians"],
      ["get", "/api/v1/technician/jobs"],
    ];
    for (const [method, path] of attempts) {
      const result = await request(app)
        [method](path)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send({});
      expect(result.status, `${method} ${path}`).toBe(403);
      expect(result.body.error.code).toBe("ROLE_REQUIRED");
    }
  });

  it("a signed-in merchant cannot reach admin or customer workspaces", async () => {
    const { app } = mockApp("merchant");
    const session = await signIn(app, "merchant@example.test");
    for (const [method, path] of [
      ["get", "/api/v1/admin/merchant-applications"],
      ["post", "/api/v1/admin/roles/grant"],
      ["get", "/api/v1/customer/bookings"],
      ["post", "/api/v1/merchant-application"],
    ] as const) {
      const result = await request(app)
        [method](path)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send({});
      expect(result.status, `${method} ${path}`).toBe(403);
    }
  });

  it("mutating requests without the CSRF header are rejected", async () => {
    const { app } = mockApp("customer");
    const session = await signIn(app);
    const result = await request(app)
      .post("/api/v1/merchant-application")
      .set("Cookie", session.cookie)
      .send({
        businessName: "Synthetic Services",
        serviceCategories: ["electrician"],
        locality: "Tanuku",
      });
    // Valid session, missing CSRF header: 403 CSRF_FAILED (not a logout).
    expect(result.status).toBe(403);
    expect(result.body.error.code).toBe("CSRF_FAILED");
  });

  it("fake payment/webhook demo endpoints do not exist", async () => {
    const { app } = mockApp("admin");
    const session = await signIn(app, "admin@example.test");
    for (const [method, path] of [
      ["post", `/api/v1/bookings/${randomUUID()}/pay`],
      ["post", "/api/v1/webhooks/whatsapp"],
      ["post", `/api/v1/disputes/${randomUUID()}/resolve`],
    ] as const) {
      const result = await request(app)
        [method](path)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send({});
      expect(result.status, `${method} ${path}`).toBe(404);
    }
  });
});
