// @vitest-environment node
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { bookingQuoteHash } from "../quote";
import { mockApp, signIn } from "./helpers";

/**
 * Handler coverage for api/lifecycle.ts paths beyond the journey tests:
 * merchant cancellation/re-dispatch, reschedule, no-show, invoice reads,
 * dispute listing/resolution variants, technician assignment and the
 * technician job actions. Mocked-pool evidence only — SQL text/values are
 * asserted, no real Postgres constraints are exercised.
 */

function bookingRow(status: string, overrides: Record<string, unknown> = {}) {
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
    latitude: "16.750000",
    longitude: "81.680000",
    ...overrides,
  };
}

describe("lifecycle: merchant cancellation and re-dispatch", () => {
  it("re-dispatches to a replacement merchant and reports offered", async () => {
    const row = bookingRow("accepted");
    const replacementId = randomUUID();
    const { app, sql } = mockApp("merchant", (statement) => {
      if (statement.includes("FOR UPDATE OF b") && statement.includes("customer_address"))
        return { rows: [row] };
      if (statement.includes("SELECT m.subject_id AS merchant_id"))
        return {
          rows: [
            {
              merchant_id: replacementId,
              visit_price_paise: 38000,
              labor_from_paise: 42000,
              latitude: "16.751000",
              longitude: "81.681000",
              service_radius_km: "10.00",
            },
          ],
        };
      if (statement.includes("INSERT INTO booking_offer"))
        return { rows: [{ id: randomUUID(), offered_at: new Date() }] };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const result = await request(app)
      .post(`/api/v1/merchant/jobs/${row.id}/cancel`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ reason: "Vehicle breakdown" })
      .expect(200);
    expect(result.body.booking).toEqual({
      id: row.id,
      status: "offered",
      redispatchedOffers: 1,
    });
    expect(sql.some((s) => s.includes("merchant_id = NULL"))).toBe(true);
    expect(sql.some((s) => s.includes("customer.booking_merchant_cancelled"))).toBe(true);
  });

  it("cancels terminally when no replacement is eligible; state and ownership guards hold", async () => {
    const row = bookingRow("scheduled");
    const { app, calls } = mockApp("merchant", (statement, values) => {
      if (statement.includes("FOR UPDATE OF b") && statement.includes("customer_address"))
        return { rows: values[0] === row.id ? [row] : [] };
      if (statement.includes("SELECT m.subject_id AS merchant_id")) return { rows: [] };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const result = await request(app)
      .post(`/api/v1/merchant/jobs/${row.id}/cancel`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({})
      .expect(200);
    expect(result.body.booking.status).toBe("cancelled");
    expect(result.body.booking.redispatchedOffers).toBe(0);
    const terminal = calls.find((c) => c.sql.includes("dispatch_exhausted_at"));
    expect(terminal?.values).toContain("merchant_cancelled_no_replacement");

    const missing = await request(app)
      .post(`/api/v1/merchant/jobs/${randomUUID()}/cancel`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({})
      .expect(404);
    expect(missing.body.error.code).toBe("JOB_NOT_FOUND");

    const inProgress = bookingRow("in_progress");
    const guarded = mockApp("merchant", (statement) => {
      if (statement.includes("FOR UPDATE OF b")) return { rows: [inProgress] };
      return undefined;
    });
    const guardedSession = await signIn(guarded.app, "merchant@example.test");
    const conflict = await request(guarded.app)
      .post(`/api/v1/merchant/jobs/${inProgress.id}/cancel`)
      .set("Cookie", guardedSession.cookie)
      .set("x-csrf-token", guardedSession.csrf)
      .send({})
      .expect(409);
    expect(conflict.body.error.code).toBe("JOB_STATE_CONFLICT");
  });

  it("customer cancel is idempotent for an already-cancelled booking", async () => {
    const row = bookingRow("cancelled");
    const { app, sql } = mockApp("customer", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND customer_id = $2"))
        return { rows: [row] };
      return undefined;
    });
    const session = await signIn(app);
    const result = await request(app)
      .post(`/api/v1/customer/bookings/${row.id}/cancel`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({})
      .expect(200);
    expect(result.body.booking.status).toBe("cancelled");
    expect(sql.some((s) => s.includes("SET status = 'cancelled', cancelled_at"))).toBe(false);
  });
});

describe("lifecycle: reschedule and no-show", () => {
  it("reschedule succeeds, notifies the merchant, and enforces the count limit", async () => {
    const row = bookingRow("accepted");
    const scheduledAt = new Date(Date.now() + 86_400_000);
    let updated: unknown[] = [{ scheduled_at: scheduledAt, reschedule_count: 2 }];
    const { app, sql } = mockApp("customer", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND customer_id = $2"))
        return { rows: [row] };
      if (statement.includes("cap.active_bookings"))
        return {
          rows: [
            {
              max_concurrent_bookings: 3,
              max_daily_bookings: 10,
              active_bookings: 0,
              day_bookings: 0,
            },
          ],
        };
      if (statement.includes("reschedule_count = reschedule_count + 1")) return { rows: updated };
      return undefined;
    });
    const session = await signIn(app);
    const post = (body: unknown) =>
      request(app)
        .post(`/api/v1/customer/bookings/${row.id}/reschedule`)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send(body as Record<string, unknown>);

    const result = await post({ scheduledAt: scheduledAt.toISOString() }).expect(200);
    expect(new Date(result.body.booking.scheduledAt).getTime()).toBe(scheduledAt.getTime());
    expect(sql.some((s) => s.includes("merchant.booking_rescheduled"))).toBe(true);

    updated = [];
    expect(
      (await post({ scheduledAt: scheduledAt.toISOString() }).expect(409)).body.error.code,
    ).toBe("RESCHEDULE_LIMIT");
    // Past / too-soon times are rejected by validation, not the handler.
    await post({ scheduledAt: new Date(Date.now() + 60_000).toISOString() }).expect(400);
    await post({ scheduledAt: "not-a-date" }).expect(400);
  });

  it("no-show: only after the scheduled time, only once, reporter role audited", async () => {
    const row = bookingRow("accepted", { scheduled_passed: true });
    let updated: unknown[] = [{ id: row.id }];
    const { app, calls } = mockApp("customer", (statement) => {
      if (statement.includes("scheduled_passed")) return { rows: [row] };
      if (statement.includes("SET no_show_reported_at")) return { rows: updated };
      return undefined;
    });
    // The mock subject is not row.customer_id, so the reporter reads as the
    // merchant side of the OR-guard; the audit metadata must say so.
    const session = await signIn(app);
    const post = () =>
      request(app)
        .post(`/api/v1/customer/bookings/${row.id}/no-show`)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send({});
    const result = await post().expect(200);
    expect(result.body.booking).toEqual({ id: row.id, noShowReported: true });
    const audit = calls.find((c) => c.sql.includes("INSERT INTO audit_log"));
    expect(JSON.stringify(audit?.values)).toContain("merchant");

    updated = [];
    expect((await post().expect(409)).body.error.code).toBe("NO_SHOW_ALREADY_REPORTED");

    const future = bookingRow("accepted", { scheduled_passed: false });
    const early = mockApp("customer", (statement) => {
      if (statement.includes("scheduled_passed")) return { rows: [future] };
      return undefined;
    });
    const earlySession = await signIn(early.app);
    const tooEarly = await request(early.app)
      .post(`/api/v1/customer/bookings/${future.id}/no-show`)
      .set("Cookie", earlySession.cookie)
      .set("x-csrf-token", earlySession.csrf)
      .send({})
      .expect(409);
    expect(tooEarly.body.error.code).toBe("NO_SHOW_NOT_AVAILABLE");
  });
});

describe("lifecycle: COD replay paths and invoice read", () => {
  it("customer COD replay with the same amount is idempotent; a different amount conflicts", async () => {
    const row = bookingRow("completed");
    let existingAmount = 85000;
    const { app } = mockApp("customer", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND customer_id = $2"))
        return { rows: [row] };
      if (statement.includes("INSERT INTO booking_payment")) return { rows: [] };
      if (statement.includes("SELECT amount_paise, status FROM booking_payment"))
        return { rows: [{ amount_paise: existingAmount, status: "customer_confirmed" }] };
      return undefined;
    });
    const session = await signIn(app);
    const post = (amountPaidPaise: number) =>
      request(app)
        .post(`/api/v1/customer/bookings/${row.id}/cod-confirmation`)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send({ amountPaidPaise });

    const replay = await post(85000).expect(200);
    expect(replay.body.payment).toMatchObject({
      status: "customer_confirmed",
      quotedTotalPaise: 85000,
    });
    existingAmount = 80000;
    expect((await post(85000).expect(409)).body.error.code).toBe("PAYMENT_ALREADY_RECORDED");

    const incomplete = bookingRow("in_progress");
    const guarded = mockApp("customer", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND customer_id = $2"))
        return { rows: [incomplete] };
      return undefined;
    });
    const guardedSession = await signIn(guarded.app);
    await request(guarded.app)
      .post(`/api/v1/customer/bookings/${incomplete.id}/cod-confirmation`)
      .set("Cookie", guardedSession.cookie)
      .set("x-csrf-token", guardedSession.csrf)
      .send({ amountPaidPaise: 85000 })
      .expect(409);
  });

  it("merchant COD confirm: already-confirmed replays, unrecorded payment conflicts", async () => {
    const row = bookingRow("completed");
    let existingStatus: string | null = "confirmed";
    const { app } = mockApp("merchant", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND merchant_id = $2"))
        return { rows: [row] };
      if (statement.includes("UPDATE booking_payment")) return { rows: [] };
      if (statement.includes("SELECT status FROM booking_payment"))
        return { rows: existingStatus ? [{ status: existingStatus }] : [] };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const post = () =>
      request(app)
        .post(`/api/v1/merchant/jobs/${row.id}/cod-confirmation`)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send({});
    expect((await post().expect(200)).body.payment.status).toBe("confirmed");
    existingStatus = null;
    expect((await post().expect(409)).body.error.code).toBe("PAYMENT_NOT_RECORDED");
  });

  it("invoice read returns the issued invoice for an owner and 404s otherwise", async () => {
    const bookingId = randomUUID();
    let rows: unknown[] = [
      {
        invoice_number: "INV-2026-000001",
        visit_price_paise: 40000,
        labor_estimate_paise: 45000,
        parts_estimate_paise: null,
        total_paise: 85000,
        currency: "INR",
        tax_status: "not_included",
        booking_id: bookingId,
        service_name: "Electrician visit",
        business_name: "Synthetic Electricals",
        amount_paid_paise: 85000,
        payment_status: "confirmed",
      },
    ];
    const { app, calls } = mockApp("customer", (statement) => {
      if (statement.includes("FROM booking_invoice")) return { rows };
      return undefined;
    });
    const session = await signIn(app);
    const result = await request(app)
      .get(`/api/v1/customer/bookings/${bookingId}/invoice`)
      .set("Cookie", session.cookie)
      .expect(200);
    expect(result.body.invoice.invoice_number).toBe("INV-2026-000001");
    expect(result.body.invoice.total_paise).toBe(85000);
    // Customer is not staff: the staff bypass flag must be false.
    const call = calls.find((c) => c.sql.includes("FROM booking_invoice"));
    expect(call?.values[1]).toBe(false);

    rows = [];
    const missing = await request(app)
      .get(`/api/v1/customer/bookings/${bookingId}/invoice`)
      .set("Cookie", session.cookie)
      .expect(404);
    expect(missing.body.error.code).toBe("INVOICE_NOT_FOUND");
  });
});

describe("lifecycle: disputes list/resolve variants", () => {
  it("lists my disputes and the admin queue with status filter", async () => {
    const mine = mockApp("customer", (statement) => {
      if (statement.includes("FROM booking_dispute d") && statement.includes("service_booking b"))
        return { rows: [{ id: randomUUID(), status: "open", total_count: "1" }] };
      return undefined;
    });
    const session = await signIn(mine.app);
    const list = await request(mine.app)
      .get("/api/v1/customer/disputes?limit=5&offset=0")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(list.body.pagination).toEqual({ limit: 5, offset: 0, total: 1 });
    await request(mine.app)
      .get("/api/v1/customer/disputes?limit=0")
      .set("Cookie", session.cookie)
      .expect(400);

    const admin = mockApp("support", (statement) => {
      if (statement.includes("FROM booking_dispute d")) return { rows: [] };
      return undefined;
    });
    const adminSession = await signIn(admin.app, "support@example.test");
    await request(admin.app)
      .get("/api/v1/admin/disputes?status=open")
      .set("Cookie", adminSession.cookie)
      .expect(200);
    const call = admin.calls.find((c) => c.sql.includes("FROM booking_dispute d"));
    expect(call?.values[0]).toBe("open");
    await request(admin.app)
      .get("/api/v1/admin/disputes?status=unknown")
      .set("Cookie", adminSession.cookie)
      .expect(400);
  });

  it("resolve: in_review keeps the booking disputed; closing to cancelled disputes the payment", async () => {
    const disputeId = randomUUID();
    const bookingId = randomUUID();
    let dispute: unknown[] = [
      {
        id: disputeId,
        booking_id: bookingId,
        status: "open",
        previous_booking_status: "in_progress",
      },
    ];
    const { app, sql, calls } = mockApp("support", (statement) => {
      if (statement.includes("FROM booking_dispute WHERE id = $1 FOR UPDATE"))
        return { rows: dispute };
      if (statement.includes("UPDATE service_booking SET status = $2"))
        return { rows: [{ id: bookingId }] };
      return undefined;
    });
    const session = await signIn(app, "support@example.test");
    const post = (body: unknown) =>
      request(app)
        .post(`/api/v1/admin/disputes/${disputeId}/resolution`)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send(body as Record<string, unknown>);

    const review = await post({ decision: "in_review" }).expect(200);
    expect(review.body.dispute.status).toBe("in_review");
    expect(sql.some((s) => s.includes("UPDATE service_booking SET status = $2"))).toBe(false);

    const closed = await post({
      decision: "resolved",
      resolution: "Refund agreed with both sides.",
      bookingStatus: "cancelled",
    }).expect(200);
    expect(closed.body.dispute.status).toBe("resolved");
    const restore = calls.find((c) => c.sql.includes("UPDATE service_booking SET status = $2"));
    expect(restore?.values[1]).toBe("cancelled");
    const payment = calls.find((c) =>
      c.sql.includes("UPDATE booking_payment SET status = 'disputed'"),
    );
    expect(payment?.values[0]).toBe(bookingId);
    expect(payment?.sql).toContain("merchant_confirmed_at = NULL");
    expect(restore?.sql).toContain("cancelled_at = CASE");
    expect(restore?.sql).toContain("RETURNING id");

    dispute = [
      {
        id: disputeId,
        booking_id: bookingId,
        status: "resolved",
        previous_booking_status: "completed",
      },
    ];
    expect(
      (await post({ decision: "resolved", resolution: "Again." }).expect(409)).body.error.code,
    ).toBe("DISPUTE_CLOSED");
    dispute = [];
    expect(
      (await post({ decision: "resolved", resolution: "Nobody." }).expect(404)).body.error.code,
    ).toBe("DISPUTE_NOT_FOUND");
    await post({ decision: "resolved" }).expect(400); // resolution note required to close
  });

  it("create dispute guards: unavailable state and already-open conflict", async () => {
    const offered = bookingRow("offered");
    const unavailable = mockApp("customer", (statement) => {
      if (statement.includes("(customer_id = $2 OR merchant_id = $2)")) return { rows: [offered] };
      return undefined;
    });
    const session = await signIn(unavailable.app);
    const body = { category: "price", description: "The quoted price changed without approval." };
    const blocked = await request(unavailable.app)
      .post(`/api/v1/customer/bookings/${offered.id}/disputes`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send(body)
      .expect(409);
    expect(blocked.body.error.code).toBe("DISPUTE_NOT_AVAILABLE");

    const completed = bookingRow("completed");
    const alreadyOpen = mockApp("customer", (statement) => {
      if (statement.includes("(customer_id = $2 OR merchant_id = $2)"))
        return { rows: [completed] };
      if (statement.includes("INSERT INTO booking_dispute")) return { rows: [] };
      return undefined;
    });
    const openSession = await signIn(alreadyOpen.app);
    const conflict = await request(alreadyOpen.app)
      .post(`/api/v1/customer/bookings/${completed.id}/disputes`)
      .set("Cookie", openSession.cookie)
      .set("x-csrf-token", openSession.csrf)
      .send(body)
      .expect(409);
    expect(conflict.body.error.code).toBe("DISPUTE_ALREADY_OPEN");
  });
});

describe("lifecycle: technician assignment and actions", () => {
  it("assigns an active own technician and resets prior acceptance", async () => {
    const row = bookingRow("accepted");
    const technicianId = randomUUID();
    const { app, sql } = mockApp("merchant", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND merchant_id = $2"))
        return { rows: [row] };
      if (statement.includes("FROM technician_profile"))
        return { rows: [{ id: technicianId, display_name: "Synthetic Technician" }] };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const result = await request(app)
      .post(`/api/v1/merchant/jobs/${row.id}/assign-technician`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ technicianId })
      .expect(200);
    expect(result.body.booking.technician.id).toBe(technicianId);
    expect(sql.some((s) => s.includes("technician_accepted_at = NULL"))).toBe(true);
  });

  function technicianApp(row: Record<string, unknown>) {
    return mockApp("technician", (statement) => {
      if (statement.includes("JOIN technician_profile t")) return { rows: [row] };
      if (statement.includes("SELECT verification_status FROM merchant_profile"))
        return { rows: [{ verification_status: "verified" }] };
      if (statement.includes("INSERT INTO booking_quote")) return { rows: [{ id: randomUUID() }] };
      return undefined;
    });
  }

  it("technician lists assigned jobs paginated", async () => {
    const row = bookingRow("accepted");
    const { app } = mockApp("technician", (statement) => {
      if (statement.includes("JOIN technician_profile t") && statement.includes("total_count"))
        return { rows: [{ id: row.id, status: "accepted", total_count: "1" }] };
      return undefined;
    });
    const session = await signIn(app, "tech@example.test");
    const list = await request(app)
      .get("/api/v1/technician/jobs?limit=10&offset=0")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(list.body.items[0].id).toBe(row.id);
    expect(list.body.pagination.total).toBe(1);
  });

  it("technician accept is idempotent and notifies customer and merchant", async () => {
    const row = bookingRow("accepted", { technician_accepted_at: null });
    const fixture = technicianApp(row);
    const session = await signIn(fixture.app, "tech@example.test");
    const result = await request(fixture.app)
      .post(`/api/v1/technician/jobs/${row.id}/accept`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({})
      .expect(200);
    expect(result.body.job.technicianAccepted).toBe(true);
    const notifications = fixture.sql.filter((s) => s.includes("INSERT INTO user_notification"));
    expect(notifications.length).toBe(2);

    const already = technicianApp(bookingRow("scheduled", { technician_accepted_at: new Date() }));
    const alreadySession = await signIn(already.app, "tech@example.test");
    const replay = await request(already.app)
      .post(`/api/v1/technician/jobs/${randomUUID()}/accept`)
      .set("Cookie", alreadySession.cookie)
      .set("x-csrf-token", alreadySession.csrf)
      .send({})
      .expect(200);
    expect(replay.body.job.technicianAccepted).toBe(true);
    expect(already.sql.some((s) => s.includes("SET technician_accepted_at"))).toBe(false);
  });

  it("technician start requires approved quote; in-progress replay succeeds", async () => {
    const quote = {
      visit_price_paise: 40000,
      labor_estimate_paise: 45000,
      parts_estimate_paise: null,
      currency: "INR",
      payment_method: "cash_on_completion",
    };
    const approved = bookingRow("accepted", {
      ...quote,
      customer_quote_accepted_at: new Date(),
      customer_accepted_quote_hash: bookingQuoteHash(quote),
    });
    const fixture = technicianApp(approved);
    const session = await signIn(fixture.app, "tech@example.test");
    const started = await request(fixture.app)
      .post(`/api/v1/technician/jobs/${approved.id}/start`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({})
      .expect(200);
    expect(started.body.job.status).toBe("in_progress");

    const unapproved = technicianApp(
      bookingRow("accepted", {
        ...quote,
        customer_quote_accepted_at: null,
        customer_accepted_quote_hash: null,
      }),
    );
    const unapprovedSession = await signIn(unapproved.app, "tech@example.test");
    const blocked = await request(unapproved.app)
      .post(`/api/v1/technician/jobs/${randomUUID()}/start`)
      .set("Cookie", unapprovedSession.cookie)
      .set("x-csrf-token", unapprovedSession.csrf)
      .send({})
      .expect(409);
    expect(blocked.body.error.code).toBe("CUSTOMER_QUOTE_NOT_APPROVED");

    const replay = technicianApp(
      bookingRow("in_progress", {
        ...quote,
        customer_quote_accepted_at: null,
        customer_accepted_quote_hash: null,
      }),
    );
    const replaySession = await signIn(replay.app, "tech@example.test");
    await request(replay.app)
      .post(`/api/v1/technician/jobs/${randomUUID()}/start`)
      .set("Cookie", replaySession.cookie)
      .set("x-csrf-token", replaySession.csrf)
      .send({})
      .expect(200);
  });

  it("technician quote supersedes and clears consent; complete is idempotent", async () => {
    const row = bookingRow("accepted", { technician_accepted_at: new Date() });
    const fixture = technicianApp(row);
    const session = await signIn(fixture.app, "tech@example.test");
    const quoted = await request(fixture.app)
      .post(`/api/v1/technician/jobs/${row.id}/quote`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ visitPricePaise: 40000, laborEstimatePaise: 60000, partsEstimatePaise: 10000 })
      .expect(201);
    expect(quoted.body.quote.customerApprovalRequired).toBe(true);
    expect(fixture.sql.some((s) => s.includes("customer_quote_accepted_at = NULL"))).toBe(true);
    expect(fixture.sql.some((s) => s.includes("SET status = 'superseded'"))).toBe(true);

    const inProgress = technicianApp(
      bookingRow("in_progress", { technician_accepted_at: new Date() }),
    );
    const ipSession = await signIn(inProgress.app, "tech@example.test");
    const completed = await request(inProgress.app)
      .post(`/api/v1/technician/jobs/${randomUUID()}/complete`)
      .set("Cookie", ipSession.cookie)
      .set("x-csrf-token", ipSession.csrf)
      .send({})
      .expect(200);
    expect(completed.body.job.status).toBe("completed");

    const already = technicianApp(bookingRow("completed", { technician_accepted_at: new Date() }));
    const alreadySession = await signIn(already.app, "tech@example.test");
    await request(already.app)
      .post(`/api/v1/technician/jobs/${randomUUID()}/complete`)
      .set("Cookie", alreadySession.cookie)
      .set("x-csrf-token", alreadySession.csrf)
      .send({})
      .expect(200);
    expect(already.sql.some((s) => s.includes("SET status = 'completed', completed_at"))).toBe(
      false,
    );

    const notStarted = technicianApp(
      bookingRow("accepted", { technician_accepted_at: new Date() }),
    );
    const nsSession = await signIn(notStarted.app, "tech@example.test");
    const conflict = await request(notStarted.app)
      .post(`/api/v1/technician/jobs/${randomUUID()}/complete`)
      .set("Cookie", nsSession.cookie)
      .set("x-csrf-token", nsSession.csrf)
      .send({})
      .expect(409);
    expect(conflict.body.error.code).toBe("JOB_STATE_CONFLICT");
  });

  it("merchant quote guards: unverified merchant and non-accepted job", async () => {
    const row = bookingRow("accepted");
    const unverified = mockApp("merchant", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND merchant_id = $2"))
        return { rows: [row] };
      if (statement.includes("SELECT verification_status FROM merchant_profile"))
        return { rows: [{ verification_status: "suspended" }] };
      return undefined;
    });
    const session = await signIn(unverified.app, "merchant@example.test");
    const body = { visitPricePaise: 40000, laborEstimatePaise: 45000 };
    const blocked = await request(unverified.app)
      .post(`/api/v1/merchant/jobs/${row.id}/quote`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send(body)
      .expect(403);
    expect(blocked.body.error.code).toBe("MERCHANT_NOT_ELIGIBLE");

    const started = bookingRow("in_progress");
    const guarded = mockApp("merchant", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND merchant_id = $2"))
        return { rows: [started] };
      return undefined;
    });
    const guardedSession = await signIn(guarded.app, "merchant@example.test");
    await request(guarded.app)
      .post(`/api/v1/merchant/jobs/${started.id}/quote`)
      .set("Cookie", guardedSession.cookie)
      .set("x-csrf-token", guardedSession.csrf)
      .send(body)
      .expect(409);
    await request(guarded.app)
      .post(`/api/v1/merchant/jobs/${started.id}/quote`)
      .set("Cookie", guardedSession.cookie)
      .set("x-csrf-token", guardedSession.csrf)
      .send({ visitPricePaise: 200_000_000, laborEstimatePaise: 1 })
      .expect(400);
  });
});
