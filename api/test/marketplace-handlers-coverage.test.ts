// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";

import { createMarketplaceHandlers } from "../marketplace";
import { bookingQuoteHash } from "../quote";

/**
 * Marketplace handler branches beyond the booking-creation happy path:
 * auth/validation failures, idempotency replay/conflict states, quote
 * approval, completion confirmation and reviews. Mocked-pool evidence only.
 */

type QueryResult = { rows: unknown[]; rowCount?: number };
type Responder = (sql: string, values: unknown[]) => QueryResult | undefined;

const serviceId = "10000000-0000-4000-8000-000000000001";
const addressId = "20000000-0000-4000-8000-000000000002";
const bookingId = "30000000-0000-4000-8000-000000000003";

function appFor(respond: Responder = () => undefined, authenticated = true) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    return respond(sql, values) ?? { rows: [] };
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    if (authenticated) res.locals.auth = { subjectId: "customer-1", roles: ["customer"] };
    next();
  });
  const h = createMarketplaceHandlers(pool);
  app.get("/services", h.listServices);
  app.get("/addresses", h.listAddresses);
  app.post("/addresses", h.createAddress);
  app.get("/pricing-preview", h.previewPrice);
  app.get("/bookings", h.listBookings);
  app.post("/bookings", h.createBooking);
  app.get("/bookings/:id", h.getBooking);
  app.post("/bookings/:id/quote-approval", h.approveQuote);
  app.post("/bookings/:id/complete", h.confirmCompletion);
  app.post("/bookings/:id/review", h.createReview);
  return { app, calls, client };
}

const hashOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest();
const key = "coverage-key-00000001";

describe("marketplace catalogue, addresses and pricing preview", () => {
  it("lists services with the pagination envelope and rejects bad pagination", async () => {
    const { app } = appFor((sql) =>
      sql.includes("FROM service_catalog")
        ? { rows: [{ id: serviceId, name: "Electrical", total_count: "1" }] }
        : undefined,
    );
    const ok = await request(app).get("/services?limit=10&offset=0").expect(200);
    expect(ok.body).toEqual({
      items: [{ id: serviceId, name: "Electrical" }],
      pagination: { limit: 10, offset: 0, total: 1 },
    });
    await request(app).get("/services?limit=0").expect(400);
    await request(app).get("/services?limit=101").expect(400);
    await request(app).get("/bookings?offset=-1").expect(400);
  });

  it("requires auth and normalizes address coordinates to numbers or null", async () => {
    const anonymous = appFor(() => undefined, false);
    await request(anonymous.app).get("/addresses").expect(401);
    await request(anonymous.app).get("/bookings").expect(401);
    await request(anonymous.app)
      .get("/pricing-preview")
      .query({ serviceId, addressId })
      .expect(401);
    await request(anonymous.app).post("/addresses").send({}).expect(401);
    await request(anonymous.app).post("/bookings").send({}).expect(401);
    await request(anonymous.app).get(`/bookings/${bookingId}`).expect(401);

    const { app } = appFor((sql) =>
      sql.includes("FROM customer_address")
        ? {
            rows: [
              { id: addressId, latitude: "16.75", longitude: "81.68", total_count: 2 },
              { id: randomUUID(), latitude: null, longitude: null, total_count: 2 },
            ],
          }
        : undefined,
    );
    const list = await request(app).get("/addresses").expect(200);
    expect(list.body.items[0]).toMatchObject({ latitude: 16.75, longitude: 81.68 });
    expect(list.body.items[1]).toMatchObject({ latitude: null, longitude: null });
    expect(list.body.pagination.total).toBe(2);
  });

  it("validates address input, including paired coordinates", async () => {
    const { app, calls } = appFor((sql, values) =>
      sql.includes("INSERT INTO customer_address")
        ? {
            rows: [
              {
                id: values[0],
                label: values[2],
                address: values[3],
                locality: values[4],
                latitude: values[5],
                longitude: values[6],
              },
            ],
          }
        : undefined,
    );
    const base = { label: "Home", address: "12 Main Street", locality: "Tanuku" };
    await request(app)
      .post("/addresses")
      .send({ ...base, latitude: 16.75 })
      .expect(400);
    await request(app)
      .post("/addresses")
      .send({ ...base, extra: true })
      .expect(400);
    await request(app)
      .post("/addresses")
      .send({ ...base, address: "x" })
      .expect(400);
    const created = await request(app).post("/addresses").send(base).expect(201);
    expect(created.body.item).toMatchObject({ latitude: null, longitude: null });
    expect(calls.some((c) => c.sql.includes("INSERT INTO customer_address"))).toBe(true);
  });

  it("preview reports missing address/service and unavailable without coordinates", async () => {
    const missingAddress = appFor(() => ({ rows: [] }));
    const notFound = await request(missingAddress.app)
      .get("/pricing-preview")
      .query({ serviceId, addressId })
      .expect(404);
    expect(notFound.body.error.code).toBe("ADDRESS_NOT_FOUND");
    await request(missingAddress.app)
      .get("/pricing-preview")
      .query({ serviceId: "not-a-uuid", addressId })
      .expect(400);

    const missingService = appFor((sql) =>
      sql.includes("FROM customer_address")
        ? { rows: [{ latitude: "16.75", longitude: "81.68" }] }
        : { rows: [] },
    );
    const service404 = await request(missingService.app)
      .get("/pricing-preview")
      .query({ serviceId, addressId })
      .expect(404);
    expect(service404.body.error.code).toBe("SERVICE_NOT_FOUND");

    const noCoords = appFor((sql) => {
      if (sql.includes("FROM customer_address"))
        return { rows: [{ latitude: null, longitude: null }] };
      if (sql.includes("FROM service_catalog")) return { rows: [{ id: serviceId }] };
      if (sql.includes("merchant_profile"))
        return {
          rows: [
            {
              merchant_id: "m1",
              business_name: "Shop",
              latitude: "16.75",
              longitude: "81.68",
              service_radius_km: "5",
              visit_price_paise: 100,
              labor_from_paise: 200,
            },
          ],
        };
      return undefined;
    });
    const preview = await request(noCoords.app)
      .get("/pricing-preview")
      .query({ serviceId, addressId })
      .expect(200);
    expect(preview.body).toMatchObject({ available: false, minTotalPaise: null });
  });
});

describe("marketplace booking creation guards", () => {
  const body = { serviceId, addressId };

  it("validates schedule window and idempotency key format", async () => {
    const { app } = appFor();
    const soon = new Date(Date.now() + 60_000).toISOString();
    const far = new Date(Date.now() + 91 * 86_400_000).toISOString();
    for (const scheduledAt of [soon, far, "not-a-date"]) {
      await request(app)
        .post("/bookings")
        .set("Idempotency-Key", key)
        .send({ ...body, scheduledAt })
        .expect(400);
    }
    const noKey = await request(app).post("/bookings").send(body).expect(400);
    expect(noKey.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
    await request(app).post("/bookings").set("Idempotency-Key", "short").send(body).expect(400);
    await request(app)
      .post("/bookings")
      .set("Idempotency-Key", "has spaces in the key!!")
      .send(body)
      .expect(400);
  });

  it("maps idempotency replay states to conflict responses", async () => {
    const payloadHash = hashOf({ serviceId, addressId, note: "" });
    const scenarios: Array<{ prior: unknown[]; code: string }> = [
      { prior: [], code: "IDEMPOTENCY_CONFLICT" },
      {
        prior: [{ request_hash: hashOf({ different: true }), response_body: null }],
        code: "IDEMPOTENCY_KEY_REUSED",
      },
      {
        prior: [{ request_hash: payloadHash, response_body: null }],
        code: "REQUEST_IN_PROGRESS",
      },
    ];
    for (const scenario of scenarios) {
      const { app } = appFor((sql) => {
        if (sql.includes("INSERT INTO request_idempotency")) return { rows: [] };
        if (sql.includes("SELECT request_hash")) return { rows: scenario.prior };
        return undefined;
      });
      const result = await request(app)
        .post("/bookings")
        .set("Idempotency-Key", key)
        .send(body)
        .expect(409);
      expect(result.body.error.code).toBe(scenario.code);
    }
  });

  it("releases the reservation when address or service is missing", async () => {
    const missingAddress = appFor((sql) => {
      if (sql.includes("INSERT INTO request_idempotency"))
        return { rows: [{ idempotency_key: key }] };
      return { rows: [] };
    });
    const address404 = await request(missingAddress.app)
      .post("/bookings")
      .set("Idempotency-Key", key)
      .send(body)
      .expect(404);
    expect(address404.body.error.code).toBe("ADDRESS_NOT_FOUND");
    expect(
      missingAddress.calls.some((c) => c.sql.includes("DELETE FROM request_idempotency")),
    ).toBe(true);

    const missingService = appFor((sql) => {
      if (sql.includes("INSERT INTO request_idempotency"))
        return { rows: [{ idempotency_key: key }] };
      if (sql.includes("FROM customer_address"))
        return { rows: [{ latitude: 16.75, longitude: 81.68 }] };
      return { rows: [] };
    });
    const service404 = await request(missingService.app)
      .post("/bookings")
      .set("Idempotency-Key", key)
      .send(body)
      .expect(404);
    expect(service404.body.error.code).toBe("SERVICE_NOT_FOUND");
    expect(
      missingService.calls.some((c) => c.sql.includes("DELETE FROM request_idempotency")),
    ).toBe(true);
  });
});

describe("marketplace booking detail and quote approval", () => {
  const quoteRow = {
    id: bookingId,
    status: "accepted",
    merchant_id: "merchant-1",
    visit_price_paise: "25000",
    labor_estimate_paise: "30000",
    parts_estimate_paise: null,
    currency: "INR",
    payment_method: "cash_on_completion",
    customer_quote_accepted_at: null as Date | null,
    customer_accepted_quote_hash: null as Buffer | null,
  };
  const quoteVersion = bookingQuoteHash(quoteRow).toString("base64url");

  it("returns quote version and acceptance without exposing the stored hash", async () => {
    const accepted = {
      ...quoteRow,
      customer_quote_accepted_at: new Date(),
      customer_accepted_quote_hash: bookingQuoteHash(quoteRow),
    };
    const { app } = appFor((sql) =>
      sql.includes("FROM service_booking b") ? { rows: [accepted] } : undefined,
    );
    const result = await request(app).get(`/bookings/${bookingId}`).expect(200);
    expect(result.body.booking.quote_version).toBe(quoteVersion);
    expect(result.body.booking.customer_quote_accepted).toBe(true);
    expect(result.body.booking).not.toHaveProperty("customer_accepted_quote_hash");

    const stale = appFor((sql) =>
      sql.includes("FROM service_booking b")
        ? {
            rows: [
              {
                ...quoteRow,
                customer_quote_accepted_at: new Date(),
                customer_accepted_quote_hash: Buffer.alloc(32, 9),
              },
            ],
          }
        : undefined,
    );
    const staleResult = await request(stale.app).get(`/bookings/${bookingId}`).expect(200);
    expect(staleResult.body.booking.customer_quote_accepted).toBe(false);

    await request(app).get("/bookings/not-a-uuid").expect(400);
    const missing = appFor(() => ({ rows: [] }));
    const notFound = await request(missing.app).get(`/bookings/${bookingId}`).expect(404);
    expect(notFound.body.error.code).toBe("BOOKING_NOT_FOUND");
  });

  function quoteApp(overrides: {
    reservationRows?: unknown[];
    priorRows?: unknown[];
    bookingRows?: unknown[];
  }) {
    return appFor((sql) => {
      if (sql.includes("INSERT INTO request_idempotency"))
        return { rows: overrides.reservationRows ?? [{ idempotency_key: key }] };
      if (sql.includes("SELECT request_hash")) return { rows: overrides.priorRows ?? [] };
      if (sql.includes("FROM service_booking WHERE id"))
        return { rows: overrides.bookingRows ?? [quoteRow] };
      return undefined;
    });
  }
  const approve = (app: express.Express, version = quoteVersion, idemKey: string | null = key) => {
    const req = request(app).post(`/bookings/${bookingId}/quote-approval`);
    if (idemKey) req.set("Idempotency-Key", idemKey);
    return req.send({ confirm: true, quoteVersion: version });
  };

  it("validates approval input, key and idempotency states", async () => {
    const { app } = quoteApp({});
    await request(app)
      .post(`/bookings/${bookingId}/quote-approval`)
      .set("Idempotency-Key", key)
      .send({ confirm: false, quoteVersion })
      .expect(400);
    await approve(app, "too-short").expect(400);
    const noKey = await approve(app, quoteVersion, null).expect(400);
    expect(noKey.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");

    const reused = quoteApp({
      reservationRows: [],
      priorRows: [{ request_hash: hashOf({ other: 1 }), response_body: null }],
    });
    expect((await approve(reused.app).expect(409)).body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    const inProgress = quoteApp({
      reservationRows: [],
      priorRows: [{ request_hash: hashOf({ confirm: true, quoteVersion }), response_body: null }],
    });
    expect((await approve(inProgress.app).expect(409)).body.error.code).toBe("REQUEST_IN_PROGRESS");
    const replay = quoteApp({
      reservationRows: [],
      priorRows: [
        {
          request_hash: hashOf({ confirm: true, quoteVersion }),
          response_body: { quote: { accepted: true } },
        },
      ],
    });
    expect((await approve(replay.app).expect(200)).body).toEqual({ quote: { accepted: true } });
  });

  it("rejects missing, unaccepted and changed quotes; approves the current quote once", async () => {
    const missing = quoteApp({ bookingRows: [] });
    expect((await approve(missing.app).expect(404)).body.error.code).toBe("BOOKING_NOT_FOUND");

    const offered = quoteApp({
      bookingRows: [{ ...quoteRow, status: "offered", merchant_id: null }],
    });
    expect((await approve(offered.app).expect(409)).body.error.code).toBe("QUOTE_NOT_AVAILABLE");

    const changed = quoteApp({});
    const wrongVersion = Buffer.alloc(32, 3).toString("base64url");
    expect((await approve(changed.app, wrongVersion).expect(409)).body.error.code).toBe(
      "QUOTE_CHANGED",
    );
    expect(changed.calls.some((c) => c.sql.includes("DELETE FROM request_idempotency"))).toBe(true);

    const happy = quoteApp({});
    const approved = await approve(happy.app).expect(200);
    expect(approved.body.quote).toEqual({
      bookingId,
      visitPricePaise: 25000,
      laborEstimatePaise: 30000,
      partsEstimatePaise: null,
      currency: "INR",
      paymentMethod: "cash_on_completion",
      accepted: true,
    });
    expect(happy.calls.some((c) => c.sql.includes("UPDATE service_booking"))).toBe(true);
    expect(happy.calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(true);

    const already = quoteApp({
      bookingRows: [
        {
          ...quoteRow,
          parts_estimate_paise: "5000",
          customer_quote_accepted_at: new Date(),
          customer_accepted_quote_hash: bookingQuoteHash({
            ...quoteRow,
            parts_estimate_paise: "5000",
          }),
        },
      ],
    });
    const versionWithParts = bookingQuoteHash({
      ...quoteRow,
      parts_estimate_paise: "5000",
    }).toString("base64url");
    const again = await approve(already.app, versionWithParts).expect(200);
    expect(again.body.quote.partsEstimatePaise).toBe(5000);
    expect(already.calls.some((c) => c.sql.includes("UPDATE service_booking"))).toBe(false);
    expect(already.calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(false);
  });
});

describe("marketplace completion confirmation and reviews", () => {
  function actionApp(overrides: {
    reservationRows?: unknown[];
    priorRows?: unknown[];
    bookingRows?: unknown[];
    reviewRows?: unknown[];
  }) {
    return appFor((sql) => {
      if (sql.includes("INSERT INTO request_idempotency"))
        return { rows: overrides.reservationRows ?? [{ idempotency_key: key }] };
      if (sql.includes("SELECT request_hash")) return { rows: overrides.priorRows ?? [] };
      if (sql.includes("SELECT status, merchant_id FROM service_booking"))
        return {
          rows: overrides.bookingRows ?? [{ status: "in_progress", merchant_id: "merchant-1" }],
        };
      if (sql.includes("INSERT INTO booking_review"))
        return { rows: overrides.reviewRows ?? [{ id: "review-1", rating: 5, comment: "Great" }] };
      return undefined;
    });
  }

  it("validates completion input and maps idempotency and state conflicts", async () => {
    const { app } = actionApp({});
    await request(app)
      .post(`/bookings/${bookingId}/complete`)
      .set("Idempotency-Key", key)
      .send({ confirm: false })
      .expect(400);
    const noKey = await request(app)
      .post(`/bookings/${bookingId}/complete`)
      .send({ confirm: true })
      .expect(400);
    expect(noKey.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");

    const reused = actionApp({
      reservationRows: [],
      priorRows: [{ request_hash: hashOf({ other: 1 }), response_body: null }],
    });
    const reusedResult = await request(reused.app)
      .post(`/bookings/${bookingId}/complete`)
      .set("Idempotency-Key", key)
      .send({ confirm: true })
      .expect(409);
    expect(reusedResult.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");

    const inProgress = actionApp({
      reservationRows: [],
      priorRows: [{ request_hash: hashOf({ confirm: true }), response_body: null }],
    });
    const inProgressResult = await request(inProgress.app)
      .post(`/bookings/${bookingId}/complete`)
      .set("Idempotency-Key", key)
      .send({ confirm: true })
      .expect(409);
    expect(inProgressResult.body.error.code).toBe("REQUEST_IN_PROGRESS");

    const missing = actionApp({ bookingRows: [] });
    const missingResult = await request(missing.app)
      .post(`/bookings/${bookingId}/complete`)
      .set("Idempotency-Key", key)
      .send({ confirm: true })
      .expect(404);
    expect(missingResult.body.error.code).toBe("BOOKING_NOT_FOUND");

    const offered = actionApp({ bookingRows: [{ status: "offered", merchant_id: null }] });
    const conflict = await request(offered.app)
      .post(`/bookings/${bookingId}/complete`)
      .set("Idempotency-Key", key)
      .send({ confirm: true })
      .expect(409);
    expect(conflict.body.error.code).toBe("BOOKING_STATE_CONFLICT");
  });

  it("completes in-progress work and is safe to confirm again", async () => {
    const happy = actionApp({});
    const done = await request(happy.app)
      .post(`/bookings/${bookingId}/complete`)
      .set("Idempotency-Key", key)
      .send({ confirm: true })
      .expect(200);
    expect(done.body.booking).toEqual({ id: bookingId, status: "completed", reviewAllowed: true });
    expect(
      happy.calls.some((c) => c.sql.includes("UPDATE service_booking SET status = 'completed'")),
    ).toBe(true);
    expect(happy.calls.some((c) => c.sql.includes("merchant.booking_completed"))).toBe(true);

    const already = actionApp({
      bookingRows: [{ status: "completed", merchant_id: "merchant-1" }],
    });
    await request(already.app)
      .post(`/bookings/${bookingId}/complete`)
      .set("Idempotency-Key", key)
      .send({ confirm: true })
      .expect(200);
    expect(
      already.calls.some((c) => c.sql.includes("UPDATE service_booking SET status = 'completed'")),
    ).toBe(false);
  });

  it("validates reviews and only accepts one after completion", async () => {
    const { app } = actionApp({
      bookingRows: [{ status: "completed", merchant_id: "merchant-1" }],
    });
    await request(app)
      .post(`/bookings/${bookingId}/review`)
      .set("Idempotency-Key", key)
      .send({ rating: 6 })
      .expect(400);
    await request(app)
      .post(`/bookings/${bookingId}/review`)
      .set("Idempotency-Key", key)
      .send({ rating: 4.5 })
      .expect(400);
    const noKey = await request(app)
      .post(`/bookings/${bookingId}/review`)
      .send({ rating: 5 })
      .expect(400);
    expect(noKey.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");

    const created = await request(app)
      .post(`/bookings/${bookingId}/review`)
      .set("Idempotency-Key", key)
      .send({ rating: 5, comment: "Great" })
      .expect(201);
    expect(created.body.review).toMatchObject({ rating: 5, comment: "Great" });

    const tooEarly = actionApp({ bookingRows: [{ status: "in_progress", merchant_id: "m1" }] });
    const early = await request(tooEarly.app)
      .post(`/bookings/${bookingId}/review`)
      .set("Idempotency-Key", key)
      .send({ rating: 5 })
      .expect(409);
    expect(early.body.error.code).toBe("REVIEW_NOT_AVAILABLE");

    const duplicate = actionApp({
      bookingRows: [{ status: "completed", merchant_id: "m1" }],
      reviewRows: [],
    });
    const dup = await request(duplicate.app)
      .post(`/bookings/${bookingId}/review`)
      .set("Idempotency-Key", key)
      .send({ rating: 5 })
      .expect(409);
    expect(dup.body.error.code).toBe("REVIEW_ALREADY_SUBMITTED");

    const missing = actionApp({ bookingRows: [] });
    const missingResult = await request(missing.app)
      .post(`/bookings/${bookingId}/review`)
      .set("Idempotency-Key", key)
      .send({ rating: 5 })
      .expect(404);
    expect(missingResult.body.error.code).toBe("BOOKING_NOT_FOUND");

    const replay = actionApp({
      reservationRows: [],
      priorRows: [
        {
          request_hash: hashOf({ rating: 5, comment: "" }),
          response_body: { review: { id: "review-1", rating: 5, comment: "" } },
        },
      ],
    });
    const replayed = await request(replay.app)
      .post(`/bookings/${bookingId}/review`)
      .set("Idempotency-Key", key)
      .send({ rating: 5 })
      .expect(200);
    expect(replayed.body.review.id).toBe("review-1");
  });
});
