import type { Request, Response } from "express";
import type { Pool, PoolClient } from "pg";

import { actorOf, authRequired, invalidInput, notFound } from "./actor.js";
import { parsePagination } from "./pagination.js";

/**
 * Merchant earnings ledger.
 *
 * An entry exists only for a booking that is both `completed` and whose cash
 * payment is `confirmed` (customer confirmed paying and merchant confirmed
 * receiving; see booking_payment in migration 010). Gross is the recorded
 * cash amount actually paid (`booking_payment.amount_paise`) — never a quote
 * or invoice estimate. The pilot commission is 0%, so commission is always
 * 0 paise and net equals gross. No amount is invented or derived from
 * estimates.
 *
 * Suggested route (wiring lives in app.ts, outside this module):
 *   GET /api/v1/merchant/earnings?from=&to=&limit=&offset=
 * behind requireSession + requireAnyRole("merchant"). The handler repeats
 * the role check so it stays safe if mounted without that middleware.
 */
export const PILOT_COMMISSION_RATE_BPS = 0;

/** Upper bound on a from/to span so one request cannot scan unbounded history. */
export const MAX_DATE_RANGE_DAYS = 3662;

export type DateRange = {
  /** Inclusive lower bound, or null for no lower bound. */
  from: Date | null;
  /** Exclusive upper bound, or null for no upper bound. */
  to: Date | null;
};

const dateOnlyPattern = /^(\d{4})-(\d{2})-(\d{2})$/;
const dateTimePattern =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})$/;

function parseDateBound(value: unknown, kind: "from" | "to"): Date | null | undefined {
  if (value === undefined) return null;
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const text = value.trim();
  const dateOnly = dateOnlyPattern.exec(text);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    const instant = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    // Reject impossible calendar dates such as 2026-02-30, which Date.UTC
    // would otherwise roll over into the next month.
    if (
      instant.getUTCFullYear() !== Number(year) ||
      instant.getUTCMonth() !== Number(month) - 1 ||
      instant.getUTCDate() !== Number(day)
    )
      return undefined;
    // Date-only bounds are UTC days; `to` covers the whole named day by
    // becoming the exclusive start of the next day.
    if (kind === "to") instant.setUTCDate(instant.getUTCDate() + 1);
    return instant;
  }
  const dateTime = dateTimePattern.exec(text);
  if (!dateTime) return undefined;
  // Reject impossible calendar/clock values (2026-02-30, 24:00) that
  // Date parsing would silently roll into a different bound.
  const [, year, month, day, hour, minute, second] = dateTime;
  const calendar = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    calendar.getUTCFullYear() !== Number(year) ||
    calendar.getUTCMonth() !== Number(month) - 1 ||
    calendar.getUTCDate() !== Number(day) ||
    Number(hour) > 23 ||
    Number(minute) > 59 ||
    (second !== undefined && Number(second) > 59)
  )
    return undefined;
  const instant = new Date(text);
  return Number.isNaN(instant.getTime()) ? undefined : instant;
}

/**
 * Parse optional ?from=&to= bounds. Each bound is a YYYY-MM-DD date (UTC day,
 * `to` inclusive) or an ISO-8601 datetime with an offset (`to` exclusive).
 * Returns null on invalid input, an empty/inverted range, or a span longer
 * than MAX_DATE_RANGE_DAYS.
 */
export function parseDateRangeQuery(query: Request["query"]): DateRange | null {
  const from = parseDateBound(query.from, "from");
  const to = parseDateBound(query.to, "to");
  if (from === undefined || to === undefined) return null;
  if (from && to) {
    if (from.getTime() >= to.getTime()) return null;
    if (to.getTime() - from.getTime() > MAX_DATE_RANGE_DAYS * 24 * 60 * 60 * 1000) return null;
  }
  return { from, to };
}

export type MerchantEarningRow = {
  booking_id: string;
  payment_id: string;
  service_name: string;
  service_category: string;
  completed_at: Date | string | null;
  customer_confirmed_at: Date | string;
  cash_confirmed_at: Date | string;
  payment_method: string;
  payment_status: string;
  currency: string;
  gross_paise: number | string;
  invoice_number: string | null;
  invoice_total_paise: number | string | null;
};

export type MerchantEarningsTotals = {
  entries: number;
  grossPaise: number;
  commissionPaise: number;
  netPaise: number;
};

const earningsWhere = `b.merchant_id = $1
  AND b.status = 'completed'
  AND p.status = 'confirmed'
  AND p.merchant_confirmed_at IS NOT NULL
  AND ($2::timestamptz IS NULL OR p.merchant_confirmed_at >= $2)
  AND ($3::timestamptz IS NULL OR p.merchant_confirmed_at < $3)`;

/**
 * Read one page (or, for CSV export, one bounded batch) of a merchant's own
 * earnings, newest cash confirmation first. The date range applies to
 * `merchant_confirmed_at`, the moment the cash earning was recognised.
 * Totals, when requested, cover the whole filtered range, not just the page.
 */
export async function queryMerchantEarnings(
  client: Pick<PoolClient, "query">,
  options: {
    merchantId: string;
    range: DateRange;
    limit: number;
    offset?: number;
    includeTotals?: boolean;
  },
): Promise<{ rows: MerchantEarningRow[]; totals: MerchantEarningsTotals | null }> {
  const params = [
    options.merchantId,
    options.range.from?.toISOString() ?? null,
    options.range.to?.toISOString() ?? null,
  ];
  const result = await client.query<MerchantEarningRow>(
    `SELECT b.id AS booking_id, p.id AS payment_id,
            s.name AS service_name, s.category AS service_category,
            b.completed_at, p.customer_confirmed_at,
            p.merchant_confirmed_at AS cash_confirmed_at,
            p.method AS payment_method, p.status AS payment_status,
            b.currency, p.amount_paise AS gross_paise,
            i.invoice_number, i.total_paise AS invoice_total_paise
     FROM booking_payment p
     JOIN service_booking b ON b.id = p.booking_id
     JOIN service_catalog s ON s.id = b.service_id
     LEFT JOIN booking_invoice i ON i.booking_id = b.id
     WHERE ${earningsWhere}
     ORDER BY p.merchant_confirmed_at DESC, p.id DESC
     LIMIT $4 OFFSET $5`,
    [...params, options.limit, options.offset ?? 0],
  );
  if (!options.includeTotals) return { rows: result.rows, totals: null };
  const totals = await client.query<{ entries: number | string; gross_paise: number | string }>(
    `SELECT count(*)::int AS entries,
            COALESCE(sum(p.amount_paise), 0)::bigint AS gross_paise
     FROM booking_payment p
     JOIN service_booking b ON b.id = p.booking_id
     WHERE ${earningsWhere}`,
    params,
  );
  const grossPaise = Number(totals.rows[0]?.gross_paise ?? 0);
  return {
    rows: result.rows,
    totals: {
      entries: Number(totals.rows[0]?.entries ?? 0),
      grossPaise,
      // 0% pilot commission: nothing is deducted from the cash received.
      commissionPaise: 0,
      netPaise: grossPaise,
    },
  };
}

export function earningEntry(row: MerchantEarningRow) {
  const grossPaise = Number(row.gross_paise);
  return {
    bookingId: row.booking_id,
    paymentId: row.payment_id,
    serviceName: row.service_name,
    serviceCategory: row.service_category,
    completedAt: row.completed_at,
    customerConfirmedAt: row.customer_confirmed_at,
    cashConfirmedAt: row.cash_confirmed_at,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    currency: row.currency,
    grossPaise,
    commissionRateBps: PILOT_COMMISSION_RATE_BPS,
    commissionPaise: 0,
    netPaise: grossPaise,
    invoiceNumber: row.invoice_number,
    invoiceTotalPaise: row.invoice_total_paise === null ? null : Number(row.invoice_total_paise),
  };
}

export function createEarningsHandlers(pool: Pick<Pool, "connect">) {
  async function listMerchantEarnings(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    if (!actor.roles.includes("merchant"))
      return response.status(403).json({
        error: {
          code: "ROLE_REQUIRED",
          message: "This account is not authorized for that workspace.",
        },
      });
    const pagination = parsePagination(request);
    const range = parseDateRangeQuery(request.query);
    if (!pagination || !range) return invalidInput(response);
    const client = await pool.connect();
    try {
      const profile = await client.query(
        "SELECT subject_id FROM merchant_profile WHERE subject_id = $1",
        [actor.subjectId],
      );
      if (!profile.rows.length)
        return notFound(
          response,
          "MERCHANT_NOT_FOUND",
          "No merchant profile exists for this account.",
        );
      const { rows, totals } = await queryMerchantEarnings(client, {
        merchantId: actor.subjectId,
        range,
        limit: pagination.limit,
        offset: pagination.offset,
        includeTotals: true,
      });
      return response.status(200).json({
        items: rows.map(earningEntry),
        totals: {
          ...totals,
          currency: "INR",
          commissionRateBps: PILOT_COMMISSION_RATE_BPS,
        },
        range: {
          from: range.from?.toISOString() ?? null,
          to: range.to?.toISOString() ?? null,
        },
        pagination: { ...pagination, total: totals?.entries ?? 0 },
      });
    } finally {
      client.release();
    }
  }

  return { listMerchantEarnings };
}
