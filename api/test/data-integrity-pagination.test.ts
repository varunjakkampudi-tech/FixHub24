// @vitest-environment node
import { readFile } from "node:fs/promises";
import type { Request, Response } from "express";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";

import { createMarketplaceHandlers } from "../marketplace";
import { createNotificationHandlers } from "../notifications";
import { pageTotal, paginated, parsePagination } from "../pagination";

/**
 * Phase 8B data-integrity/pagination regressions. Mocked pool only — no
 * real PostgreSQL is exercised, so SQL text assertions prove the queries
 * sent, not planner behaviour. See docs/engineering/data-integrity-audit.md.
 */

const subjectId = "00000000-0000-4000-8000-000000000001";

function poolFor(respond: (sql: string) => { rows: unknown[] }) {
  const calls: string[] = [];
  const query = vi.fn(async (sql: string) => {
    calls.push(sql);
    return respond(sql);
  });
  const release = vi.fn();
  const connect = vi.fn(async () => ({ query, release }) as unknown as PoolClient);
  return { pool: { connect } as unknown as Pick<Pool, "connect">, calls, release };
}

function fakeRequest(query: Record<string, unknown>) {
  return { query, params: {}, body: {}, get: () => undefined } as unknown as Request;
}

function fakeResponse() {
  const res = {
    locals: { auth: { subjectId, roles: ["customer"] } },
    statusCode: 0,
    body: undefined as unknown,
    setHeader: vi.fn(),
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
  };
  return res as unknown as Response & {
    statusCode: number;
    body: { items?: unknown[]; pagination?: unknown; unreadCount?: number };
  };
}

describe("pagination envelope totals", () => {
  it("uses the window count on non-empty pages and strips total_count", () => {
    const page = paginated([{ id: "a", total_count: "7" }], { limit: 2, offset: 4 });
    expect(page).toEqual({
      items: [{ id: "a" }],
      pagination: { limit: 2, offset: 4, total: 7 },
    });
  });

  it("reports total 0 for an empty first page, not the offset", () => {
    expect(paginated([], { limit: 50, offset: 0 }).pagination.total).toBe(0);
  });

  it("does not invent total=offset for an empty page beyond the end", () => {
    // Without a caller-supplied count the true total is unknown but must not
    // claim `offset` rows exist; handlers supply it via pageTotal.
    expect(paginated([], { limit: 50, offset: 100 }, 3).pagination.total).toBe(3);
    expect(paginated([], { limit: 50, offset: 100 }).pagination.total).toBe(0);
  });

  it("pageTotal only queries for an empty page at offset > 0", async () => {
    const client = {
      query: vi.fn(async () => ({ rows: [{ total: 3 }] })),
    };
    await expect(
      pageTotal(client, [{ id: "a" }], { limit: 2, offset: 4 }, "SELECT ...", []),
    ).resolves.toBeUndefined();
    await expect(
      pageTotal(client, [], { limit: 2, offset: 0 }, "SELECT ...", []),
    ).resolves.toBeUndefined();
    expect(client.query).not.toHaveBeenCalled();
    await expect(
      pageTotal(client, [], { limit: 2, offset: 100 }, "SELECT count", ["x"]),
    ).resolves.toBe(3);
    expect(client.query).toHaveBeenCalledWith("SELECT count", ["x"]);
  });

  it("parsePagination enforces bounds and defaults", () => {
    expect(parsePagination(fakeRequest({}))).toEqual({ limit: 50, offset: 0 });
    expect(parsePagination(fakeRequest({ limit: "100", offset: "100000" }))).toEqual({
      limit: 100,
      offset: 100_000,
    });
    for (const query of [
      { limit: "0" },
      { limit: "101" },
      { limit: "1.5" },
      { limit: "abc" },
      { offset: "-1" },
      { offset: "100001" },
    ]) {
      expect(parsePagination(fakeRequest(query))).toBeNull();
    }
  });
});

describe("list handlers on empty pages beyond the end", () => {
  it("listServices returns the real total via the count fallback", async () => {
    const { pool, calls } = poolFor((sql) =>
      sql.includes("count(*)::int AS total") ? { rows: [{ total: 4 }] } : { rows: [] },
    );
    const res = fakeResponse();
    await createMarketplaceHandlers(pool).listServices(
      fakeRequest({ limit: "2", offset: "100" }),
      res,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ items: [], pagination: { limit: 2, offset: 100, total: 4 } });
    // Deterministic page order: unique slug breaks (category, name) ties.
    expect(calls[0]).toContain("ORDER BY category, name, slug");
  });

  it("listNotifications keeps the real unread count on an empty page", async () => {
    const { pool } = poolFor((sql) => {
      if (sql.includes("count(*)::int AS total")) return { rows: [{ total: 5 }] };
      if (sql.includes("AS unread_count") && !sql.includes("total_count"))
        return { rows: [{ unread_count: 2 }] };
      return { rows: [] };
    });
    const res = fakeResponse();
    await createNotificationHandlers(pool).listNotifications(
      fakeRequest({ limit: "2", offset: "100" }),
      res,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body.pagination).toEqual({ limit: 2, offset: 100, total: 5 });
    expect(res.body.unreadCount).toBe(2);
  });
});

describe("migration 012 index coverage", () => {
  it("adds only indexes for the audited query paths, no destructive DDL", async () => {
    const sql = await readFile(
      new URL("../migrations/012_data_integrity_indexes.sql", import.meta.url),
      "utf8",
    );
    for (const index of [
      "merchant_service_service_active_idx",
      "booking_review_merchant_idx",
      "service_booking_address_idx",
      "identity_role_role_idx",
      "booking_dispute_booking_idx",
    ]) {
      expect(sql).toContain(`CREATE INDEX ${index}`);
    }
    const statements = sql.replace(/^--.*$/gm, "");
    expect(statements).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|ALTER)\b/);
  });

  it("every paginated handler file resolves empty-page totals via pageTotal", async () => {
    for (const file of [
      "admin.ts",
      "lifecycle.ts",
      "marketplace.ts",
      "merchant.ts",
      "notifications.ts",
      "onboarding.ts",
    ]) {
      const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
      const paginatedCalls = source.match(/paginated\(/g)?.length ?? 0;
      const totalCalls = source.match(/pageTotal\(/g)?.length ?? 0;
      expect(totalCalls, file).toBe(paginatedCalls);
    }
  });
});
