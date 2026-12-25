// @vitest-environment node
import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApiApp } from "../../api/app";

describe("Regression Test Suite — demo-stack removal", () => {
  const app = createApiApp({ environment: "test", allowedOrigins: ["http://localhost:5173"] });

  it("fake payment marking endpoint is gone", async () => {
    const res = await request(app)
      .post("/api/v1/bookings/any-id/payment")
      .send({ method: "online_upi", status: "paid" });
    expect(res.status).not.toBe(200);
  });

  it("self-verified merchant onboarding via preview route is gone", async () => {
    const res = await request(app).post("/api/v1/merchants/onboard").send({ name: "x" });
    expect(res.status).toBe(404);
  });

  it("unknown API routes return 404, not preview data", async () => {
    const res = await request(app).get("/api/v1/does-not-exist");
    expect(res.status).toBe(404);
  });
});
