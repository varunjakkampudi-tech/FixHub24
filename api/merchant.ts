import { randomUUID, createHash } from "node:crypto";
import type { Request, Response } from "express";
import type { Pool, QueryResultRow } from "pg";
import { z } from "zod";

import { actorOf, authRequired, conflict, invalidInput, notFound } from "./actor.js";
import { writeBookingCustomerNotification } from "./notifications.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";
import { pageTotal, paginated, parsePagination } from "./pagination.js";
import { bookingQuoteHash } from "./quote.js";
import { hasCapacityForBooking } from "./capacity.js";

function subjectId(response: Response): string | undefined {
  const auth = response.locals.auth as { subjectId?: unknown } | undefined;
  return typeof auth?.subjectId === "string" ? auth.subjectId : undefined;
}

export function createMerchantHandlers(pool: Pick<Pool, "connect">) {
  async function listOffers(request: Request, response: Response) {
    const pagination = parsePagination(request);
    if (!pagination)
      return response
        .status(400)
        .json({ error: { code: "INVALID_INPUT", message: "Check the pagination parameters." } });
    const merchantId = subjectId(response);
    if (!merchantId)
      return response
        .status(401)
        .json({ error: { code: "AUTH_REQUIRED", message: "Sign in to continue." } });
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT o.id AS offer_id, b.id AS booking_id, s.name AS service_name, s.category,
                b.scheduled_at, a.locality, o.visit_price_paise AS visit_estimate_paise,
                o.labor_price_paise AS labor_estimate_paise, o.expires_at,
                count(*) OVER() AS total_count
         FROM merchant_profile m
         JOIN booking_offer o ON o.merchant_id = m.subject_id
         JOIN service_booking b ON b.id = o.booking_id
         JOIN service_catalog s ON s.id = b.service_id
         JOIN customer_address a ON a.id = b.address_id AND a.customer_id = b.customer_id
         WHERE m.subject_id = $1 AND m.verification_status = 'verified' AND m.accepting_jobs = true
           AND o.status = 'pending' AND (o.expires_at IS NULL OR o.expires_at > clock_timestamp())
           AND b.merchant_id IS NULL AND b.status = 'offered'
         ORDER BY o.offered_at ASC, o.id ASC LIMIT $2 OFFSET $3`,
        [merchantId, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        `SELECT count(*)::int AS total FROM merchant_profile m
         JOIN booking_offer o ON o.merchant_id = m.subject_id
         JOIN service_booking b ON b.id = o.booking_id
         WHERE m.subject_id = $1 AND m.verification_status = 'verified' AND m.accepting_jobs = true
           AND o.status = 'pending' AND (o.expires_at IS NULL OR o.expires_at > clock_timestamp())
           AND b.merchant_id IS NULL AND b.status = 'offered'`,
        [merchantId],
      );
      return response.status(200).json(paginated(result.rows, pagination, total));
    } finally {
      client.release();
    }
  }

  async function respondToOffer(request: Request, response: Response) {
    const merchantId = subjectId(response);
    if (!merchantId)
      return response
        .status(401)
        .json({ error: { code: "AUTH_REQUIRED", message: "Sign in to continue." } });
    const offerId = z.string().uuid().safeParse(request.params.id);
    const input = z
      .object({ decision: z.enum(["accept", "decline"]) })
      .strict()
      .safeParse(request.body);
    if (!offerId.success || !input.success) {
      return response.status(400).json({
        error: { code: "INVALID_INPUT", message: "Choose accept or decline for a valid offer." },
      });
    }
    const key = request.get("Idempotency-Key");
    if (!key || !/^[A-Za-z0-9._:-]{16,128}$/.test(key)) {
      return response.status(400).json({
        error: {
          code: "IDEMPOTENCY_KEY_REQUIRED",
          message: "Provide a valid Idempotency-Key header.",
        },
      });
    }
    const routeKey = `POST:/api/v1/merchant/offers/${offerId.data}/response`;
    const requestHash = createHash("sha256").update(JSON.stringify(input.data)).digest();
    const result = await inTransaction(pool, async (client) => {
      const reservation = await client.query(
        `INSERT INTO request_idempotency (subject_id, route_key, idempotency_key, request_hash)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING idempotency_key`,
        [merchantId, routeKey, key, requestHash],
      );
      if (!reservation.rows.length) {
        const prior = await client.query<{ request_hash: Buffer; response_body: QueryResultRow }>(
          `SELECT request_hash, response_body FROM request_idempotency
           WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3 FOR UPDATE`,
          [merchantId, routeKey, key],
        );
        if (!prior.rows.length || !prior.rows[0].request_hash.equals(requestHash)) {
          return {
            status: 409,
            body: {
              error: {
                code: "IDEMPOTENCY_KEY_REUSED",
                message: "Use a new key for a different response.",
              },
            },
          };
        }
        if (prior.rows[0].response_body) return { status: 200, body: prior.rows[0].response_body };
        return {
          status: 409,
          body: {
            error: {
              code: "REQUEST_IN_PROGRESS",
              message: "This response is still being processed.",
            },
          },
        };
      }

      const offerReference = await client.query<{ booking_id: string }>(
        "SELECT booking_id FROM booking_offer WHERE id = $1 AND merchant_id = $2",
        [offerId.data, merchantId],
      );
      if (!offerReference.rows.length) {
        await client.query(
          "DELETE FROM request_idempotency WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
          [merchantId, routeKey, key],
        );
        return {
          status: 404,
          body: { error: { code: "OFFER_NOT_FOUND", message: "This offer is unavailable." } },
        };
      }
      // All merchants lock the shared booking before any offer row, preventing a
      // deadlock when one acceptance cancels the other merchants' pending offers.
      const booking = await client.query<{
        id: string;
        status: string;
        merchant_id: string | null;
        customer_id: string;
        scheduled_at: Date | string | null;
      }>(
        "SELECT id, status, merchant_id, customer_id, scheduled_at FROM service_booking WHERE id = $1 FOR UPDATE",
        [offerReference.rows[0].booking_id],
      );
      const offered = await client.query<{
        status: string;
        expires_at: Date | null;
        is_expired: boolean;
        visit_price_paise: number;
        labor_price_paise: number;
      }>(
        `SELECT status, expires_at,
                expires_at IS NOT NULL AND expires_at <= clock_timestamp() AS is_expired,
                visit_price_paise, labor_price_paise
         FROM booking_offer WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
        [offerId.data, merchantId],
      );
      if (!booking.rows.length || !offered.rows.length) {
        await client.query(
          "DELETE FROM request_idempotency WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
          [merchantId, routeKey, key],
        );
        return {
          status: 404,
          body: { error: { code: "OFFER_NOT_FOUND", message: "This offer is unavailable." } },
        };
      }
      const current = {
        ...offered.rows[0],
        booking_id: booking.rows[0].id,
        booking_status: booking.rows[0].status,
        assigned_merchant_id: booking.rows[0].merchant_id,
      };
      const profile = await client.query<{ verification_status: string; accepting_jobs: boolean }>(
        "SELECT verification_status, accepting_jobs FROM merchant_profile WHERE subject_id = $1 FOR UPDATE",
        [merchantId],
      );
      const eligibleToAccept =
        profile.rows[0]?.verification_status === "verified" &&
        profile.rows[0]?.accepting_jobs === true;
      const selfBooking = booking.rows[0].customer_id === merchantId;
      // Declining is always allowed for the offer's own merchant, including
      // while paused (accepting_jobs = false) or otherwise not eligible to
      // accept: it only removes them from consideration. Accepting requires
      // a verified, accepting profile and is never allowed on own booking.
      const eligible = input.data.decision === "decline" || (eligibleToAccept && !selfBooking);
      const expired = current.is_expired;
      const capacityOk =
        input.data.decision !== "accept" ||
        !eligible ||
        current.status !== "pending" ||
        current.booking_status !== "offered" ||
        expired ||
        (await hasCapacityForBooking(client, merchantId, booking.rows[0]?.scheduled_at ?? null));
      if (
        !eligible ||
        current.status !== "pending" ||
        current.assigned_merchant_id ||
        current.booking_status !== "offered" ||
        expired ||
        !capacityOk
      ) {
        const body = {
          error: {
            code: !eligible
              ? selfBooking && input.data.decision === "accept"
                ? "SELF_BOOKING_NOT_ALLOWED"
                : "MERCHANT_NOT_ELIGIBLE"
              : !capacityOk
                ? "MERCHANT_AT_CAPACITY"
                : "OFFER_UNAVAILABLE",
            message: !eligible
              ? selfBooking && input.data.decision === "accept"
                ? "You cannot accept a booking you created yourself."
                : "Your verified merchant profile is not currently accepting requests."
              : !capacityOk
                ? "You have reached your booking capacity for this day. Increase capacity or decline."
                : "This offer has expired or is no longer available.",
          },
        };
        if (expired && current.status === "pending") {
          await client.query(
            "UPDATE booking_offer SET status = 'expired' WHERE id = $1 AND status = 'pending'",
            [offerId.data],
          );
        }
        await client.query(
          "DELETE FROM request_idempotency WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
          [merchantId, routeKey, key],
        );
        return { status: eligible ? 409 : 403, body };
      }

      // The earlier expiry read can become stale while waiting for the profile
      // lock. Make the transition itself conditional on the database clock.
      const transitioned = await client.query(
        `UPDATE booking_offer
         SET status = $3, responded_at = clock_timestamp()
         WHERE id = $1 AND merchant_id = $2 AND status = 'pending'
           AND (expires_at IS NULL OR expires_at > clock_timestamp())
         RETURNING id`,
        [offerId.data, merchantId, input.data.decision === "accept" ? "accepted" : "declined"],
      );
      if (!transitioned.rows.length) {
        const expiredNow = await client.query(
          `UPDATE booking_offer SET status = 'expired'
           WHERE id = $1 AND merchant_id = $2 AND status = 'pending'
             AND expires_at IS NOT NULL AND expires_at <= clock_timestamp()
           RETURNING id`,
          [offerId.data, merchantId],
        );
        await client.query(
          "DELETE FROM request_idempotency WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
          [merchantId, routeKey, key],
        );
        return {
          status: 409,
          body: {
            error: {
              code: expiredNow.rows.length ? "OFFER_EXPIRED" : "OFFER_UNAVAILABLE",
              message: "This offer has expired or is no longer available.",
            },
          },
        };
      }

      if (input.data.decision === "decline") {
        await writeAuditLog(client, {
          actorId: merchantId,
          actorRole: "merchant",
          action: "booking.offer_declined",
          entityType: "service_booking",
          entityId: current.booking_id,
          metadata: { offerId: offerId.data },
        });
        const body = { offer: { id: offerId.data, status: "declined" } };
        await client.query(
          "UPDATE request_idempotency SET response_body = $4 WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
          [merchantId, routeKey, key, JSON.stringify(body)],
        );
        return { status: 200, body };
      }

      // Conditional write is the assignment authority: concurrent merchants cannot both win.
      const assigned = await client.query(
        `UPDATE service_booking SET merchant_id = $1, status = 'accepted', visit_price_paise = $3,
             labor_estimate_paise = $4, updated_at = clock_timestamp(), version = version + 1
         WHERE id = $2 AND merchant_id IS NULL AND status = 'offered' AND customer_id <> $1 RETURNING id`,
        [merchantId, current.booking_id, current.visit_price_paise, current.labor_price_paise],
      );
      if (!assigned.rows.length) {
        const body = {
          error: {
            code: "OFFER_ALREADY_ASSIGNED",
            message: "Another merchant has already accepted this request.",
          },
        };
        await client.query(
          "UPDATE booking_offer SET status = 'cancelled', responded_at = clock_timestamp() WHERE id = $1 AND status IN ('pending', 'accepted')",
          [offerId.data],
        );
        await client.query(
          "DELETE FROM request_idempotency WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
          [merchantId, routeKey, key],
        );
        return { status: 409, body };
      }
      await client.query(
        "UPDATE booking_offer SET status = 'cancelled', responded_at = clock_timestamp() WHERE booking_id = $1 AND id <> $2 AND status = 'pending'",
        [current.booking_id, offerId.data],
      );
      await client.query(
        `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
         VALUES ($1, 'customer.booking_accepted', $2, $3::jsonb, $4) ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          randomUUID(),
          current.booking_id,
          JSON.stringify({ bookingId: current.booking_id }),
          `booking-accepted:${current.booking_id}:${merchantId}`,
        ],
      );
      await writeBookingCustomerNotification(client, {
        eventType: "customer.booking_accepted",
        title: "Provider assigned",
        body: "A provider accepted your request.",
        bookingId: current.booking_id,
        dedupeKey: `booking-accepted:${current.booking_id}:${merchantId}`,
      });
      await writeAuditLog(client, {
        actorId: merchantId,
        actorRole: "merchant",
        action: "booking.offer_accepted",
        entityType: "service_booking",
        entityId: current.booking_id,
        metadata: { offerId: offerId.data },
      });
      const body = {
        offer: { id: offerId.data, bookingId: current.booking_id, status: "accepted" },
      };
      await client.query(
        "UPDATE request_idempotency SET response_body = $4 WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
        [merchantId, routeKey, key, JSON.stringify(body)],
      );
      return { status: 200, body };
    });
    return response.status(result.status).json(result.body);
  }

  async function listJobs(request: Request, response: Response) {
    const pagination = parsePagination(request);
    if (!pagination)
      return response
        .status(400)
        .json({ error: { code: "INVALID_INPUT", message: "Check the pagination parameters." } });
    const merchantId = subjectId(response);
    if (!merchantId)
      return response
        .status(401)
        .json({ error: { code: "AUTH_REQUIRED", message: "Sign in to continue." } });
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT b.id, b.status, b.scheduled_at, b.visit_price_paise, b.labor_estimate_paise,
                b.parts_estimate_paise, b.currency, b.payment_method, b.created_at, b.customer_quote_accepted_at,
                b.customer_accepted_quote_hash, b.technician_id, s.name AS service_name,
                a.label AS address_label, a.address_text, a.locality, a.latitude, a.longitude,
                count(*) OVER() AS total_count
         FROM service_booking b JOIN service_catalog s ON s.id = b.service_id
         JOIN customer_address a ON a.id = b.address_id AND a.customer_id = b.customer_id
         JOIN merchant_profile m ON m.subject_id = b.merchant_id
         WHERE b.merchant_id = $1 AND m.verification_status = 'verified'
         ORDER BY b.created_at DESC, b.id DESC LIMIT $2 OFFSET $3`,
        [merchantId, pagination.limit, pagination.offset],
      );
      const items = result.rows.map((row) => {
        const currentQuoteHash = bookingQuoteHash(row as Parameters<typeof bookingQuoteHash>[0]);
        const { customer_accepted_quote_hash: _acceptedQuoteHash, ...publicJob } = row;
        return {
          ...publicJob,
          customer_quote_accepted: Boolean(
            row.customer_quote_accepted_at &&
            (row.customer_accepted_quote_hash as Buffer | null)?.equals(currentQuoteHash),
          ),
        };
      });
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        `SELECT count(*)::int AS total FROM service_booking b
         JOIN merchant_profile m ON m.subject_id = b.merchant_id
         WHERE b.merchant_id = $1 AND m.verification_status = 'verified'`,
        [merchantId],
      );
      const page = paginated(result.rows, pagination, total);
      const pageItems = items.map((item) => {
        const { total_count: _totalCount, ...rest } = item as typeof item & {
          total_count?: unknown;
        };
        return rest;
      });
      return response.status(200).json({ items: pageItems, pagination: page.pagination });
    } finally {
      client.release();
    }
  }

  async function startJob(request: Request, response: Response) {
    const merchantId = subjectId(response);
    if (!merchantId)
      return response
        .status(401)
        .json({ error: { code: "AUTH_REQUIRED", message: "Sign in to continue." } });
    const bookingId = z.string().uuid().safeParse(request.params.id);
    if (!bookingId.success)
      return response
        .status(400)
        .json({ error: { code: "INVALID_INPUT", message: "The job id is invalid." } });
    const key = request.get("Idempotency-Key");
    if (!key || !/^[A-Za-z0-9._:-]{16,128}$/.test(key)) {
      return response.status(400).json({
        error: {
          code: "IDEMPOTENCY_KEY_REQUIRED",
          message: "Provide a valid Idempotency-Key header.",
        },
      });
    }
    const routeKey = `POST:/api/v1/merchant/jobs/${bookingId.data}/start`;
    const requestHash = createHash("sha256").update("start").digest();
    const result = await inTransaction(pool, async (client) => {
      const reservation = await client.query(
        `INSERT INTO request_idempotency (subject_id, route_key, idempotency_key, request_hash)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING idempotency_key`,
        [merchantId, routeKey, key, requestHash],
      );
      if (!reservation.rows.length) {
        const prior = await client.query<{ request_hash: Buffer; response_body: QueryResultRow }>(
          `SELECT request_hash, response_body FROM request_idempotency
           WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3 FOR UPDATE`,
          [merchantId, routeKey, key],
        );
        if (!prior.rows.length || !prior.rows[0].request_hash.equals(requestHash)) {
          return {
            status: 409,
            body: {
              error: {
                code: "IDEMPOTENCY_KEY_REUSED",
                message: "Use a new key for a different action.",
              },
            },
          };
        }
        if (prior.rows[0].response_body) return { status: 200, body: prior.rows[0].response_body };
        return {
          status: 409,
          body: {
            error: {
              code: "REQUEST_IN_PROGRESS",
              message: "This action is still being processed.",
            },
          },
        };
      }

      const job = await client.query<{
        status: string;
        visit_price_paise: number | string;
        labor_estimate_paise: number | string;
        parts_estimate_paise: number | string | null;
        currency: string;
        payment_method: string;
        customer_quote_accepted_at: Date | null;
        customer_accepted_quote_hash: Buffer | null;
      }>(
        `SELECT status, visit_price_paise, labor_estimate_paise, parts_estimate_paise,
                currency, payment_method, customer_quote_accepted_at, customer_accepted_quote_hash
         FROM service_booking WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
        [bookingId.data, merchantId],
      );
      if (!job.rows.length) {
        await client.query(
          "DELETE FROM request_idempotency WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
          [merchantId, routeKey, key],
        );
        return {
          status: 404,
          body: { error: { code: "JOB_NOT_FOUND", message: "This assigned job was not found." } },
        };
      }
      const profile = await client.query<{ verification_status: string }>(
        "SELECT verification_status FROM merchant_profile WHERE subject_id = $1 FOR UPDATE",
        [merchantId],
      );
      if (profile.rows[0]?.verification_status !== "verified") {
        await client.query(
          "DELETE FROM request_idempotency WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
          [merchantId, routeKey, key],
        );
        return {
          status: 403,
          body: {
            error: {
              code: "MERCHANT_NOT_ELIGIBLE",
              message: "A verified merchant account is required.",
            },
          },
        };
      }
      if (
        job.rows[0].status === "accepted" &&
        (!job.rows[0].customer_quote_accepted_at ||
          !job.rows[0].customer_accepted_quote_hash?.equals(bookingQuoteHash(job.rows[0])))
      ) {
        await client.query(
          "DELETE FROM request_idempotency WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
          [merchantId, routeKey, key],
        );
        return {
          status: 409,
          body: {
            error: {
              code: "CUSTOMER_QUOTE_NOT_APPROVED",
              message:
                "Wait for the customer to approve the current quote before starting this job.",
            },
          },
        };
      }
      if (job.rows[0].status !== "accepted" && job.rows[0].status !== "in_progress") {
        await client.query(
          "DELETE FROM request_idempotency WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
          [merchantId, routeKey, key],
        );
        return {
          status: 409,
          body: {
            error: { code: "JOB_STATE_CONFLICT", message: "Only an accepted job can be started." },
          },
        };
      }
      if (job.rows[0].status === "accepted") {
        await client.query(
          "UPDATE service_booking SET status = 'in_progress', updated_at = clock_timestamp(), version = version + 1 WHERE id = $1 AND merchant_id = $2 AND status = 'accepted'",
          [bookingId.data, merchantId],
        );
      }
      await client.query(
        `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
         VALUES ($1, 'customer.booking_in_progress', $2, $3::jsonb, $4) ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          randomUUID(),
          bookingId.data,
          JSON.stringify({ bookingId: bookingId.data }),
          `booking-in-progress:${bookingId.data}`,
        ],
      );
      await writeBookingCustomerNotification(client, {
        eventType: "customer.booking_in_progress",
        title: "Work started",
        body: "Your provider has started the job.",
        bookingId: bookingId.data,
        dedupeKey: `booking-in-progress:${bookingId.data}`,
      });
      await writeAuditLog(client, {
        actorId: merchantId,
        actorRole: "merchant",
        action: "booking.started",
        entityType: "service_booking",
        entityId: bookingId.data,
      });
      const body = { job: { id: bookingId.data, status: "in_progress" } };
      await client.query(
        "UPDATE request_idempotency SET response_body = $4 WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
        [merchantId, routeKey, key, JSON.stringify(body)],
      );
      return { status: 200, body };
    });
    return response.status(result.status).json(result.body);
  }

  async function getAnalytics(_request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT
           (SELECT count(*)::int FROM booking_offer WHERE merchant_id = $1) AS offers_total,
           (SELECT count(*)::int FROM booking_offer
             WHERE merchant_id = $1 AND status = 'pending') AS offers_pending,
           (SELECT count(*)::int FROM booking_offer
             WHERE merchant_id = $1 AND status = 'accepted') AS offers_accepted,
           (SELECT count(*)::int FROM booking_offer
             WHERE merchant_id = $1 AND status = 'declined') AS offers_declined,
           (SELECT count(*)::int FROM booking_offer
             WHERE merchant_id = $1 AND status = 'expired') AS offers_expired,
           (SELECT count(*)::int FROM service_booking
             WHERE merchant_id = $1 AND status = 'accepted') AS jobs_accepted,
           (SELECT count(*)::int FROM service_booking
             WHERE merchant_id = $1 AND status = 'scheduled') AS jobs_scheduled,
           (SELECT count(*)::int FROM service_booking
             WHERE merchant_id = $1 AND status = 'in_progress') AS jobs_in_progress,
           (SELECT count(*)::int FROM service_booking
             WHERE merchant_id = $1 AND status = 'completed') AS jobs_completed,
           (SELECT count(*)::int FROM service_booking
             WHERE merchant_id = $1 AND status = 'cancelled') AS jobs_cancelled,
           (SELECT count(*)::int FROM service_booking
             WHERE merchant_id = $1 AND status = 'disputed') AS jobs_disputed,
           (SELECT COALESCE(sum(p.amount_paise), 0)::bigint FROM booking_payment p
             JOIN service_booking b ON b.id = p.booking_id
             WHERE b.merchant_id = $1 AND p.status = 'confirmed') AS cod_confirmed_paise,
           (SELECT COALESCE(sum(p.amount_paise), 0)::bigint FROM booking_payment p
             JOIN service_booking b ON b.id = p.booking_id
             WHERE b.merchant_id = $1 AND p.status = 'customer_confirmed')
             AS cod_awaiting_confirmation_paise,
           (SELECT count(*)::int FROM booking_review WHERE merchant_id = $1) AS rating_count,
           (SELECT avg(rating)::float8 FROM booking_review WHERE merchant_id = $1)
             AS rating_average,
           (SELECT count(*)::int FROM service_booking
             WHERE merchant_id = $1
               AND created_at >= clock_timestamp() - interval '30 days')
             AS bookings_last_30_days,
           (SELECT count(*)::int FROM service_booking
             WHERE merchant_id = $1 AND status = 'completed'
               AND completed_at >= clock_timestamp() - interval '30 days')
             AS completed_last_30_days,
           (SELECT COALESCE(sum(p.amount_paise), 0)::bigint FROM booking_payment p
             JOIN service_booking b ON b.id = p.booking_id
             WHERE b.merchant_id = $1 AND p.status = 'confirmed'
               AND p.merchant_confirmed_at >= clock_timestamp() - interval '30 days')
             AS cod_confirmed_last_30_days_paise
         FROM merchant_profile WHERE subject_id = $1`,
        [actor.subjectId],
      );
      if (!result.rows.length)
        return notFound(
          response,
          "MERCHANT_NOT_FOUND",
          "No merchant profile exists for this account.",
        );
      const row = result.rows[0] as Record<string, number | string | null>;
      const count = (value: number | string | null) => Number(value ?? 0);
      return response.status(200).json({
        analytics: {
          offers: {
            total: count(row.offers_total),
            pending: count(row.offers_pending),
            accepted: count(row.offers_accepted),
            declined: count(row.offers_declined),
            expired: count(row.offers_expired),
          },
          jobs: {
            accepted: count(row.jobs_accepted),
            scheduled: count(row.jobs_scheduled),
            inProgress: count(row.jobs_in_progress),
            completed: count(row.jobs_completed),
            cancelled: count(row.jobs_cancelled),
            disputed: count(row.jobs_disputed),
          },
          cod: {
            confirmedPaise: count(row.cod_confirmed_paise),
            awaitingConfirmationPaise: count(row.cod_awaiting_confirmation_paise),
            currency: "INR",
          },
          rating: {
            average: row.rating_average === null ? null : Number(row.rating_average),
            count: count(row.rating_count),
          },
          last30Days: {
            bookings: count(row.bookings_last_30_days),
            completed: count(row.completed_last_30_days),
            codConfirmedPaise: count(row.cod_confirmed_last_30_days_paise),
          },
        },
      });
    } finally {
      client.release();
    }
  }

  async function setAvailability(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const parsed = z.object({ accepting: z.boolean() }).strict().safeParse(request.body);
    if (!parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const profile = await client.query<{
        verification_status: string;
        latitude: string | null;
        longitude: string | null;
      }>(
        "SELECT verification_status, latitude, longitude FROM merchant_profile WHERE subject_id = $1 FOR UPDATE",
        [actor.subjectId],
      );
      if (!profile.rows.length) return { status: 404 as const };
      if (parsed.data.accepting) {
        // Same readiness rules as PATCH /merchant/profile acceptingJobs.
        const activeServices = await client.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM merchant_service WHERE merchant_id = $1 AND active = true",
          [actor.subjectId],
        );
        if (
          profile.rows[0].verification_status !== "verified" ||
          profile.rows[0].latitude === null ||
          profile.rows[0].longitude === null ||
          Number(activeServices.rows[0]?.count ?? 0) < 1
        )
          return { status: 409 as const };
      }
      await client.query(
        `UPDATE merchant_profile SET accepting_jobs = $2, updated_at = clock_timestamp()
         WHERE subject_id = $1`,
        [actor.subjectId, parsed.data.accepting],
      );
      // Pausing withdraws pending offers in the same transaction (profile
      // row lock held), so customers are re-dispatched instead of waiting
      // on a merchant who is not accepting work. Cancelled offers can be
      // revived by re-dispatch if the merchant resumes and is eligible.
      let cancelledPendingOffers = 0;
      if (!parsed.data.accepting) {
        const cancelled = await client.query<{ id: string }>(
          // SKIP LOCKED: an offer being responded to right now holds its
          // row lock and then waits on this profile lock; cancelling it
          // here would deadlock. It stays pending, the accept recheck sees
          // accepting_jobs = false, and the merchant can still decline it.
          `UPDATE booking_offer SET status = 'cancelled', responded_at = clock_timestamp()
           WHERE id IN (
             SELECT id FROM booking_offer
             WHERE merchant_id = $1 AND status = 'pending'
             ORDER BY id FOR UPDATE SKIP LOCKED
           )
           RETURNING id`,
          [actor.subjectId],
        );
        cancelledPendingOffers = cancelled.rows.length;
      }
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "merchant",
        action: "merchant.availability_changed",
        entityType: "merchant_profile",
        entityId: actor.subjectId,
        metadata: { accepting: parsed.data.accepting, cancelledPendingOffers },
      });
      return { status: 200 as const };
    });
    if (result.status === 404)
      return notFound(
        response,
        "MERCHANT_NOT_FOUND",
        "No merchant profile exists for this account.",
      );
    if (result.status === 409)
      return conflict(
        response,
        "MERCHANT_NOT_READY",
        "A verified profile with a location and at least one active service is required before accepting jobs.",
      );
    return response.status(200).json({
      availability: { accepting: parsed.data.accepting, acceptingJobs: parsed.data.accepting },
    });
  }

  return { listOffers, respondToOffer, listJobs, startJob, getAnalytics, setAvailability };
}
