// @vitest-environment node
import { createHash, randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { bookingQuoteHash } from "../quote";
import { mockApp, signIn } from "./helpers";

/**
 * Handler coverage for api/merchant.ts branches beyond the accept/start
 * happy paths: decline, expiry/ineligibility, idempotency replay/conflict,
 * jobs quote-consent mapping, analytics and availability.
 * Mocked-pool evidence only — no real Postgres is exercised.
 */

type OfferState = {
  reservationRows?: unknown[];
  priorRows?: unknown[];
  offerReferenceRows?: unknown[];
  bookingRows?: unknown[];
  offerRows?: unknown[];
  profileRows?: unknown[];
  transitionRows?: unknown[];
  expiredNowRows?: unknown[];
  assignedRows?: unknown[];
};

function offerApp(state: OfferState = {}) {
  const offerId = randomUUID();
  const bookingId = randomUUID();
  const fixture = mockApp("merchant", (statement) => {
    if (statement.includes("INSERT INTO request_idempotency"))
      return { rows: state.reservationRows ?? [{ idempotency_key: "k" }] };
    if (statement.includes("SELECT request_hash, response_body FROM request_idempotency"))
      return { rows: state.priorRows ?? [] };
    if (statement.includes("SELECT booking_id FROM booking_offer WHERE id"))
      return { rows: state.offerReferenceRows ?? [{ booking_id: bookingId }] };
    if (statement.includes("SELECT id, status, merchant_id, customer_id, scheduled_at FROM service_booking"))
      return {
        rows: state.bookingRows ?? [{ id: bookingId, status: "offered", merchant_id: null }],
      };
    if (statement.includes("FROM booking_offer WHERE id = $1 AND merchant_id = $2 FOR UPDATE"))
      return {
        rows: state.offerRows ?? [
          {
            status: "pending",
            expires_at: new Date(Date.now() + 3_600_000),
            is_expired: false,
            visit_price_paise: 40000,
            labor_price_paise: 45000,
          },
        ],
      };
    if (statement.includes("max_concurrent_bookings"))
      return { rows: [{ max_concurrent_bookings: 3, max_daily_bookings: 10, active_bookings: 0, day_bookings: 0 }] };
    if (statement.includes("SELECT verification_status, accepting_jobs FROM merchant_profile"))
      return {
        rows: state.profileRows ?? [{ verification_status: "verified", accepting_jobs: true }],
      };
    if (statement.includes("UPDATE booking_offer") && statement.includes("SET status = $3"))
      return { rows: state.transitionRows ?? [{ id: offerId }] };
    if (statement.includes("SET status = 'expired'") && statement.includes("RETURNING id"))
      return { rows: state.expiredNowRows ?? [] };
    if (statement.includes("UPDATE service_booking SET merchant_id"))
      return { rows: state.assignedRows ?? [{ id: bookingId }] };
    return undefined;
  });
  return { ...fixture, offerId, bookingId };
}

async function respond(
  fixture: ReturnType<typeof offerApp>,
  decision: "accept" | "decline" = "accept",
  key = "merchant-coverage-key-0001",
) {
  const session = await signIn(fixture.app, "merchant@example.test");
  return request(fixture.app)
    .post(`/api/v1/merchant/offers/${fixture.offerId}/response`)
    .set("Cookie", session.cookie)
    .set("x-csrf-token", session.csrf)
    .set("Idempotency-Key", key)
    .send({ decision });
}

describe("merchant offers: decline and unavailable paths", () => {
  it("decline records the decision, audits, and never assigns the booking", async () => {
    const fixture = offerApp();
    const result = await respond(fixture, "decline").then((r) => r);
    expect(result.status).toBe(200);
    expect(result.body.offer).toEqual({ id: fixture.offerId, status: "declined" });
    expect(fixture.sql.some((s) => s.includes("UPDATE service_booking SET merchant_id"))).toBe(
      false,
    );
    expect(fixture.sql.some((s) => s.includes("INSERT INTO audit_log"))).toBe(true);
    const transition = fixture.calls.find((c) => c.sql.includes("SET status = $3"));
    expect(transition?.values[2]).toBe("declined");
  });

  it("unknown offer 404s and releases the idempotency reservation", async () => {
    const fixture = offerApp({ offerReferenceRows: [] });
    const result = await respond(fixture);
    expect(result.status).toBe(404);
    expect(result.body.error.code).toBe("OFFER_NOT_FOUND");
    expect(fixture.sql.some((s) => s.includes("DELETE FROM request_idempotency"))).toBe(true);
  });

  it("ineligible merchant (not accepting) gets 403 MERCHANT_NOT_ELIGIBLE", async () => {
    const fixture = offerApp({
      profileRows: [{ verification_status: "verified", accepting_jobs: false }],
    });
    const result = await respond(fixture);
    expect(result.status).toBe(403);
    expect(result.body.error.code).toBe("MERCHANT_NOT_ELIGIBLE");
  });

  it("expired pending offer is marked expired and conflicts as unavailable", async () => {
    const fixture = offerApp({
      offerRows: [
        {
          status: "pending",
          expires_at: new Date(Date.now() - 60_000),
          is_expired: true,
          visit_price_paise: 40000,
          labor_price_paise: 45000,
        },
      ],
    });
    const result = await respond(fixture);
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe("OFFER_UNAVAILABLE");
    expect(fixture.sql.some((s) => s.includes("UPDATE booking_offer SET status = 'expired'"))).toBe(
      true,
    );
  });

  it("already-assigned booking conflicts without a second assignment", async () => {
    const fixture = offerApp({
      bookingRows: [{ id: randomUUID(), status: "accepted", merchant_id: randomUUID() }],
    });
    const result = await respond(fixture);
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe("OFFER_UNAVAILABLE");
  });

  it("losing the conditional assignment race reports OFFER_ALREADY_ASSIGNED", async () => {
    const fixture = offerApp({ assignedRows: [] });
    const result = await respond(fixture);
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe("OFFER_ALREADY_ASSIGNED");
  });

  it("transition losing to the expiry clock reports OFFER_EXPIRED", async () => {
    const fixture = offerApp({
      transitionRows: [],
      expiredNowRows: [{ id: randomUUID() }],
    });
    const result = await respond(fixture);
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe("OFFER_EXPIRED");
  });

  it("validates decision, offer id and idempotency key before touching the pool", async () => {
    const fixture = offerApp();
    const session = await signIn(fixture.app, "merchant@example.test");
    const base = () =>
      request(fixture.app)
        .post(`/api/v1/merchant/offers/${fixture.offerId}/response`)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf);
    expect((await base().send({ decision: "accept" })).status).toBe(400); // no key
    expect(
      (await base().set("Idempotency-Key", "short").send({ decision: "accept" })).body.error.code,
    ).toBe("IDEMPOTENCY_KEY_REQUIRED");
    expect(
      (
        await base()
          .set("Idempotency-Key", "merchant-coverage-key-0002")
          .send({ decision: "maybe" })
      ).status,
    ).toBe(400);
    const badId = await request(fixture.app)
      .post("/api/v1/merchant/offers/not-a-uuid/response")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .set("Idempotency-Key", "merchant-coverage-key-0003")
      .send({ decision: "accept" });
    expect(badId.status).toBe(400);
  });
});

describe("merchant idempotency replay/conflict", () => {
  const acceptHash = () =>
    createHash("sha256")
      .update(JSON.stringify({ decision: "accept" }))
      .digest();

  it("replays the stored response for the same key and payload", async () => {
    const fixture = offerApp({
      reservationRows: [],
      priorRows: [
        {
          request_hash: acceptHash(),
          response_body: { offer: { id: "x", status: "accepted" } },
        },
      ],
    });
    const result = await respond(fixture);
    expect(result.status).toBe(200);
    expect(result.body.offer.status).toBe("accepted");
    // Replay must not re-run the offer transition.
    expect(fixture.sql.some((s) => s.includes("SET status = $3"))).toBe(false);
  });

  it("same key with a different payload conflicts as IDEMPOTENCY_KEY_REUSED", async () => {
    const fixture = offerApp({
      reservationRows: [],
      priorRows: [
        {
          request_hash: createHash("sha256")
            .update(JSON.stringify({ decision: "decline" }))
            .digest(),
          response_body: { offer: { status: "declined" } },
        },
      ],
    });
    const result = await respond(fixture, "accept");
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
  });

  it("same key still in flight (no stored response) conflicts as REQUEST_IN_PROGRESS", async () => {
    const fixture = offerApp({
      reservationRows: [],
      priorRows: [{ request_hash: acceptHash(), response_body: null }],
    });
    const result = await respond(fixture);
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe("REQUEST_IN_PROGRESS");
  });
});

describe("merchant jobs list", () => {
  it("maps quote consent from the exact quote hash and strips internal columns", async () => {
    const quote = {
      visit_price_paise: 40000,
      labor_estimate_paise: 45000,
      parts_estimate_paise: null,
      currency: "INR",
      payment_method: "cash_on_completion",
    };
    const approvedId = randomUUID();
    const staleId = randomUUID();
    const { app } = mockApp("merchant", (statement) => {
      if (statement.includes("FROM service_booking b JOIN service_catalog"))
        return {
          rows: [
            {
              id: approvedId,
              status: "accepted",
              ...quote,
              customer_quote_accepted_at: new Date(),
              customer_accepted_quote_hash: bookingQuoteHash(quote),
              total_count: "2",
            },
            {
              id: staleId,
              status: "accepted",
              ...quote,
              labor_estimate_paise: 99000, // price moved after consent
              customer_quote_accepted_at: new Date(),
              customer_accepted_quote_hash: bookingQuoteHash(quote),
              total_count: "2",
            },
          ],
        };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const result = await request(app)
      .get("/api/v1/merchant/jobs?limit=10&offset=0")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(result.body.pagination).toEqual({ limit: 10, offset: 0, total: 2 });
    expect(result.body.items[0].customer_quote_accepted).toBe(true);
    expect(result.body.items[1].customer_quote_accepted).toBe(false);
    for (const item of result.body.items) {
      expect(item).not.toHaveProperty("customer_accepted_quote_hash");
      expect(item).not.toHaveProperty("total_count");
    }
    await request(app)
      .get("/api/v1/merchant/jobs?limit=0")
      .set("Cookie", session.cookie)
      .expect(400);
    await request(app)
      .get("/api/v1/merchant/offers?offset=-1")
      .set("Cookie", session.cookie)
      .expect(400);
  });
});

describe("merchant start-job error paths", () => {
  function startApp(state: {
    reservationRows?: unknown[];
    priorRows?: unknown[];
    jobRows?: unknown[];
    profileRows?: unknown[];
  }) {
    const bookingId = randomUUID();
    const fixture = mockApp("merchant", (statement) => {
      if (statement.includes("INSERT INTO request_idempotency"))
        return { rows: state.reservationRows ?? [{ idempotency_key: "k" }] };
      if (statement.includes("SELECT request_hash, response_body FROM request_idempotency"))
        return { rows: state.priorRows ?? [] };
      if (statement.includes("FROM service_booking WHERE id = $1 AND merchant_id = $2 FOR UPDATE"))
        return {
          rows: state.jobRows ?? [
            {
              status: "completed",
              visit_price_paise: 40000,
              labor_estimate_paise: 45000,
              parts_estimate_paise: null,
              currency: "INR",
              payment_method: "cash_on_completion",
              customer_quote_accepted_at: new Date(),
              customer_accepted_quote_hash: null,
            },
          ],
        };
      if (statement.includes("SELECT verification_status FROM merchant_profile"))
        return { rows: state.profileRows ?? [{ verification_status: "verified" }] };
      return undefined;
    });
    return { ...fixture, bookingId };
  }

  async function start(fixture: ReturnType<typeof startApp>, key = "merchant-start-coverage-1") {
    const session = await signIn(fixture.app, "merchant@example.test");
    return request(fixture.app)
      .post(`/api/v1/merchant/jobs/${fixture.bookingId}/start`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .set("Idempotency-Key", key)
      .send({});
  }

  it("unknown job 404, unverified merchant 403, completed job state-conflicts", async () => {
    const missing = await start(startApp({ jobRows: [] }));
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("JOB_NOT_FOUND");

    const unverified = await start(
      startApp({ profileRows: [{ verification_status: "suspended" }] }),
    );
    expect(unverified.status).toBe(403);
    expect(unverified.body.error.code).toBe("MERCHANT_NOT_ELIGIBLE");

    const completed = await start(startApp({}));
    expect(completed.status).toBe(409);
    expect(completed.body.error.code).toBe("JOB_STATE_CONFLICT");
  });

  it("replays a stored start response; validates id and key", async () => {
    const startHash = createHash("sha256").update("start").digest();
    const replay = await start(
      startApp({
        reservationRows: [],
        priorRows: [{ request_hash: startHash, response_body: { job: { status: "in_progress" } } }],
      }),
    );
    expect(replay.status).toBe(200);
    expect(replay.body.job.status).toBe("in_progress");

    const fixture = startApp({});
    const session = await signIn(fixture.app, "merchant@example.test");
    const badId = await request(fixture.app)
      .post("/api/v1/merchant/jobs/not-a-uuid/start")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .set("Idempotency-Key", "merchant-start-coverage-2")
      .send({});
    expect(badId.status).toBe(400);
    const noKey = await request(fixture.app)
      .post(`/api/v1/merchant/jobs/${fixture.bookingId}/start`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({});
    expect(noKey.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });
});

describe("merchant analytics + availability", () => {
  it("analytics maps counts, COD paise and a null rating average; 404 without profile", async () => {
    let rows: unknown[] = [
      {
        offers_total: 10,
        offers_pending: "2",
        offers_accepted: 5,
        offers_declined: 1,
        offers_expired: 2,
        jobs_accepted: 1,
        jobs_scheduled: 0,
        jobs_in_progress: 1,
        jobs_completed: 3,
        jobs_cancelled: 0,
        jobs_disputed: 0,
        cod_confirmed_paise: "255000",
        cod_awaiting_confirmation_paise: 85000,
        rating_count: 0,
        rating_average: null,
        bookings_last_30_days: 4,
        completed_last_30_days: 2,
        cod_confirmed_last_30_days_paise: "170000",
      },
    ];
    const { app } = mockApp("merchant", (statement) => {
      if (statement.includes("AS offers_total")) return { rows };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const result = await request(app)
      .get("/api/v1/merchant/analytics")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(result.body.analytics.offers).toEqual({
      total: 10,
      pending: 2,
      accepted: 5,
      declined: 1,
      expired: 2,
    });
    expect(result.body.analytics.cod).toEqual({
      confirmedPaise: 255000,
      awaitingConfirmationPaise: 85000,
      currency: "INR",
    });
    expect(result.body.analytics.rating).toEqual({ average: null, count: 0 });
    expect(result.body.analytics.last30Days).toEqual({
      bookings: 4,
      completed: 2,
      codConfirmedPaise: 170000,
    });

    rows = [];
    const missing = await request(app)
      .get("/api/v1/merchant/analytics")
      .set("Cookie", session.cookie)
      .expect(404);
    expect(missing.body.error.code).toBe("MERCHANT_NOT_FOUND");
  });

  it("availability: readiness gate mirrors profile rules; pausing always allowed", async () => {
    let profile: unknown[] = [
      { verification_status: "verified", latitude: "16.75", longitude: "81.68" },
    ];
    let activeServices = "0";
    const { app, sql } = mockApp("merchant", (statement) => {
      if (statement.includes("SELECT verification_status, latitude, longitude"))
        return { rows: profile };
      if (statement.includes("count(*)::text AS count FROM merchant_service"))
        return { rows: [{ count: activeServices }] };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const patch = (body: unknown) =>
      request(app)
        .patch("/api/v1/merchant/availability")
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send(body as Record<string, unknown>);

    expect((await patch({ accepting: true }).expect(409)).body.error.code).toBe(
      "MERCHANT_NOT_READY",
    );
    activeServices = "1";
    const on = await patch({ accepting: true }).expect(200);
    expect(on.body.availability).toEqual({ accepting: true, acceptingJobs: true });
    // Pausing needs no readiness check even if the profile later degrades.
    profile = [{ verification_status: "suspended", latitude: null, longitude: null }];
    const off = await patch({ accepting: false }).expect(200);
    expect(off.body.availability.accepting).toBe(false);
    expect(sql.some((s) => s.includes("INSERT INTO audit_log"))).toBe(true);

    await patch({ accepting: "yes" }).expect(400);
    profile = [];
    expect((await patch({ accepting: false }).expect(404)).body.error.code).toBe(
      "MERCHANT_NOT_FOUND",
    );
  });
});
