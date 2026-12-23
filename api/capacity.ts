import type { Request, Response } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";

import { actorOf, authRequired, invalidInput, notFound } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";

/**
 * Merchant slot capacity (migration 018): a merchant caps concurrent active
 * bookings and bookings per service day; dispatch (api/dispatch.ts) only
 * offers a booking to merchants still under both caps. Wire with
 * requireSession + the merchant role, e.g.
 *   GET   /api/v1/merchant/capacity
 *   PATCH /api/v1/merchant/capacity   { maxConcurrentBookings?, maxDailyBookings? }
 * Both handlers are scoped to the session actor's own merchant profile;
 * there is no way to read or change another merchant's capacity.
 *
 * Race safety: an offer is not an assignment, so the dispatch candidate
 * query is a snapshot — a merchant with several pending offers could accept
 * past their cap. The authoritative check is at acceptance time, under the
 * merchant_profile row lock the accept path already takes
 * (respondToOffer SELECT ... FOR UPDATE): call hasCapacityForBooking()
 * there, inside that transaction and lock, before assigning the booking.
 * Acceptances for one merchant then serialize on the profile row and the
 * counts they read cannot change underneath them.
 */

/** Service days are reckoned in the marketplace's local timezone. */
export const CAPACITY_TIME_ZONE = "Asia/Kolkata";
export const MAX_CONCURRENT_BOOKINGS_LIMIT = 50;
export const MAX_DAILY_BOOKINGS_LIMIT = 200;

/**
 * Assigned bookings that can occupy the merchant right now. Concurrent
 * capacity counts in_progress work plus accepted/scheduled work due today
 * or overdue (Asia/Kolkata service day; unscheduled work is due on its
 * creation day). Future-dated accepted bookings do not consume a
 * concurrent slot until their day arrives — the daily cap still governs
 * how many can be booked for that future day.
 */
export const ACTIVE_BOOKING_STATUSES = ["accepted", "scheduled", "in_progress"] as const;
/**
 * Bookings consuming a slot on their service day: active ones plus work
 * already finished (or disputed) that day. Cancelled bookings free the slot.
 */
export const DAY_BOOKING_STATUSES = [
  "accepted",
  "scheduled",
  "in_progress",
  "completed",
  "disputed",
] as const;

export type MerchantCapacity = {
  maxConcurrentBookings: number;
  maxDailyBookings: number;
  /** Active assigned bookings right now. */
  activeBookings: number;
  /** Bookings consuming a slot on the target service day. */
  dayBookings: number;
  remainingConcurrent: number;
  remainingDaily: number;
  /** True when one more booking fits under both caps. */
  hasCapacity: boolean;
};

function statusList(statuses: readonly string[]): string {
  return statuses.map((status) => `'${status}'`).join(", ");
}

/**
 * LATERAL join computing both capacity counts for one merchant row.
 * `merchantIdExpr` and `targetDayExpr` are internal SQL expressions only
 * (column references / bound parameters) — never user input. The target day
 * is the offered booking's scheduled day, or today for unscheduled work, so
 * a job booked for tomorrow is checked against tomorrow's slots. A booking's
 * service day is its scheduled day, falling back to its creation day when it
 * was accepted without a schedule.
 */
export function capacityCountsLateralSql(
  merchantIdExpr: string,
  targetDayExpr: string,
  excludeBookingIdExpr?: string,
): string {
  return `JOIN LATERAL (
       SELECT
         count(*) FILTER (
           WHERE cb.status = 'in_progress'
              OR (cb.status IN ('accepted', 'scheduled', 'disputed')
                  AND ((COALESCE(cb.scheduled_at, cb.created_at))
                         AT TIME ZONE '${CAPACITY_TIME_ZONE}')::date
                      <= (clock_timestamp() AT TIME ZONE '${CAPACITY_TIME_ZONE}')::date)
         )::int AS active_bookings,
         count(*) FILTER (
           WHERE cb.status IN (${statusList(DAY_BOOKING_STATUSES)})
             AND ((COALESCE(cb.scheduled_at, cb.created_at)) AT TIME ZONE '${CAPACITY_TIME_ZONE}')::date
                 = ${targetDayExpr}
         )::int AS day_bookings
       FROM service_booking cb
       WHERE cb.merchant_id = ${merchantIdExpr}
         ${excludeBookingIdExpr ? `AND cb.id <> ${excludeBookingIdExpr}` : ""}
     ) cap ON true`;
}

/**
 * Lateral join that also filters out merchants at either cap, for candidate
 * queries that list/offer to merchants (booking create, price preview,
 * rebook — dispatch has its own equivalent). `instantExpr` is an internal
 * SQL expression for the prospective booking's scheduled time (a bound
 * parameter; NULL means today). Snapshot only: pending offers do not
 * consume capacity, so acceptance still rechecks under the profile lock.
 */
export function capacityEligibleJoinSql(instantExpr: string): string {
  const targetDay = capacityTargetDaySql(instantExpr);
  return `${capacityCountsLateralSql("m.subject_id", targetDay)}
       AND (cap.active_bookings < m.max_concurrent_bookings
            OR ${targetDay} > (clock_timestamp() AT TIME ZONE '${CAPACITY_TIME_ZONE}')::date)
       AND cap.day_bookings < m.max_daily_bookings`;
}

/** True when the target instant falls on a later Asia/Kolkata service day. */
export function isFutureServiceDay(
  targetAt: Date | string | null | undefined,
  now = new Date(),
): boolean {
  if (!targetAt) return false;
  const target = targetAt instanceof Date ? targetAt : new Date(targetAt);
  if (Number.isNaN(target.getTime())) return false;
  const day = (instant: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: CAPACITY_TIME_ZONE }).format(instant);
  return day(target) > day(now);
}

/** SQL date expression for a target instant (NULL means today). */
export function capacityTargetDaySql(instantExpr: string): string {
  return `((COALESCE(${instantExpr}, clock_timestamp())) AT TIME ZONE '${CAPACITY_TIME_ZONE}')::date`;
}

export function isWithinCapacity(
  limits: { maxConcurrentBookings: number; maxDailyBookings: number },
  counts: { activeBookings: number; dayBookings: number },
  targetDayIsFuture = false,
): boolean {
  // The concurrent cap governs work due today/overdue; a future-dated
  // booking is governed by that day's daily cap only, so a merchant busy
  // today can still take advance bookings for a later day.
  return (
    (targetDayIsFuture || counts.activeBookings < limits.maxConcurrentBookings) &&
    counts.dayBookings < limits.maxDailyBookings
  );
}

type CapacityRow = {
  max_concurrent_bookings: number | string;
  max_daily_bookings: number | string;
  active_bookings: number | string;
  day_bookings: number | string;
};

function toCapacity(row: CapacityRow, targetDayIsFuture = false): MerchantCapacity {
  const maxConcurrentBookings = Number(row.max_concurrent_bookings);
  const maxDailyBookings = Number(row.max_daily_bookings);
  const activeBookings = Number(row.active_bookings);
  const dayBookings = Number(row.day_bookings);
  return {
    maxConcurrentBookings,
    maxDailyBookings,
    activeBookings,
    dayBookings,
    remainingConcurrent: Math.max(0, maxConcurrentBookings - activeBookings),
    remainingDaily: Math.max(0, maxDailyBookings - dayBookings),
    hasCapacity: isWithinCapacity(
      { maxConcurrentBookings, maxDailyBookings },
      { activeBookings, dayBookings },
      targetDayIsFuture,
    ),
  };
}

/**
 * Capacity and current usage for one merchant, or null when they have no
 * merchant profile. `targetAt` is the prospective booking's scheduled time
 * (null/omitted = today) and only affects the daily count.
 */
export async function getMerchantCapacity(
  client: Pick<PoolClient, "query">,
  merchantId: string,
  targetAt?: Date | string | null,
  excludeBookingId?: string | null,
): Promise<MerchantCapacity | null> {
  const result = await client.query<CapacityRow>(
    `SELECT m.max_concurrent_bookings, m.max_daily_bookings,
            cap.active_bookings, cap.day_bookings
     FROM merchant_profile m
     ${capacityCountsLateralSql(
       "m.subject_id",
       capacityTargetDaySql("$2::timestamptz"),
       excludeBookingId ? "$3::uuid" : undefined,
     )}
     WHERE m.subject_id = $1`,
    excludeBookingId
      ? [merchantId, targetAt ?? null, excludeBookingId]
      : [merchantId, targetAt ?? null],
  );
  return result.rows.length ? toCapacity(result.rows[0], isFutureServiceDay(targetAt)) : null;
}

/**
 * Eligibility helper for the accept path: true when the merchant can take
 * one more booking for `scheduledAt` (null = today). Call it inside the
 * acceptance transaction while holding the merchant_profile row lock
 * (FOR UPDATE) so concurrent acceptances cannot both pass the same slot.
 */
export async function hasCapacityForBooking(
  client: Pick<PoolClient, "query">,
  merchantId: string,
  scheduledAt?: Date | string | null,
  excludeBookingId?: string | null,
): Promise<boolean> {
  const capacity = await getMerchantCapacity(client, merchantId, scheduledAt, excludeBookingId);
  return capacity?.hasCapacity ?? false;
}

const capacityInput = z
  .object({
    maxConcurrentBookings: z.number().int().min(1).max(MAX_CONCURRENT_BOOKINGS_LIMIT).optional(),
    maxDailyBookings: z.number().int().min(1).max(MAX_DAILY_BOOKINGS_LIMIT).optional(),
  })
  .strict()
  .refine(
    (input) => input.maxConcurrentBookings !== undefined || input.maxDailyBookings !== undefined,
    { message: "Provide at least one capacity limit." },
  );

export function createCapacityHandlers(pool: Pick<Pool, "connect">) {
  async function getCapacity(_request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const client = await pool.connect();
    try {
      const capacity = await getMerchantCapacity(client, actor.subjectId);
      response.setHeader("Cache-Control", "no-store");
      if (!capacity)
        return notFound(
          response,
          "MERCHANT_PROFILE_NOT_FOUND",
          "Create your provider profile first.",
        );
      return response.status(200).json({ capacity });
    } finally {
      client.release();
    }
  }

  async function updateCapacity(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const input = capacityInput.safeParse(request.body);
    if (!input.success)
      return invalidInput(
        response,
        `Set whole-number limits: 1-${MAX_CONCURRENT_BOOKINGS_LIMIT} concurrent bookings and 1-${MAX_DAILY_BOOKINGS_LIMIT} bookings per day.`,
      );
    const result = await inTransaction(pool, async (client) => {
      // Lock the own profile row so two settings saves (or a save racing an
      // acceptance recheck) serialize instead of interleaving merges.
      const profile = await client.query<{
        max_concurrent_bookings: number | string;
        max_daily_bookings: number | string;
      }>(
        `SELECT max_concurrent_bookings, max_daily_bookings
         FROM merchant_profile WHERE subject_id = $1 FOR UPDATE`,
        [actor.subjectId],
      );
      if (!profile.rows.length) return { status: 404 as const };
      const maxConcurrentBookings =
        input.data.maxConcurrentBookings ?? Number(profile.rows[0].max_concurrent_bookings);
      const maxDailyBookings =
        input.data.maxDailyBookings ?? Number(profile.rows[0].max_daily_bookings);
      if (maxDailyBookings < maxConcurrentBookings) return { status: 400 as const };
      await client.query(
        `UPDATE merchant_profile
         SET max_concurrent_bookings = $2, max_daily_bookings = $3
         WHERE subject_id = $1`,
        [actor.subjectId, maxConcurrentBookings, maxDailyBookings],
      );
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "merchant",
        action: "merchant.capacity_updated",
        entityType: "merchant_profile",
        entityId: actor.subjectId,
        metadata: { maxConcurrentBookings, maxDailyBookings },
      });
      const capacity = await getMerchantCapacity(client, actor.subjectId);
      return { status: 200 as const, capacity };
    });
    response.setHeader("Cache-Control", "no-store");
    if (result.status === 404)
      return notFound(
        response,
        "MERCHANT_PROFILE_NOT_FOUND",
        "Create your provider profile first.",
      );
    if (result.status === 400)
      return invalidInput(response, "Bookings per day cannot be less than concurrent bookings.");
    return response.status(200).json({ capacity: result.capacity });
  }

  return { getCapacity, updateCapacity };
}
