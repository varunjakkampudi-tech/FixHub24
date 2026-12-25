// @vitest-environment node
import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApiApp } from "../../api/app";

describe("Sanity Test Suite (test:sanity) — real stack only", () => {
  const app = createApiApp({ environment: "test", allowedOrigins: ["http://localhost:5173"] });

  it("boots and serves liveness with security headers", async () => {
    const res = await request(app).get("/health/live");
    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("does not expose seeded preview accounts or phone-OTP preview login", async () => {
    const res = await request(app)
      .post("/api/v1/auth/otp/request")
      .send({ phone: "+919999999999" });
    expect(res.status).toBe(404);
  });
});
