// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createApiApp } from "../app";
import { runtimeConfigFromEnvironment } from "../config";

const origins = ["http://localhost:5173"];

describe("phase 6A security hardening", () => {
  it("gives every handler error the OpenAPI envelope with a matching requestId", async () => {
    const pool = {
      connect: vi
        .fn()
        .mockResolvedValue({ query: vi.fn(async () => ({ rows: [] })), release: vi.fn() }),
    } as unknown as Pick<Pool, "connect">;
    const app = createApiApp({
      environment: "test",
      allowedOrigins: origins,
      databasePool: pool,
      authConfig: {
        hmacSecret: "a-secure-test-secret-that-is-over-32-bytes",
        production: false,
        webOrigins: origins,
      },
      sendAuthEmail: async () => undefined,
    });
    const invalid = await request(app)
      .post("/api/v1/auth/code")
      .send({ email: "not-an-email" })
      .expect(400);
    expect(Object.keys(invalid.body).sort()).toEqual(["error", "requestId"]);
    // No locale was supplied, so the Telugu-first default message is used.
    expect(invalid.body.error).toEqual({
      code: "INVALID_INPUT",
      message: "సరైన ఇమెయిల్ చిరునామా నమోదు చేయండి.",
    });
    expect(invalid.body.requestId).toBe(invalid.headers["x-request-id"]);

    const unauthenticated = await request(app).get("/api/v1/auth/me").expect(401);
    expect(unauthenticated.body.error.code).toBe("AUTH_REQUIRED");
    expect(unauthenticated.body.requestId).toBe(unauthenticated.headers["x-request-id"]);
    // No cookies were presented, so none are cleared (no forced logout).
    expect(unauthenticated.headers["set-cookie"]).toBeUndefined();
  });

  it("serves API/health JSON no-store under deny-all CSP and restrictive headers", async () => {
    const app = createApiApp({ environment: "test", allowedOrigins: origins });
    for (const path of ["/health/live", "/api/v1/does-not-exist"]) {
      const result = await request(app).get(path);
      expect(result.headers["cache-control"]).toBe("no-store");
      expect(result.headers["content-security-policy"]).toBe(
        "default-src 'none'; frame-ancestors 'none'",
      );
      expect(result.headers["x-frame-options"]).toBe("DENY");
      expect(result.headers["referrer-policy"]).toBe("no-referrer");
      expect(result.headers["permissions-policy"]).toContain("camera=()");
      expect(result.headers["cross-origin-resource-policy"]).toBe("same-site");
      // HSTS is production-only so dev hosts are never pinned to HTTPS.
      expect(result.headers["strict-transport-security"]).toBeUndefined();
    }
    const docs = await request(app).get("/docs/").expect(200);
    expect(docs.headers["content-security-policy"]).not.toContain("default-src 'none'");
  });

  it("sets HSTS only in production", async () => {
    const app = createApiApp({
      environment: "production",
      allowedOrigins: ["https://example.test"],
    });
    const live = await request(app).get("/health/live").expect(200);
    expect(live.headers["strict-transport-security"]).toContain("max-age=15552000");
    expect(live.headers["strict-transport-security"]).toContain("includeSubDomains");
  });

  it("restricts CORS preflight to the headers and methods the client uses", async () => {
    const app = createApiApp({ environment: "test", allowedOrigins: origins });
    const preflight = await request(app)
      .options("/api/v1/auth/code")
      .set("origin", "http://localhost:5173")
      .set("access-control-request-method", "POST")
      .set("access-control-request-headers", "content-type,x-csrf-token,x-custom-header")
      .expect(204);
    const allowed = preflight.headers["access-control-allow-headers"] ?? "";
    expect(allowed).toContain("x-csrf-token");
    expect(allowed).not.toContain("x-custom-header");
    expect(preflight.headers["access-control-allow-methods"]).toContain("PATCH");
    expect(preflight.headers["access-control-max-age"]).toBe("600");
  });

  it("honours only UUID-shaped inbound request ids", async () => {
    const app = createApiApp({ environment: "test", allowedOrigins: origins });
    const supplied = randomUUID();
    const honoured = await request(app)
      .get("/health/live")
      .set("x-request-id", supplied)
      .expect(200);
    expect(honoured.headers["x-request-id"]).toBe(supplied);
    const replaced = await request(app)
      .get("/health/live")
      .set("x-request-id", "not a uuid; injected")
      .expect(200);
    expect(replaced.headers["x-request-id"]).toMatch(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
    expect(replaced.headers["x-request-id"]).not.toContain("injected");
  });

  it("keeps /metrics disabled without a token and gated with one", async () => {
    const disabled = createApiApp({ environment: "test", allowedOrigins: origins });
    const missing = await request(disabled).get("/metrics").expect(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");
    expect(missing.body.requestId).toBe(missing.headers["x-request-id"]);

    const token = "metrics-test-token-that-is-over-32-bytes";
    const app = createApiApp({ environment: "test", allowedOrigins: origins, metricsToken: token });
    await request(app).get("/metrics").expect(401);
    await request(app).get("/metrics").set("authorization", "Bearer wrong-token").expect(401);
    await request(app).get("/health/live").expect(200);
    await request(app).get("/api/v1/does-not-exist").expect(404);
    const metrics = await request(app)
      .get("/metrics")
      .set("authorization", `Bearer ${token}`)
      .expect(200);
    expect(metrics.headers["cache-control"]).toBe("no-store");
    // /metrics requests themselves are excluded from the counters.
    expect(metrics.body.requests).toMatchObject({ total: 2, "2xx": 1, "4xx": 1 });
    expect(metrics.body.scope).toContain("process-local");
    expect(JSON.stringify(metrics.body)).not.toContain(token);
  });

  it("refuses a short metrics token at config time", () => {
    expect(() =>
      runtimeConfigFromEnvironment({ NODE_ENV: "test", FIXHUB24_METRICS_TOKEN: "short" }),
    ).toThrow(/FIXHUB24_METRICS_TOKEN/);
    expect(
      runtimeConfigFromEnvironment({
        NODE_ENV: "test",
        FIXHUB24_METRICS_TOKEN: "metrics-test-token-that-is-over-32-bytes",
      }).metricsToken,
    ).toBe("metrics-test-token-that-is-over-32-bytes");
    expect(runtimeConfigFromEnvironment({ NODE_ENV: "test" }).metricsToken).toBeUndefined();
  });

  it("returns the standard envelope when WhatsApp verification is rate limited", async () => {
    const subjectId = randomUUID();
    const client = {
      query: vi.fn(async (sql: string) =>
        sql.includes("SELECT s.subject_id")
          ? { rows: [{ subject_id: subjectId, roles: ["customer"] }] }
          : { rows: [] },
      ),
      release: vi.fn(),
    } as unknown as PoolClient;
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
    const app = createApiApp({
      environment: "test",
      allowedOrigins: origins,
      databasePool: pool,
      marketplacePool: pool,
      authConfig: {
        hmacSecret: "a-secure-test-secret-that-is-over-32-bytes",
        production: false,
        webOrigins: origins,
      },
      sendAuthEmail: async () => undefined,
      whatsappContact: {
        config: {
          hmacSecret: "a-long-enough-test-secret-for-hmac",
          encryptionKey: Buffer.alloc(32, 7),
        },
        sendVerification: async () => undefined,
      },
    });
    const send = () =>
      request(app)
        .post("/api/v1/account/whatsapp/verification")
        .set("Cookie", "fixhub24_session=session-token; fixhub24_csrf=csrf-token")
        .set("x-csrf-token", "csrf-token")
        .send({});
    for (let attempt = 0; attempt < 5; attempt += 1) await send();
    const limited = await send().expect(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    expect(limited.body.requestId).toBe(limited.headers["x-request-id"]);
    expect(limited.headers["content-type"]).toContain("application/json");
  });
});
