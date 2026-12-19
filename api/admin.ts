import type { Request, Response } from "express";
import type { Pool } from "pg";
import { z } from "zod";

import { actorOf, authRequired, invalidInput } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";
import { pageTotal, paginated, parsePagination } from "./pagination.js";

const bookingStatus = z
  .enum([
    "requested",
    "offered",
    "accepted",
    "scheduled",
    "in_progress",
    "completed",
    "cancelled",
    "disputed",
  ])
  .optional();
const verificationStatus = z.enum(["pending", "verified", "rejected", "suspended"]).optional();

export function createAdminHandlers(pool: Pick<Pool, "connect">) {
  async function listBookings(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const pagination = parsePagination(request);
    const status = bookingStatus.safeParse(request.query.status);
    if (!pagination || !status.success) return invalidInput(response);
    // Admin reads are audited; address text and customer notes stay out.
    const result = await inTransaction(pool, async (client) => {
      const rows = await client.query(
        `SELECT b.id, b.status, b.customer_id, b.merchant_id, b.technician_id,
                s.name AS service_name, s.category AS service_category,
                a.locality, b.scheduled_at, b.visit_price_paise, b.labor_estimate_paise,
                b.parts_estimate_paise, b.currency, b.payment_method,
                b.completed_at, b.cancelled_at, b.created_at, b.updated_at,
                count(*) OVER() AS total_count
         FROM service_booking b
         JOIN service_catalog s ON s.id = b.service_id
         JOIN customer_address a ON a.id = b.address_id
         WHERE ($1::text IS NULL OR b.status = $1)
         ORDER BY b.created_at DESC, b.id DESC LIMIT $2 OFFSET $3`,
        [status.data ?? null, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        rows.rows,
        pagination,
        "SELECT count(*)::int AS total FROM service_booking WHERE ($1::text IS NULL OR status = $1)",
        [status.data ?? null],
      );
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "admin",
        action: "admin.bookings_listed",
        entityType: "service_booking",
        entityId: actor.subjectId,
        metadata: { status: status.data ?? null, limit: pagination.limit },
      });
      return paginated(rows.rows, pagination, total);
    });
    return response.status(200).json(result);
  }

  async function listMerchants(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const pagination = parsePagination(request);
    const verification = verificationStatus.safeParse(request.query.verificationStatus);
    if (!pagination || !verification.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const rows = await client.query(
        `SELECT m.subject_id AS id, m.business_name, m.public_phone, m.verification_status,
                m.accepting_jobs, m.service_radius_km, m.created_at, m.updated_at,
                (SELECT count(*)::int FROM merchant_service ms
                  WHERE ms.merchant_id = m.subject_id AND ms.active = true) AS active_services,
                (SELECT count(*)::int FROM technician_profile t
                  WHERE t.merchant_id = m.subject_id AND t.active = true) AS active_technicians,
                (SELECT count(*)::int FROM service_booking b
                  WHERE b.merchant_id = m.subject_id AND b.status = 'completed') AS completed_jobs,
                count(*) OVER() AS total_count
         FROM merchant_profile m
         WHERE ($1::text IS NULL OR m.verification_status = $1)
         ORDER BY m.created_at DESC, m.subject_id DESC LIMIT $2 OFFSET $3`,
        [verification.data ?? null, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        rows.rows,
        pagination,
        "SELECT count(*)::int AS total FROM merchant_profile WHERE ($1::text IS NULL OR verification_status = $1)",
        [verification.data ?? null],
      );
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "admin",
        action: "admin.merchants_listed",
        entityType: "merchant_profile",
        entityId: actor.subjectId,
        metadata: { verificationStatus: verification.data ?? null, limit: pagination.limit },
      });
      return paginated(rows.rows, pagination, total);
    });
    return response.status(200).json(result);
  }

  return { listBookings, listMerchants };
}
