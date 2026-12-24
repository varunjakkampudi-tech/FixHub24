// @vitest-environment node
import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApiApp } from "../../api/app";

describe("Critical Test Suite (test:critical) — single PostgreSQL stack", () => {
  const app = createApiApp({ environment: "test", allowedOrigins: ["http://localhost:5173"] });

  it("does not mount the deleted in-memory preview backend", async () => {
    for (const path of [
      "/api/v1/demo/prices/electrician",
      "/api/v1/auth/otp/request",
      "/api/v1/merchants",
      "/api/v1/webhooks/whatsapp",
    ]) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(404);
    }
  });

  it("rejects unauthenticated access to protected marketplace endpoints", async () => {
    const res = await request(app).get("/api/v1/bookings");
    expect(res.status).not.toBe(200);
  });

  it("reports honest health mode, never local-demo", async () => {
    const res = await request(app).get("/health/live");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "alive", mode: "test" });
  });
});
