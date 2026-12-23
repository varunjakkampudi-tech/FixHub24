// @vitest-environment node
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";

import {
  capacityCountsLateralSql,
  capacityEligibleJoinSql,
  isFutureServiceDay,
  isWithinCapacity,
} from "../capacity";
import { createBookingChatHandlers } from "../chat";
import { createCustomerHandlers } from "../customer";
import { createCustomerDataHandlers } from "../customer-data";
import { parseDateRangeQuery } from "../earnings";
import { createFavouriteHandlers } from "../favourites";
import { createLifecycleHandlers } from "../lifecycle";
import { createNotificationHandlers } from "../notifications";
import { createOnboardingHandlers } from "../onboarding";
import { runRetention, type RetentionPeriods } from "../retention";

type MockJsonBody = {
  error: { code: string };
  preferences: {
    whatsappVerified: boolean;
    whatsappConsentActive: boolean;
    whatsappEnabled: boolean;
  };
  formatVersion: number;
  whatsappContact: unknown;
  [section: string]: unknown;
};
type MockResponse = {
  locals: Record<string, unknown>;
  status(code: number): MockResponse;
  setHeader(name: string, value: string): MockResponse;
  set(headers: Record<string, string>): MockResponse;
  json(body: unknown): MockResponse;
};
type Call = { sql: string; values: unknown[] };
type Responder = (
  sql: string,
  values: unknown[],
) => { rows: unknown[]; rowCount?: number } | undefined;

function fakePool(respond: Responder = () => undefined) {
  const calls: Call[] = [];
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql.trim())) return { rows: [], rowCount: 0 };
    return respond(sql, values) ?? { rows: [], rowCount: 0 };
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  return { pool, calls };
}

function mockResponse(auth?: { subjectId: string; roles: string[] }) {
  const captured = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    jsonBody: undefined as unknown as MockJsonBody,
  };
  const response: MockResponse = {
    locals: auth ? { auth } : {},
    status(code: number) {
      captured.statusCode = code;
      return response;
    },
    setHeader(name: string, value: string) {
      captured.headers[name] = value;
      return response;
    },
    set(headers: Record<string, string>) {
      Object.assign(captured.headers, headers);
      return response;
    },
    json(body: unknown) {
      captured.jsonBody = body as MockJsonBody;
      return response;
    },
  };
  return { response: response as unknown as Response, captured };
}

function mockRequest(
  overrides: {
    body?: unknown;
    params?: Record<string, string>;
    query?: Record<string, string>;
  } = {},
): Request {
  return {
    body: overrides.body ?? {},
    params: overrides.params ?? {},
    query: overrides.query ?? {},
    get: () => undefined,
  } as unknown as Request;
}

const customer = randomUUID();
const merchant = randomUUID();
const booking = randomUUID();

describe("capacity: future-dated bookings", () => {
  it("today's concurrent cap does not block a future day with daily room", () => {
    const limits = { maxConcurrentBookings: 3, maxDailyBookings: 10 };
    expect(isWithinCapacity(limits, { activeBookings: 3, dayBookings: 0 })).toBe(false);
    expect(isWithinCapacity(limits, { activeBookings: 3, dayBookings: 0 }, true)).toBe(true);
    expect(isWithinCapacity(limits, { activeBookings: 3, dayBookings: 10 }, true)).toBe(false);
  });

  it("future service day is reckoned in Asia/Kolkata", () => {
    const now = new Date("2026-12-23T10:00:00.000Z"); // 15:30 IST, 23 Dec
    expect(isFutureServiceDay("2026-12-23T18:29:00.000Z", now)).toBe(false); // 23:59 IST
    expect(isFutureServiceDay("2026-12-23T18:31:00.000Z", now)).toBe(true); // 00:01 IST, 24 Dec
    expect(isFutureServiceDay(null, now)).toBe(false);
  });

  it("candidate SQL bypasses the concurrent cap only for a future target day", () => {
    const sql = capacityEligibleJoinSql("$2::timestamptz");
    expect(sql).toContain("cap.active_bookings < m.max_concurrent_bookings");
    expect(sql).toContain("OR ((COALESCE($2::timestamptz");
    expect(sql).toContain("cap.day_bookings < m.max_daily_bookings");
  });

  it("disputed due bookings still occupy a concurrent slot", () => {
    const sql = capacityCountsLateralSql("m.subject_id", "CURRENT_DATE");
    expect(sql).toContain("cb.status IN ('accepted', 'scheduled', 'disputed')");
  });
});

describe("earnings date bounds", () => {
  it("rejects impossible datetime bounds instead of rolling over", () => {
    expect(parseDateRangeQuery({ from: "2026-02-30T00:00:00Z" })).toBeNull();
    expect(parseDateRangeQuery({ from: "2026-01-01T24:00:00Z" })).toBeNull();
    expect(parseDateRangeQuery({ from: "2026-01-01T10:60:00Z" })).toBeNull();
    expect(parseDateRangeQuery({ from: "2026-01-01T10:00:60Z" })).toBeNull();
  });

  it("still accepts valid offset datetimes", () => {
    const range = parseDateRangeQuery({ from: "2026-01-01T05:30:00+05:30" });
    expect(range?.from?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });
});

describe("control-character validation", () => {
  it("chat message with NUL is a 400, not a database 500", async () => {
    const { pool, calls } = fakePool();
    const handlers = createBookingChatHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: customer, roles: ["customer"] });
    await handlers.postBookingChatMessage(
      mockRequest({ body: { body: "hello\u0000world" }, params: { bookingId: booking } }),
      response,
    );
    expect(captured.statusCode).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("profile display name with NUL is a 400", async () => {
    const { pool, calls } = fakePool();
    const handlers = createCustomerHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: customer, roles: ["customer"] });
    await handlers.updateProfile(mockRequest({ body: { displayName: "A\u0000B" } }), response);
    expect(captured.statusCode).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

describe("technician creation guards", () => {
  const body = { displayName: "Tech One", email: "tech@example.test", serviceCategories: [] };

  it("suspended merchant cannot create a technician or confer the role", async () => {
    const { pool, calls } = fakePool((sql) =>
      sql.includes("FROM merchant_profile WHERE subject_id")
        ? { rows: [{ verification_status: "suspended" }] }
        : undefined,
    );
    const handlers = createOnboardingHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: merchant, roles: ["merchant"] });
    await handlers.createTechnician(mockRequest({ body }), response);
    expect(captured.statusCode).toBe(403);
    expect(captured.jsonBody.error.code).toBe("MERCHANT_NOT_ELIGIBLE");
    expect(calls.some((call) => call.sql.includes("INSERT INTO technician_profile"))).toBe(false);
  });

  it("inviting an already-linked technician is a 409, not a 500", async () => {
    const { pool } = fakePool((sql) => {
      if (sql.includes("FROM merchant_profile WHERE subject_id"))
        return { rows: [{ verification_status: "verified" }] };
      if (sql.includes("FROM identity_subject WHERE email_normalized"))
        return { rows: [{ id: randomUUID() }] };
      if (sql.includes("FROM technician_profile WHERE subject_id"))
        return { rows: [{ id: randomUUID() }] };
      return undefined;
    });
    const handlers = createOnboardingHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: merchant, roles: ["merchant"] });
    await handlers.createTechnician(mockRequest({ body }), response);
    expect(captured.statusCode).toBe(409);
    expect(captured.jsonBody.error.code).toBe("TECHNICIAN_EXISTS");
  });
});

describe("lifecycle guards", () => {
  it("reschedule into a full day is refused and leaves the booking unchanged", async () => {
    const scheduledAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    const { pool, calls } = fakePool((sql) => {
      if (sql.includes("FROM service_booking WHERE id = $1 AND customer_id"))
        return {
          rows: [
            {
              id: booking,
              customer_id: customer,
              merchant_id: merchant,
              service_id: randomUUID(),
              status: "accepted",
              scheduled_at: new Date(),
              visit_price_paise: 0,
              labor_estimate_paise: 0,
              parts_estimate_paise: null,
              dispatch_round: 1,
            },
          ],
        };
      if (sql.includes("cap.active_bookings"))
        return {
          rows: [
            {
              max_concurrent_bookings: 3,
              max_daily_bookings: 2,
              active_bookings: 0,
              day_bookings: 2,
            },
          ],
        };
      return undefined;
    });
    const handlers = createLifecycleHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: customer, roles: ["customer"] });
    await handlers.reschedule(
      mockRequest({ body: { scheduledAt }, params: { id: booking } }),
      response,
    );
    expect(captured.statusCode).toBe(409);
    expect(captured.jsonBody.error.code).toBe("MERCHANT_AT_CAPACITY");
    expect(calls.some((call) => call.sql.includes("UPDATE service_booking"))).toBe(false);
  });

  it("technician cannot start a suspended merchant's job", async () => {
    const technician = randomUUID();
    const { pool, calls } = fakePool((sql) => {
      if (sql.includes("JOIN technician_profile t"))
        return {
          rows: [
            {
              id: booking,
              customer_id: customer,
              merchant_id: merchant,
              service_id: randomUUID(),
              status: "accepted",
              scheduled_at: new Date(),
              visit_price_paise: 0,
              labor_estimate_paise: 0,
              parts_estimate_paise: null,
              dispatch_round: 1,
              customer_quote_accepted_at: new Date(),
              customer_accepted_quote_hash: Buffer.alloc(32),
              currency: "INR",
              payment_method: "cash",
            },
          ],
        };
      if (sql.includes("FROM merchant_profile WHERE subject_id"))
        return { rows: [{ verification_status: "suspended" }] };
      return undefined;
    });
    const handlers = createLifecycleHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: technician, roles: ["technician"] });
    await handlers.technicianStartJob(mockRequest({ params: { id: booking } }), response);
    expect(captured.statusCode).toBe(403);
    expect(captured.jsonBody.error.code).toBe("MERCHANT_NOT_ELIGIBLE");
    expect(calls.some((call) => call.sql.includes("SET status = 'in_progress'"))).toBe(false);
  });
});

describe("notifications preferences", () => {
  it("verified-but-revoked WhatsApp contact still reports whatsappVerified", async () => {
    const { pool } = fakePool((sql, values) => {
      if (sql.includes("FROM whatsapp_contact"))
        return { rows: [{ consent_active: false, verified: true }] };
      if (sql.includes("INSERT INTO notification_preference"))
        return {
          rows: [
            {
              email_enabled: values[1],
              whatsapp_enabled: values[2],
              whatsapp_consent_active: values[3],
              whatsapp_verified: values[4],
            },
          ],
        };
      return undefined;
    });
    const handlers = createNotificationHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: customer, roles: ["customer"] });
    await handlers.putPreferences(
      mockRequest({ body: { emailEnabled: true, whatsappEnabled: false } }),
      response,
    );
    expect(captured.statusCode).toBe(200);
    expect(captured.jsonBody.preferences.whatsappVerified).toBe(true);
    expect(captured.jsonBody.preferences.whatsappConsentActive).toBe(false);
    expect(captured.jsonBody.preferences.whatsappEnabled).toBe(false);
  });
});

describe("favourites race", () => {
  it("concurrent delete after a conflicting insert is a 404, not a 500", async () => {
    let existingReads = 0;
    const service = randomUUID();
    const { pool } = fakePool((sql) => {
      if (sql.includes("FROM identity_subject WHERE id")) return { rows: [{ status: "active" }] };
      if (sql.includes("SELECT created_at FROM customer_favourite_service")) {
        existingReads += 1;
        return { rows: [] };
      }
      if (sql.includes("FROM service_catalog WHERE id")) return { rows: [{ id: service }] };
      if (sql.includes("INSERT INTO customer_favourite_service")) return { rows: [] };
      return undefined;
    });
    const handlers = createFavouriteHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: customer, roles: ["customer"] });
    await handlers.addFavouriteService(mockRequest({ params: { serviceId: service } }), response);
    expect(existingReads).toBe(2);
    expect(captured.statusCode).toBe(404);
  });
});

describe("privacy erasure and export completeness", () => {
  const periods: RetentionPeriods = {
    loginChallengeDays: 30,
    sessionDays: 90,
    idempotencyDays: 30,
    outboxDays: 90,
    notificationDays: 180,
    erasureGraceDays: 7,
  };

  it("erasure covers chat, favourites, push, and photo rows plus files", async () => {
    const candidate = {
      request_id: randomUUID(),
      subject_id: customer,
      subject_status: "deletion_pending",
      email_normalized: "person@example.test",
      roles: ["customer"],
      has_merchant_profile: false,
      has_technician_profile: false,
      has_active_booking: false,
      has_open_dispute: false,
      has_open_support_ticket: false,
      has_legal_hold: false,
    };
    const storageKey = `${booking}/${randomUUID()}.jpg`;
    const { pool, calls } = fakePool((sql, values) => {
      if (sql.includes("count(*)::text AS count")) return { rows: [{ count: "0" }] };
      if (sql.includes("FROM privacy_request pr")) {
        if (sql.includes("pr.id = $1"))
          return { rows: values[0] === candidate.request_id ? [candidate] : [] };
        return { rows: [candidate] };
      }
      if (sql.includes("SELECT p.storage_key")) return { rows: [{ storage_key: storageKey }] };
      return { rows: [], rowCount: 1 };
    });
    const deleteFile = vi.fn(async () => undefined);
    const report = await runRetention(pool, {
      gate: { policyApproved: true, policyVersion: "privacy-2027-01" },
      periods,
      mode: "execute",
      confirmPolicyVersion: "privacy-2027-01",
      limit: 100,
      now: new Date("2027-01-15T00:00:00.000Z"),
      photoStorage: { delete: deleteFile },
    });
    expect(report.erasure.completed).toBe(1);
    expect(report.erasure.photoFilesDeleted).toBe(1);
    expect(report.erasure.photoFileDeleteFailures).toBe(0);
    expect(deleteFile).toHaveBeenCalledWith(storageKey);
    const sql = calls.map((call) => call.sql).join("\n");
    for (const table of [
      "booking_chat_message",
      "booking_chat_read",
      "customer_favourite_merchant",
      "customer_favourite_service",
      "push_subscription",
      "booking_photo",
    ])
      expect(sql, table).toContain(table);
  });

  it("export format v2 includes the newer personal-record sections", async () => {
    const { pool } = fakePool((sql) => {
      if (sql.includes("FROM identity_subject WHERE id"))
        return {
          rows: [
            {
              id: customer,
              email_normalized: "person@example.test",
              display_name: null,
              locale: "en-IN",
              status: "active",
              email_verified_at: null,
              created_at: new Date(),
              updated_at: new Date(),
            },
          ],
        };
      if (sql.includes("FROM identity_role")) return { rows: [{ role: "customer" }] };
      return { rows: [] };
    });
    const handlers = createCustomerDataHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: customer, roles: ["customer"] });
    await handlers.exportData(mockRequest(), response);
    expect(captured.statusCode).toBe(200);
    expect(captured.jsonBody.formatVersion).toBe(2);
    for (const section of [
      "chatMessages",
      "bookingPhotos",
      "favouriteMerchants",
      "favouriteServices",
      "notifications",
      "disputes",
    ])
      expect(captured.jsonBody[section], section).toEqual([]);
    expect(captured.jsonBody.whatsappContact).toBeNull();
  });
});

describe("source-level guards (SQL only PostgreSQL can prove)", () => {
  it("sign-in links at most one verified-merchant technician invite", async () => {
    const source = await readFile(new URL("../auth.ts", import.meta.url), "utf8");
    expect(source).toContain("mp.verification_status = 'verified'");
    expect(source).toContain("ORDER BY tp.created_at, tp.id LIMIT 1");
    expect(source).toContain("existing.subject_id = $1");
  });

  it("role grant/revoke and suspension carry their side effects", async () => {
    const source = await readFile(new URL("../onboarding.ts", import.meta.url), "utf8");
    expect(source).toContain('parsed.data.role === "admin" || parsed.data.role === "support"');
    expect(source).toContain("SET accepting_jobs = false");
    expect(source).toContain("UPDATE technician_profile SET active = false");
    expect(source).toContain("FOR UPDATE SKIP LOCKED");
    expect(source).not.toContain("note: parsed.data.note");
  });

  it("deactivated technicians have no photo access and role must match the slot", async () => {
    const source = await readFile(new URL("../photos.ts", import.meta.url), "utf8");
    expect(source).toContain(
      "LEFT JOIN technician_profile t ON t.id = b.technician_id AND t.active = true",
    );
    expect(source).toContain('actor.roles.includes("technician")');
  });

  it("re-assignment notifications use per-provider dedupe keys", async () => {
    const merchantSource = await readFile(new URL("../merchant.ts", import.meta.url), "utf8");
    const lifecycleSource = await readFile(new URL("../lifecycle.ts", import.meta.url), "utf8");
    expect(merchantSource).toContain("booking-accepted:${current.booking_id}:${merchantId}");
    expect(lifecycleSource).toContain("technician-accepted:${id.data}:${current.technician_id");
    expect(merchantSource).toContain("status IN ('pending', 'accepted')");
  });
});
