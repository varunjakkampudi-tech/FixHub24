// @vitest-environment node
import { readFile } from "node:fs/promises";
import express from "express";
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import {
  capacityEligibleJoinSql,
  createCapacityHandlers,
  getMerchantCapacity,
  hasCapacityForBooking,
  isWithinCapacity,
} from "../capacity";
import { offerBookingToEligibleMerchants } from "../dispatch";

const merchant = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherMerchant = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

type Profile = { maxConcurrentBookings: number; maxDailyBookings: number };
type Counts = { activeBookings: number; dayBookings: number };

/**
 * Stateful fake pool interpreting only the statements capacity.ts issues:
 * profile lock/read, capacity update, audit insert, and the counts query
 * (answered from seeded counts — the SQL itself is asserted separately,
 * since only PostgreSQL can prove the aggregate semantics).
 */
function fixture(
  profiles: Record<string, Profile> = {
    [merchant]: { maxConcurrentBookings: 3, maxDailyBookings: 10 },
  },
  counts: Record<string, Counts> = { [merchant]: { activeBookings: 1, dayBookings: 4 } },
) {
  const state = new Map(Object.entries(profiles).map(([id, profile]) => [id, { ...profile }]));
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql.trim())) return { rows: [] };
    if (sql.includes("FROM merchant_profile m") && sql.includes("cap.active_bookings")) {
      const profile = state.get(String(values[0]));
      if (!profile) return { rows: [] };
      const usage = counts[String(values[0])] ?? { activeBookings: 0, dayBookings: 0 };
      return {
        rows: [
          {
            max_concurrent_bookings: profile.maxConcurrentBookings,
            max_daily_bookings: profile.maxDailyBookings,
            active_bookings: usage.activeBookings,
            day_bookings: usage.dayBookings,
          },
        ],
      };
    }
    if (sql.includes("FROM merchant_profile WHERE subject_id = $1 FOR UPDATE")) {
      const profile = state.get(String(values[0]));
      return {
        rows: profile
          ? [
              {
                max_concurrent_bookings: profile.maxConcurrentBookings,
                max_daily_bookings: profile.maxDailyBookings,
              },
            ]
          : [],
      };
    }
    if (sql.includes("UPDATE merchant_profile")) {
      const profile = state.get(String(values[0]));
      if (profile) {
        profile.maxConcurrentBookings = Number(values[1]);
        profile.maxDailyBookings = Number(values[2]);
      }
      return { rows: [] };
    }
    return { rows: [] };
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  return { pool, client, state, calls };
}

function appWith(pool: Pick<Pool, "connect">, subjectId: string | null = merchant) {
  const handlers = createCapacityHandlers(pool);
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    if (subjectId) res.locals.auth = { subjectId, roles: ["merchant"] };
    next();
  });
  app.get("/api/v1/merchant/capacity", handlers.getCapacity);
  app.patch("/api/v1/merchant/capacity", handlers.updateCapacity);
  return app;
}

describe("merchant capacity handlers", () => {
  it("returns own limits with current usage and remaining slots", async () => {
    const { pool } = fixture();
    const response = await request(appWith(pool)).get("/api/v1/merchant/capacity").expect(200);
    expect(response.body.capacity).toEqual({
      maxConcurrentBookings: 3,
      maxDailyBookings: 10,
      activeBookings: 1,
      dayBookings: 4,
      remainingConcurrent: 2,
      remainingDaily: 6,
      hasCapacity: true,
    });
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("reports full capacity at either cap and clamps remaining slots at zero", async () => {
    const atConcurrent = fixture(undefined, {
      [merchant]: { activeBookings: 3, dayBookings: 4 },
    });
    const first = await request(appWith(atConcurrent.pool))
      .get("/api/v1/merchant/capacity")
      .expect(200);
    expect(first.body.capacity.hasCapacity).toBe(false);
    expect(first.body.capacity.remainingConcurrent).toBe(0);

    const overDaily = fixture(undefined, {
      [merchant]: { activeBookings: 1, dayBookings: 12 },
    });
    const second = await request(appWith(overDaily.pool))
      .get("/api/v1/merchant/capacity")
      .expect(200);
    expect(second.body.capacity.hasCapacity).toBe(false);
    expect(second.body.capacity.remainingDaily).toBe(0);
  });

  it("requires sign-in and an own merchant profile", async () => {
    const { pool } = fixture();
    await request(appWith(pool, null)).get("/api/v1/merchant/capacity").expect(401);
    await request(appWith(pool, null))
      .patch("/api/v1/merchant/capacity")
      .send({ maxDailyBookings: 5 })
      .expect(401);
    const missing = await request(appWith(pool, otherMerchant))
      .get("/api/v1/merchant/capacity")
      .expect(404);
    expect(missing.body.error.code).toBe("MERCHANT_PROFILE_NOT_FOUND");
    await request(appWith(pool, otherMerchant))
      .patch("/api/v1/merchant/capacity")
      .send({ maxDailyBookings: 5 })
      .expect(404);
  });

  it("updates both limits, audits, and returns fresh usage", async () => {
    const { pool, state, calls } = fixture();
    const response = await request(appWith(pool))
      .patch("/api/v1/merchant/capacity")
      .send({ maxConcurrentBookings: 5, maxDailyBookings: 20 })
      .expect(200);
    expect(response.body.capacity.maxConcurrentBookings).toBe(5);
    expect(response.body.capacity.maxDailyBookings).toBe(20);
    expect(state.get(merchant)).toEqual({ maxConcurrentBookings: 5, maxDailyBookings: 20 });
    const audit = calls.find((call) => call.sql.includes("INSERT INTO audit_log"));
    expect(audit?.values).toContain("merchant.capacity_updated");
    expect(audit?.values).toContain(merchant);
  });

  it("merges a partial update with the stored limits under the profile lock", async () => {
    const { pool, state, calls } = fixture();
    await request(appWith(pool))
      .patch("/api/v1/merchant/capacity")
      .send({ maxDailyBookings: 8 })
      .expect(200);
    expect(state.get(merchant)).toEqual({ maxConcurrentBookings: 3, maxDailyBookings: 8 });
    expect(calls.some((call) => call.sql.includes("FOR UPDATE"))).toBe(true);
  });

  it("rejects invalid limits and a daily cap below the concurrent cap", async () => {
    const { pool, state } = fixture();
    const app = appWith(pool);
    for (const body of [
      {},
      { maxConcurrentBookings: 0 },
      { maxConcurrentBookings: 51 },
      { maxDailyBookings: 201 },
      { maxDailyBookings: 2.5 },
      { maxDailyBookings: "8" },
      { maxConcurrentBookings: 2, unexpected: true },
    ]) {
      await request(app).patch("/api/v1/merchant/capacity").send(body).expect(400);
    }
    // Merged check: stored concurrent is 3, so daily 2 is invalid on its own.
    await request(app).patch("/api/v1/merchant/capacity").send({ maxDailyBookings: 2 }).expect(400);
    await request(app)
      .patch("/api/v1/merchant/capacity")
      .send({ maxConcurrentBookings: 6, maxDailyBookings: 5 })
      .expect(400);
    expect(state.get(merchant)).toEqual({ maxConcurrentBookings: 3, maxDailyBookings: 10 });
  });
});

describe("capacity eligibility helper", () => {
  it("is within capacity only strictly below both caps", () => {
    const limits = { maxConcurrentBookings: 3, maxDailyBookings: 10 };
    expect(isWithinCapacity(limits, { activeBookings: 2, dayBookings: 9 })).toBe(true);
    expect(isWithinCapacity(limits, { activeBookings: 3, dayBookings: 9 })).toBe(false);
    expect(isWithinCapacity(limits, { activeBookings: 2, dayBookings: 10 })).toBe(false);
  });

  it("counts active and service-day bookings in Asia/Kolkata via one lateral aggregate", async () => {
    const { client, calls } = fixture();
    await expect(getMerchantCapacity(client, merchant)).resolves.toMatchObject({
      hasCapacity: true,
    });
    const sql = calls[0].sql;
    expect(sql).toContain("JOIN LATERAL");
    expect(sql).toContain("cb.status = 'in_progress'");
    expect(sql).toContain("cb.status IN ('accepted', 'scheduled', 'disputed')");
    expect(sql).toContain("<= (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date");
    expect(sql).toContain(
      "cb.status IN ('accepted', 'scheduled', 'in_progress', 'completed', 'disputed')",
    );
    expect(sql).toContain("COALESCE(cb.scheduled_at, cb.created_at)");
    expect(sql).toContain("AT TIME ZONE 'Asia/Kolkata'");
    expect(calls[0].values).toEqual([merchant, null]);
  });

  it("hasCapacityForBooking fails closed without a profile and passes the target day", async () => {
    const { client, calls } = fixture();
    await expect(hasCapacityForBooking(client, otherMerchant)).resolves.toBe(false);
    await expect(hasCapacityForBooking(client, merchant, "2026-12-20T04:30:00.000Z")).resolves.toBe(
      true,
    );
    expect(calls.at(-1)?.values).toEqual([merchant, "2026-12-20T04:30:00.000Z"]);
  });
});

describe("dispatch slot-capacity eligibility", () => {
  const booking = {
    id: "30000000-0000-4000-8000-000000000003",
    service_id: "10000000-0000-4000-8000-000000000001",
    latitude: "16.75",
    longitude: "81.68",
  };

  function candidate(overrides: Record<string, unknown>) {
    return {
      merchant_id: "merchant-x",
      visit_price_paise: 40000,
      labor_from_paise: 45000,
      latitude: 16.75,
      longitude: 81.68,
      service_radius_km: 5,
      max_concurrent_bookings: 3,
      max_daily_bookings: 10,
      active_bookings: 0,
      day_bookings: 0,
      ...overrides,
    };
  }

  it("offers only merchants below both caps, checking the booking's service day", async () => {
    const candidates = [
      candidate({ merchant_id: "merchant-under", active_bookings: 2, day_bookings: 9 }),
      candidate({ merchant_id: "merchant-at-concurrent", active_bookings: 3, day_bookings: 3 }),
      candidate({ merchant_id: "merchant-at-daily", active_bookings: 1, day_bookings: 10 }),
    ];
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const query = vi.fn(async (sql: string, values: unknown[] = []) => {
      calls.push({ sql, values });
      if (sql.includes("FROM merchant_profile m")) {
        // Simulate the candidate WHERE clause against the seeded counts.
        return {
          rows: candidates.filter(
            (row) =>
              Number(row.active_bookings) < Number(row.max_concurrent_bookings) &&
              Number(row.day_bookings) < Number(row.max_daily_bookings),
          ),
        };
      }
      if (sql.includes("INSERT INTO booking_offer"))
        return { rows: [{ id: `offer-${String(values[2])}`, offered_at: new Date() }] };
      return { rows: [] };
    });
    const client = { query, release: vi.fn() } as unknown as PoolClient;

    await expect(offerBookingToEligibleMerchants(client, booking, 15)).resolves.toBe(1);
    const offerInserts = calls.filter((call) => call.sql.includes("INSERT INTO booking_offer"));
    expect(offerInserts.map((call) => call.values[2])).toEqual(["merchant-under"]);

    const candidateSql = calls.find((call) => call.sql.includes("FROM merchant_profile m"))?.sql;
    expect(candidateSql).toContain("cap.active_bookings < m.max_concurrent_bookings");
    expect(candidateSql).toContain("cap.day_bookings < m.max_daily_bookings");
    expect(candidateSql).toContain("cb.status = 'in_progress'");
    expect(candidateSql).toContain("cb.status IN ('accepted', 'scheduled', 'disputed')");
    expect(candidateSql).toContain(
      "cb.status IN ('accepted', 'scheduled', 'in_progress', 'completed', 'disputed')",
    );
    // Daily cap is checked against the offered booking's scheduled day
    // (today when unscheduled), in local time.
    expect(candidateSql).toContain(
      "SELECT tb.scheduled_at FROM service_booking tb WHERE tb.id = $2",
    );
    expect(candidateSql).toContain("AT TIME ZONE 'Asia/Kolkata'");
    // Counts cannot change mid-transaction: candidate profiles are share-locked.
    expect(candidateSql).toContain("FOR SHARE OF m");
    expect(candidateSql).toContain("ORDER BY m.business_name, m.subject_id");
  });
});

describe("migration 018 merchant capacity", () => {
  it("adds capped columns with sensible defaults and the ordering check", async () => {
    const sql = await readFile(
      new URL("../migrations/018_merchant_capacity.sql", import.meta.url),
      "utf8",
    );
    expect(sql).toContain("ALTER TABLE merchant_profile");
    expect(sql).toContain("max_concurrent_bookings integer NOT NULL DEFAULT 3");
    expect(sql).toContain("CHECK (max_concurrent_bookings BETWEEN 1 AND 50)");
    expect(sql).toContain("max_daily_bookings integer NOT NULL DEFAULT 10");
    expect(sql).toContain("CHECK (max_daily_bookings BETWEEN 1 AND 200)");
    expect(sql).toContain("CHECK (max_daily_bookings >= max_concurrent_bookings)");
  });
});

describe("capacity eligibility join (create/preview/rebook candidates)", () => {
  it("filters both caps on the prospective service day", () => {
    const sql = capacityEligibleJoinSql("$2::timestamptz");
    expect(sql).toContain("cap.active_bookings < m.max_concurrent_bookings");
    expect(sql).toContain("cap.day_bookings < m.max_daily_bookings");
    expect(sql).toContain("COALESCE($2::timestamptz, clock_timestamp())");
  });

  it("is wired into booking create, price preview, and rebook candidate queries", async () => {
    for (const file of ["../marketplace.ts", "../customer-data.ts"]) {
      const source = await readFile(new URL(file, import.meta.url), "utf8");
      expect(source, file).toContain("capacityEligibleJoinSql");
    }
    const marketplace = await readFile(new URL("../marketplace.ts", import.meta.url), "utf8");
    // Both preview and create, not just one of them.
    expect(marketplace.split("capacityEligibleJoinSql(").length - 1).toBe(2);
  });
});
