import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";

import { writeAuditLog } from "./audit.js";
import { capacityCountsLateralSql, capacityTargetDaySql } from "./capacity.js";
import { writeBookingCustomerNotification, writeInboxNotification } from "./notifications.js";
import { inTransaction } from "./database.js";
import { distanceKm } from "./marketplace.js";

export type DispatchOptions = {
  offerTtlMinutes?: number;
  /** Maximum dispatch rounds before a request is closed as no-provider. */
  maxRounds?: number;
  /** Bookings examined per run. */
  batchSize?: number;
};

export type DispatchSummary = {
  expiredOffers: number;
  redispatchedBookings: number;
  /** Rounds with no eligible merchant yet; booking kept for the next pass. */
  retriedBookings: number;
  newOffers: number;
  exhaustedBookings: number;
};

type Candidate = {
  merchant_id: string;
  visit_price_paise: number | string;
  labor_from_paise: number | string;
  latitude: number | string | null;
  longitude: number | string | null;
  service_radius_km: number | string;
  max_concurrent_bookings: number | string;
  max_daily_bookings: number | string;
  active_bookings: number | string;
  day_bookings: number | string;
};

/**
 * Offer a booking to every currently eligible merchant who has not already
 * been offered it. Caller must hold the booking row lock. Returns the number
 * of new offers created. Shared by merchant-cancellation re-dispatch and the
 * expiry job so eligibility rules stay identical.
 *
 * Slot capacity (migration 018): a merchant at their concurrent cap
 * (in-progress plus accepted/scheduled due today or overdue) or daily cap
 * (bookings consuming a slot on this booking's service day — its scheduled
 * day, or today when unscheduled) is not offered the booking. Candidate
 * merchant rows are locked FOR SHARE in deterministic order, so an
 * acceptance or capacity change (both take the profile row FOR UPDATE)
 * cannot interleave between the count and the offer insert in this
 * transaction. That still makes this a snapshot, not a reservation: pending
 * offers do not consume capacity, so the accept path must recheck with
 * hasCapacityForBooking() under its profile lock before assigning.
 */
export async function offerBookingToEligibleMerchants(
  client: PoolClient,
  booking: {
    id: string;
    service_id: string;
    latitude: number | string | null;
    longitude: number | string | null;
  },
  offerTtlMinutes: number,
): Promise<number> {
  if (booking.latitude === null || booking.longitude === null) return 0;
  const candidates = await client.query<Candidate>(
    `SELECT m.subject_id AS merchant_id, m.latitude, m.longitude, m.service_radius_km,
            m.max_concurrent_bookings, m.max_daily_bookings,
            cap.active_bookings, cap.day_bookings,
            ms.visit_price_paise, ms.labor_from_paise
     FROM merchant_profile m
     JOIN merchant_service ms ON ms.merchant_id = m.subject_id AND ms.active = true
     ${capacityCountsLateralSql(
       "m.subject_id",
       capacityTargetDaySql("(SELECT tb.scheduled_at FROM service_booking tb WHERE tb.id = $2)"),
     )}
     WHERE ms.service_id = $1 AND m.verification_status = 'verified' AND m.accepting_jobs = true
       AND m.subject_id <> (SELECT tb.customer_id FROM service_booking tb WHERE tb.id = $2)
       AND (cap.active_bookings < m.max_concurrent_bookings
            OR ${capacityTargetDaySql("(SELECT tb.scheduled_at FROM service_booking tb WHERE tb.id = $2)")}
               > (clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date)
       AND cap.day_bookings < m.max_daily_bookings
       AND NOT EXISTS (
         SELECT 1 FROM booking_offer o
         WHERE o.booking_id = $2 AND o.merchant_id = m.subject_id
           AND o.status IN ('pending', 'accepted', 'declined', 'expired')
       )
     ORDER BY m.business_name, m.subject_id
     FOR SHARE OF m`,
    [booking.service_id, booking.id],
  );
  const location = { latitude: Number(booking.latitude), longitude: Number(booking.longitude) };
  let created = 0;
  const eligible = candidates.rows.filter(
    (candidate) =>
      candidate.latitude !== null &&
      candidate.longitude !== null &&
      distanceKm(
        location.latitude,
        location.longitude,
        Number(candidate.latitude),
        Number(candidate.longitude),
      ) <= Number(candidate.service_radius_km),
  );
  for (const candidate of eligible) {
    // A merchant whose earlier offer was cancelled because another merchant
    // won first is revived as a fresh pending offer (merchant-cancellation
    // replacement); declined/expired offers are never revived.
    const offer = await client.query<{ id: string; offered_at: Date }>(
      `INSERT INTO booking_offer (id, booking_id, merchant_id, visit_price_paise, labor_price_paise, expires_at)
       VALUES ($1, $2, $3, $4, $5, clock_timestamp() + ($6::int * interval '1 minute'))
       ON CONFLICT (booking_id, merchant_id) DO UPDATE
         SET status = 'pending', visit_price_paise = EXCLUDED.visit_price_paise,
             labor_price_paise = EXCLUDED.labor_price_paise,
             offered_at = clock_timestamp(), expires_at = EXCLUDED.expires_at,
             responded_at = NULL
         WHERE booking_offer.status = 'cancelled'
       RETURNING id, offered_at`,
      [
        randomUUID(),
        booking.id,
        candidate.merchant_id,
        Number(candidate.visit_price_paise),
        Number(candidate.labor_from_paise),
        offerTtlMinutes,
      ],
    );
    if (!offer.rows.length) continue;
    const offerId = offer.rows[0].id;
    await client.query(
      `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
       VALUES ($1, 'merchant.booking_offer', $2, $3::jsonb, $4)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [
        randomUUID(),
        booking.id,
        JSON.stringify({
          bookingId: booking.id,
          offerId,
          merchantId: candidate.merchant_id,
          serviceId: booking.service_id,
        }),
        `booking-offer:${offerId}:${new Date(offer.rows[0].offered_at).toISOString()}`,
      ],
    );
    await writeInboxNotification(client, {
      subjectId: candidate.merchant_id,
      eventType: "merchant.booking_offer",
      title: "New service request",
      body: "A new booking request is waiting for your response.",
      bookingId: booking.id,
      dedupeKey: `booking-offer:${offerId}:${new Date(offer.rows[0].offered_at).toISOString()}`,
    });
    created += 1;
  }
  return created;
}

/**
 * One dispatch maintenance pass:
 * 1. expire pending offers past their deadline;
 * 2. re-dispatch offered bookings with no live offers to merchants not yet
 *    offered the booking (next round);
 * 3. a round that finds nobody eligible right now (everyone at capacity,
 *    offline, or out of radius) is transient, not terminal: the round is
 *    consumed and the booking stays 'offered' for the next pass;
 * 4. close bookings that exhaust all rounds as cancelled/no-provider so the
 *    customer gets a terminal state instead of waiting forever.
 * Safe to run concurrently: bookings are locked FOR UPDATE SKIP LOCKED.
 */
export async function expireOffersAndRedispatch(
  pool: Pick<Pool, "connect">,
  options: DispatchOptions = {},
): Promise<DispatchSummary> {
  const offerTtlMinutes = options.offerTtlMinutes ?? 15;
  const maxRounds = options.maxRounds ?? 3;
  const batchSize = options.batchSize ?? 100;
  const summary: DispatchSummary = {
    expiredOffers: 0,
    redispatchedBookings: 0,
    retriedBookings: 0,
    newOffers: 0,
    exhaustedBookings: 0,
  };

  await inTransaction(pool, async (client) => {
    const expired = await client.query<{ id: string; booking_id: string }>(
      `UPDATE booking_offer SET status = 'expired'
       WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= clock_timestamp()
       RETURNING id, booking_id`,
    );
    summary.expiredOffers = expired.rows.length;

    const stale = await client.query<{
      id: string;
      service_id: string;
      dispatch_round: number;
      latitude: string | null;
      longitude: string | null;
    }>(
      `SELECT b.id, b.service_id, b.dispatch_round, a.latitude, a.longitude
       FROM service_booking b
       JOIN customer_address a ON a.id = b.address_id AND a.customer_id = b.customer_id
       WHERE b.status = 'offered' AND b.merchant_id IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM booking_offer o
           WHERE o.booking_id = b.id AND o.status = 'pending'
             AND (o.expires_at IS NULL OR o.expires_at > clock_timestamp())
         )
       ORDER BY b.created_at ASC
       LIMIT $1
       FOR UPDATE OF b SKIP LOCKED`,
      [batchSize],
    );

    for (const booking of stale.rows) {
      const created =
        booking.dispatch_round < maxRounds
          ? await offerBookingToEligibleMerchants(client, booking, offerTtlMinutes)
          : 0;
      if (created > 0) {
        await client.query(
          `UPDATE service_booking
           SET dispatch_round = dispatch_round + 1, updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1 AND status = 'offered' AND merchant_id IS NULL`,
          [booking.id],
        );
        summary.redispatchedBookings += 1;
        summary.newOffers += created;
        await writeAuditLog(client, {
          actorId: null,
          actorRole: "system",
          action: "booking.redispatched",
          entityType: "service_booking",
          entityId: booking.id,
          metadata: { round: booking.dispatch_round + 1, offers: created },
        });
      } else if (booking.dispatch_round < maxRounds) {
        // Transient: no eligible merchant this round (capacity/offline).
        // Consume the round and retry on the next pass instead of
        // cancelling a booking that may match minutes later.
        await client.query(
          `UPDATE service_booking
           SET dispatch_round = dispatch_round + 1, updated_at = clock_timestamp(),
               version = version + 1
           WHERE id = $1 AND status = 'offered' AND merchant_id IS NULL`,
          [booking.id],
        );
        summary.retriedBookings += 1;
        await writeAuditLog(client, {
          actorId: null,
          actorRole: "system",
          action: "booking.dispatch_retry",
          entityType: "service_booking",
          entityId: booking.id,
          metadata: { round: booking.dispatch_round + 1, offers: 0 },
        });
      } else {
        await client.query(
          `UPDATE service_booking
           SET status = 'cancelled',
               cancellation_reason = 'no_provider_available',
               dispatch_exhausted_at = clock_timestamp(),
               updated_at = clock_timestamp(), version = version + 1
           WHERE id = $1 AND status = 'offered' AND merchant_id IS NULL`,
          [booking.id],
        );
        await client.query(
          `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
           VALUES ($1, 'customer.booking_no_provider', $2, $3::jsonb, $4)
           ON CONFLICT (idempotency_key) DO NOTHING`,
          [
            randomUUID(),
            booking.id,
            JSON.stringify({ bookingId: booking.id }),
            `booking-no-provider:${booking.id}`,
          ],
        );
        await writeBookingCustomerNotification(client, {
          eventType: "customer.booking_no_provider",
          title: "No provider available",
          body: "We could not find a provider for this request. Please try again.",
          bookingId: booking.id,
          dedupeKey: `booking-no-provider:${booking.id}`,
        });
        summary.exhaustedBookings += 1;
        await writeAuditLog(client, {
          actorId: null,
          actorRole: "system",
          action: "booking.dispatch_exhausted",
          entityType: "service_booking",
          entityId: booking.id,
          metadata: { round: booking.dispatch_round },
        });
      }
    }
  });
  return summary;
}
