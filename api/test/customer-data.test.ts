// @vitest-environment node
import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";

import { createCustomerDataHandlers } from "../customer-data";

/**
 * Customer data export + rebook handlers against a fake pool (same pattern
 * as handler-guard-and-idempotency-branches.test.ts): ownership scoping,
 * secret exclusion, download headers, audit, and rebook dispatch parity
 * with createBooking. No real Postgres is exercised.
 */

const subjectId = "00000000-0000-4000-8000-000000000001";
const bookingId = "30000000-0000-4000-8000-000000000003";
const addressId = "20000000-0000-4000-8000-000000000002";
const otherAddressId = "20000000-0000-4000-8000-000000000099";
const serviceId = "10000000-0000-4000-8000-000000000001";
const auth = { subjectId, roles: ["customer"] };
const idempotencyKey = "customer-data-key-0001";
const headers = { "idempotency-key": idempotencyKey };
const scheduledFor = new Date(Date.now() + 24 * 60 * 60_000).toISOString();

type Responder = (
  sql: string,
  values: unknown[],
) => { rows: unknown[]; rowCount?: number } | undefined;

function poolFor(respond: Responder = () => undefined) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    return respond(sql, values) ?? { rows: [], rowCount: 1 };
  });
  const release = vi.fn();
  const connect = vi.fn(async () => ({ query, release }) as unknown as PoolClient);
  return { pool: { connect } as unknown as Pick<Pool, "connect">, calls, connect, release };
}

function noPool() {
  const connect = vi.fn(async (): Promise<PoolClient> => {
    throw new Error("pool must not be touched");
  });
  return { pool: { connect } as unknown as Pick<Pool, "connect">, connect };
}

function fakeRequest(
  options: {
    params?: Record<string, unknown>;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
) {
  const requestHeaders = options.headers ?? {};
  return {
    query: {},
    params: options.params ?? {},
    body: options.body ?? {},
    get: (name: string) => requestHeaders[name.toLowerCase()],
  } as unknown as Request;
}

function fakeResponse(authValue: unknown = auth) {
  const res = {
    locals: authValue === null ? {} : { auth: authValue },
    statusCode: 0,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
    setHeader(name: string, value: string) {
      res.headers[name] = value;
      return res;
    },
  };
  return res as unknown as Response & typeof res;
}

const errorCode = (res: ReturnType<typeof fakeResponse>) =>
  (res.body as { error?: { code?: string } } | undefined)?.error?.code;

const nearCandidate = {
  merchant_id: "50000000-0000-4000-8000-000000000005",
  business_name: "Near Provider",
  visit_price_paise: 30000,
  labor_from_paise: 40000,
  latitude: "16.751000",
  longitude: "81.681000",
  service_radius_km: "5.00",
};
const farCandidate = {
  merchant_id: "50000000-0000-4000-8000-000000000006",
  business_name: "Far Provider",
  visit_price_paise: 10000,
  labor_from_paise: 20000,
  latitude: "17.500000",
  longitude: "82.500000",
  service_radius_km: "5.00",
};

function rebookPool(
  overrides: {
    sourceRows?: unknown[];
    addressRows?: unknown[];
    serviceRows?: unknown[];
    candidateRows?: unknown[];
    reservationRows?: unknown[];
    priorRows?: unknown[];
  } = {},
) {
  return poolFor((sql) => {
    if (sql.includes("INSERT INTO request_idempotency"))
      return { rows: overrides.reservationRows ?? [{ idempotency_key: idempotencyKey }] };
    if (sql.includes("SELECT request_hash, response_body FROM request_idempotency"))
      return { rows: overrides.priorRows ?? [] };
    if (sql.includes("FROM service_booking WHERE id = $1 AND customer_id = $2"))
      return {
        rows: overrides.sourceRows ?? [
          {
            service_id: serviceId,
            address_id: addressId,
            customer_note: "Fix the ceiling fan",
            status: "completed",
          },
        ],
      };
    if (sql.includes("FROM customer_address WHERE id = $1 AND customer_id = $2"))
      return { rows: overrides.addressRows ?? [{ latitude: "16.750000", longitude: "81.680000" }] };
    if (sql.includes("FROM service_catalog WHERE id = $1 AND active = true"))
      return {
        rows: overrides.serviceRows ?? [{ id: serviceId, name: "General electrical service" }],
      };
    if (sql.includes("FROM merchant_profile m"))
      return { rows: overrides.candidateRows ?? [nearCandidate, farCandidate] };
    return undefined;
  });
}

describe("customer data export", () => {
  function exportPool(profileRows: unknown[] = [{ id: subjectId }]) {
    return poolFor((sql) => {
      if (sql.includes("FROM identity_subject WHERE id = $1"))
        return {
          rows: profileRows.map(() => ({
            id: subjectId,
            email_normalized: "user@example.test",
            display_name: "Synthetic Customer",
            locale: "en-IN",
            status: "active",
            email_verified_at: "2026-12-01T00:00:00.000Z",
            created_at: "2026-12-01T00:00:00.000Z",
            updated_at: "2026-12-02T00:00:00.000Z",
          })),
        };
      if (sql.includes("FROM identity_role")) return { rows: [{ role: "customer" }] };
      if (sql.includes("FROM customer_address"))
        return {
          rows: [
            {
              id: addressId,
              label: "Home",
              address: "Synthetic street, Tanuku",
              locality: "Tanuku",
              latitude: "16.750000",
              longitude: "81.680000",
              created_at: "2026-12-01T00:00:00.000Z",
              updated_at: "2026-12-01T00:00:00.000Z",
              deleted_at: null,
            },
          ],
        };
      if (sql.includes("FROM service_booking b"))
        return {
          rows: [
            {
              id: bookingId,
              service_id: serviceId,
              service_slug: "electrician-general",
              service_name: "General electrical service",
              service_category: "electrician",
              address_id: addressId,
              business_name: "Near Provider",
              status: "completed",
              scheduled_at: null,
              customer_note: "Fix the ceiling fan",
              visit_price_paise: 30000,
              labor_estimate_paise: 40000,
              parts_estimate_paise: null,
              currency: "INR",
              payment_method: "cash_on_completion",
              customer_quote_accepted_at: null,
              cancelled_at: null,
              cancellation_reason: "",
              reschedule_count: 0,
              no_show_reported_at: null,
              completed_at: "2026-12-10T00:00:00.000Z",
              created_at: "2026-12-09T00:00:00.000Z",
              updated_at: "2026-12-10T00:00:00.000Z",
            },
          ],
        };
      if (sql.includes("FROM booking_review r"))
        return {
          rows: [
            {
              id: "60000000-0000-4000-8000-000000000006",
              booking_id: bookingId,
              service_name: "General electrical service",
              business_name: "Near Provider",
              rating: 5,
              comment: "Good work",
              created_at: "2026-12-10T01:00:00.000Z",
            },
          ],
        };
      if (sql.includes("FROM support_ticket_response r"))
        return {
          rows: [
            {
              id: "70000000-0000-4000-8000-000000000007",
              ticket_id: "80000000-0000-4000-8000-000000000008",
              response_text: "We are looking into it.",
              status: "in_review",
              version: 1,
              created_at: "2026-12-11T01:00:00.000Z",
            },
          ],
        };
      if (sql.includes("FROM support_ticket WHERE subject_id = $1"))
        return {
          rows: [
            {
              id: "80000000-0000-4000-8000-000000000008",
              booking_id: bookingId,
              subject: "Visit timing",
              description: "The visit started late.",
              status: "in_review",
              response_text: "We are looking into it.",
              version: 1,
              created_at: "2026-12-11T00:00:00.000Z",
              updated_at: "2026-12-11T01:00:00.000Z",
            },
          ],
        };
      return undefined;
    });
  }

  it("exports only the actor's profile, addresses, bookings, reviews and support as a download", async () => {
    const { pool, calls } = exportPool();
    const handlers = createCustomerDataHandlers(pool);
    const res = fakeResponse();
    await handlers.exportData(fakeRequest(), res);

    expect(res.statusCode).toBe(200);
    expect(res.headers["Content-Type"]).toContain("application/json");
    expect(res.headers["Content-Disposition"]).toMatch(
      /^attachment; filename="fixhub24-data-export-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    expect(res.headers["Cache-Control"]).toBe("no-store");
    const body = res.body as Record<string, unknown>;
    expect(body.formatVersion).toBe(2);
    expect(body.profile).toMatchObject({
      id: subjectId,
      email: "user@example.test",
      roles: ["customer"],
    });
    expect(body.addresses).toMatchObject([{ id: addressId, latitude: 16.75, longitude: 81.68 }]);
    expect(body.bookings).toMatchObject([
      { id: bookingId, status: "completed", visit_price_paise: 30000 },
    ]);
    expect(body.reviews).toMatchObject([{ booking_id: bookingId, rating: 5 }]);
    expect(body.supportTickets).toMatchObject([
      { subject: "Visit timing", responses: [{ status: "in_review", version: 1 }] },
    ]);
    // Support response author (another user) is never exposed.
    expect(JSON.stringify(body)).not.toContain("author_id");

    // Every data query is scoped to the actor and selects no secrets.
    const dataCalls = calls.filter((c) => c.sql.includes("SELECT") && c.sql.includes("FROM"));
    expect(dataCalls.length).toBeGreaterThanOrEqual(7);
    for (const call of dataCalls) expect(call.values).toEqual([subjectId]);
    const allSql = calls.map((c) => c.sql).join("\n");
    for (const secret of [
      "token_hmac",
      "csrf_hmac",
      "code_hmac",
      "phone_ciphertext",
      "phone_hmac",
      "customer_accepted_quote_hash",
      "request_hash",
      "responded_by",
    ])
      expect(allSql).not.toContain(secret);

    const audit = calls.find((c) => c.sql.includes("INSERT INTO audit_log"));
    expect(audit?.values[2]).toBe("customer");
    expect(audit?.values[3]).toBe("customer.data_exported");
    expect(JSON.parse(String(audit?.values[6]))).toEqual({
      addresses: 1,
      bookings: 1,
      reviews: 1,
      supportTickets: 1,
      chatMessages: 0,
      bookingPhotos: 0,
      notifications: 0,
      disputes: 0,
    });
    expect(calls.some((c) => c.sql === "COMMIT")).toBe(true);
  });

  it("returns 404 without an audit row when the profile does not exist", async () => {
    const { pool, calls } = exportPool([]);
    const handlers = createCustomerDataHandlers(pool);
    const res = fakeResponse();
    await handlers.exportData(fakeRequest(), res);
    expect(res.statusCode).toBe(404);
    expect(errorCode(res)).toBe("PROFILE_NOT_FOUND");
    expect(calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(false);
  });
});

describe("rebook", () => {
  it("clones service/address/note and dispatches offers like createBooking", async () => {
    const { pool, calls } = rebookPool();
    const handlers = createCustomerDataHandlers(pool);
    const res = fakeResponse();
    await handlers.rebook(
      fakeRequest({ params: { id: bookingId }, body: { scheduledFor }, headers }),
      res,
    );

    expect(res.statusCode).toBe(201);
    const body = res.body as { booking: Record<string, unknown> };
    expect(body.booking).toMatchObject({
      sourceBookingId: bookingId,
      serviceId,
      addressId,
      scheduledAt: scheduledFor,
      status: "offered",
      paymentMethod: "cash_on_completion",
      eligibleProviderCandidates: 1,
      estimate: { visitPaise: 30000, laborFromPaise: 40000, totalFromPaise: 70000 },
    });

    const insert = calls.find((c) => c.sql.includes("INSERT INTO service_booking"));
    expect(insert?.sql).toContain("'offered'");
    expect(insert?.values.slice(1)).toEqual([
      subjectId,
      serviceId,
      addressId,
      scheduledFor,
      "Fix the ceiling fan",
      30000,
      40000,
    ]);
    // Only the in-radius provider gets an offer, outbox event and inbox row.
    const offers = calls.filter((c) => c.sql.includes("INSERT INTO booking_offer"));
    expect(offers).toHaveLength(1);
    expect(offers[0]?.values[2]).toBe(nearCandidate.merchant_id);
    expect(calls.filter((c) => c.sql.includes("'merchant.booking_offer'"))).toHaveLength(1);
    expect(calls.filter((c) => c.sql.includes("INSERT INTO user_notification"))).toHaveLength(2);
    expect(calls.some((c) => c.sql.includes("'request.created'"))).toBe(true);

    const audit = calls.find((c) => c.sql.includes("INSERT INTO audit_log"));
    expect(audit?.values[3]).toBe("booking.rebooked");
    expect(JSON.parse(String(audit?.values[6]))).toMatchObject({
      sourceBookingId: bookingId,
      serviceId,
      offers: 1,
    });
    expect(calls.some((c) => c.sql.includes("UPDATE request_idempotency"))).toBe(true);
  });

  it("accepts scheduledAt alias plus note and address overrides", async () => {
    const { pool, calls } = rebookPool();
    const handlers = createCustomerDataHandlers(pool);
    const res = fakeResponse();
    await handlers.rebook(
      fakeRequest({
        params: { id: bookingId },
        body: { scheduledAt: scheduledFor, note: "  New note  ", addressId: otherAddressId },
        headers,
      }),
      res,
    );
    expect(res.statusCode).toBe(201);
    const insert = calls.find((c) => c.sql.includes("INSERT INTO service_booking"));
    expect(insert?.values[3]).toBe(otherAddressId);
    expect(insert?.values[5]).toBe("New note");
    const addressLookup = calls.find((c) => c.sql.includes("FROM customer_address WHERE id = $1"));
    expect(addressLookup?.values).toEqual([otherAddressId, subjectId]);
    expect(addressLookup?.sql).toContain("deleted_at IS NULL");
  });

  it("another customer's or missing booking is not found and releases the reservation", async () => {
    const { pool, calls } = rebookPool({ sourceRows: [] });
    const handlers = createCustomerDataHandlers(pool);
    const res = fakeResponse();
    await handlers.rebook(
      fakeRequest({ params: { id: bookingId }, body: { scheduledFor }, headers }),
      res,
    );
    expect(res.statusCode).toBe(404);
    expect(errorCode(res)).toBe("BOOKING_NOT_FOUND");
    const source = calls.find((c) => c.sql.includes("FROM service_booking WHERE id = $1"));
    expect(source?.values).toEqual([bookingId, subjectId]);
    expect(calls.some((c) => c.sql.includes("DELETE FROM request_idempotency"))).toBe(true);
    expect(calls.some((c) => c.sql.includes("INSERT INTO service_booking"))).toBe(false);
  });

  it("refuses to rebook an active booking", async () => {
    const { pool, calls } = rebookPool({
      sourceRows: [
        { service_id: serviceId, address_id: addressId, customer_note: "", status: "offered" },
      ],
    });
    const handlers = createCustomerDataHandlers(pool);
    const res = fakeResponse();
    await handlers.rebook(
      fakeRequest({ params: { id: bookingId }, body: { scheduledFor }, headers }),
      res,
    );
    expect(res.statusCode).toBe(409);
    expect(errorCode(res)).toBe("BOOKING_NOT_REBOOKABLE");
    expect(calls.some((c) => c.sql.includes("INSERT INTO service_booking"))).toBe(false);
    expect(calls.some((c) => c.sql.includes("DELETE FROM request_idempotency"))).toBe(true);
  });

  it("fails closed when the cloned address is deleted or no provider is eligible", async () => {
    const deletedAddress = rebookPool({ addressRows: [] });
    const res1 = fakeResponse();
    await createCustomerDataHandlers(deletedAddress.pool).rebook(
      fakeRequest({ params: { id: bookingId }, body: { scheduledFor }, headers }),
      res1,
    );
    expect(res1.statusCode).toBe(404);
    expect(errorCode(res1)).toBe("ADDRESS_NOT_FOUND");

    const noProvider = rebookPool({ candidateRows: [farCandidate] });
    const res2 = fakeResponse();
    await createCustomerDataHandlers(noProvider.pool).rebook(
      fakeRequest({ params: { id: bookingId }, body: { scheduledFor }, headers }),
      res2,
    );
    expect(res2.statusCode).toBe(409);
    expect(errorCode(res2)).toBe("NO_ELIGIBLE_PROVIDER");
    expect(noProvider.calls.some((c) => c.sql.includes("DELETE FROM request_idempotency"))).toBe(
      true,
    );
    expect(noProvider.calls.some((c) => c.sql.includes("INSERT INTO service_booking"))).toBe(false);
  });

  it("replays a stored response for the same key and conflicts on key reuse", async () => {
    const requestHash = createHash("sha256")
      .update(
        JSON.stringify({
          sourceBookingId: bookingId,
          scheduledFor,
          note: null,
          addressId: null,
        }),
      )
      .digest();
    const stored = { booking: { id: bookingId, status: "offered" } };
    const replay = rebookPool({
      reservationRows: [],
      priorRows: [{ request_hash: requestHash, response_body: stored }],
    });
    const res1 = fakeResponse();
    await createCustomerDataHandlers(replay.pool).rebook(
      fakeRequest({ params: { id: bookingId }, body: { scheduledFor }, headers }),
      res1,
    );
    expect(res1.statusCode).toBe(200);
    expect(res1.body).toEqual(stored);
    expect(replay.calls.some((c) => c.sql.includes("INSERT INTO service_booking"))).toBe(false);

    const reused = rebookPool({
      reservationRows: [],
      priorRows: [{ request_hash: Buffer.alloc(32, 7), response_body: stored }],
    });
    const res2 = fakeResponse();
    await createCustomerDataHandlers(reused.pool).rebook(
      fakeRequest({ params: { id: bookingId }, body: { scheduledFor }, headers }),
      res2,
    );
    expect(res2.statusCode).toBe(409);
    expect(errorCode(res2)).toBe("IDEMPOTENCY_KEY_REUSED");
  });
});

describe("guards fail before touching the pool", () => {
  it("both handlers require a session", async () => {
    const { pool, connect } = noPool();
    const handlers = createCustomerDataHandlers(pool);
    for (const handler of [handlers.exportData, handlers.rebook]) {
      const res = fakeResponse(null);
      await handler(fakeRequest({ params: { id: bookingId }, headers }), res);
      expect(res.statusCode).toBe(401);
      expect(errorCode(res)).toBe("AUTH_REQUIRED");
    }
    expect(connect).not.toHaveBeenCalled();
  });

  it("rejects invalid rebook input and a missing idempotency key", async () => {
    const { pool, connect } = noPool();
    const handlers = createCustomerDataHandlers(pool);
    const cases: Array<{ request: Request; code: string }> = [
      {
        request: fakeRequest({ params: { id: "nope" }, body: { scheduledFor }, headers }),
        code: "INVALID_INPUT",
      },
      {
        request: fakeRequest({
          params: { id: bookingId },
          body: { scheduledFor: new Date(Date.now() - 60_000).toISOString() },
          headers,
        }),
        code: "INVALID_INPUT",
      },
      {
        request: fakeRequest({
          params: { id: bookingId },
          body: { scheduledFor, scheduledAt: new Date(Date.now() + 48 * 3600_000).toISOString() },
          headers,
        }),
        code: "INVALID_INPUT",
      },
      {
        request: fakeRequest({
          params: { id: bookingId },
          body: { scheduledFor, merchantId: subjectId },
          headers,
        }),
        code: "INVALID_INPUT",
      },
      {
        request: fakeRequest({ params: { id: bookingId }, body: { scheduledFor } }),
        code: "IDEMPOTENCY_KEY_REQUIRED",
      },
    ];
    for (const { request, code } of cases) {
      const res = fakeResponse();
      await handlers.rebook(request, res);
      expect(res.statusCode).toBe(400);
      expect(errorCode(res)).toBe(code);
    }
    expect(connect).not.toHaveBeenCalled();
  });
});
