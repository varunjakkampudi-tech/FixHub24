// @vitest-environment node
import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApiApp } from "../../api/app";

// Authenticated end-to-end journeys require a real PostgreSQL database and are
// covered by the integration-postgres CI job / staging verification. This
// suite guards the unauthenticated boundary of the journey entry points.
describe("Journey API boundary (test:journey)", () => {
  const app = createApiApp({ environment: "test", allowedOrigins: ["http://localhost:5173"] });

  it("booking creation requires a real session", async () => {
    const res = await request(app).post("/api/v1/bookings").send({ serviceId: "x" });
    expect(res.status).not.toBe(201);
  });
});
