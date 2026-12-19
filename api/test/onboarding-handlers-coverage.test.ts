// @vitest-environment node
import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { mockApp, signIn } from "./helpers";

/**
 * Handler coverage for api/onboarding.ts branches the journey tests do not
 * reach (profile/services/technicians/audit/verification + error paths).
 * Mocked-pool evidence only: SQL is asserted as text/values, no real
 * Postgres constraints are exercised.
 */

const applicationBody = {
  businessName: "Synthetic Electricals",
  serviceCategories: ["electrician"],
  locality: "Tanuku",
  latitude: 16.75,
  longitude: 81.68,
};

describe("onboarding: my application + withdraw", () => {
  it("returns the latest application, or null when none exists", async () => {
    const applicationId = randomUUID();
    const withRow = mockApp("customer", (statement) => {
      if (statement.includes("FROM merchant_application") && statement.includes("ORDER BY"))
        return { rows: [{ id: applicationId, status: "pending", business_name: "Synthetic" }] };
      return undefined;
    });
    const session = await signIn(withRow.app);
    const found = await request(withRow.app)
      .get("/api/v1/merchant-application")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(found.body.application).toMatchObject({ id: applicationId, status: "pending" });

    const empty = mockApp("customer");
    const emptySession = await signIn(empty.app);
    const none = await request(empty.app)
      .get("/api/v1/merchant-application")
      .set("Cookie", emptySession.cookie)
      .expect(200);
    expect(none.body.application).toBeNull();
  });

  it("withdraws a pending application with an audit row; conflicts when none is pending", async () => {
    const applicationId = randomUUID();
    const { app, sql } = mockApp("customer", (statement) => {
      if (statement.includes("UPDATE merchant_application SET status = 'withdrawn'"))
        return { rows: [{ id: applicationId }] };
      return undefined;
    });
    const session = await signIn(app);
    const result = await request(app)
      .post("/api/v1/merchant-application/withdraw")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({})
      .expect(200);
    expect(result.body.application).toEqual({ id: applicationId, status: "withdrawn" });
    expect(sql.some((s) => s.includes("INSERT INTO audit_log"))).toBe(true);

    const none = mockApp("customer");
    const noneSession = await signIn(none.app);
    const conflict = await request(none.app)
      .post("/api/v1/merchant-application/withdraw")
      .set("Cookie", noneSession.cookie)
      .set("x-csrf-token", noneSession.csrf)
      .send({})
      .expect(409);
    expect(conflict.body.error.code).toBe("NO_PENDING_APPLICATION");
  });

  it("rejects invalid submissions, inactive accounts and existing merchant profiles", async () => {
    const invalid = mockApp("customer");
    const invalidSession = await signIn(invalid.app);
    for (const body of [
      { ...applicationBody, longitude: undefined }, // latitude without longitude
      { ...applicationBody, serviceCategories: ["gardening"] },
      { ...applicationBody, serviceCategories: [] },
      { ...applicationBody, unexpected: true },
      { ...applicationBody, contactPhone: "9999999999" }, // not E.164
    ]) {
      await request(invalid.app)
        .post("/api/v1/merchant-application")
        .set("Cookie", invalidSession.cookie)
        .set("x-csrf-token", invalidSession.csrf)
        .send(body)
        .expect(400);
    }

    const inactive = mockApp("customer", (statement) => {
      if (statement.includes("SELECT status FROM identity_subject"))
        return { rows: [{ status: "suspended" }] };
      return undefined;
    });
    const inactiveSession = await signIn(inactive.app);
    const blocked = await request(inactive.app)
      .post("/api/v1/merchant-application")
      .set("Cookie", inactiveSession.cookie)
      .set("x-csrf-token", inactiveSession.csrf)
      .send(applicationBody)
      .expect(403);
    expect(blocked.body.error.code).toBe("ACCOUNT_UNAVAILABLE");

    const existing = mockApp("customer", (statement) => {
      if (statement.includes("SELECT status FROM identity_subject"))
        return { rows: [{ status: "active" }] };
      if (statement.includes("SELECT subject_id FROM merchant_profile"))
        return { rows: [{ subject_id: randomUUID() }] };
      return undefined;
    });
    const existingSession = await signIn(existing.app);
    const duplicate = await request(existing.app)
      .post("/api/v1/merchant-application")
      .set("Cookie", existingSession.cookie)
      .set("x-csrf-token", existingSession.csrf)
      .send(applicationBody)
      .expect(409);
    expect(duplicate.body.error.code).toBe("MERCHANT_PROFILE_EXISTS");
  });
});

describe("onboarding: admin application queue + verification", () => {
  it("lists applications with status filter and pagination envelope; rejects bad filters", async () => {
    const { app, calls } = mockApp("admin", (statement) => {
      if (statement.includes("FROM merchant_application") && statement.includes("total_count"))
        return {
          rows: [
            { id: randomUUID(), business_name: "A", status: "pending", total_count: "7" },
            { id: randomUUID(), business_name: "B", status: "pending", total_count: "7" },
          ],
        };
      return undefined;
    });
    const session = await signIn(app, "admin@example.test");
    const result = await request(app)
      .get("/api/v1/admin/merchant-applications?status=pending&limit=2&offset=0")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(result.body.items).toHaveLength(2);
    expect(result.body.items[0]).not.toHaveProperty("total_count");
    expect(result.body.pagination).toEqual({ limit: 2, offset: 0, total: 7 });
    const listCall = calls.find((c) => c.sql.includes("total_count"));
    expect(listCall?.values).toEqual(["pending", 2, 0]);

    await request(app)
      .get("/api/v1/admin/merchant-applications?status=unknown")
      .set("Cookie", session.cookie)
      .expect(400);
    await request(app)
      .get("/api/v1/admin/merchant-applications?limit=0")
      .set("Cookie", session.cookie)
      .expect(400);
  });

  it("decision: not-found 404, rejection succeeds without creating a profile or role", async () => {
    const missing = mockApp("admin");
    const missingSession = await signIn(missing.app, "admin@example.test");
    const notFound = await request(missing.app)
      .post(`/api/v1/admin/merchant-applications/${randomUUID()}/decision`)
      .set("Cookie", missingSession.cookie)
      .set("x-csrf-token", missingSession.csrf)
      .send({ decision: "approve" })
      .expect(404);
    expect(notFound.body.error.code).toBe("APPLICATION_NOT_FOUND");
    await request(missing.app)
      .post("/api/v1/admin/merchant-applications/not-a-uuid/decision")
      .set("Cookie", missingSession.cookie)
      .set("x-csrf-token", missingSession.csrf)
      .send({ decision: "approve" })
      .expect(400);

    const applicationId = randomUUID();
    const { app, sql, calls } = mockApp("admin", (statement) => {
      if (statement.includes("FROM merchant_application WHERE id = $1 FOR UPDATE"))
        return {
          rows: [
            {
              id: applicationId,
              subject_id: randomUUID(),
              business_name: "Synthetic",
              contact_phone: null,
              latitude: null,
              longitude: null,
              service_radius_km: "5.00",
              status: "pending",
            },
          ],
        };
      return undefined;
    });
    const session = await signIn(app, "admin@example.test");
    const rejected = await request(app)
      .post(`/api/v1/admin/merchant-applications/${applicationId}/decision`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ decision: "reject", note: "Documents could not be verified" })
      .expect(200);
    expect(rejected.body.application.status).toBe("rejected");
    expect(sql.some((s) => s.includes("INSERT INTO merchant_profile"))).toBe(false);
    expect(sql.some((s) => s.includes("INSERT INTO identity_role"))).toBe(false);
    const update = calls.find((c) => c.sql.includes("UPDATE merchant_application"));
    expect(update?.values[1]).toBe("rejected");
  });

  it("suspending a merchant cancels pending offers; re-verifying does not; unknown merchant 404", async () => {
    const merchantId = randomUUID();
    let found = true;
    const { app, sql } = mockApp("admin", (statement) => {
      if (
        statement.includes("UPDATE merchant_profile") &&
        statement.includes("verification_status")
      )
        return { rows: found ? [{ subject_id: merchantId }] : [] };
      return undefined;
    });
    const session = await signIn(app, "admin@example.test");
    const suspended = await request(app)
      .post(`/api/v1/admin/merchants/${merchantId}/verification`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ verificationStatus: "suspended", note: "Quality review" })
      .expect(200);
    expect(suspended.body.merchant).toEqual({ id: merchantId, verificationStatus: "suspended" });
    expect(sql.some((s) => s.includes("UPDATE booking_offer SET status = 'cancelled'"))).toBe(true);

    const cancelsBefore = sql.filter((s) => s.includes("UPDATE booking_offer")).length;
    await request(app)
      .post(`/api/v1/admin/merchants/${merchantId}/verification`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ verificationStatus: "verified" })
      .expect(200);
    expect(sql.filter((s) => s.includes("UPDATE booking_offer")).length).toBe(cancelsBefore);

    found = false;
    const missing = await request(app)
      .post(`/api/v1/admin/merchants/${merchantId}/verification`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ verificationStatus: "verified" })
      .expect(404);
    expect(missing.body.error.code).toBe("MERCHANT_NOT_FOUND");
    await request(app)
      .post(`/api/v1/admin/merchants/${merchantId}/verification`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ verificationStatus: "pending" })
      .expect(400);
  });

  it("audit log lists with entity filters and rejects a non-uuid entity id", async () => {
    const entityId = randomUUID();
    const { app, calls } = mockApp("admin", (statement) => {
      if (statement.includes("FROM audit_log"))
        return {
          rows: [{ id: randomUUID(), action: "merchant_application.approved", total_count: "1" }],
        };
      return undefined;
    });
    const session = await signIn(app, "admin@example.test");
    const result = await request(app)
      .get(`/api/v1/admin/audit-log?entityType=merchant_application&entityId=${entityId}`)
      .set("Cookie", session.cookie)
      .expect(200);
    expect(result.body.pagination.total).toBe(1);
    const call = calls.find((c) => c.sql.includes("FROM audit_log"));
    expect(call?.values.slice(0, 2)).toEqual(["merchant_application", entityId]);
    await request(app)
      .get("/api/v1/admin/audit-log?entityId=not-a-uuid")
      .set("Cookie", session.cookie)
      .expect(400);
  });
});

describe("onboarding: admin role grant/revoke error paths", () => {
  it("grant: unknown subject 404, inactive 409, already-granted is idempotent without audit", async () => {
    const targetId = randomUUID();
    let subjectRows: unknown[] = [];
    let insertRows: unknown[] = [];
    const { app, sql } = mockApp("admin", (statement) => {
      if (statement.includes("SELECT status FROM identity_subject")) return { rows: subjectRows };
      if (statement.includes("INSERT INTO identity_role")) return { rows: insertRows };
      return undefined;
    });
    const session = await signIn(app, "admin@example.test");
    const grant = () =>
      request(app)
        .post("/api/v1/admin/roles/grant")
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send({ subjectId: targetId, role: "support" });

    expect((await grant().expect(404)).body.error.code).toBe("SUBJECT_NOT_FOUND");
    subjectRows = [{ status: "suspended" }];
    expect((await grant().expect(409)).body.error.code).toBe("ACCOUNT_UNAVAILABLE");
    subjectRows = [{ status: "active" }];
    insertRows = []; // ON CONFLICT DO NOTHING: role already held
    const auditsBefore = sql.filter((s) => s.includes("INSERT INTO audit_log")).length;
    const already = await grant().expect(200);
    expect(already.body).toEqual({ subjectId: targetId, role: "support", granted: true });
    expect(sql.filter((s) => s.includes("INSERT INTO audit_log")).length).toBe(auditsBefore);
    await request(app)
      .post("/api/v1/admin/roles/grant")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ subjectId: targetId, role: "superuser" })
      .expect(400);
  });

  it("revoke: success ends sessions and audits; missing role 404", async () => {
    const targetId = randomUUID();
    let deleted: unknown[] = [{ role: "support" }];
    const { app, sql } = mockApp("admin", (statement) => {
      if (statement.includes("DELETE FROM identity_role")) return { rows: deleted };
      return undefined;
    });
    const session = await signIn(app, "admin@example.test");
    const revoked = await request(app)
      .post("/api/v1/admin/roles/revoke")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ subjectId: targetId, role: "support" })
      .expect(200);
    expect(revoked.body).toEqual({ subjectId: targetId, role: "support", granted: false });
    expect(sql.some((s) => s.includes("UPDATE identity_session SET revoked_at"))).toBe(true);
    expect(sql.some((s) => s.includes("INSERT INTO audit_log"))).toBe(true);

    deleted = [];
    const missing = await request(app)
      .post("/api/v1/admin/roles/revoke")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ subjectId: targetId, role: "support" })
      .expect(404);
    expect(missing.body.error.code).toBe("ROLE_NOT_FOUND");
  });
});

describe("onboarding: merchant profile + services", () => {
  it("get profile returns profile and priced services; 404 without a profile", async () => {
    const { app } = mockApp("merchant", (statement) => {
      if (statement.includes("FROM merchant_profile WHERE subject_id"))
        return {
          rows: [{ id: randomUUID(), business_name: "Synthetic", verification_status: "verified" }],
        };
      if (statement.includes("FROM merchant_service ms"))
        return { rows: [{ service_id: randomUUID(), slug: "electrician", active: true }] };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const result = await request(app)
      .get("/api/v1/merchant/profile")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(result.body.profile.business_name).toBe("Synthetic");
    expect(result.body.services).toHaveLength(1);

    const empty = mockApp("merchant");
    const emptySession = await signIn(empty.app, "merchant@example.test");
    const missing = await request(empty.app)
      .get("/api/v1/merchant/profile")
      .set("Cookie", emptySession.cookie)
      .expect(404);
    expect(missing.body.error.code).toBe("MERCHANT_NOT_FOUND");
  });

  it("update profile: readiness gate, success with explicit phone clearing, validation", async () => {
    let profile: unknown[] = [
      { verification_status: "pending", latitude: "16.75", longitude: "81.68" },
    ];
    let activeServices = "1";
    const { app, calls } = mockApp("merchant", (statement) => {
      if (statement.includes("SELECT verification_status, latitude, longitude"))
        return { rows: profile };
      if (statement.includes("count(*)::text AS count FROM merchant_service"))
        return { rows: [{ count: activeServices }] };
      if (statement.includes("UPDATE merchant_profile SET"))
        return { rows: [{ id: randomUUID(), business_name: "Renamed", public_phone: null }] };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const patch = (body: unknown) =>
      request(app)
        .patch("/api/v1/merchant/profile")
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send(body as Record<string, unknown>);

    // Unverified cannot start accepting jobs.
    expect((await patch({ acceptingJobs: true }).expect(409)).body.error.code).toBe(
      "MERCHANT_NOT_READY",
    );
    // Verified but no location.
    profile = [{ verification_status: "verified", latitude: null, longitude: null }];
    await patch({ acceptingJobs: true }).expect(409);
    // Verified + located but no active priced service.
    profile = [{ verification_status: "verified", latitude: "16.75", longitude: "81.68" }];
    activeServices = "0";
    await patch({ acceptingJobs: true }).expect(409);
    // Ready: succeeds.
    activeServices = "2";
    await patch({ acceptingJobs: true }).expect(200);
    // Explicit null clears the public phone (flag value true, phone null).
    const cleared = await patch({ publicPhone: null }).expect(200);
    expect(cleared.body.profile.public_phone).toBeNull();
    const update = calls.filter((c) => c.sql.includes("UPDATE merchant_profile SET")).at(-1);
    expect(update?.values[2]).toBe(true);
    expect(update?.values[3]).toBeNull();

    await patch({}).expect(400);
    await patch({ latitude: 16.75 }).expect(400); // coordinates move together
    profile = [];
    expect((await patch({ businessName: "Renamed" }).expect(404)).body.error.code).toBe(
      "MERCHANT_NOT_FOUND",
    );
  });

  it("upsert service pricing: success, unknown merchant/service, labour below visit rejected", async () => {
    const serviceId = randomUUID();
    let hasProfile = true;
    let hasService = true;
    const { app, calls } = mockApp("merchant", (statement) => {
      if (statement.includes("SELECT subject_id FROM merchant_profile"))
        return { rows: hasProfile ? [{ subject_id: randomUUID() }] : [] };
      if (statement.includes("SELECT id FROM service_catalog"))
        return { rows: hasService ? [{ id: serviceId }] : [] };
      if (statement.includes("INSERT INTO merchant_service"))
        return {
          rows: [
            {
              merchant_id: randomUUID(),
              service_id: serviceId,
              visit_price_paise: 40000,
              labor_from_paise: 45000,
              active: true,
            },
          ],
        };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const put = (body: unknown) =>
      request(app)
        .put("/api/v1/merchant/services")
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send(body as Record<string, unknown>);
    const valid = { serviceId, visitPricePaise: 40000, laborFromPaise: 45000 };

    const saved = await put(valid).expect(200);
    expect(saved.body.service.visit_price_paise).toBe(40000);
    const insert = calls.find((c) => c.sql.includes("INSERT INTO merchant_service"));
    expect(insert?.values.slice(1)).toEqual([serviceId, 40000, 45000, true]);

    await put({ ...valid, laborFromPaise: 39999 }).expect(400);
    hasService = false;
    expect((await put(valid).expect(404)).body.error.code).toBe("SERVICE_NOT_FOUND");
    hasProfile = false;
    expect((await put(valid).expect(404)).body.error.code).toBe("MERCHANT_NOT_FOUND");
  });
});

describe("onboarding: merchant technicians", () => {
  it("lists technicians paginated; updates one; 404 for another merchant's technician", async () => {
    const technicianId = randomUUID();
    let updated: unknown[] = [{ id: technicianId, display_name: "Renamed Tech", active: false }];
    const { app } = mockApp("merchant", (statement) => {
      if (statement.includes("FROM technician_profile WHERE merchant_id"))
        return { rows: [{ id: technicianId, display_name: "Tech", total_count: "3" }] };
      if (statement.includes("UPDATE technician_profile SET")) return { rows: updated };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const list = await request(app)
      .get("/api/v1/merchant/technicians?limit=1&offset=0")
      .set("Cookie", session.cookie)
      .expect(200);
    expect(list.body.pagination).toEqual({ limit: 1, offset: 0, total: 3 });
    await request(app)
      .get("/api/v1/merchant/technicians?limit=101")
      .set("Cookie", session.cookie)
      .expect(400);

    const patched = await request(app)
      .patch(`/api/v1/merchant/technicians/${technicianId}`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ displayName: "Renamed Tech", active: false, phone: null })
      .expect(200);
    expect(patched.body.technician.display_name).toBe("Renamed Tech");

    updated = [];
    const missing = await request(app)
      .patch(`/api/v1/merchant/technicians/${technicianId}`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ active: true })
      .expect(404);
    expect(missing.body.error.code).toBe("TECHNICIAN_NOT_FOUND");
    await request(app)
      .patch(`/api/v1/merchant/technicians/${technicianId}`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({})
      .expect(400);
  });

  it("creates an invited technician (no account yet): invite email kept, no role granted", async () => {
    const technicianId = randomUUID();
    const { app, sql, calls } = mockApp("merchant", (statement) => {
      if (statement.includes("SELECT verification_status FROM merchant_profile"))
        return { rows: [{ verification_status: "verified" }] };
      if (statement.includes("SELECT id FROM identity_subject WHERE email_normalized"))
        return { rows: [] };
      if (statement.includes("INSERT INTO technician_profile"))
        return {
          rows: [
            {
              id: technicianId,
              subject_id: null,
              invited_email: "invited@example.test",
              display_name: "Invited Tech",
            },
          ],
        };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const created = await request(app)
      .post("/api/v1/merchant/technicians")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({
        displayName: "Invited Tech",
        email: "Invited@Example.Test",
        serviceCategories: ["electrician", "electrician"],
      })
      .expect(201);
    expect(created.body.technician.subject_id).toBeNull();
    const insert = calls.find((c) => c.sql.includes("INSERT INTO technician_profile"));
    // subject null, normalised invite email stored, categories de-duplicated.
    expect(insert?.values[2]).toBeNull();
    expect(insert?.values[3]).toBe("invited@example.test");
    expect(insert?.values[6]).toEqual(["electrician"]);
    expect(sql.some((s) => s.includes("INSERT INTO identity_role"))).toBe(false);
  });

  it("create technician: duplicate invite conflicts, missing merchant profile 404, bad input 400", async () => {
    let hasProfile = true;
    const { app } = mockApp("merchant", (statement) => {
      if (statement.includes("SELECT verification_status FROM merchant_profile"))
        return { rows: hasProfile ? [{ verification_status: "verified" }] : [] };
      if (statement.includes("INSERT INTO technician_profile")) return { rows: [] };
      return undefined;
    });
    const session = await signIn(app, "merchant@example.test");
    const post = (body: unknown) =>
      request(app)
        .post("/api/v1/merchant/technicians")
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .send(body as Record<string, unknown>);

    expect(
      (await post({ displayName: "Tech", email: "tech@example.test" }).expect(409)).body.error.code,
    ).toBe("TECHNICIAN_EXISTS");
    hasProfile = false;
    expect((await post({ displayName: "Tech" }).expect(404)).body.error.code).toBe(
      "MERCHANT_NOT_FOUND",
    );
    await post({ displayName: "T" }).expect(400);
    await post({ displayName: "Tech", phone: "12345" }).expect(400);
  });
});
