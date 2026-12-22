// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { expireOffersAndRedispatch } from "../dispatch";
import { mockApp, signIn } from "./helpers";

const applicationBody = {
  businessName: "Synthetic Electricals",
  serviceCategories: ["electrician"],
  locality: "Tanuku",
  latitude: 16.75,
  longitude: 81.68,
  serviceRadiusKm: 8,
};

describe("merchant onboarding and admin verification", () => {
  it("customer submits an application; it is pending, never self-verified", async () => {
    const applicationId = randomUUID();
    const { app, sql } = mockApp("customer", (statement) => {
      if (statement.includes("SELECT status FROM identity_subject"))
        return { rows: [{ status: "active" }] };
      if (statement.includes("INSERT INTO merchant_application"))
        return { rows: [{ id: applicationId, status: "pending", ...applicationBody }] };
      return undefined;
    });
    const session = await signIn(app);
    const result = await request(app)
      .post("/api/v1/merchant-application")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send(applicationBody)
      .expect(201);
    expect(result.body.application.status).toBe("pending");
    expect(sql.some((s) => s.includes("INSERT INTO merchant_profile"))).toBe(false);
    expect(sql.some((s) => s.includes("INSERT INTO audit_log"))).toBe(true);
  });

  it("duplicate pending application conflicts instead of creating a second one", async () => {
    const { app } = mockApp("customer", (statement) => {
      if (statement.includes("SELECT status FROM identity_subject"))
        return { rows: [{ status: "active" }] };
      if (statement.includes("INSERT INTO merchant_application")) return { rows: [] };
      return undefined;
    });
    const session = await signIn(app);
    const result = await request(app)
      .post("/api/v1/merchant-application")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send(applicationBody)
      .expect(409);
    expect(result.body.error.code).toBe("APPLICATION_PENDING");
  });

  it("admin approval creates a verified, not-yet-accepting merchant and grants the role", async () => {
    const applicationId = randomUUID();
    const applicantId = randomUUID();
    const { app, calls } = mockApp("admin", (statement) => {
      if (statement.includes("FROM merchant_application WHERE id = $1 FOR UPDATE"))
        return {
          rows: [
            {
              id: applicationId,
              subject_id: applicantId,
              business_name: "Synthetic Electricals",
              contact_phone: null,
              latitude: "16.750000",
              longitude: "81.680000",
              service_radius_km: "8.00",
              status: "pending",
            },
          ],
        };
      return undefined;
    });
    const session = await signIn(app, "admin@example.test");
    const result = await request(app)
      .post(`/api/v1/admin/merchant-applications/${applicationId}/decision`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ decision: "approve" })
      .expect(200);
    expect(result.body.application.status).toBe("approved");
    const profileInsert = calls.find((c) => c.sql.includes("INSERT INTO merchant_profile"));
    expect(profileInsert?.sql).toContain("'verified', false");
    const roleInsert = calls.find((c) => c.sql.includes("INSERT INTO identity_role"));
    expect(roleInsert?.values[0]).toBe(applicantId);
    expect(calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(true);
  });

  it("rejection requires a reason and an already-decided application conflicts", async () => {
    const applicationId = randomUUID();
    const { app } = mockApp("admin", (statement) => {
      if (statement.includes("FROM merchant_application WHERE id = $1 FOR UPDATE"))
        return { rows: [{ id: applicationId, subject_id: randomUUID(), status: "approved" }] };
      return undefined;
    });
    const session = await signIn(app, "admin@example.test");
    await request(app)
      .post(`/api/v1/admin/merchant-applications/${applicationId}/decision`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ decision: "reject" })
      .expect(400);
    const decided = await request(app)
      .post(`/api/v1/admin/merchant-applications/${applicationId}/decision`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ decision: "reject", note: "Documents could not be verified" })
      .expect(409);
    expect(decided.body.error.code).toBe("APPLICATION_DECIDED");
  });

  it("admin role grant/revoke is audited and the last admin is protected", async () => {
    const targetId = randomUUID();
    const { app, subjectId, calls } = mockApp("admin", (statement) => {
      if (statement.includes("SELECT status FROM identity_subject"))
        return { rows: [{ status: "active" }] };
      if (statement.includes("INSERT INTO identity_role")) return { rows: [{ role: "support" }] };
      if (statement.includes("FROM identity_role WHERE role = 'admin'"))
        return { rows: [{ subject_id: randomUUID() }] };
      return undefined;
    });
    const session = await signIn(app, "admin@example.test");
    await request(app)
      .post("/api/v1/admin/roles/grant")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ subjectId: targetId, role: "support" })
      .expect(200);
    expect(calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(true);

    const selfRevoke = await request(app)
      .post("/api/v1/admin/roles/revoke")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ subjectId, role: "admin" })
      .expect(409);
    expect(selfRevoke.body.error.code).toBe("SELF_REVOKE_DENIED");

    const lastAdmin = await request(app)
      .post("/api/v1/admin/roles/revoke")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ subjectId: targetId, role: "admin" })
      .expect(409);
    expect(lastAdmin.body.error.code).toBe("LAST_ADMIN");
  });

  it("merchant adds a technician linked to an existing account and grants the role", async () => {
    const technicianSubjectId = randomUUID();
    const technicianId = randomUUID();
    const { app, calls } = mockApp("merchant", (statement) => {
      if (statement.includes("SELECT verification_status FROM merchant_profile"))
        return { rows: [{ verification_status: "verified" }] };
      if (statement.includes("SELECT id FROM identity_subject WHERE email_normalized"))
        return { rows: [{ id: technicianSubjectId }] };
      if (statement.includes("INSERT INTO technician_profile"))
        return {
          rows: [
            {
              id: technicianId,
              subject_id: technicianSubjectId,
              display_name: "Synthetic Technician",
              active: true,
            },
          ],
        };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const result = await request(app)
      .post("/api/v1/merchant/technicians")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ displayName: "Synthetic Technician", email: "tech@example.test" })
      .expect(201);
    expect(result.body.technician.subject_id).toBe(technicianSubjectId);
    const roleInsert = calls.find(
      (c) => c.sql.includes("INSERT INTO identity_role") && c.sql.includes("'technician'"),
    );
    expect(roleInsert?.values[0]).toBe(technicianSubjectId);
  });
});

describe("booking lifecycle", () => {
  const bookingRow = (status: string) => ({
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
  });

  it("customer cancels own booking; another customer's booking is not found", async () => {
    const row = bookingRow("accepted");
    const { app, sql } = mockApp("customer", (statement, values) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND customer_id = $2"))
        return { rows: values[0] === row.id ? [row] : [] };
      return undefined;
    });
    const session = await signIn(app);
    await request(app)
      .post(`/api/v1/customer/bookings/${row.id}/cancel`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ reason: "Plans changed" })
      .expect(200);
    expect(sql.some((s) => s.includes("UPDATE booking_offer SET status = 'cancelled'"))).toBe(true);
    expect(sql.some((s) => s.includes("INSERT INTO audit_log"))).toBe(true);
    await request(app)
      .post(`/api/v1/customer/bookings/${randomUUID()}/cancel`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({})
      .expect(404);
  });

  it("in-progress bookings cannot be cancelled or rescheduled by the customer", async () => {
    const row = bookingRow("in_progress");
    const { app } = mockApp("customer", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND customer_id = $2"))
        return { rows: [row] };
      return undefined;
    });
    const session = await signIn(app);
    await request(app)
      .post(`/api/v1/customer/bookings/${row.id}/cancel`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({})
      .expect(409);
    await request(app)
      .post(`/api/v1/customer/bookings/${row.id}/reschedule`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ scheduledAt: new Date(Date.now() + 86_400_000).toISOString() })
      .expect(409);
  });

  it("merchant quote submission supersedes history and clears customer consent", async () => {
    const row = bookingRow("accepted");
    const { app, calls } = mockApp("merchant", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND merchant_id = $2"))
        return { rows: [row] };
      if (statement.includes("SELECT verification_status FROM merchant_profile"))
        return { rows: [{ verification_status: "verified" }] };
      if (statement.includes("INSERT INTO booking_quote"))
        return { rows: [{ id: randomUUID(), created_at: new Date() }] };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const result = await request(app)
      .post(`/api/v1/merchant/jobs/${row.id}/quote`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ visitPricePaise: 40000, laborEstimatePaise: 60000, partsEstimatePaise: 15000 })
      .expect(201);
    expect(result.body.quote.customerApprovalRequired).toBe(true);
    const bookingUpdate = calls.find((c) => c.sql.includes("SET visit_price_paise = $2"));
    expect(bookingUpdate?.sql).toContain("customer_quote_accepted_at = NULL");
    expect(calls.some((c) => c.sql.includes("SET status = 'superseded'"))).toBe(true);
  });

  it("COD confirmation records payment, issues invoice from quote terms, merchant confirms", async () => {
    const row = bookingRow("completed");
    const customer = mockApp("customer", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND customer_id = $2"))
        return { rows: [row] };
      if (statement.includes("INSERT INTO booking_payment"))
        return { rows: [{ id: randomUUID(), amount_paise: 85000, status: "customer_confirmed" }] };
      if (statement.includes("booking_invoice_number_seq"))
        return { rows: [{ number: "INV-2026-000001" }] };
      return undefined;
    });
    const customerSession = await signIn(customer.app);
    const paid = await request(customer.app)
      .post(`/api/v1/customer/bookings/${row.id}/cod-confirmation`)
      .set("Cookie", customerSession.cookie)
      .set("x-csrf-token", customerSession.csrf)
      .send({ amountPaidPaise: 85000 })
      .expect(201);
    expect(paid.body.payment).toMatchObject({
      method: "cash",
      quotedTotalPaise: 85000,
      status: "customer_confirmed",
    });
    const invoiceInsert = customer.calls.find((c) => c.sql.includes("INSERT INTO booking_invoice"));
    expect(invoiceInsert?.values).toContain("INV-2026-000001");
    expect(invoiceInsert?.values).toContain(85000);

    const merchant = mockApp("merchant", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND merchant_id = $2"))
        return { rows: [row] };
      if (statement.includes("UPDATE booking_payment")) return { rows: [{ status: "confirmed" }] };
      return undefined;
    });
    const merchantSession = await signIn(merchant.app, "merchant@example.test");
    const confirmed = await request(merchant.app)
      .post(`/api/v1/merchant/jobs/${row.id}/cod-confirmation`)
      .set("Cookie", merchantSession.cookie)
      .set("x-csrf-token", merchantSession.csrf)
      .send({})
      .expect(200);
    expect(confirmed.body.payment.status).toBe("confirmed");
  });

  it("dispute creation marks the booking disputed; support resolution restores it", async () => {
    const row = bookingRow("completed");
    const disputeId = randomUUID();
    const customer = mockApp("customer", (statement) => {
      if (statement.includes("(customer_id = $2 OR merchant_id = $2)")) return { rows: [row] };
      if (statement.includes("INSERT INTO booking_dispute"))
        return { rows: [{ id: disputeId, status: "open", created_at: new Date() }] };
      return undefined;
    });
    const session = await signIn(customer.app);
    await request(customer.app)
      .post(`/api/v1/customer/bookings/${row.id}/disputes`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ category: "service_quality", description: "The repair stopped working again." })
      .expect(201);
    expect(customer.sql.some((s) => s.includes("SET status = 'disputed'"))).toBe(true);

    const support = mockApp("support", (statement) => {
      if (statement.includes("UPDATE service_booking SET status = $2"))
        return { rows: [{ id: row.id }] };
      if (statement.includes("FROM booking_dispute WHERE id = $1 FOR UPDATE"))
        return {
          rows: [
            {
              id: disputeId,
              booking_id: row.id,
              status: "open",
              previous_booking_status: "completed",
            },
          ],
        };
      return undefined;
    });
    const supportSession = await signIn(support.app, "support@example.test");
    const resolved = await request(support.app)
      .post(`/api/v1/admin/disputes/${disputeId}/resolution`)
      .set("Cookie", supportSession.cookie)
      .set("x-csrf-token", supportSession.csrf)
      .send({ decision: "resolved", resolution: "Merchant revisited and fixed the issue." })
      .expect(200);
    expect(resolved.body.dispute.status).toBe("resolved");
    const restore = support.calls.find((c) =>
      c.sql.includes("UPDATE service_booking SET status = $2"),
    );
    expect(restore?.values[1]).toBe("completed");
  });

  it("assigning another merchant's technician is rejected", async () => {
    const row = bookingRow("accepted");
    const { app } = mockApp("merchant", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND merchant_id = $2"))
        return { rows: [row] };
      if (statement.includes("FROM technician_profile")) return { rows: [] };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const result = await request(app)
      .post(`/api/v1/merchant/jobs/${row.id}/assign-technician`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ technicianId: randomUUID() })
      .expect(404);
    expect(result.body.error.code).toBe("TECHNICIAN_NOT_FOUND");
  });
});

describe("offer expiry and re-dispatch job", () => {
  function dispatchPool(booking: Record<string, unknown>, candidates: unknown[]) {
    const sql: string[] = [];
    const query = vi.fn(async (statement: string) => {
      sql.push(statement);
      if (statement.includes("UPDATE booking_offer SET status = 'expired'"))
        return { rows: [{ id: randomUUID(), booking_id: booking.id }] };
      if (statement.includes("FOR UPDATE OF b SKIP LOCKED")) return { rows: [booking] };
      if (statement.includes("SELECT m.subject_id AS merchant_id")) return { rows: candidates };
      if (statement.includes("INSERT INTO booking_offer"))
        return { rows: [{ id: randomUUID(), offered_at: new Date() }] };
      return { rows: [] };
    });
    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
    return { pool, sql };
  }

  it("expires offers and re-dispatches to a not-yet-offered eligible merchant", async () => {
    const booking = {
      id: randomUUID(),
      service_id: randomUUID(),
      dispatch_round: 1,
      latitude: "16.750000",
      longitude: "81.680000",
    };
    const { pool, sql } = dispatchPool(booking, [
      {
        merchant_id: randomUUID(),
        visit_price_paise: 40000,
        labor_from_paise: 45000,
        latitude: "16.751000",
        longitude: "81.681000",
        service_radius_km: "10.00",
      },
    ]);
    const summary = await expireOffersAndRedispatch(pool, { offerTtlMinutes: 15 });
    expect(summary).toEqual({
      expiredOffers: 1,
      redispatchedBookings: 1,
      retriedBookings: 0,
      newOffers: 1,
      exhaustedBookings: 0,
    });
    expect(sql.some((s) => s.includes("NOT EXISTS"))).toBe(true);
    expect(sql.some((s) => s.includes("INSERT INTO audit_log"))).toBe(true);
  });

  it("retries instead of cancelling when a round finds nobody eligible yet", async () => {
    const booking = {
      id: randomUUID(),
      service_id: randomUUID(),
      dispatch_round: 1,
      latitude: "16.750000",
      longitude: "81.680000",
    };
    const { pool, sql } = dispatchPool(booking, []);
    const summary = await expireOffersAndRedispatch(pool, { maxRounds: 3 });
    expect(summary.retriedBookings).toBe(1);
    expect(summary.exhaustedBookings).toBe(0);
    expect(sql.some((s) => s.includes("no_provider_available"))).toBe(false);
    expect(sql.some((s) => s.includes("dispatch_round = dispatch_round + 1"))).toBe(true);
  });

  it("closes a booking that exhausts dispatch rounds as no-provider", async () => {
    const booking = {
      id: randomUUID(),
      service_id: randomUUID(),
      dispatch_round: 3,
      latitude: "16.750000",
      longitude: "81.680000",
    };
    const { pool, sql } = dispatchPool(booking, []);
    const summary = await expireOffersAndRedispatch(pool, { maxRounds: 3 });
    expect(summary.exhaustedBookings).toBe(1);
    expect(summary.redispatchedBookings).toBe(0);
    expect(sql.some((s) => s.includes("no_provider_available"))).toBe(true);
    expect(sql.some((s) => s.includes("customer.booking_no_provider"))).toBe(true);
  });
});
