// @vitest-environment node
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { mockApp, signIn } from "./helpers";

const profileRow = (subjectId: string) => ({
  id: subjectId,
  email_normalized: "user@example.test",
  display_name: "Synthetic Customer",
  locale: "te-IN",
  status: "active",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
});

describe("customer profile", () => {
  it("requires authentication and the customer role", async () => {
    const { app } = mockApp("merchant");
    await request(app).get("/api/v1/customer/profile").expect(401);
    const session = await signIn(app);
    await request(app).get("/api/v1/customer/profile").set("Cookie", session.cookie).expect(403);
  });

  it("returns and updates only the signed-in customer's profile, with audit", async () => {
    const { app, subjectId, calls } = mockApp("customer", (statement) => {
      if (statement.includes("FROM identity_subject WHERE id = $1"))
        return { rows: [profileRow(subjectId)] };
      if (statement.includes("UPDATE identity_subject SET"))
        return { rows: [profileRow(subjectId)] };
      return undefined;
    });
    const session = await signIn(app);
    const got = await request(app)
      .get("/api/v1/customer/profile")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(got.body.profile).toMatchObject({ displayName: "Synthetic Customer", locale: "te-IN" });
    const patched = await request(app)
      .patch("/api/v1/customer/profile")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ displayName: "Synthetic Customer", locale: "te-IN" })
      .expect(200);
    expect(patched.body.profile.locale).toBe("te-IN");
    const update = calls.find((c) => c.sql.includes("UPDATE identity_subject SET"));
    expect(update?.values[0]).toBe(subjectId);
    expect(calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(true);
  });

  it("rejects an unsupported locale and an empty patch", async () => {
    const { app } = mockApp("customer");
    const session = await signIn(app);
    for (const body of [{ locale: "hi-IN" }, {}]) {
      await request(app)
        .patch("/api/v1/customer/profile")
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send(body)
        .expect(400);
    }
  });
});

describe("customer address update and soft delete", () => {
  const addressId = randomUUID();
  const addressRow = {
    id: addressId,
    label: "Home",
    address: "Synthetic street, Tanuku",
    locality: "Tanuku",
    latitude: "16.750000",
    longitude: "81.680000",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  it("updates an owned address and audits without address text", async () => {
    const { app, subjectId, calls } = mockApp("customer", (statement) => {
      if (statement.includes("UPDATE customer_address SET")) return { rows: [addressRow] };
      return undefined;
    });
    const session = await signIn(app);
    const result = await request(app)
      .patch(`/api/v1/customer/addresses/${addressId}`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ label: "Home" })
      .expect(200);
    expect(result.body.item.latitude).toBe(16.75);
    const update = calls.find((c) => c.sql.includes("UPDATE customer_address SET"));
    expect(update?.sql).toContain("customer_id = $2 AND deleted_at IS NULL");
    expect(update?.values[1]).toBe(subjectId);
    const audit = calls.find((c) => c.sql.includes("INSERT INTO audit_log"));
    expect(JSON.stringify(audit?.values)).not.toContain("Synthetic street");
  });

  it("another customer's address is not found for patch or delete", async () => {
    const { app } = mockApp("customer", () => ({ rows: [] }));
    const session = await signIn(app);
    await request(app)
      .patch(`/api/v1/customer/addresses/${addressId}`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ label: "Home" })
      .expect(404);
    await request(app)
      .delete(`/api/v1/customer/addresses/${addressId}`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .expect(404);
  });

  it("soft-deletes a referenced address instead of breaking its bookings", async () => {
    const { app, calls } = mockApp("customer", (statement) => {
      if (statement.includes("UPDATE customer_address a")) return { rows: [{ referenced: true }] };
      return undefined;
    });
    const session = await signIn(app);
    const result = await request(app)
      .delete(`/api/v1/customer/addresses/${addressId}`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .expect(200);
    expect(result.body.item).toEqual({ id: addressId, deleted: true, referencedByBooking: true });
    const deletion = calls.find((c) => c.sql.includes("UPDATE customer_address a"));
    expect(deletion?.sql).toContain("SET deleted_at = clock_timestamp()");
    expect(calls.some((c) => c.sql.includes("DELETE FROM customer_address"))).toBe(false);
  });

  it("requires latitude and longitude together", async () => {
    const { app } = mockApp("customer");
    const session = await signIn(app);
    await request(app)
      .patch(`/api/v1/customer/addresses/${addressId}`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ latitude: 16.75 })
      .expect(400);
  });
});

describe("notification inbox and preferences", () => {
  const notificationId = randomUUID();

  it("lists only own notifications, paginated, with unread count", async () => {
    const { app, subjectId, calls } = mockApp("customer", (statement) => {
      if (statement.includes("FROM user_notification"))
        return {
          rows: [
            {
              id: notificationId,
              event_type: "customer.quote_updated",
              title: "Updated quote to approve",
              body: "",
              booking_id: randomUUID(),
              read_at: null,
              created_at: new Date().toISOString(),
              total_count: "1",
              unread_count: 1,
            },
          ],
        };
      return undefined;
    });
    await request(app).get("/api/v1/notifications").expect(401);
    const session = await signIn(app);
    const result = await request(app)
      .get("/api/v1/notifications?limit=10&offset=0&unreadOnly=true")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(result.body.items).toHaveLength(1);
    expect(result.body.pagination.total).toBe(1);
    expect(result.body.unreadCount).toBe(1);
    const list = calls.find((c) => c.sql.includes("FROM user_notification"));
    expect(list?.values[0]).toBe(subjectId);
  });

  it("marks own notification read; another user's is not found", async () => {
    const owned = mockApp("merchant", (statement) => {
      if (statement.includes("UPDATE user_notification"))
        return { rows: [{ id: notificationId, read_at: new Date().toISOString() }] };
      return undefined;
    });
    const session = await signIn(owned.app);
    await request(owned.app)
      .post(`/api/v1/notifications/${notificationId}/read`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .expect(200);
    expect(owned.calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(true);

    const other = mockApp("customer", () => ({ rows: [] }));
    const otherSession = await signIn(other.app);
    await request(other.app)
      .post(`/api/v1/notifications/${notificationId}/read`)
      .set("Cookie", otherSession.cookie)
      .set("x-csrf-token", otherSession.csrf)
      .expect(404);
  });

  it("defaults preferences and never reports WhatsApp on without consent", async () => {
    const { app } = mockApp("customer", (statement) => {
      if (statement.includes("LEFT JOIN notification_preference"))
        return {
          rows: [
            {
              email_enabled: true,
              whatsapp_enabled: true,
              whatsapp_verified: false,
              whatsapp_consent_active: false,
            },
          ],
        };
      return undefined;
    });
    const session = await signIn(app);
    const result = await request(app)
      .get("/api/v1/notification-preferences")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(result.body.preferences).toEqual({
      emailEnabled: true,
      whatsappEnabled: false,
      whatsappVerified: false,
      whatsappConsentActive: false,
    });
  });

  it("refuses enabling WhatsApp without verified consent, allows it with consent", async () => {
    const noConsent = mockApp("customer", (statement) => {
      if (statement.includes("FROM whatsapp_contact WHERE subject_id"))
        return { rows: [{ consent_active: false }] };
      return undefined;
    });
    const session = await signIn(noConsent.app);
    const refused = await request(noConsent.app)
      .put("/api/v1/notification-preferences")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ emailEnabled: true, whatsappEnabled: true })
      .expect(409);
    expect(refused.body.error.code).toBe("WHATSAPP_CONSENT_REQUIRED");

    const consented = mockApp("customer", (statement) => {
      if (statement.includes("FROM whatsapp_contact WHERE subject_id"))
        return { rows: [{ consent_active: true }] };
      if (statement.includes("INSERT INTO notification_preference"))
        return {
          rows: [
            {
              email_enabled: false,
              whatsapp_enabled: true,
              whatsapp_verified: true,
              whatsapp_consent_active: true,
            },
          ],
        };
      return undefined;
    });
    const consentedSession = await signIn(consented.app);
    const saved = await request(consented.app)
      .put("/api/v1/notification-preferences")
      .set("Cookie", consentedSession.cookie)
      .set("x-csrf-token", consentedSession.csrf)
      .send({ emailEnabled: false, whatsappEnabled: true })
      .expect(200);
    expect(saved.body.preferences.whatsappEnabled).toBe(true);
    expect(consented.calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(true);
  });
});

describe("merchant analytics and availability", () => {
  it("is merchant-only and returns real scoped aggregates", async () => {
    const customer = mockApp("customer");
    const customerSession = await signIn(customer.app);
    await request(customer.app)
      .get("/api/v1/merchant/analytics")
      .set("Cookie", customerSession.cookie)
      .expect(403);

    const { app, subjectId, calls } = mockApp("merchant", (statement) => {
      if (statement.includes("offers_total"))
        return {
          rows: [
            {
              offers_total: 10,
              offers_pending: 1,
              offers_accepted: 6,
              offers_declined: 2,
              offers_expired: 1,
              jobs_accepted: 1,
              jobs_scheduled: 0,
              jobs_in_progress: 1,
              jobs_completed: 4,
              jobs_cancelled: 1,
              jobs_disputed: 0,
              cod_confirmed_paise: "120000",
              cod_awaiting_confirmation_paise: "30000",
              rating_count: 3,
              rating_average: 4.666666666666667,
              bookings_last_30_days: 5,
              completed_last_30_days: 2,
              cod_confirmed_last_30_days_paise: "60000",
            },
          ],
        };
      return undefined;
    });
    const session = await signIn(app);
    const result = await request(app)
      .get("/api/v1/merchant/analytics")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(result.body.analytics.offers).toEqual({
      total: 10,
      pending: 1,
      accepted: 6,
      declined: 2,
      expired: 1,
    });
    expect(result.body.analytics.cod.confirmedPaise).toBe(120000);
    expect(result.body.analytics.rating.count).toBe(3);
    expect(result.body.analytics.last30Days.bookings).toBe(5);
    const query = calls.find((c) => c.sql.includes("offers_total"));
    expect(query?.values).toEqual([subjectId]);
  });

  it("availability toggle enforces the same readiness rules as profile", async () => {
    const notReady = mockApp("merchant", (statement) => {
      if (statement.includes("FROM merchant_profile WHERE subject_id = $1 FOR UPDATE"))
        return {
          rows: [{ verification_status: "pending", latitude: null, longitude: null }],
        };
      if (statement.includes("count(*)::text AS count FROM merchant_service"))
        return { rows: [{ count: "0" }] };
      return undefined;
    });
    const session = await signIn(notReady.app);
    await request(notReady.app)
      .patch("/api/v1/merchant/availability")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ accepting: true })
      .expect(409);
    // Turning off is always allowed.
    await request(notReady.app)
      .patch("/api/v1/merchant/availability")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ accepting: false })
      .expect(200);

    const ready = mockApp("merchant", (statement) => {
      if (statement.includes("FROM merchant_profile WHERE subject_id = $1 FOR UPDATE"))
        return {
          rows: [{ verification_status: "verified", latitude: "16.75", longitude: "81.68" }],
        };
      if (statement.includes("count(*)::text AS count FROM merchant_service"))
        return { rows: [{ count: "2" }] };
      return undefined;
    });
    const readySession = await signIn(ready.app);
    const result = await request(ready.app)
      .patch("/api/v1/merchant/availability")
      .set("Cookie", readySession.cookie)
      .set("x-csrf-token", readySession.csrf)
      .send({ accepting: true })
      .expect(200);
    expect(result.body.availability.accepting).toBe(true);
    expect(ready.calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(true);
  });
});

describe("admin bookings and merchants", () => {
  it("is admin-only, paginated, filterable, and audited", async () => {
    const support = mockApp("support");
    const supportSession = await signIn(support.app);
    await request(support.app)
      .get("/api/v1/admin/bookings")
      .set("Cookie", supportSession.cookie)
      .expect(403);
    await request(support.app)
      .get("/api/v1/admin/merchants")
      .set("Cookie", supportSession.cookie)
      .expect(403);

    const { app, calls } = mockApp("admin", (statement) => {
      if (statement.includes("FROM service_booking b"))
        return { rows: [{ id: randomUUID(), status: "completed", total_count: "1" }] };
      if (statement.includes("FROM merchant_profile m"))
        return {
          rows: [{ id: randomUUID(), verification_status: "verified", total_count: "1" }],
        };
      return undefined;
    });
    const session = await signIn(app, "admin@example.test");
    const bookings = await request(app)
      .get("/api/v1/admin/bookings?status=completed&limit=5")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(bookings.body.pagination).toMatchObject({ limit: 5, total: 1 });
    const merchants = await request(app)
      .get("/api/v1/admin/merchants?verificationStatus=verified")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(merchants.body.items).toHaveLength(1);
    expect(calls.filter((c) => c.sql.includes("INSERT INTO audit_log"))).toHaveLength(2);
    const bookingQuery = calls.find((c) => c.sql.includes("FROM service_booking b"));
    expect(bookingQuery?.sql).not.toContain("address_text");
    expect(bookingQuery?.values[0]).toBe("completed");
  });

  it("rejects unknown filter values", async () => {
    const { app } = mockApp("admin");
    const session = await signIn(app, "admin@example.test");
    await request(app)
      .get("/api/v1/admin/bookings?status=bogus")
      .set("Cookie", session.cookie)
      .expect(400);
    await request(app)
      .get("/api/v1/admin/merchants?verificationStatus=bogus")
      .set("Cookie", session.cookie)
      .expect(400);
  });
});

describe("technician accept, quote, and complete", () => {
  const jobId = randomUUID();
  const merchantId = randomUUID();
  const customerId = randomUUID();
  const bookingRow = (status: string, acceptedAt: string | null = null) => ({
    id: jobId,
    customer_id: customerId,
    merchant_id: merchantId,
    service_id: randomUUID(),
    status,
    scheduled_at: null,
    visit_price_paise: 10000,
    labor_estimate_paise: 20000,
    parts_estimate_paise: null,
    dispatch_round: 1,
    technician_accepted_at: acceptedAt,
  });
  const assigned = (status: string, acceptedAt: string | null = null) =>
    mockApp("technician", (statement) => {
      if (statement.includes("technician_accepted_at") && statement.includes("FOR UPDATE OF b"))
        return { rows: [bookingRow(status, acceptedAt)] };
      if (statement.includes("SELECT verification_status FROM merchant_profile"))
        return { rows: [{ verification_status: "verified" }] };
      if (statement.includes("INSERT INTO booking_quote")) return { rows: [{ id: randomUUID() }] };
      return undefined;
    });

  it("is technician-only; unassigned jobs are not found", async () => {
    const merchant = mockApp("merchant");
    const merchantSession = await signIn(merchant.app);
    await request(merchant.app)
      .post(`/api/v1/technician/jobs/${jobId}/accept`)
      .set("Cookie", merchantSession.cookie)
      .set("x-csrf-token", merchantSession.csrf)
      .expect(403);

    const unassigned = mockApp("technician", () => ({ rows: [] }));
    const session = await signIn(unassigned.app);
    for (const action of ["accept", "complete"]) {
      await request(unassigned.app)
        .post(`/api/v1/technician/jobs/${jobId}/${action}`)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .expect(404);
    }
  });

  it("accepts an assigned job once, notifies, and audits; repeat is idempotent", async () => {
    const { app, calls } = assigned("accepted");
    const session = await signIn(app);
    const result = await request(app)
      .post(`/api/v1/technician/jobs/${jobId}/accept`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .expect(200);
    expect(result.body.job.technicianAccepted).toBe(true);
    expect(calls.some((c) => c.sql.includes("INSERT INTO user_notification"))).toBe(true);
    expect(calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(true);

    const again = assigned("accepted", new Date().toISOString());
    const againSession = await signIn(again.app);
    await request(again.app)
      .post(`/api/v1/technician/jobs/${jobId}/accept`)
      .set("Cookie", againSession.cookie)
      .set("x-csrf-token", againSession.csrf)
      .expect(200);
    expect(again.calls.some((c) => c.sql.includes("SET technician_accepted_at"))).toBe(false);
  });

  it("quote mirrors merchant rules and clears customer consent", async () => {
    const { app, calls } = assigned("accepted");
    const session = await signIn(app);
    const result = await request(app)
      .post(`/api/v1/technician/jobs/${jobId}/quote`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ visitPricePaise: 10000, laborEstimatePaise: 25000, partsEstimatePaise: null })
      .expect(201);
    expect(result.body.quote.customerApprovalRequired).toBe(true);
    const quoteInsert = calls.find((c) => c.sql.includes("INSERT INTO booking_quote"));
    expect(quoteInsert?.values[2]).toBe(merchantId);
    expect(calls.some((c) => c.sql.includes("customer_quote_accepted_at = NULL"))).toBe(true);
    expect(calls.some((c) => c.sql.includes("INSERT INTO user_notification"))).toBe(true);
    expect(calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(true);

    const started = assigned("in_progress");
    const startedSession = await signIn(started.app);
    await request(started.app)
      .post(`/api/v1/technician/jobs/${jobId}/quote`)
      .set("Cookie", startedSession.cookie)
      .set("x-csrf-token", startedSession.csrf)
      .send({ visitPricePaise: 10000, laborEstimatePaise: 25000 })
      .expect(409);
  });

  it("completes only from in_progress, notifies, and audits", async () => {
    const { app, calls } = assigned("in_progress");
    const session = await signIn(app);
    const result = await request(app)
      .post(`/api/v1/technician/jobs/${jobId}/complete`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .expect(200);
    expect(result.body.job.status).toBe("completed");
    expect(calls.some((c) => c.sql.includes("INSERT INTO transactional_outbox"))).toBe(true);
    expect(calls.some((c) => c.sql.includes("INSERT INTO user_notification"))).toBe(true);
    expect(calls.some((c) => c.sql.includes("INSERT INTO audit_log"))).toBe(true);

    const notStarted = assigned("accepted");
    const notStartedSession = await signIn(notStarted.app);
    await request(notStarted.app)
      .post(`/api/v1/technician/jobs/${jobId}/complete`)
      .set("Cookie", notStartedSession.cookie)
      .set("x-csrf-token", notStartedSession.csrf)
      .expect(409);
  });
});
