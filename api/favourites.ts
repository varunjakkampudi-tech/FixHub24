import type { Request, Response } from "express";
import type { Pool } from "pg";
import { z } from "zod";

import { actorOf, authRequired, invalidInput, notFound, type Actor } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";
import { pageTotal, paginated, parsePagination } from "./pagination.js";

/**
 * Customer favourites (migration 014): own bookmarks of merchant profiles and
 * catalogue services. Every handler is subject-scoped from the session actor;
 * there is no way to read or change another customer's favourites. Wire with
 * requireSession + the customer role, e.g.
 *   GET    /api/v1/customer/favourites?kind=merchant|service
 *   GET    /api/v1/customer/favourites/merchants
 *   GET    /api/v1/customer/favourites/services
 *   PUT    /api/v1/customer/favourites/merchants/:merchantId   (idempotent)
 *   DELETE /api/v1/customer/favourites/merchants/:merchantId   (idempotent)
 *   PUT    /api/v1/customer/favourites/services/:serviceId     (idempotent)
 *   DELETE /api/v1/customer/favourites/services/:serviceId     (idempotent)
 */

const kindInput = z.enum(["merchant", "service"]).default("merchant");
const idInput = z.string().uuid();

type MerchantFavouriteRow = {
  merchant_id: string;
  business_name: string;
  verification_status: string;
  accepting_jobs: boolean;
  service_radius_km: number | string;
  rating_average: number | string | null;
  rating_count: number | string;
  favourited_at: Date | string;
  total_count?: number | string;
};

type ServiceFavouriteRow = {
  service_id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  active: boolean;
  favourited_at: Date | string;
  total_count?: number | string;
};

/** Honest rating: average is null (never 0) until a real review exists. */
function ratingOf(average: number | string | null, count: number | string) {
  const ratingCount = Number(count ?? 0);
  return {
    average: ratingCount === 0 || average === null ? null : Math.round(Number(average) * 100) / 100,
    count: ratingCount,
  };
}

export function createFavouriteHandlers(pool: Pick<Pool, "connect">) {
  async function listFavouriteMerchants(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const pagination = parsePagination(request);
    if (!pagination) return invalidInput(response);
    const client = await pool.connect();
    try {
      // Own bookmarks stay visible even if the merchant was suspended after
      // being favourited (verificationStatus says so); ratings aggregate only
      // reviews left on completed bookings, as on the public profile.
      const result = await client.query<MerchantFavouriteRow>(
        `SELECT f.merchant_id, m.business_name, m.verification_status, m.accepting_jobs,
                m.service_radius_km, f.created_at AS favourited_at,
                (SELECT avg(r.rating)::float8 FROM booking_review r
                   JOIN service_booking b ON b.id = r.booking_id
                    AND b.merchant_id = r.merchant_id AND b.status = 'completed'
                  WHERE r.merchant_id = f.merchant_id) AS rating_average,
                (SELECT count(*)::int FROM booking_review r
                   JOIN service_booking b ON b.id = r.booking_id
                    AND b.merchant_id = r.merchant_id AND b.status = 'completed'
                  WHERE r.merchant_id = f.merchant_id) AS rating_count,
                count(*) OVER() AS total_count
         FROM customer_favourite_merchant f
         JOIN merchant_profile m ON m.subject_id = f.merchant_id
         WHERE f.customer_id = $1
         ORDER BY f.created_at DESC, f.merchant_id DESC
         LIMIT $2 OFFSET $3`,
        [actor.subjectId, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        "SELECT count(*)::int AS total FROM customer_favourite_merchant WHERE customer_id = $1",
        [actor.subjectId],
      );
      const page = paginated(result.rows, pagination, total);
      response.setHeader("Cache-Control", "no-store");
      return response.status(200).json({
        items: page.items.map((row) => ({
          kind: "merchant" as const,
          merchantId: row.merchant_id,
          businessName: row.business_name,
          verificationStatus: row.verification_status,
          acceptingJobs: row.accepting_jobs,
          serviceRadiusKm: Number(row.service_radius_km),
          rating: ratingOf(row.rating_average, row.rating_count),
          favouritedAt: row.favourited_at,
        })),
        pagination: page.pagination,
      });
    } finally {
      client.release();
    }
  }

  async function listFavouriteServices(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const pagination = parsePagination(request);
    if (!pagination) return invalidInput(response);
    const client = await pool.connect();
    try {
      const result = await client.query<ServiceFavouriteRow>(
        `SELECT f.service_id, s.slug, s.name, s.category, s.description, s.active,
                f.created_at AS favourited_at, count(*) OVER() AS total_count
         FROM customer_favourite_service f
         JOIN service_catalog s ON s.id = f.service_id
         WHERE f.customer_id = $1
         ORDER BY f.created_at DESC, f.service_id DESC
         LIMIT $2 OFFSET $3`,
        [actor.subjectId, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        "SELECT count(*)::int AS total FROM customer_favourite_service WHERE customer_id = $1",
        [actor.subjectId],
      );
      const page = paginated(result.rows, pagination, total);
      response.setHeader("Cache-Control", "no-store");
      return response.status(200).json({
        items: page.items.map((row) => ({
          kind: "service" as const,
          serviceId: row.service_id,
          slug: row.slug,
          name: row.name,
          category: row.category,
          description: row.description,
          active: row.active,
          favouritedAt: row.favourited_at,
        })),
        pagination: page.pagination,
      });
    } finally {
      client.release();
    }
  }

  async function listFavourites(request: Request, response: Response) {
    const kind = kindInput.safeParse(request.query.kind);
    if (!kind.success) return invalidInput(response);
    return kind.data === "service"
      ? listFavouriteServices(request, response)
      : listFavouriteMerchants(request, response);
  }

  type AddResult =
    | { status: 200 | 201; favouritedAt: Date | string; created: boolean }
    | { status: 403 }
    | { status: 404 };

  async function addFavourite(
    actor: Actor,
    kind: "merchant" | "service",
    targetId: string,
  ): Promise<AddResult> {
    const table =
      kind === "merchant" ? "customer_favourite_merchant" : "customer_favourite_service";
    const column = kind === "merchant" ? "merchant_id" : "service_id";
    return inTransaction(pool, async (client) => {
      // Serialize against account deletion, as support requests do: do not
      // create new private records for an identity that is no longer active.
      const identity = await client.query<{ status: string }>(
        "SELECT status FROM identity_subject WHERE id = $1 FOR SHARE",
        [actor.subjectId],
      );
      if (identity.rows[0]?.status !== "active") return { status: 403 as const };

      // An existing bookmark is returned as-is even if the target has since
      // been suspended/deactivated, so idempotent retries never turn into 404s.
      const existing = await client.query<{ created_at: Date | string }>(
        `SELECT created_at FROM ${table} WHERE customer_id = $1 AND ${column} = $2`,
        [actor.subjectId, targetId],
      );
      if (existing.rows.length)
        return { status: 200 as const, favouritedAt: existing.rows[0].created_at, created: false };

      // Only publicly listable targets can be newly favourited: a verified
      // merchant with an active identity, or an active catalogue service.
      // Pending/rejected/suspended merchants are indistinguishable from
      // missing ones, so this never enumerates unverified providers.
      const eligible =
        kind === "merchant"
          ? await client.query(
              `SELECT m.subject_id FROM merchant_profile m
               JOIN identity_subject u ON u.id = m.subject_id AND u.status = 'active'
               WHERE m.subject_id = $1 AND m.verification_status = 'verified'
               FOR SHARE OF m`,
              [targetId],
            )
          : await client.query(
              "SELECT id FROM service_catalog WHERE id = $1 AND active = true FOR SHARE",
              [targetId],
            );
      if (!eligible.rows.length) return { status: 404 as const };

      const inserted = await client.query<{ created_at: Date | string }>(
        `INSERT INTO ${table} (customer_id, ${column}) VALUES ($1, $2)
         ON CONFLICT (customer_id, ${column}) DO NOTHING
         RETURNING created_at`,
        [actor.subjectId, targetId],
      );
      if (!inserted.rows.length) {
        // A concurrent request inserted it first; report that row.
        const raced = await client.query<{ created_at: Date | string }>(
          `SELECT created_at FROM ${table} WHERE customer_id = $1 AND ${column} = $2`,
          [actor.subjectId, targetId],
        );
        // A concurrent delete can remove the row between the conflicting
        // insert and this read; report it as not favourited, never 500.
        if (!raced.rows.length) return { status: 404 as const };
        return {
          status: 200 as const,
          favouritedAt: raced.rows[0].created_at,
          created: false,
        };
      }
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "customer",
        action: `customer.favourite_${kind}_added`,
        entityType: kind === "merchant" ? "merchant_profile" : "service_catalog",
        entityId: targetId,
        metadata: { kind },
      });
      return { status: 201 as const, favouritedAt: inserted.rows[0].created_at, created: true };
    });
  }

  function addHandler(kind: "merchant" | "service") {
    return async function add(request: Request, response: Response) {
      const actor = actorOf(response);
      if (!actor) return authRequired(response);
      const parsed = idInput.safeParse(
        kind === "merchant"
          ? (request.params.merchantId ?? request.params.id)
          : (request.params.serviceId ?? request.params.id),
      );
      if (!parsed.success) return invalidInput(response);
      if (kind === "merchant" && parsed.data === actor.subjectId)
        return invalidInput(response, "You cannot favourite your own provider profile.");
      const result = await addFavourite(actor, kind, parsed.data);
      response.setHeader("Cache-Control", "no-store");
      if (result.status === 403)
        return response.status(403).json({
          error: {
            code: "ACCOUNT_UNAVAILABLE",
            message: "This account cannot save favourites.",
          },
        });
      if (result.status === 404)
        return kind === "merchant"
          ? notFound(response, "PROVIDER_NOT_FOUND", "That provider is not available.")
          : notFound(response, "SERVICE_NOT_FOUND", "Choose an active service.");
      return response.status(result.status).json({
        item:
          kind === "merchant"
            ? { kind, merchantId: parsed.data, favouritedAt: result.favouritedAt }
            : { kind, serviceId: parsed.data, favouritedAt: result.favouritedAt },
        created: result.created,
      });
    };
  }

  function removeHandler(kind: "merchant" | "service") {
    return async function remove(request: Request, response: Response) {
      const actor = actorOf(response);
      if (!actor) return authRequired(response);
      const parsed = idInput.safeParse(
        kind === "merchant"
          ? (request.params.merchantId ?? request.params.id)
          : (request.params.serviceId ?? request.params.id),
      );
      if (!parsed.success) return invalidInput(response);
      const table =
        kind === "merchant" ? "customer_favourite_merchant" : "customer_favourite_service";
      const column = kind === "merchant" ? "merchant_id" : "service_id";
      // Idempotent: removing a bookmark that is not there (or whose target no
      // longer exists) is a successful no-op, reported via deleted: false.
      const deleted = await inTransaction(pool, async (client) => {
        const removed = await client.query(
          `DELETE FROM ${table} WHERE customer_id = $1 AND ${column} = $2 RETURNING created_at`,
          [actor.subjectId, parsed.data],
        );
        if (!removed.rows.length) return false;
        await writeAuditLog(client, {
          actorId: actor.subjectId,
          actorRole: "customer",
          action: `customer.favourite_${kind}_removed`,
          entityType: kind === "merchant" ? "merchant_profile" : "service_catalog",
          entityId: parsed.data,
          metadata: { kind },
        });
        return true;
      });
      response.setHeader("Cache-Control", "no-store");
      return response.status(200).json({
        item:
          kind === "merchant"
            ? { kind, merchantId: parsed.data, deleted }
            : { kind, serviceId: parsed.data, deleted },
      });
    };
  }

  return {
    listFavourites,
    listFavouriteMerchants,
    listFavouriteServices,
    addFavouriteMerchant: addHandler("merchant"),
    removeFavouriteMerchant: removeHandler("merchant"),
    addFavouriteService: addHandler("service"),
    removeFavouriteService: removeHandler("service"),
  };
}
