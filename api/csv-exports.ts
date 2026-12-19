import type { Request, Response } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";

import { actorOf, authRequired, invalidInput, notFound, type Actor } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";
import {
  PILOT_COMMISSION_RATE_BPS,
  parseDateRangeQuery,
  queryMerchantEarnings,
  type DateRange,
} from "./earnings.js";

/**
 * Bounded CSV exports.
 *
 * Admin: bookings, merchants, disputes, audit log.
 * Merchant: own bookings and own earnings ledger only (scoped to the
 * authenticated subject id; no query parameter can widen the scope).
 *
 * Suggested routes (wiring lives in app.ts, outside this module), each
 * behind requireSession plus requireAnyRole("admin") / ("merchant"):
 *   GET /api/v1/admin/exports/bookings.csv
 *   GET /api/v1/admin/exports/merchants.csv
 *   GET /api/v1/admin/exports/disputes.csv
 *   GET /api/v1/admin/exports/audit-log.csv
 *   GET /api/v1/merchant/exports/bookings.csv
 *   GET /api/v1/merchant/exports/earnings.csv
 * Handlers repeat the role check so they stay safe without that middleware.
 *
 * Common query: ?from=&to= (see parseDateRangeQuery; applied to the
 * dataset's created_at, or cash-confirmation time for earnings) and
 * ?limit= (1..5000, default 1000). One extra row is fetched to detect
 * truncation, reported via X-Export-Truncated instead of silently
 * dropping rows. Every successful export writes an audit_log row in the
 * same transaction as the read; an audit-log export therefore does not
 * contain its own export row.
 */
export const MAX_CSV_EXPORT_ROWS = 5000;
export const DEFAULT_CSV_EXPORT_ROWS = 1000;

export type CsvValue = string | number | bigint | boolean | Date | null | undefined | object;

/**
 * Serialise one cell: RFC 4180 quoting (double internal quotes, quote when
 * the value contains a comma, quote, CR/LF, or leading/trailing space) plus
 * a spreadsheet formula-injection guard. A string whose first non-space
 * character is one of = + - @ (or a leading tab/CR, which some spreadsheets
 * strip before evaluating) is prefixed with an apostrophe so it is treated
 * as text. Genuine numbers stay numeric, including negatives.
 */
export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  let text =
    value instanceof Date
      ? value.toISOString()
      : typeof value === "object"
        ? JSON.stringify(value)
        : value;
  const firstMeaningful = text.replace(/^ +/, "").charAt(0);
  if (["=", "+", "-", "@", "\t", "\r"].includes(firstMeaningful)) text = `'${text}`;
  if (/[",\r\n]/.test(text) || text.startsWith(" ") || text.endsWith(" "))
    return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Header row plus one CRLF-terminated line per row. */
export function toCsv(headers: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) lines.push(row.map(csvCell).join(","));
  return `${lines.join("\r\n")}\r\n`;
}

type ExportQuery = { range: DateRange; limit: number };

function parseExportQuery(request: Request): ExportQuery | null {
  const limit = z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_CSV_EXPORT_ROWS)
    .default(DEFAULT_CSV_EXPORT_ROWS)
    .safeParse(request.query.limit);
  const range = parseDateRangeQuery(request.query);
  if (!limit.success || !range) return null;
  return { range, limit: limit.data };
}

function requireRole(response: Response, role: string): Actor | null {
  const actor = actorOf(response);
  if (!actor) {
    authRequired(response);
    return null;
  }
  if (!actor.roles.includes(role)) {
    response.status(403).json({
      error: {
        code: "ROLE_REQUIRED",
        message: "This account is not authorized for that workspace.",
      },
    });
    return null;
  }
  return actor;
}

type ExportSpec = {
  dataset: string;
  actorRole: "admin" | "merchant";
  entityType: string;
  headers: readonly string[];
  metadata?: Record<string, string | number | boolean | null>;
  /** Fetch up to limit + 1 mapped rows; the extra row only signals truncation. */
  fetchRows: (client: PoolClient, fetchLimit: number) => Promise<CsvValue[][] | "not_found">;
};

async function runExport(
  pool: Pick<Pool, "connect">,
  response: Response,
  actor: Actor,
  query: ExportQuery,
  spec: ExportSpec,
) {
  const outcome = await inTransaction(pool, async (client) => {
    const fetched = await spec.fetchRows(client, query.limit + 1);
    if (fetched === "not_found") return null;
    const truncated = fetched.length > query.limit;
    const rows = truncated ? fetched.slice(0, query.limit) : fetched;
    await writeAuditLog(client, {
      actorId: actor.subjectId,
      actorRole: spec.actorRole,
      action: `${spec.actorRole}.export.${spec.dataset}`,
      entityType: spec.entityType,
      entityId: actor.subjectId,
      metadata: {
        rowCount: rows.length,
        truncated,
        limit: query.limit,
        from: query.range.from?.toISOString() ?? null,
        to: query.range.to?.toISOString() ?? null,
        ...spec.metadata,
      },
    });
    return { rows, truncated };
  });
  if (!outcome)
    return notFound(response, "MERCHANT_NOT_FOUND", "No merchant profile exists for this account.");
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace("T", "-")
    .replace(/\.\d{3}Z$/, "Z");
  response
    .status(200)
    .set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fixhub24-${spec.dataset}-${stamp}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Export-Row-Count": String(outcome.rows.length),
      "X-Export-Truncated": String(outcome.truncated),
    })
    // UTF-8 BOM so spreadsheet apps render Telugu text correctly.
    .send(`\uFEFF${toCsv(spec.headers, outcome.rows)}`);
  return response;
}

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

type BookingExportRow = Record<string, CsvValue>;

const bookingHeaders = [
  "booking_id",
  "status",
  "customer_id",
  "merchant_id",
  "technician_id",
  "service_name",
  "service_category",
  "locality",
  "scheduled_at",
  "visit_price_paise",
  "labor_estimate_paise",
  "parts_estimate_paise",
  "currency",
  "payment_method",
  "completed_at",
  "cancelled_at",
  "created_at",
  "updated_at",
  "payment_status",
  "amount_paid_paise",
  "cash_confirmed_at",
  "invoice_number",
  "invoice_total_paise",
] as const;

// Address text and customer notes stay out of exports, matching the admin
// booking list; locality is the coarsest useful location.
const bookingColumns = `b.id AS booking_id, b.status, b.customer_id, b.merchant_id,
  b.technician_id, s.name AS service_name, s.category AS service_category,
  a.locality, b.scheduled_at, b.visit_price_paise, b.labor_estimate_paise,
  b.parts_estimate_paise, b.currency, b.payment_method, b.completed_at,
  b.cancelled_at, b.created_at, b.updated_at, p.status AS payment_status,
  p.amount_paise AS amount_paid_paise, p.merchant_confirmed_at AS cash_confirmed_at,
  i.invoice_number, i.total_paise AS invoice_total_paise`;

const bookingJoins = `FROM service_booking b
  JOIN service_catalog s ON s.id = b.service_id
  JOIN customer_address a ON a.id = b.address_id
  LEFT JOIN booking_payment p ON p.booking_id = b.id
  LEFT JOIN booking_invoice i ON i.booking_id = b.id`;

function bookingCells(row: BookingExportRow, includeCustomerId: boolean): CsvValue[] {
  return bookingHeaders
    .filter((header) => includeCustomerId || header !== "customer_id")
    .map((header) => row[header] ?? null);
}

export function createCsvExportHandlers(pool: Pick<Pool, "connect">) {
  async function exportAdminBookingsCsv(request: Request, response: Response) {
    const actor = requireRole(response, "admin");
    if (!actor) return response;
    const query = parseExportQuery(request);
    const status = bookingStatus.safeParse(request.query.status);
    const merchantId = z.string().uuid().optional().safeParse(request.query.merchantId);
    if (!query || !status.success || !merchantId.success) return invalidInput(response);
    return runExport(pool, response, actor, query, {
      dataset: "bookings",
      actorRole: "admin",
      entityType: "service_booking",
      headers: bookingHeaders,
      metadata: { status: status.data ?? null, merchantId: merchantId.data ?? null },
      fetchRows: async (client, fetchLimit) => {
        const result = await client.query<BookingExportRow>(
          `SELECT ${bookingColumns} ${bookingJoins}
           WHERE ($1::text IS NULL OR b.status = $1)
             AND ($2::uuid IS NULL OR b.merchant_id = $2)
             AND ($3::timestamptz IS NULL OR b.created_at >= $3)
             AND ($4::timestamptz IS NULL OR b.created_at < $4)
           ORDER BY b.created_at DESC, b.id DESC LIMIT $5`,
          [
            status.data ?? null,
            merchantId.data ?? null,
            query.range.from?.toISOString() ?? null,
            query.range.to?.toISOString() ?? null,
            fetchLimit,
          ],
        );
        return result.rows.map((row) => bookingCells(row, true));
      },
    });
  }

  async function exportAdminMerchantsCsv(request: Request, response: Response) {
    const actor = requireRole(response, "admin");
    if (!actor) return response;
    const query = parseExportQuery(request);
    const verification = z
      .enum(["pending", "verified", "rejected", "suspended"])
      .optional()
      .safeParse(request.query.verificationStatus);
    if (!query || !verification.success) return invalidInput(response);
    return runExport(pool, response, actor, query, {
      dataset: "merchants",
      actorRole: "admin",
      entityType: "merchant_profile",
      headers: [
        "merchant_id",
        "business_name",
        "public_phone",
        "verification_status",
        "accepting_jobs",
        "service_radius_km",
        "active_services",
        "active_technicians",
        "completed_jobs",
        "created_at",
        "updated_at",
      ],
      metadata: { verificationStatus: verification.data ?? null },
      fetchRows: async (client, fetchLimit) => {
        // Precise coordinates and account email stay out of the export.
        const result = await client.query<Record<string, CsvValue>>(
          `SELECT m.subject_id AS merchant_id, m.business_name, m.public_phone,
                  m.verification_status, m.accepting_jobs, m.service_radius_km,
                  (SELECT count(*)::int FROM merchant_service ms
                    WHERE ms.merchant_id = m.subject_id AND ms.active = true)
                    AS active_services,
                  (SELECT count(*)::int FROM technician_profile t
                    WHERE t.merchant_id = m.subject_id AND t.active = true)
                    AS active_technicians,
                  (SELECT count(*)::int FROM service_booking b
                    WHERE b.merchant_id = m.subject_id AND b.status = 'completed')
                    AS completed_jobs,
                  m.created_at, m.updated_at
           FROM merchant_profile m
           WHERE ($1::text IS NULL OR m.verification_status = $1)
             AND ($2::timestamptz IS NULL OR m.created_at >= $2)
             AND ($3::timestamptz IS NULL OR m.created_at < $3)
           ORDER BY m.created_at DESC, m.subject_id DESC LIMIT $4`,
          [
            verification.data ?? null,
            query.range.from?.toISOString() ?? null,
            query.range.to?.toISOString() ?? null,
            fetchLimit,
          ],
        );
        return result.rows.map((row) => [
          row.merchant_id,
          row.business_name,
          row.public_phone,
          row.verification_status,
          row.accepting_jobs,
          row.service_radius_km,
          row.active_services,
          row.active_technicians,
          row.completed_jobs,
          row.created_at,
          row.updated_at,
        ]);
      },
    });
  }

  async function exportAdminDisputesCsv(request: Request, response: Response) {
    const actor = requireRole(response, "admin");
    if (!actor) return response;
    const query = parseExportQuery(request);
    const status = z
      .enum(["open", "in_review", "resolved", "rejected"])
      .optional()
      .safeParse(request.query.status);
    if (!query || !status.success) return invalidInput(response);
    return runExport(pool, response, actor, query, {
      dataset: "disputes",
      actorRole: "admin",
      entityType: "booking_dispute",
      headers: [
        "dispute_id",
        "booking_id",
        "raised_by",
        "raised_by_role",
        "category",
        "description",
        "status",
        "previous_booking_status",
        "resolution",
        "resolved_by",
        "resolved_at",
        "created_at",
        "updated_at",
      ],
      metadata: { status: status.data ?? null },
      fetchRows: async (client, fetchLimit) => {
        const result = await client.query<Record<string, CsvValue>>(
          `SELECT d.id AS dispute_id, d.booking_id, d.raised_by, d.raised_by_role,
                  d.category, d.description, d.status, d.previous_booking_status,
                  d.resolution, d.resolved_by, d.resolved_at, d.created_at, d.updated_at
           FROM booking_dispute d
           WHERE ($1::text IS NULL OR d.status = $1)
             AND ($2::timestamptz IS NULL OR d.created_at >= $2)
             AND ($3::timestamptz IS NULL OR d.created_at < $3)
           ORDER BY d.created_at DESC, d.id DESC LIMIT $4`,
          [
            status.data ?? null,
            query.range.from?.toISOString() ?? null,
            query.range.to?.toISOString() ?? null,
            fetchLimit,
          ],
        );
        return result.rows.map((row) => [
          row.dispute_id,
          row.booking_id,
          row.raised_by,
          row.raised_by_role,
          row.category,
          row.description,
          row.status,
          row.previous_booking_status,
          row.resolution,
          row.resolved_by,
          row.resolved_at,
          row.created_at,
          row.updated_at,
        ]);
      },
    });
  }

  async function exportAdminAuditLogCsv(request: Request, response: Response) {
    const actor = requireRole(response, "admin");
    if (!actor) return response;
    const query = parseExportQuery(request);
    const entityType = z
      .string()
      .trim()
      .min(3)
      .max(60)
      .optional()
      .safeParse(request.query.entityType);
    const entityId = z.string().uuid().optional().safeParse(request.query.entityId);
    const actorRole = z
      .enum(["customer", "merchant", "technician", "support", "admin", "system"])
      .optional()
      .safeParse(request.query.actorRole);
    if (!query || !entityType.success || !entityId.success || !actorRole.success)
      return invalidInput(response);
    return runExport(pool, response, actor, query, {
      dataset: "audit-log",
      actorRole: "admin",
      entityType: "audit_log",
      headers: [
        "audit_id",
        "actor_id",
        "actor_role",
        "action",
        "entity_type",
        "entity_id",
        "metadata",
        "created_at",
      ],
      metadata: {
        entityType: entityType.data ?? null,
        entityId: entityId.data ?? null,
        actorRole: actorRole.data ?? null,
      },
      fetchRows: async (client, fetchLimit) => {
        const result = await client.query<Record<string, CsvValue>>(
          `SELECT id AS audit_id, actor_id, actor_role, action, entity_type,
                  entity_id, metadata, created_at
           FROM audit_log
           WHERE ($1::text IS NULL OR entity_type = $1)
             AND ($2::uuid IS NULL OR entity_id = $2)
             AND ($3::text IS NULL OR actor_role = $3)
             AND ($4::timestamptz IS NULL OR created_at >= $4)
             AND ($5::timestamptz IS NULL OR created_at < $5)
           ORDER BY created_at DESC, id DESC LIMIT $6`,
          [
            entityType.data ?? null,
            entityId.data ?? null,
            actorRole.data ?? null,
            query.range.from?.toISOString() ?? null,
            query.range.to?.toISOString() ?? null,
            fetchLimit,
          ],
        );
        return result.rows.map((row) => [
          row.audit_id,
          row.actor_id,
          row.actor_role,
          row.action,
          row.entity_type,
          row.entity_id,
          row.metadata,
          row.created_at,
        ]);
      },
    });
  }

  async function merchantProfileExists(client: PoolClient, merchantId: string): Promise<boolean> {
    const profile = await client.query(
      "SELECT subject_id FROM merchant_profile WHERE subject_id = $1",
      [merchantId],
    );
    return profile.rows.length > 0;
  }

  async function exportMerchantBookingsCsv(request: Request, response: Response) {
    const actor = requireRole(response, "merchant");
    if (!actor) return response;
    const query = parseExportQuery(request);
    const status = bookingStatus.safeParse(request.query.status);
    if (!query || !status.success) return invalidInput(response);
    return runExport(pool, response, actor, query, {
      dataset: "merchant-bookings",
      actorRole: "merchant",
      entityType: "service_booking",
      // Own bookings only, and without the customer's account id.
      headers: bookingHeaders.filter((header) => header !== "customer_id"),
      metadata: { status: status.data ?? null },
      fetchRows: async (client, fetchLimit) => {
        if (!(await merchantProfileExists(client, actor.subjectId))) return "not_found";
        const result = await client.query<BookingExportRow>(
          `SELECT ${bookingColumns} ${bookingJoins}
           WHERE b.merchant_id = $1
             AND ($2::text IS NULL OR b.status = $2)
             AND ($3::timestamptz IS NULL OR b.created_at >= $3)
             AND ($4::timestamptz IS NULL OR b.created_at < $4)
           ORDER BY b.created_at DESC, b.id DESC LIMIT $5`,
          [
            actor.subjectId,
            status.data ?? null,
            query.range.from?.toISOString() ?? null,
            query.range.to?.toISOString() ?? null,
            fetchLimit,
          ],
        );
        return result.rows.map((row) => bookingCells(row, false));
      },
    });
  }

  async function exportMerchantEarningsCsv(request: Request, response: Response) {
    const actor = requireRole(response, "merchant");
    if (!actor) return response;
    const query = parseExportQuery(request);
    if (!query) return invalidInput(response);
    return runExport(pool, response, actor, query, {
      dataset: "merchant-earnings",
      actorRole: "merchant",
      entityType: "booking_payment",
      headers: [
        "booking_id",
        "payment_id",
        "service_name",
        "service_category",
        "completed_at",
        "customer_confirmed_at",
        "cash_confirmed_at",
        "payment_method",
        "payment_status",
        "currency",
        "gross_paise",
        "commission_rate_bps",
        "commission_paise",
        "net_paise",
        "invoice_number",
        "invoice_total_paise",
      ],
      fetchRows: async (client, fetchLimit) => {
        if (!(await merchantProfileExists(client, actor.subjectId))) return "not_found";
        const { rows } = await queryMerchantEarnings(client, {
          merchantId: actor.subjectId,
          range: query.range,
          limit: fetchLimit,
        });
        return rows.map((row) => {
          const grossPaise = Number(row.gross_paise);
          return [
            row.booking_id,
            row.payment_id,
            row.service_name,
            row.service_category,
            row.completed_at,
            row.customer_confirmed_at,
            row.cash_confirmed_at,
            row.payment_method,
            row.payment_status,
            row.currency,
            grossPaise,
            PILOT_COMMISSION_RATE_BPS,
            0,
            grossPaise,
            row.invoice_number,
            row.invoice_total_paise === null ? null : Number(row.invoice_total_paise),
          ];
        });
      },
    });
  }

  return {
    exportAdminBookingsCsv,
    exportAdminMerchantsCsv,
    exportAdminDisputesCsv,
    exportAdminAuditLogCsv,
    exportMerchantBookingsCsv,
    exportMerchantEarningsCsv,
  };
}
