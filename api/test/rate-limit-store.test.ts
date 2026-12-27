// @vitest-environment node
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createApiApp } from "../app";
import { PostgresRateLimitStore } from "../rate-limit-store";

/**
 * In-memory interpreter for exactly the rate_limit_counter statements the
 * store issues. It models the shared table two API instances would see;
 * the SQL itself is exercised against real PostgreSQL in
 * postgres-integration.test.ts.
 */
function sharedCounterPool() {
  const rows = new Map<string, { hits: number; resetAt: number }>();
  const statements: string[] = [];
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    statements.push(sql);
    const [bucket, keyHash] = values as [string, string];
    const id = `${bucket}:${keyHash}`;
    if (sql.startsWith("INSERT INTO rate_limit_counter")) {
      const windowMs = Number(values[2]);
      const existing = rows.get(id);
      const row =
        !existing || existing.resetAt <= Date.now()
          ? { hits: 1, resetAt: Date.now() + windowMs }
          : { hits: existing.hits + 1, resetAt: existing.resetAt };
      rows.set(id, row);
      return { rows: [{ hits: row.hits, reset_at: new Date(row.resetAt) }] };
    }
    if (sql.startsWith("DELETE FROM rate_limit_counter WHERE bucket = $1 AND reset_at")) {
      for (const [rowId, row] of rows)
        if (rowId.startsWith(`${bucket}:`) && row.resetAt <= Date.now()) rows.delete(rowId);
      return { rows: [] };
    }
    if (sql.startsWith("SELECT hits, reset_at FROM rate_limit_counter")) {
      const row = rows.get(id);
      return {
        rows:
          row && row.resetAt > Date.now()
            ? [{ hits: row.hits, reset_at: new Date(row.resetAt) }]
            : [],
      };
    }
    if (sql.startsWith("UPDATE rate_limit_counter")) {
      const row = rows.get(id);
      if (row && row.resetAt > Date.now()) row.hits = Math.max(row.hits - 1, 0);
      return { rows: [] };
    }
    if (sql.startsWith("DELETE FROM rate_limit_counter WHERE bucket = $1 AND key_hash")) {
      rows.delete(id);
      return { rows: [] };
    }
    if (sql.startsWith("DELETE FROM rate_limit_counter WHERE bucket = $1")) {
      for (const rowId of [...rows.keys()]) if (rowId.startsWith(`${bucket}:`)) rows.delete(rowId);
      return { rows: [] };
    }
    return { rows: [] };
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  return { pool, rows, statements };
}

describe("PostgresRateLimitStore", () => {
  it("counts across store instances, buckets separately, and stores only key digests", async () => {
    const { pool, rows } = sharedCounterPool();
    const first = new PostgresRateLimitStore(pool, "auth-code");
    const second = new PostgresRateLimitStore(pool, "auth-code");
    const otherBucket = new PostgresRateLimitStore(pool, "auth-verify");
    first.init({ windowMs: 60_000 } as never);
    second.init({ windowMs: 60_000 } as never);
    otherBucket.init({ windowMs: 60_000 } as never);

    expect(first.localKeys).toBe(false);
    expect((await first.increment("203.0.113.7:email-hash")).totalHits).toBe(1);
    // A second instance (restart / replica) continues the same counter.
    expect((await second.increment("203.0.113.7:email-hash")).totalHits).toBe(2);
    expect((await otherBucket.increment("203.0.113.7:email-hash")).totalHits).toBe(1);
    expect((await first.get("203.0.113.7:email-hash"))?.totalHits).toBe(2);

    // Raw keys (IPs / subject ids) never reach storage.
    for (const id of rows.keys()) {
      expect(id).not.toContain("203.0.113.7");
      expect(id.split(":")[1]).toMatch(/^[0-9a-f]{64}$/);
    }

    await first.decrement("203.0.113.7:email-hash");
    expect((await first.get("203.0.113.7:email-hash"))?.totalHits).toBe(1);
    await first.resetKey("203.0.113.7:email-hash");
    expect(await first.get("203.0.113.7:email-hash")).toBeUndefined();
    await otherBucket.resetAll();
    expect(rows.size).toBe(0);
  });

  it("rejects invalid bucket names", () => {
    const { pool } = sharedCounterPool();
    expect(() => new PostgresRateLimitStore(pool, "Auth Code!")).toThrow(/bucket/);
  });

  it("fails closed when the database cannot record a hit", async () => {
    const pool = {
      connect: vi.fn().mockRejectedValue(new Error("database unavailable")),
    } as unknown as Pick<Pool, "connect">;
    const store = new PostgresRateLimitStore(pool, "api");
    store.init({ windowMs: 60_000 } as never);
    await expect(store.increment("203.0.113.7")).rejects.toThrow("database unavailable");
  });

  it("enforces one shared limit across two API app instances", async () => {
    const { pool } = sharedCounterPool();
    const makeApp = () =>
      createApiApp({
        environment: "test",
        allowedOrigins: ["http://localhost:5173"],
        databasePool: pool,
        marketplacePool: pool,
        sharedRateLimitStore: true,
        rateLimit: { windowMs: 60_000, limit: 2 },
      });
    const appA = makeApp();
    const appB = makeApp();
    await request(appA).get("/api/v1/services").expect(404);
    await request(appB).get("/api/v1/services").expect(404);
    const limited = await request(appA).get("/api/v1/services").expect(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
  });
});
