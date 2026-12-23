// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createApiApp } from "../app";
import { pageTotal } from "../pagination";
import { mockApp, signIn, testSecret } from "./helpers";

/**
 * Real behaviour tests for previously uncovered api/ branches (non-UI):
 * readiness fallback/probe failure in api/app.ts, technician assignment /
 * acceptance state conflicts and quote eligibility in api/lifecycle.ts,
 * technician update de-duplication/deactivation in api/onboarding.ts, and
 * the empty-page count fallback in api/pagination.ts. Mocked-pool evidence
 * only — no real PostgreSQL constraints are exercised.
 */

function assignedRow(status: string, overrides: Record<string, unknown> = {}) {
  return {
    id: randomUUID(),
    customer_id: randomUUID(),
    merchant_id: randomUUID(),
    service_id: randomUUID(),
    status,
    scheduled_at: new Date(Date.now() + 3_600_000),
    visit_price_paise: 40000,
    labor_estimate_paise: 45000,
    parts_estimate_paise: null,
    dispatch_round: 1,
    technician_accepted_at: null,
    ...overrides,
  };
}

describe("readiness without a runtime probe (api/app.ts)", () => {
  it("is ready outside production with no dependencies configured, and says so", async () => {
    const app = createApiApp({ environment: "test", allowedOrigins: ["http://localhost:5173"] });
    const ready = await request(app).get("/health/ready").expect(200);
    expect(ready.body).toEqual({
      status: "ready",
      mode: "test",
      dependencies: {
        database: "not_configured",
        auth: "not_configured",
        email: "not_configured",
      },
    });
  });

  it("is never ready in production with no dependencies configured", async () => {
    const app = createApiApp({
      environment: "production",
      allowedOrigins: ["https://example.test"],
    });
    const ready = await request(app).get("/health/ready").expect(503);
    expect(ready.body.status).toBe("not_ready");
    expect(ready.body.mode).toBe("production");
  });

  it("reports not_ready and releases the client when the configured database probe fails", async () => {
    const release = vi.fn();
    const client = {
      query: vi.fn(async () => {
        throw new Error("synthetic probe failure");
      }),
      release,
    } as unknown as PoolClient;
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
    const app = createApiApp({
      environment: "test",
      allowedOrigins: ["http://localhost:5173"],
      databasePool: pool,
      marketplacePool: pool,
      authConfig: { hmacSecret: testSecret, production: false, webOrigins: [] },
      sendAuthEmail: async () => undefined,
    });
    const ready = await request(app).get("/health/ready").expect(503);
    expect(ready.body.status).toBe("not_ready");
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("caches the probe result for the TTL, coalesces concurrent probes, then re-probes", async () => {
    const probe = vi.fn(async () => true);
    const app = createApiApp({
      environment: "test",
      allowedOrigins: ["http://localhost:5173"],
      runtimeDependenciesReady: probe,
      readinessCacheTtlMs: 30,
    });
    await Promise.all([
      request(app).get("/health/ready").expect(200),
      request(app).get("/health/ready").expect(200),
      request(app).get("/health/ready").expect(200),
    ]);
    expect(probe).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 45));
    await request(app).get("/health/ready").expect(200);
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it("rate-limits readiness floods with the standard error envelope", async () => {
    const app = createApiApp({
      environment: "test",
      allowedOrigins: ["http://localhost:5173"],
      healthRateLimit: { windowMs: 60_000, limit: 2 },
    });
    await request(app).get("/health/ready").expect(200);
    await request(app).get("/health/ready").expect(200);
    const limited = await request(app).get("/health/ready").expect(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    expect(limited.body.requestId).toBeTruthy();
    // Liveness is not throttled by the readiness limiter.
    await request(app).get("/health/live").expect(200);
  });

  it("reports not_ready when the pool cannot hand out a client at all", async () => {
    const pool = {
      connect: vi.fn().mockRejectedValue(new Error("synthetic connect failure")),
    } as unknown as Pick<Pool, "connect">;
    const app = createApiApp({
      environment: "test",
      allowedOrigins: ["http://localhost:5173"],
      databasePool: pool,
      marketplacePool: pool,
      authConfig: { hmacSecret: testSecret, production: false, webOrigins: [] },
      sendAuthEmail: async () => undefined,
    });
    await request(app).get("/health/ready").expect(503);
  });
});

describe("technician assignment and acceptance state conflicts (api/lifecycle.ts)", () => {
  it.each(["offered", "completed", "cancelled"])(
    "refuses to assign a technician to a %s job and writes nothing",
    async (status) => {
      const row = assignedRow(status);
      const { app, sql } = mockApp("merchant", (statement) => {
        if (statement.includes("FROM service_booking WHERE id = $1 AND merchant_id = $2"))
          return { rows: [row] };
        return undefined;
      });
      const session = await signIn(app, "merchant@example.test");
      const result = await request(app)
        .post(`/api/v1/merchant/jobs/${row.id}/assign-technician`)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send({ technicianId: randomUUID() })
        .expect(409);
      expect(result.body.error.code).toBe("JOB_STATE_CONFLICT");
      expect(sql.some((s) => s.includes("UPDATE service_booking SET technician_id"))).toBe(false);
      expect(
        sql.some((s) => s.includes("WHERE id = $1 AND merchant_id = $2 AND active = true")),
      ).toBe(false);
    },
  );

  it.each(["in_progress", "completed"])(
    "refuses technician acceptance of a %s job and writes nothing",
    async (status) => {
      const row = assignedRow(status);
      const { app, sql } = mockApp("technician", (statement) => {
        if (statement.includes("JOIN technician_profile t")) return { rows: [row] };
        return undefined;
      });
      const session = await signIn(app, "technician@example.test");
      const result = await request(app)
        .post(`/api/v1/technician/jobs/${row.id}/accept`)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send({})
        .expect(409);
      expect(result.body.error.code).toBe("JOB_STATE_CONFLICT");
      expect(sql.some((s) => s.includes("SET technician_accepted_at"))).toBe(false);
    },
  );

  it.each([
    ["pending verification", [{ verification_status: "pending" }]],
    ["no merchant profile", []],
  ])(
    "refuses a technician quote when the merchant has %s and inserts no quote",
    async (_label, profileRows) => {
      const row = assignedRow("accepted");
      const { app, sql } = mockApp("technician", (statement) => {
        if (statement.includes("JOIN technician_profile t")) return { rows: [row] };
        if (statement.includes("SELECT verification_status FROM merchant_profile"))
          return { rows: profileRows };
        return undefined;
      });
      const session = await signIn(app, "technician@example.test");
      const result = await request(app)
        .post(`/api/v1/technician/jobs/${row.id}/quote`)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send({ visitPricePaise: 40000, laborEstimatePaise: 45000 })
        .expect(403);
      expect(result.body.error.code).toBe("MERCHANT_NOT_ELIGIBLE");
      expect(sql.some((s) => s.includes("INSERT INTO booking_quote"))).toBe(false);
      expect(sql.some((s) => s.includes("UPDATE booking_quote SET status = 'superseded'"))).toBe(
        false,
      );
    },
  );
});

describe("technician update (api/onboarding.ts)", () => {
  it("de-duplicates categories, passes active=false through (not null), and audits it", async () => {
    const technicianId = randomUUID();
    const updatedRow = {
      id: technicianId,
      display_name: "Field Technician",
      service_categories: ["plumbing", "ac"],
      active: false,
    };
    const { app, calls } = mockApp("merchant", (statement) => {
      if (statement.includes("service_categories = COALESCE($6")) return { rows: [updatedRow] };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const result = await request(app)
      .patch(`/api/v1/merchant/technicians/${technicianId}`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ serviceCategories: ["plumbing", "plumbing", "ac"], active: false })
      .expect(200);
    expect(result.body.technician).toEqual(updatedRow);

    const update = calls.find((c) => c.sql.includes("service_categories = COALESCE($6"));
    // $6 categories de-duplicated in first-seen order; $7 active is false,
    // so COALESCE($7, active) deactivates instead of keeping the old value.
    expect(update?.values[5]).toEqual(["plumbing", "ac"]);
    expect(update?.values[6]).toBe(false);

    const audit = calls.find((c) => c.sql.includes("INSERT INTO audit_log"));
    expect(audit?.values).toContain("technician.updated");
    expect(audit?.values).toContain(JSON.stringify({ active: false }));
  });
});

describe("pageTotal empty-page fallback (api/pagination.ts)", () => {
  const pagination = { limit: 50, offset: 100 };

  it("runs the count query only for an empty page beyond offset 0", async () => {
    const query = vi.fn(async () => ({ rows: [{ total: "7" }] }));
    await expect(pageTotal({ query }, [], pagination, "SELECT count", ["x"])).resolves.toBe(7);
    expect(query).toHaveBeenCalledWith("SELECT count", ["x"]);

    const idle = vi.fn(async () => ({ rows: [{ total: 99 }] }));
    await expect(pageTotal({ query: idle }, [{ id: 1 }], pagination, "SELECT", [])).resolves.toBe(
      undefined,
    );
    await expect(
      pageTotal({ query: idle }, [], { limit: 50, offset: 0 }, "SELECT", []),
    ).resolves.toBe(undefined);
    expect(idle).not.toHaveBeenCalled();
  });

  it.each([
    ["missing count row", []],
    ["non-numeric total", [{ total: "not-a-number" }]],
    ["negative total", [{ total: -3 }]],
  ])("falls back to 0 for a %s instead of inventing a total", async (_label, rows) => {
    const query = vi.fn(async () => ({ rows }));
    await expect(pageTotal({ query }, [], pagination, "SELECT count", [])).resolves.toBe(0);
  });
});
