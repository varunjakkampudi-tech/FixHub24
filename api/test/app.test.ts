// @vitest-environment node
import { PassThrough } from "node:stream";

import pino from "pino";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createApiApp } from "../app";

const demoRoutes: Array<[string, string]> = [
  ["get", "/api/v1/demo/prices/electrician"],
  ["post", "/api/v1/auth/request-otp"],
  ["post", "/api/v1/auth/verify-otp"],
  ["get", "/api/v1/merchants"],
  ["post", "/api/v1/merchants/onboard"],
  ["get", "/api/v1/bookings"],
  ["post", "/api/v1/bookings"],
  ["post", "/api/v1/dispatch/accept"],
  ["get", "/api/v1/disputes"],
  ["get", "/api/v1/notifications"],
  ["get", "/api/v1/webhooks/whatsapp"],
  ["post", "/api/v1/webhooks/whatsapp"],
];

describe("FixHub24 API foundation (single PostgreSQL stack)", () => {
  it("sets security headers and provides honest liveness and OpenAPI docs", async () => {
    const app = createApiApp({ environment: "test", allowedOrigins: ["http://localhost:5173"] });
    const live = await request(app).get("/health/live").expect(200);
    expect(live.body).toEqual({ status: "alive", mode: "test" });
    expect(live.headers["x-powered-by"]).toBeUndefined();
    expect(live.headers["x-content-type-options"]).toBe("nosniff");
    expect(live.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/i);

    const docs = await request(app).get("/openapi.json").expect(200);
    expect(docs.body.openapi).toBe("3.1.0");
    expect(docs.body.paths["/api/v1/demo/prices/{category}"]).toBeUndefined();
    expect(docs.body.paths["/api/v1/merchant-application"]).toBeDefined();
    expect(docs.body.paths["/api/v1/customer/bookings/{id}/cod-confirmation"]).toBeDefined();
    expect(
      docs.body.paths["/api/v1/customer/pricing-preview"].get.parameters.map(
        (parameter: { name: string }) => parameter.name,
      ),
    ).toEqual(["serviceId", "addressId", "scheduledAt"]);
    await request(app).get("/docs/").expect(200);
  });

  it("returns 404 for every deleted in-memory demo route in every environment", async () => {
    for (const environment of ["test", "development"] as const) {
      const app = createApiApp({ environment, allowedOrigins: ["http://localhost:5173"] });
      for (const [method, path] of demoRoutes) {
        const result = await request(app)[method as "get"](path).send({});
        expect(result.status, `${environment} ${method} ${path}`).toBe(404);
        expect(result.body.error.code).toBe("NOT_FOUND");
      }
    }
    const production = createApiApp({
      environment: "production",
      allowedOrigins: ["https://example.test"],
    });
    for (const [method, path] of demoRoutes) {
      const result = await request(production)[method as "get"](path).send({});
      expect(result.status, `production ${method} ${path}`).toBe(404);
    }
  });

  it("gates Swagger docs in production unless explicitly enabled", async () => {
    const production = createApiApp({
      environment: "production",
      allowedOrigins: ["https://example.test"],
    });
    await request(production).get("/openapi.json").expect(404);
    await request(production).get("/docs/").expect(404);

    const enabled = createApiApp({
      environment: "production",
      allowedOrigins: ["https://example.test"],
      docsEnabled: true,
    });
    await request(enabled).get("/openapi.json").expect(200);
  });

  it("refuses unsafe production app configuration at construction", () => {
    expect(() =>
      createApiApp({ environment: "production", allowedOrigins: ["http://example.test"] }),
    ).toThrow(/HTTPS/);
    expect(() =>
      createApiApp({ environment: "production", allowedOrigins: ["https://localhost:5173"] }),
    ).toThrow(/HTTPS/);
    expect(() => createApiApp({ environment: "production", allowedOrigins: ["*"] })).toThrow(
      /Wildcard/,
    );
    expect(() =>
      createApiApp({
        environment: "production",
        allowedOrigins: ["https://example.test"],
        trustProxy: true,
      }),
    ).toThrow(/trustProxy/);
  });

  it("reports production ready only when dependencies are configured and reachable", async () => {
    const unconfigured = createApiApp({
      environment: "production",
      allowedOrigins: ["https://example.test"],
      runtimeDependenciesReady: true,
    });
    const notReady = await request(unconfigured).get("/health/ready").expect(503);
    expect(notReady.body).toMatchObject({
      status: "not_ready",
      mode: "production",
      dependencies: { database: "not_configured" },
    });

    const pool = {
      connect: async () => ({ query: async () => ({ rows: [] }), release: () => undefined }),
    };
    const configured = createApiApp({
      environment: "production",
      allowedOrigins: ["https://example.test"],
      databasePool: pool as never,
      marketplacePool: pool as never,
      authConfig: {
        hmacSecret: "production-test-secret-that-is-long-enough-32",
        production: true,
        webOrigins: ["https://example.test"],
      },
      sendAuthEmail: async () => undefined,
    });
    const ready = await request(configured).get("/health/ready").expect(200);
    expect(ready.body).toMatchObject({
      status: "ready",
      mode: "production",
      dependencies: { database: "configured", auth: "configured", email: "configured" },
    });
    const live = await request(configured).get("/health/live").expect(200);
    expect(live.body).toEqual({ status: "alive", mode: "production" });
  });

  it("bounds JSON bodies and rejects malformed JSON without leaking parser details", async () => {
    const app = createApiApp({ environment: "test", allowedOrigins: ["http://localhost:5173"] });
    await request(app)
      .post("/api/v1/auth/code")
      .set("content-type", "application/json")
      .send("{")
      .expect(400);
    const tooLarge = await request(app)
      .post("/api/v1/auth/code")
      .set("content-type", "application/json")
      .send({ sample: "x".repeat(33 * 1024) })
      .expect(413);
    expect(tooLarge.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("allows credentialed CORS only for exact configured origins", async () => {
    const app = createApiApp({ environment: "test", allowedOrigins: ["http://localhost:5173"] });
    const allowed = await request(app)
      .get("/health/live")
      .set("origin", "http://localhost:5173")
      .expect(200);
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(allowed.headers["access-control-expose-headers"]).toContain("x-request-id");
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");
    const rejected = await request(app)
      .get("/health/live")
      .set("origin", "https://attacker.test")
      .expect(200);
    expect(rejected.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("returns a safe 429 envelope after the configured request limit", async () => {
    const app = createApiApp({
      environment: "test",
      allowedOrigins: ["http://localhost:5173"],
      rateLimit: { windowMs: 60_000, limit: 1 },
    });
    await request(app).get("/api/v1/services").expect(404);
    const limited = await request(app).get("/api/v1/services").expect(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    expect(limited.headers.ratelimit).toBeDefined();
    expect(limited.headers["x-ratelimit-limit"]).toBeUndefined();
  });

  it("does not log query strings or request body/contact data", async () => {
    const lines: string[] = [];
    const stream = new PassThrough();
    stream.on("data", (chunk: Buffer) => lines.push(chunk.toString("utf8")));
    const logger = pino({ level: "info" }, stream);
    const app = createApiApp({
      environment: "test",
      allowedOrigins: ["http://localhost:5173"],
      logger,
    });
    await request(app)
      .get("/health/live?email=private@example.test&token=sample-secret")
      .expect(200);
    await request(app)
      .post("/api/v1/auth/code?email=body@example.test&token=body-secret")
      .send({
        email: "body@example.test",
        phone: "+919876543210",
        address: "1 Synthetic Road",
        password: "body-password",
        token: "body-secret",
        message: "Synthetic private support note",
      })
      .expect(404);
    // Wait for the log line itself, not an arbitrary sleep.
    await vi.waitFor(() => expect(lines.join("")).toContain("requestId"));
    const output = lines.join("");
    expect(output).toContain("requestId");
    expect(output).not.toContain("private@example.test");
    expect(output).not.toContain("sample-secret");
    expect(output).not.toContain("body@example.test");
    expect(output).not.toContain("+919876543210");
    expect(output).not.toContain("Synthetic Road");
    expect(output).not.toContain("body-password");
    expect(output).not.toContain("body-secret");
    expect(output).not.toContain("Synthetic private support note");
  });
});
