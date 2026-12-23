// @vitest-environment node
import { randomUUID } from "node:crypto";
import express from "express";
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { capacityCountsLateralSql } from "../capacity";
import { offerBookingToEligibleMerchants } from "../dispatch";
import {
  createBookingPhotoHandlers,
  MalformedPhotoError,
  stripPhotoMetadata,
  type PhotoStorage,
} from "../photos";
import { mockApp, signIn } from "./helpers";

/**
 * P0 integrator batch: dispute restore/payment freeze, self-booking
 * exclusion, merchant-cancel reset, photo metadata fail-closed, last-admin
 * race lock, paused-merchant decline/pause offer withdrawal, and concurrent
 * capacity counting only due work. Mocked-pool evidence: SQL text, bound
 * values, ordering, and handler outcomes are asserted; aggregate/lock
 * semantics themselves are PostgreSQL's.
 */

function disputeApp(previousStatus: string, bookingUpdateRows: unknown[] = [{ id: "b" }]) {
  const disputeId = randomUUID();
  const bookingId = randomUUID();
  const fixture = mockApp("support", (statement) => {
    if (statement.includes("FROM booking_dispute WHERE id = $1 FOR UPDATE"))
      return {
        rows: [
          {
            id: disputeId,
            booking_id: bookingId,
            status: "open",
            previous_booking_status: previousStatus,
          },
        ],
      };
    if (statement.includes("UPDATE service_booking SET status = $2"))
      return { rows: bookingUpdateRows };
    return undefined;
  });
  return { ...fixture, disputeId, bookingId };
}

async function resolve(fixture: ReturnType<typeof disputeApp>, body: Record<string, unknown>) {
  const session = await signIn(fixture.app, "support@example.test");
  return request(fixture.app)
    .post(`/api/v1/admin/disputes/${fixture.disputeId}/resolution`)
    .set("Cookie", session.cookie)
    .set("x-csrf-token", session.csrf)
    .send(body);
}

describe("dispute resolution restores previous status", () => {
  it("defaults to the pre-dispute status, never silently completed, and unfreezes payment", async () => {
    const fixture = disputeApp("in_progress");
    const result = await resolve(fixture, {
      decision: "rejected",
      resolution: "Work was done as quoted.",
    });
    expect(result.status).toBe(200);
    const restore = fixture.calls.find((c) =>
      c.sql.includes("UPDATE service_booking SET status = $2"),
    );
    expect(restore?.values[1]).toBe("in_progress");
    expect(restore?.sql).toContain("completed_at = CASE WHEN $2 = 'completed'");
    expect(restore?.sql).toContain("cancelled_by = CASE WHEN $2 = 'cancelled'");
    expect(restore?.sql).toContain("WHERE id = $1 AND status = 'disputed'");
    expect(restore?.sql).toContain("RETURNING id");
    const payment = fixture.calls.find((c) => c.sql.includes("UPDATE booking_payment"));
    expect(payment?.sql).toContain("merchant_confirmed_at IS NOT NULL");
    expect(payment?.sql).toContain("THEN 'confirmed' ELSE 'customer_confirmed'");
    expect(payment?.sql).toContain("status = 'disputed'");
    // Booking mutation precedes dispute closure (rowcount guard first).
    const bookingIdx = fixture.sql.findIndex((s) =>
      s.includes("UPDATE service_booking SET status = $2"),
    );
    const disputeIdx = fixture.sql.findIndex((s) => s.includes("UPDATE booking_dispute"));
    expect(bookingIdx).toBeGreaterThanOrEqual(0);
    expect(disputeIdx).toBeGreaterThan(bookingIdx);
  });

  it("explicit completed sets completed_at; explicit cancelled sets cancelled fields and blocks payment", async () => {
    const completed = disputeApp("accepted");
    expect(
      (
        await resolve(completed, {
          decision: "resolved",
          resolution: "Merchant finished during review.",
          bookingStatus: "completed",
        })
      ).status,
    ).toBe(200);
    const restore = completed.calls.find((c) =>
      c.sql.includes("UPDATE service_booking SET status = $2"),
    );
    expect(restore?.values[1]).toBe("completed");
    expect(restore?.sql).toContain("COALESCE(completed_at, clock_timestamp())");

    const cancelled = disputeApp("completed");
    expect(
      (
        await resolve(cancelled, {
          decision: "resolved",
          resolution: "Refund agreed, job voided.",
          bookingStatus: "cancelled",
        })
      ).status,
    ).toBe(200);
    const cancelRestore = cancelled.calls.find((c) =>
      c.sql.includes("UPDATE service_booking SET status = $2"),
    );
    expect(cancelRestore?.values[1]).toBe("cancelled");
    expect(cancelRestore?.values[2]).toBe(cancelled.subjectId);
    expect(cancelRestore?.sql).toContain("COALESCE(cancelled_at, clock_timestamp())");
    expect(cancelRestore?.sql).toContain("'dispute_resolution'");
    const payment = cancelled.calls.find((c) => c.sql.includes("UPDATE booking_payment"));
    expect(payment?.sql).toContain("SET status = 'disputed', merchant_confirmed_at = NULL");
  });

  it("rejects bookingStatus disputed and bookingStatus with in_review", async () => {
    const fixture = disputeApp("in_progress");
    expect(
      (
        await resolve(fixture, {
          decision: "resolved",
          resolution: "Keep it disputed.",
          bookingStatus: "disputed",
        })
      ).status,
    ).toBe(400);
    expect(
      (await resolve(fixture, { decision: "in_review", bookingStatus: "completed" })).status,
    ).toBe(400);
    expect(fixture.sql.some((s) => s.includes("UPDATE service_booking SET status = $2"))).toBe(
      false,
    );
  });

  it("rowcount 0 conflicts and leaves dispute and payment untouched", async () => {
    const fixture = disputeApp("in_progress", []);
    const result = await resolve(fixture, {
      decision: "resolved",
      resolution: "Trying to close.",
    });
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe("BOOKING_STATE_CONFLICT");
    expect(fixture.sql.some((s) => s.includes("UPDATE booking_dispute"))).toBe(false);
    expect(fixture.sql.some((s) => s.includes("UPDATE booking_payment"))).toBe(false);
    expect(fixture.sql.some((s) => s.includes("INSERT INTO audit_log"))).toBe(false);
  });

  it("legacy unrestorable previous status needs an explicit choice", async () => {
    const fixture = disputeApp("offered");
    const blocked = await resolve(fixture, {
      decision: "resolved",
      resolution: "Legacy dispute row.",
    });
    expect(blocked.status).toBe(409);
    expect(fixture.sql.some((s) => s.includes("UPDATE booking_dispute"))).toBe(false);

    const explicit = disputeApp("offered");
    expect(
      (
        await resolve(explicit, {
          decision: "resolved",
          resolution: "Legacy dispute row, cancelling.",
          bookingStatus: "cancelled",
        })
      ).status,
    ).toBe(200);
  });

  it("creating a dispute freezes recorded payment; merchant COD is blocked while disputed", async () => {
    const bookingId = randomUUID();
    const customer = mockApp("customer", (statement) => {
      if (statement.includes("(customer_id = $2 OR merchant_id = $2)"))
        return {
          rows: [
            {
              id: bookingId,
              customer_id: randomUUID(),
              merchant_id: randomUUID(),
              service_id: randomUUID(),
              status: "completed",
              scheduled_at: null,
              visit_price_paise: 40000,
              labor_estimate_paise: 45000,
              parts_estimate_paise: null,
              dispatch_round: 1,
            },
          ],
        };
      if (statement.includes("INSERT INTO booking_dispute"))
        return { rows: [{ id: randomUUID(), status: "open", created_at: new Date() }] };
      return undefined;
    });
    const session = await signIn(customer.app);
    await request(customer.app)
      .post(`/api/v1/customer/bookings/${bookingId}/disputes`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ category: "price", description: "The final price changed without approval." })
      .expect(201);
    const freeze = customer.calls.find((c) => c.sql.includes("UPDATE booking_payment"));
    expect(freeze?.sql).toContain("SET status = 'disputed'");
    expect(freeze?.sql).toContain("status IN ('customer_confirmed', 'confirmed')");

    const merchant = mockApp("merchant", (statement) => {
      if (statement.includes("FROM service_booking WHERE id = $1 AND merchant_id = $2"))
        return {
          rows: [
            {
              id: bookingId,
              customer_id: randomUUID(),
              merchant_id: randomUUID(),
              service_id: randomUUID(),
              status: "disputed",
              scheduled_at: null,
              visit_price_paise: 40000,
              labor_estimate_paise: 45000,
              parts_estimate_paise: null,
              dispatch_round: 1,
            },
          ],
        };
      return undefined;
    });
    const merchantSession = await signIn(merchant.app, "merchant@example.test");
    const blocked = await request(merchant.app)
      .post(`/api/v1/merchant/jobs/${bookingId}/cod-confirmation`)
      .set("Cookie", merchantSession.cookie)
      .set("x-csrf-token", merchantSession.csrf)
      .send({})
      .expect(409);
    expect(blocked.body.error.code).toBe("BOOKING_STATE_CONFLICT");
    expect(merchant.sql.some((s) => s.includes("UPDATE booking_payment"))).toBe(false);
  });
});

describe("self-booking exclusion", () => {
  const serviceId = randomUUID();
  const addressId = randomUUID();

  function customerApp(sourceStatus?: string) {
    return mockApp("customer", (statement) => {
      if (statement.includes("INSERT INTO request_idempotency"))
        return { rows: [{ idempotency_key: "k" }] };
      if (statement.includes("SELECT service_id, address_id, customer_note, status"))
        return {
          rows: [
            {
              service_id: serviceId,
              address_id: addressId,
              customer_note: "",
              status: sourceStatus ?? "completed",
            },
          ],
        };
      if (statement.includes("FROM customer_address WHERE id = $1 AND customer_id = $2"))
        return { rows: [{ latitude: "16.75", longitude: "81.68" }] };
      if (statement.includes("FROM service_catalog WHERE id = $1"))
        return { rows: [{ id: serviceId, name: "Electrician" }] };
      if (statement.includes("SELECT m.subject_id AS merchant_id")) return { rows: [] };
      return undefined;
    });
  }

  function expectSelfExcluded(fixture: ReturnType<typeof customerApp>) {
    const candidates = fixture.calls.find((c) =>
      c.sql.includes("SELECT m.subject_id AS merchant_id"),
    );
    expect(candidates?.sql).toContain("m.subject_id <> $3");
    expect(candidates?.values[2]).toBe(fixture.subjectId);
  }

  it("price preview excludes the customer", async () => {
    const fixture = customerApp();
    const session = await signIn(fixture.app);
    await request(fixture.app)
      .get("/api/v1/customer/pricing-preview")
      .query({ serviceId, addressId })
      .set("Cookie", session.cookie)
      .expect(200);
    expectSelfExcluded(fixture);
  });

  it("booking create excludes the customer", async () => {
    const fixture = customerApp();
    const session = await signIn(fixture.app);
    await request(fixture.app)
      .post("/api/v1/customer/bookings")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .set("Idempotency-Key", "self-booking-create-0001")
      .send({ serviceId, addressId })
      .expect(409);
    expectSelfExcluded(fixture);
  });

  it("rebook excludes the customer", async () => {
    const fixture = customerApp("completed");
    const session = await signIn(fixture.app);
    await request(fixture.app)
      .post(`/api/v1/customer/bookings/${randomUUID()}/rebook`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .set("Idempotency-Key", "self-booking-rebook-0001")
      .send({})
      .expect(409);
    expectSelfExcluded(fixture);
  });

  it("dispatch candidates exclude the booking's customer", async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const query = vi.fn(async (sql: string, values: unknown[] = []) => {
      calls.push({ sql, values });
      return { rows: [] };
    });
    const client = { query, release: vi.fn() } as unknown as PoolClient;
    await expect(
      offerBookingToEligibleMerchants(
        client,
        { id: randomUUID(), service_id: serviceId, latitude: "16.75", longitude: "81.68" },
        15,
      ),
    ).resolves.toBe(0);
    expect(calls[0].sql).toContain(
      "m.subject_id <> (SELECT tb.customer_id FROM service_booking tb WHERE tb.id = $2)",
    );
  });
});

describe("merchant cancellation resets assignment state", () => {
  it("supersedes the quote and clears parts/technician/no-show fields", async () => {
    const bookingId = randomUUID();
    const fixture = mockApp("merchant", (statement) => {
      if (statement.includes("FOR UPDATE OF b") && statement.includes("customer_address"))
        return {
          rows: [
            {
              id: bookingId,
              customer_id: randomUUID(),
              merchant_id: randomUUID(),
              service_id: randomUUID(),
              status: "accepted",
              scheduled_at: null,
              visit_price_paise: 40000,
              labor_estimate_paise: 45000,
              parts_estimate_paise: 10000,
              dispatch_round: 1,
              latitude: "16.75",
              longitude: "81.68",
            },
          ],
        };
      if (statement.includes("SELECT m.subject_id AS merchant_id")) return { rows: [] };
      return undefined;
    });
    const session = await signIn(fixture.app, "merchant@example.test");
    await request(fixture.app)
      .post(`/api/v1/merchant/jobs/${bookingId}/cancel`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ reason: "Vehicle breakdown" })
      .expect(200);
    const quote = fixture.calls.find((c) => c.sql.includes("UPDATE booking_quote"));
    expect(quote?.sql).toContain("SET status = 'superseded'");
    expect(quote?.sql).toContain("merchant_id = $2 AND status = 'submitted'");
    expect(quote?.values).toEqual([bookingId, fixture.subjectId]);
    const reset = fixture.calls.find((c) => c.sql.includes("merchant_id = NULL"));
    expect(reset?.sql).toContain("parts_estimate_paise = NULL");
    expect(reset?.sql).toContain("technician_accepted_at = NULL");
    expect(reset?.sql).toContain("no_show_reported_at = NULL");
    expect(reset?.sql).toContain("no_show_reported_by = NULL");
    expect(reset?.sql).toContain("technician_id = NULL");
  });
});

describe("photo metadata stripping fails closed", () => {
  const pngChunk = (kind: string, data: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(kind, 4, "ascii");
    return Buffer.concat([head, data, Buffer.alloc(4)]);
  };
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  it("rejects malformed JPEG containers instead of returning original bytes", () => {
    // APP1 header claiming far more bytes than the file holds (GPS inside).
    const overrun = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]),
      Buffer.from("Exif\0\0GPSDATA"),
    ]);
    expect(() => stripPhotoMetadata(overrun, "image/jpeg")).toThrow(MalformedPhotoError);
    // No SOS: segments then EOF.
    const noScan = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04]),
      Buffer.from("JF"),
    ]);
    expect(() => stripPhotoMetadata(noScan, "image/jpeg")).toThrow(MalformedPhotoError);
    // Misaligned segment start.
    const misaligned = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from("not-a-segment")]);
    expect(() => stripPhotoMetadata(misaligned, "image/jpeg")).toThrow(MalformedPhotoError);
  });

  it("rejects malformed PNG containers", () => {
    const truncated = Buffer.concat([
      pngSig,
      pngChunk("IHDR", Buffer.alloc(13, 1)),
      Buffer.from([0, 0, 0, 50]),
      Buffer.from("tEXtGPS"),
    ]);
    expect(() => stripPhotoMetadata(truncated, "image/png")).toThrow(MalformedPhotoError);
    const trailing = Buffer.concat([
      pngSig,
      pngChunk("IHDR", Buffer.alloc(13, 1)),
      pngChunk("IDAT", Buffer.from("data")),
      pngChunk("IEND", Buffer.alloc(0)),
      Buffer.from("GPS=secret"),
    ]);
    expect(() => stripPhotoMetadata(trailing, "image/png")).toThrow(MalformedPhotoError);
    const noImage = Buffer.concat([
      pngSig,
      pngChunk("IHDR", Buffer.alloc(13, 1)),
      pngChunk("IEND", Buffer.alloc(0)),
    ]);
    expect(() => stripPhotoMetadata(noImage, "image/png")).toThrow(MalformedPhotoError);
  });

  it("rejects malformed WebP and clears VP8X EXIF/XMP flags on valid files", () => {
    const chunk = (kind: string, data: Buffer) => {
      const head = Buffer.alloc(8);
      head.write(kind, 0, "ascii");
      head.writeUInt32LE(data.length, 4);
      return Buffer.concat([head, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
    };
    const wrap = (body: Buffer, riffSize = 4 + body.length) => {
      const header = Buffer.alloc(12);
      header.write("RIFF", 0, "ascii");
      header.writeUInt32LE(riffSize, 4);
      header.write("WEBP", 8, "ascii");
      return Buffer.concat([header, body]);
    };
    const vp8x = Buffer.alloc(10);
    vp8x[0] = 0x0c; // EXIF + XMP feature bits set
    const valid = wrap(
      Buffer.concat([
        chunk("VP8X", vp8x),
        chunk("VP8 ", Buffer.from("imagedata!")),
        chunk("EXIF", Buffer.from("gpssecret")),
      ]),
    );
    const clean = stripPhotoMetadata(valid, "image/webp");
    expect(clean.includes(Buffer.from("gpssecret"))).toBe(false);
    // VP8X payload is the first chunk payload: header 12 + chunk header 8.
    expect(clean[20] & 0x0c).toBe(0);
    expect(() =>
      stripPhotoMetadata(wrap(chunk("VP8 ", Buffer.from("x")), 9999), "image/webp"),
    ).toThrow(MalformedPhotoError);
    const overrunHead = Buffer.alloc(8);
    overrunHead.write("EXIF", 0, "ascii");
    overrunHead.writeUInt32LE(5000, 4);
    expect(() =>
      stripPhotoMetadata(
        wrap(
          Buffer.concat([
            chunk("VP8 ", Buffer.from("imagedata!")),
            overrunHead,
            Buffer.from("gps"),
          ]),
        ),
        "image/webp",
      ),
    ).toThrow(MalformedPhotoError);
  });

  it("upload of a malformed photo is a 400 and stores nothing", async () => {
    const put = vi.fn(async () => undefined);
    const storage: PhotoStorage = {
      put,
      get: async () => null,
      delete: async () => undefined,
    };
    const pool = {
      connect: vi.fn(async () => {
        throw new Error("pool must not be touched for a malformed photo");
      }),
    } as unknown as Pick<Pool, "connect">;
    const handlers = createBookingPhotoHandlers(pool, storage);
    const app = express();
    app.use(express.json({ limit: "8mb" }));
    app.use((_req, res, next) => {
      res.locals.auth = { subjectId: randomUUID(), roles: ["customer"] };
      next();
    });
    app.post("/api/v1/bookings/:bookingId/photos", handlers.uploadBookingPhoto);
    const malformed = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]),
      Buffer.from("Exif\0\0GPSDATA"),
    ]);
    const result = await request(app)
      .post(`/api/v1/bookings/${randomUUID()}/photos`)
      .send({ contentBase64: malformed.toString("base64"), contentType: "image/jpeg" })
      .expect(400);
    expect(result.body.error.code).toBe("INVALID_INPUT");
    expect(put).not.toHaveBeenCalled();
  });
});

describe("last-admin revocation race guard", () => {
  function adminApp(adminRows: unknown[]) {
    return mockApp("admin", (statement) => {
      if (statement.includes("FROM identity_role WHERE role = 'admin'")) return { rows: adminRows };
      if (statement.includes("DELETE FROM identity_role")) return { rows: [{ role: "admin" }] };
      return undefined;
    });
  }

  it("takes the advisory lock and row locks before counting, then revokes", async () => {
    const fixture = adminApp([{ subject_id: randomUUID() }, { subject_id: randomUUID() }]);
    const session = await signIn(fixture.app, "admin@example.test");
    await request(fixture.app)
      .post("/api/v1/admin/roles/revoke")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ subjectId: randomUUID(), role: "admin" })
      .expect(200);
    const lockIdx = fixture.calls.findIndex(
      (c) =>
        c.sql.includes("pg_advisory_xact_lock") && c.values[0] === "fixhub24-admin-role-revoke",
    );
    const countIdx = fixture.sql.findIndex((s) =>
      s.includes("FROM identity_role WHERE role = 'admin'"),
    );
    expect(lockIdx).toBeGreaterThanOrEqual(0);
    expect(fixture.calls[lockIdx].values).toEqual(["fixhub24-admin-role-revoke"]);
    expect(countIdx).toBeGreaterThan(lockIdx);
    expect(fixture.sql[countIdx]).toContain("ORDER BY subject_id FOR UPDATE");
  });

  it("last admin still cannot be revoked and nothing is deleted", async () => {
    const fixture = adminApp([{ subject_id: randomUUID() }]);
    const session = await signIn(fixture.app, "admin@example.test");
    const result = await request(fixture.app)
      .post("/api/v1/admin/roles/revoke")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ subjectId: randomUUID(), role: "admin" })
      .expect(409);
    expect(result.body.error.code).toBe("LAST_ADMIN");
    expect(fixture.sql.some((s) => s.includes("DELETE FROM identity_role"))).toBe(false);
  });
});

describe("paused merchant offers", () => {
  function offerApp(profile: Record<string, unknown>, customerId?: () => string) {
    const offerId = randomUUID();
    const bookingId = randomUUID();
    const fixture = mockApp("merchant", (statement) => {
      if (statement.includes("INSERT INTO request_idempotency"))
        return { rows: [{ idempotency_key: "k" }] };
      if (statement.includes("SELECT booking_id FROM booking_offer WHERE id"))
        return { rows: [{ booking_id: bookingId }] };
      if (statement.includes("customer_id, scheduled_at FROM service_booking"))
        return {
          rows: [
            {
              id: bookingId,
              status: "offered",
              merchant_id: null,
              customer_id: customerId?.() ?? randomUUID(),
              scheduled_at: null,
            },
          ],
        };
      if (statement.includes("FROM booking_offer WHERE id = $1 AND merchant_id = $2 FOR UPDATE"))
        return {
          rows: [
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
      if (statement.includes("SELECT verification_status, accepting_jobs FROM merchant_profile"))
        return { rows: [profile] };
      if (statement.includes("UPDATE booking_offer") && statement.includes("SET status = $3"))
        return { rows: [{ id: offerId }] };
      if (statement.includes("UPDATE service_booking SET merchant_id"))
        return { rows: [{ id: bookingId }] };
      return undefined;
    });
    return { ...fixture, offerId, bookingId };
  }

  async function respond(
    fixture: ReturnType<typeof offerApp>,
    decision: "accept" | "decline",
    key: string,
  ) {
    const session = await signIn(fixture.app, "merchant@example.test");
    return request(fixture.app)
      .post(`/api/v1/merchant/offers/${fixture.offerId}/response`)
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .set("Idempotency-Key", key)
      .send({ decision });
  }

  it("paused merchant can decline but cannot accept", async () => {
    const paused = { verification_status: "verified", accepting_jobs: false };
    const declined = await respond(offerApp(paused), "decline", "paused-decline-key-0001");
    expect(declined.status).toBe(200);
    expect(declined.body.offer.status).toBe("declined");

    const accepted = await respond(offerApp(paused), "accept", "paused-accept-key-00001");
    expect(accepted.status).toBe(403);
    expect(accepted.body.error.code).toBe("MERCHANT_NOT_ELIGIBLE");
  });

  it("merchant cannot accept their own booking even with a legacy offer", async () => {
    let selfId = "";
    const fixture = offerApp(
      { verification_status: "verified", accepting_jobs: true },
      () => selfId,
    );
    selfId = fixture.subjectId;
    const result = await respond(fixture, "accept", "self-accept-key-0000001");
    expect(result.status).toBe(403);
    expect(result.body.error.code).toBe("SELF_BOOKING_NOT_ALLOWED");
    expect(fixture.sql.some((s) => s.includes("UPDATE service_booking SET merchant_id"))).toBe(
      false,
    );
  });

  it("pausing via availability cancels pending offers in the same transaction", async () => {
    const fixture = mockApp("merchant", (statement) => {
      if (statement.includes("FROM merchant_profile WHERE subject_id = $1 FOR UPDATE"))
        return {
          rows: [{ verification_status: "verified", latitude: "16.75", longitude: "81.68" }],
        };
      if (statement.includes("UPDATE booking_offer SET status = 'cancelled'"))
        return { rows: [{ id: randomUUID() }, { id: randomUUID() }] };
      return undefined;
    });
    const session = await signIn(fixture.app, "merchant@example.test");
    await request(fixture.app)
      .patch("/api/v1/merchant/availability")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ accepting: false })
      .expect(200);
    const cancel = fixture.calls.find((c) =>
      c.sql.includes("UPDATE booking_offer SET status = 'cancelled'"),
    );
    expect(cancel?.sql).toContain("merchant_id = $1 AND status = 'pending'");
    expect(cancel?.values).toEqual([fixture.subjectId]);
    const audit = fixture.calls.find((c) => c.sql.includes("INSERT INTO audit_log"));
    expect(JSON.stringify(audit?.values)).toContain("cancelledPendingOffers");
    expect(JSON.stringify(audit?.values)).toContain("2");
  });

  it("pausing via profile update also cancels pending offers", async () => {
    const fixture = mockApp("merchant", (statement) => {
      if (statement.includes("SELECT verification_status, latitude, longitude"))
        return {
          rows: [{ verification_status: "verified", latitude: "16.75", longitude: "81.68" }],
        };
      if (statement.includes("UPDATE merchant_profile SET"))
        return {
          rows: [
            {
              id: randomUUID(),
              business_name: "Synthetic",
              verification_status: "verified",
              accepting_jobs: false,
            },
          ],
        };
      if (statement.includes("UPDATE booking_offer SET status = 'cancelled'"))
        return { rows: [{ id: randomUUID() }] };
      return undefined;
    });
    const session = await signIn(fixture.app, "merchant@example.test");
    await request(fixture.app)
      .patch("/api/v1/merchant/profile")
      .set("Cookie", session.cookie)
      .set("x-csrf-token", session.csrf)
      .send({ acceptingJobs: false })
      .expect(200);
    expect(
      fixture.sql.some((s) => s.includes("UPDATE booking_offer SET status = 'cancelled'")),
    ).toBe(true);
  });
});

describe("concurrent capacity counts only due work", () => {
  it("active count is in_progress plus accepted/scheduled/disputed due today or overdue", () => {
    const sql = capacityCountsLateralSql("m.subject_id", "$2::date");
    expect(sql).toContain("cb.status = 'in_progress'");
    expect(sql).toContain("cb.status IN ('accepted', 'scheduled', 'disputed')");
    expect(sql).toContain("COALESCE(cb.scheduled_at, cb.created_at)");
    expect(sql).toContain("<= (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date");
    // Daily cap still counts every status consuming the service day.
    expect(sql).toContain(
      "cb.status IN ('accepted', 'scheduled', 'in_progress', 'completed', 'disputed')",
    );
  });
});
