// @vitest-environment node
import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";

import { createAdminHandlers } from "../admin";
import { createCustomerHandlers } from "../customer";
import { createMarketplaceHandlers } from "../marketplace";
import { createMerchantHandlers } from "../merchant";
import {
  createNotificationHandlers,
  writeBookingCustomerNotification,
  writeInboxNotification,
} from "../notifications";
import { createSupportHandlers } from "../support";
import { createWhatsAppContactHandlers } from "../whatsapp-contact";

/**
 * Handler guard branches: unauthenticated / invalid-input requests must fail
 * before any database work, missing rows must map to the documented 404s,
 * and idempotency-key reuse states must conflict instead of re-executing.
 * Mocked pool only — no real Postgres is exercised.
 */

const subjectId = "00000000-0000-4000-8000-000000000001";
const bookingId = "30000000-0000-4000-8000-000000000003";
const offerId = "40000000-0000-4000-8000-000000000004";
const addressId = "20000000-0000-4000-8000-000000000002";
const auth = { subjectId, roles: ["customer"] };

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
  return {
    pool: { connect } as unknown as Pick<Pool, "connect">,
    calls,
    connect,
    release,
  };
}

function noPool() {
  const connect = vi.fn(async (): Promise<PoolClient> => {
    throw new Error("pool must not be touched");
  });
  return { pool: { connect } as unknown as Pick<Pool, "connect">, connect };
}

function fakeRequest(
  options: {
    query?: Record<string, unknown>;
    params?: Record<string, unknown>;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
) {
  const headers = options.headers ?? {};
  return {
    query: options.query ?? {},
    params: options.params ?? {},
    body: options.body ?? {},
    get: (name: string) => headers[name.toLowerCase()],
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

describe("unauthenticated handlers fail before touching the pool", () => {
  it("admin, customer, and notification handlers all require a session", async () => {
    const { pool, connect } = noPool();
    const admin = createAdminHandlers(pool);
    const customer = createCustomerHandlers(pool);
    const notifications = createNotificationHandlers(pool);
    const attempts: Array<(req: Request, res: Response) => Promise<unknown>> = [
      admin.listBookings,
      admin.listMerchants,
      customer.getProfile,
      customer.updateProfile,
      customer.updateAddress,
      customer.deleteAddress,
      notifications.listNotifications,
      notifications.markNotificationRead,
      notifications.getPreferences,
      notifications.putPreferences,
    ];
    for (const handler of attempts) {
      const res = fakeResponse(null);
      await handler(fakeRequest({ params: { id: bookingId } }), res);
      expect(res.statusCode).toBe(401);
      expect(errorCode(res)).toBe("AUTH_REQUIRED");
    }
    expect(connect).not.toHaveBeenCalled();
  });

  it("merchant and marketplace mutation handlers all require a session", async () => {
    const { pool, connect } = noPool();
    const merchant = createMerchantHandlers(pool);
    const marketplace = createMarketplaceHandlers(pool);
    const attempts: Array<(req: Request, res: Response) => Promise<unknown>> = [
      merchant.listOffers,
      merchant.respondToOffer,
      merchant.listJobs,
      merchant.startJob,
      merchant.getAnalytics,
      merchant.setAvailability,
      marketplace.approveQuote,
      marketplace.confirmCompletion,
      marketplace.createReview,
    ];
    for (const handler of attempts) {
      const res = fakeResponse(null);
      await handler(fakeRequest({ params: { id: bookingId } }), res);
      expect(res.statusCode).toBe(401);
      expect(errorCode(res)).toBe("AUTH_REQUIRED");
    }
    expect(connect).not.toHaveBeenCalled();
  });

  it("WhatsApp contact requires a customer/merchant role, not just any session", async () => {
    const { pool, connect } = noPool();
    const handlers = createWhatsAppContactHandlers(
      pool,
      { encryptionKey: Buffer.alloc(32, 9), hmacSecret: "h".repeat(40) },
      async () => undefined,
    );
    for (const authValue of [
      null,
      { subjectId, roles: ["admin"] },
      { subjectId, roles: "customer" },
      { subjectId: 42, roles: ["customer"] },
    ]) {
      const res = fakeResponse(authValue);
      await handlers.getContact(fakeRequest(), res);
      expect(res.statusCode).toBe(403);
      expect(errorCode(res)).toBe("ROLE_REQUIRED");
      expect(res.headers["Cache-Control"]).toBe("no-store");
    }
    expect(connect).not.toHaveBeenCalled();
  });
});

describe("invalid input is rejected before database work", () => {
  it("rejects bad pagination and filter values on list handlers", async () => {
    const { pool, connect } = noPool();
    const admin = createAdminHandlers(pool);
    const merchant = createMerchantHandlers(pool);
    const marketplace = createMarketplaceHandlers(pool);
    const notifications = createNotificationHandlers(pool);
    const support = createSupportHandlers(pool);

    const cases: Array<{
      run: (req: Request, res: Response) => Promise<unknown>;
      query: Record<string, unknown>;
    }> = [
      { run: marketplace.listAddresses, query: { limit: "0" } },
      { run: marketplace.listAddresses, query: { offset: "-1" } },
      { run: merchant.listOffers, query: { limit: "101" } },
      { run: merchant.listJobs, query: { limit: "many" } },
      { run: admin.listBookings, query: { status: "bogus" } },
      { run: admin.listMerchants, query: { verificationStatus: "bogus" } },
      { run: notifications.listNotifications, query: { unreadOnly: "yes" } },
      { run: notifications.listNotifications, query: { limit: "0" } },
      { run: support.listMine, query: { view: "bogus" } },
      { run: support.listInbox, query: { cursor: "not a cursor!" } },
    ];
    for (const { run, query } of cases) {
      const res = fakeResponse();
      await run(fakeRequest({ query }), res);
      expect(res.statusCode, JSON.stringify(query)).toBe(400);
      expect(errorCode(res)).toBe("INVALID_INPUT");
    }
    expect(connect).not.toHaveBeenCalled();
  });

  it("rejects malformed ids and bodies on customer/notification mutations", async () => {
    const { pool, connect } = noPool();
    const customer = createCustomerHandlers(pool);
    const notifications = createNotificationHandlers(pool);
    const cases: Array<{
      run: (req: Request, res: Response) => Promise<unknown>;
      request: Request;
    }> = [
      { run: customer.updateProfile, request: fakeRequest({ body: {} }) },
      { run: customer.updateProfile, request: fakeRequest({ body: { locale: "fr-FR" } }) },
      {
        run: customer.updateAddress,
        request: fakeRequest({ params: { id: "nope" }, body: { label: "Home" } }),
      },
      {
        run: customer.updateAddress,
        request: fakeRequest({ params: { id: addressId }, body: { latitude: 16.75 } }),
      },
      { run: customer.deleteAddress, request: fakeRequest({ params: { id: "nope" } }) },
      { run: notifications.markNotificationRead, request: fakeRequest({ params: { id: "nope" } }) },
      {
        run: notifications.putPreferences,
        request: fakeRequest({ body: { emailEnabled: true } }),
      },
      {
        run: notifications.putPreferences,
        request: fakeRequest({
          body: { emailEnabled: true, whatsappEnabled: false, extra: true },
        }),
      },
    ];
    for (const { run, request } of cases) {
      const res = fakeResponse();
      await run(request, res);
      expect(res.statusCode).toBe(400);
      expect(errorCode(res)).toBe("INVALID_INPUT");
    }
    expect(connect).not.toHaveBeenCalled();
  });
});

describe("missing rows map to documented 404s", () => {
  it("customer profile/address and notification preferences", async () => {
    const { pool, release } = poolFor(() => ({ rows: [] }));
    const customer = createCustomerHandlers(pool);
    const notifications = createNotificationHandlers(pool);

    const profile = fakeResponse();
    await customer.getProfile(fakeRequest(), profile);
    expect(profile.statusCode).toBe(404);
    expect(errorCode(profile)).toBe("PROFILE_NOT_FOUND");

    const updatedProfile = fakeResponse();
    await customer.updateProfile(
      fakeRequest({ body: { displayName: "New name" } }),
      updatedProfile,
    );
    expect(updatedProfile.statusCode).toBe(404);
    expect(errorCode(updatedProfile)).toBe("PROFILE_NOT_FOUND");

    const updatedAddress = fakeResponse();
    await customer.updateAddress(
      fakeRequest({ params: { id: addressId }, body: { label: "Work" } }),
      updatedAddress,
    );
    expect(updatedAddress.statusCode).toBe(404);
    expect(errorCode(updatedAddress)).toBe("ADDRESS_NOT_FOUND");

    const deletedAddress = fakeResponse();
    await customer.deleteAddress(fakeRequest({ params: { id: addressId } }), deletedAddress);
    expect(deletedAddress.statusCode).toBe(404);
    expect(errorCode(deletedAddress)).toBe("ADDRESS_NOT_FOUND");

    const preferences = fakeResponse();
    await notifications.getPreferences(fakeRequest(), preferences);
    expect(preferences.statusCode).toBe(404);
    expect(errorCode(preferences)).toBe("ACCOUNT_NOT_FOUND");

    const marked = fakeResponse();
    await notifications.markNotificationRead(fakeRequest({ params: { id: bookingId } }), marked);
    expect(marked.statusCode).toBe(404);
    expect(errorCode(marked)).toBe("NOTIFICATION_NOT_FOUND");

    expect(release).toHaveBeenCalled();
  });
});

describe("list handlers return pagination envelopes", () => {
  it("marketplace listBookings strips total_count and reports the total", async () => {
    const { pool, calls, release } = poolFor((sql) =>
      sql.includes("FROM service_booking b")
        ? {
            rows: [
              { id: bookingId, status: "offered", total_count: "7" },
              { id: offerId, status: "accepted", total_count: "7" },
            ],
          }
        : undefined,
    );
    const marketplace = createMarketplaceHandlers(pool);
    const res = fakeResponse();
    await marketplace.listBookings(fakeRequest({ query: { limit: "2", offset: "4" } }), res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      items: [
        { id: bookingId, status: "offered" },
        { id: offerId, status: "accepted" },
      ],
      pagination: { limit: 2, offset: 4, total: 7 },
    });
    expect(calls[0]?.values).toEqual([subjectId, 2, 4]);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("notification list with no rows reports zero unread and forwards unreadOnly", async () => {
    const { pool, calls } = poolFor(() => ({ rows: [] }));
    const notifications = createNotificationHandlers(pool);
    const res = fakeResponse();
    await notifications.listNotifications(
      fakeRequest({ query: { unreadOnly: "true", limit: "10" } }),
      res,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      items: [],
      pagination: { limit: 10, offset: 0, total: 0 },
      unreadCount: 0,
    });
    expect(calls[0]?.values).toEqual([subjectId, true, 10, 0]);
  });

  it("admin lists forward explicit filters and audit them", async () => {
    const { pool, calls } = poolFor((sql) => {
      if (sql.includes("FROM service_booking b"))
        return { rows: [{ id: bookingId, status: "accepted", total_count: 1 }] };
      if (sql.includes("FROM merchant_profile m"))
        return { rows: [{ id: subjectId, verification_status: "verified", total_count: 1 }] };
      return undefined;
    });
    const admin = createAdminHandlers(pool);

    const bookings = fakeResponse({ subjectId, roles: ["admin"] });
    await admin.listBookings(fakeRequest({ query: { status: "accepted" } }), bookings);
    expect(bookings.statusCode).toBe(200);
    expect(calls.find((c) => c.sql.includes("FROM service_booking b"))?.values[0]).toBe("accepted");

    const merchants = fakeResponse({ subjectId, roles: ["admin"] });
    await admin.listMerchants(
      fakeRequest({ query: { verificationStatus: "verified" } }),
      merchants,
    );
    expect(merchants.statusCode).toBe(200);
    expect(calls.find((c) => c.sql.includes("FROM merchant_profile m"))?.values[0]).toBe(
      "verified",
    );
    const audits = calls.filter((c) => c.sql.includes("INSERT INTO audit_log"));
    expect(audits).toHaveLength(2);
    expect(JSON.parse(String(audits[0]?.values[6]))).toMatchObject({ status: "accepted" });
    expect(JSON.parse(String(audits[1]?.values[6]))).toMatchObject({
      verificationStatus: "verified",
    });
  });
});

describe("inbox notification writers apply safe defaults", () => {
  it("defaults body/booking/dedupe and passes explicit values through", async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const client = {
      query: vi.fn(async (sql: string, values: unknown[] = []) => {
        calls.push({ sql, values });
        return { rows: [] };
      }),
      release: vi.fn(),
    } as unknown as PoolClient;

    await writeInboxNotification(client, {
      subjectId,
      eventType: "booking.offered",
      title: "New request",
    });
    expect(calls[0]?.values.slice(1)).toEqual([
      subjectId,
      "booking.offered",
      "New request",
      "",
      null,
      null,
    ]);

    await writeBookingCustomerNotification(client, {
      eventType: "booking.accepted",
      title: "Provider accepted",
      bookingId,
    });
    expect(calls[1]?.values.slice(1)).toEqual([
      "booking.accepted",
      "Provider accepted",
      "",
      null,
      bookingId,
    ]);
  });
});

describe("idempotency-key reuse states conflict instead of re-executing", () => {
  const key = "handler-branch-key-0001";
  const headers = { "idempotency-key": key };

  function idempotencyPool(priorRows: unknown[]) {
    return poolFor((sql) => {
      if (sql.includes("INSERT INTO request_idempotency")) return { rows: [] };
      if (sql.includes("SELECT request_hash, response_body FROM request_idempotency"))
        return { rows: priorRows };
      return undefined;
    });
  }

  it("review: missing prior row and mismatched hash both report key reuse", async () => {
    for (const priorRows of [[], [{ request_hash: Buffer.alloc(32, 1), response_body: null }]]) {
      const { pool } = idempotencyPool(priorRows);
      const marketplace = createMarketplaceHandlers(pool);
      const res = fakeResponse();
      await marketplace.createReview(
        fakeRequest({ params: { id: bookingId }, body: { rating: 5 }, headers }),
        res,
      );
      expect(res.statusCode).toBe(409);
      expect(errorCode(res)).toBe("IDEMPOTENCY_KEY_REUSED");
    }
  });

  it("review: matching hash without a stored response reports in-progress", async () => {
    const requestHash = createHash("sha256")
      .update(JSON.stringify({ rating: 5, comment: "" }))
      .digest();
    const { pool, calls } = idempotencyPool([{ request_hash: requestHash, response_body: null }]);
    const marketplace = createMarketplaceHandlers(pool);
    const res = fakeResponse();
    await marketplace.createReview(
      fakeRequest({ params: { id: bookingId }, body: { rating: 5 }, headers }),
      res,
    );
    expect(res.statusCode).toBe(409);
    expect(errorCode(res)).toBe("REQUEST_IN_PROGRESS");
    expect(calls.some((c) => c.sql.includes("INSERT INTO booking_review"))).toBe(false);
  });

  it("merchant start: mismatched hash reuses, matching hash without response is in-progress", async () => {
    const matching = createHash("sha256").update("start").digest();
    const cases = [
      {
        priorRows: [{ request_hash: Buffer.alloc(32, 2), response_body: null }],
        code: "IDEMPOTENCY_KEY_REUSED",
      },
      { priorRows: [{ request_hash: matching, response_body: null }], code: "REQUEST_IN_PROGRESS" },
    ];
    for (const { priorRows, code } of cases) {
      const { pool } = idempotencyPool(priorRows);
      const merchant = createMerchantHandlers(pool);
      const res = fakeResponse({ subjectId, roles: ["merchant"] });
      await merchant.startJob(fakeRequest({ params: { id: bookingId }, headers }), res);
      expect(res.statusCode).toBe(409);
      expect(errorCode(res)).toBe(code);
    }
  });

  it("merchant offer response 404s and releases the reservation when booking/offer vanished", async () => {
    const offerRow = {
      status: "pending",
      expires_at: null,
      is_expired: false,
      visit_price_paise: 40000,
      labor_price_paise: 45000,
    };
    const variants = [
      { bookingRows: [] as unknown[], offerRows: [offerRow] },
      {
        bookingRows: [{ id: bookingId, status: "offered", merchant_id: null }],
        offerRows: [] as unknown[],
      },
    ];
    for (const variant of variants) {
      const { pool, calls } = poolFor((sql) => {
        if (sql.includes("INSERT INTO request_idempotency"))
          return { rows: [{ idempotency_key: key }] };
        if (sql.includes("SELECT booking_id FROM booking_offer"))
          return { rows: [{ booking_id: bookingId }] };
        if (sql.includes("SELECT id, status, merchant_id, customer_id, scheduled_at FROM service_booking"))
          return { rows: variant.bookingRows };
        if (sql.includes("FROM booking_offer WHERE id = $1 AND merchant_id = $2 FOR UPDATE"))
          return { rows: variant.offerRows };
        return undefined;
      });
      const merchant = createMerchantHandlers(pool);
      const res = fakeResponse({ subjectId, roles: ["merchant"] });
      await merchant.respondToOffer(
        fakeRequest({ params: { id: offerId }, body: { decision: "accept" }, headers }),
        res,
      );
      expect(res.statusCode).toBe(404);
      expect(errorCode(res)).toBe("OFFER_NOT_FOUND");
      expect(calls.some((c) => c.sql.includes("DELETE FROM request_idempotency"))).toBe(true);
    }
  });
});
