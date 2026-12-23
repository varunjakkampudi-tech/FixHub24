import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { Pool } from "pg";
import { z } from "zod";

import { actorOf, authRequired, invalidInput, notFound } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";
import { offerBookingToEligibleMerchants } from "./dispatch.js";
import { hasCapacityForBooking } from "./capacity.js";
import { writeInboxNotification } from "./notifications.js";
import { pageTotal, paginated, parsePagination } from "./pagination.js";
import { bookingQuoteHash } from "./quote.js";

const cancelInput = z.object({ reason: z.string().trim().max(500).default("") }).strict();
const rescheduleInput = z
  .object({
    scheduledAt: z
      .string()
      .datetime({ offset: true })
      .refine((value) => {
        const instant = Date.parse(value);
        return instant >= Date.now() + 10 * 60_000 && instant <= Date.now() + 90 * 24 * 60 * 60_000;
      }, "Choose a time at least ten minutes from now and within ninety days"),
  })
  .strict();
const quoteInput = z
  .object({
    visitPricePaise: z.number().int().min(0).max(100_000_000),
    laborEstimatePaise: z.number().int().min(0).max(100_000_000),
    partsEstimatePaise: z.number().int().min(0).max(100_000_000).nullable().default(null),
    note: z.string().trim().max(1000).default(""),
  })
  .strict()
  .refine(
    (value) =>
      value.visitPricePaise + value.laborEstimatePaise + (value.partsEstimatePaise ?? 0) <=
      200_000_000,
    "Quote total exceeds the supported bound",
  );
const codInput = z.object({ amountPaidPaise: z.number().int().min(0).max(200_000_000) }).strict();
const disputeInput = z
  .object({
    category: z.enum(["service_quality", "price", "no_show", "damage", "behaviour", "other"]),
    description: z.string().trim().min(10).max(2000),
  })
  .strict();
const disputeResolveInput = z
  .object({
    decision: z.enum(["resolved", "rejected", "in_review"]),
    resolution: z.string().trim().max(2000).default(""),
    // Closing a dispute must move the booking out of 'disputed': either back
    // to its pre-dispute status (the default when omitted) or, explicitly,
    // to completed/cancelled. Staying disputed is what in_review is for.
    bookingStatus: z.enum(["completed", "cancelled"]).optional(),
  })
  .strict()
  .refine((value) => value.decision === "in_review" || value.resolution.length >= 5, {
    message: "A resolution note is required to close a dispute",
  })
  .refine((value) => value.decision !== "in_review" || value.bookingStatus === undefined, {
    message: "bookingStatus can only be set when closing a dispute",
  });
const assignInput = z.object({ technicianId: z.string().uuid() }).strict();

type BookingRow = {
  id: string;
  customer_id: string;
  merchant_id: string | null;
  service_id: string;
  status: string;
  scheduled_at: Date | string | null;
  visit_price_paise: number | string;
  labor_estimate_paise: number | string;
  parts_estimate_paise: number | string | null;
  dispatch_round: number;
};

const bookingColumns = `id, customer_id, merchant_id, service_id, status, scheduled_at,
  visit_price_paise, labor_estimate_paise, parts_estimate_paise, dispatch_round`;

export function createLifecycleHandlers(
  pool: Pick<Pool, "connect">,
  options: { offerTtlMinutes?: number } = {},
) {
  const offerTtlMinutes = options.offerTtlMinutes ?? 15;

  async function cancelByCustomer(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = cancelInput.safeParse(request.body ?? {});
    if (!id.success || !parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const booking = await client.query<BookingRow>(
        `SELECT ${bookingColumns} FROM service_booking WHERE id = $1 AND customer_id = $2 FOR UPDATE`,
        [id.data, actor.subjectId],
      );
      if (!booking.rows.length) return { status: 404, code: "BOOKING_NOT_FOUND" };
      const current = booking.rows[0];
      if (current.status === "cancelled") return { status: 200, code: "ALREADY_CANCELLED" };
      if (!["requested", "offered", "accepted", "scheduled"].includes(current.status))
        return { status: 409, code: "BOOKING_STATE_CONFLICT" };
      await client.query(
        `UPDATE service_booking
         SET status = 'cancelled', cancelled_at = clock_timestamp(), cancelled_by = $2,
             cancellation_reason = $3, updated_at = clock_timestamp(), version = version + 1
         WHERE id = $1`,
        [id.data, actor.subjectId, parsed.data.reason],
      );
      await client.query(
        `UPDATE booking_offer SET status = 'cancelled', responded_at = clock_timestamp()
         WHERE booking_id = $1 AND status = 'pending'`,
        [id.data],
      );
      if (current.merchant_id) {
        await client.query(
          `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
           VALUES ($1, 'merchant.booking_cancelled', $2, $3::jsonb, $4)
           ON CONFLICT (idempotency_key) DO NOTHING`,
          [
            randomUUID(),
            id.data,
            JSON.stringify({ bookingId: id.data, merchantId: current.merchant_id }),
            `booking-cancelled:${id.data}`,
          ],
        );
        await writeInboxNotification(client, {
          subjectId: current.merchant_id,
          eventType: "merchant.booking_cancelled",
          title: "Booking cancelled by customer",
          body: "A booking assigned to you was cancelled by the customer.",
          bookingId: id.data,
          dedupeKey: `booking-cancelled:${id.data}`,
        });
      }
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "customer",
        action: "booking.cancelled",
        entityType: "service_booking",
        entityId: id.data,
        metadata: { previousStatus: current.status },
      });
      return { status: 200, code: "CANCELLED" };
    });
    if (result.status !== 200)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "BOOKING_NOT_FOUND"
              ? "The booking was not found."
              : "This booking can no longer be cancelled.",
        },
      });
    return response.status(200).json({ booking: { id: id.data, status: "cancelled" } });
  }

  async function cancelByMerchant(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = cancelInput.safeParse(request.body ?? {});
    if (!id.success || !parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const booking = await client.query<
        BookingRow & { latitude: string | null; longitude: string | null }
      >(
        `SELECT b.id, b.customer_id, b.merchant_id, b.service_id, b.status, b.scheduled_at,
                b.visit_price_paise, b.labor_estimate_paise, b.parts_estimate_paise, b.dispatch_round,
                a.latitude, a.longitude
         FROM service_booking b
         JOIN customer_address a ON a.id = b.address_id AND a.customer_id = b.customer_id
         WHERE b.id = $1 AND b.merchant_id = $2 FOR UPDATE OF b`,
        [id.data, actor.subjectId],
      );
      if (!booking.rows.length) return { status: 404, code: "JOB_NOT_FOUND", redispatched: 0 };
      const current = booking.rows[0];
      if (!["accepted", "scheduled"].includes(current.status))
        return { status: 409, code: "JOB_STATE_CONFLICT", redispatched: 0 };
      // The cancelling merchant's accepted offer stays as history; the
      // NOT EXISTS guard in re-dispatch excludes them from new offers.
      // Their quote is superseded and every field that described their
      // assignment (parts estimate, technician acceptance, no-show report)
      // is reset, so a replacement merchant never inherits stale terms or
      // a no-show flag they did not earn.
      await client.query(
        `UPDATE booking_quote SET status = 'superseded'
         WHERE booking_id = $1 AND merchant_id = $2 AND status = 'submitted'`,
        [id.data, actor.subjectId],
      );
      await client.query(
        `UPDATE service_booking
         SET merchant_id = NULL, technician_id = NULL, status = 'offered',
             parts_estimate_paise = NULL, technician_accepted_at = NULL,
             no_show_reported_at = NULL, no_show_reported_by = NULL,
             customer_quote_accepted_at = NULL, customer_accepted_quote_hash = NULL,
             dispatch_round = dispatch_round + 1,
             updated_at = clock_timestamp(), version = version + 1
         WHERE id = $1 AND merchant_id = $2`,
        [id.data, actor.subjectId],
      );
      const created = await offerBookingToEligibleMerchants(client, current, offerTtlMinutes);
      if (created === 0) {
        await client.query(
          `UPDATE service_booking
           SET status = 'cancelled', cancelled_at = clock_timestamp(), cancelled_by = $2,
               cancellation_reason = $3, dispatch_exhausted_at = clock_timestamp(),
               updated_at = clock_timestamp(), version = version + 1
           WHERE id = $1`,
          [id.data, actor.subjectId, parsed.data.reason || "merchant_cancelled_no_replacement"],
        );
      }
      await client.query(
        `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
         VALUES ($1, 'customer.booking_merchant_cancelled', $2, $3::jsonb, $4)
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          randomUUID(),
          id.data,
          JSON.stringify({ bookingId: id.data, redispatched: created > 0 }),
          `booking-merchant-cancelled:${id.data}:${current.dispatch_round}`,
        ],
      );
      await writeInboxNotification(client, {
        subjectId: current.customer_id,
        eventType: "customer.booking_merchant_cancelled",
        title: "Your provider cancelled",
        body:
          created > 0
            ? "We are looking for another provider for your booking."
            : "Your booking was cancelled because no other provider was available.",
        bookingId: id.data,
        dedupeKey: `booking-merchant-cancelled:${id.data}:${current.dispatch_round}`,
      });
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "merchant",
        action: "booking.merchant_cancelled",
        entityType: "service_booking",
        entityId: id.data,
        metadata: { redispatchedOffers: created },
      });
      return {
        status: 200,
        code: created > 0 ? "REDISPATCHED" : "CANCELLED",
        redispatched: created,
      };
    });
    if (result.status !== 200)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "JOB_NOT_FOUND"
              ? "This assigned job was not found."
              : "Only an accepted job that has not started can be cancelled by the merchant.",
        },
      });
    return response.status(200).json({
      booking: {
        id: id.data,
        status: result.redispatched > 0 ? "offered" : "cancelled",
        redispatchedOffers: result.redispatched,
      },
    });
  }

  async function reschedule(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = rescheduleInput.safeParse(request.body);
    if (!id.success || !parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const booking = await client.query<BookingRow>(
        `SELECT ${bookingColumns} FROM service_booking WHERE id = $1 AND customer_id = $2 FOR UPDATE`,
        [id.data, actor.subjectId],
      );
      if (!booking.rows.length) return { status: 404, code: "BOOKING_NOT_FOUND" };
      const current = booking.rows[0];
      if (!["offered", "accepted", "scheduled"].includes(current.status))
        return { status: 409, code: "BOOKING_STATE_CONFLICT" };
      if (current.merchant_id) {
        // Rescheduling into a day must respect that day's capacity, under
        // the same merchant-profile lock acceptance uses, excluding this
        // booking's own slot; otherwise a full day can be overbooked and a
        // concurrent acceptance for the last slot races this move.
        await client.query(
          "SELECT subject_id FROM merchant_profile WHERE subject_id = $1 FOR UPDATE",
          [current.merchant_id],
        );
        const capacityOk = await hasCapacityForBooking(
          client,
          current.merchant_id,
          parsed.data.scheduledAt,
          id.data,
        );
        if (!capacityOk) return { status: 409, code: "MERCHANT_AT_CAPACITY" };
      }
      const updated = await client.query<{ scheduled_at: Date; reschedule_count: number }>(
        `UPDATE service_booking
         SET scheduled_at = $2, reschedule_count = reschedule_count + 1,
             no_show_reported_at = NULL, no_show_reported_by = NULL,
             technician_accepted_at = NULL,
             updated_at = clock_timestamp(), version = version + 1
         WHERE id = $1 AND reschedule_count < 20
         RETURNING scheduled_at, reschedule_count`,
        [id.data, parsed.data.scheduledAt],
      );
      if (!updated.rows.length) return { status: 409, code: "RESCHEDULE_LIMIT" };
      if (current.merchant_id) {
        await client.query(
          `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
           VALUES ($1, 'merchant.booking_rescheduled', $2, $3::jsonb, $4)
           ON CONFLICT (idempotency_key) DO NOTHING`,
          [
            randomUUID(),
            id.data,
            JSON.stringify({ bookingId: id.data, merchantId: current.merchant_id }),
            `booking-rescheduled:${id.data}:${updated.rows[0].reschedule_count}`,
          ],
        );
        await writeInboxNotification(client, {
          subjectId: current.merchant_id,
          eventType: "merchant.booking_rescheduled",
          title: "Booking rescheduled",
          body: "The customer changed the scheduled time for a booking assigned to you.",
          bookingId: id.data,
          dedupeKey: `booking-rescheduled:${id.data}:${updated.rows[0].reschedule_count}`,
        });
      }
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "customer",
        action: "booking.rescheduled",
        entityType: "service_booking",
        entityId: id.data,
        metadata: { rescheduleCount: updated.rows[0].reschedule_count },
      });
      return { status: 200, code: "OK", scheduledAt: updated.rows[0].scheduled_at };
    });
    if (result.status !== 200)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "MERCHANT_AT_CAPACITY"
              ? "Your provider is fully booked that day. Choose another time."
              : "The booking could not be rescheduled.",
        },
      });
    return response.status(200).json({ booking: { id: id.data, scheduledAt: result.scheduledAt } });
  }

  async function reportNoShow(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    if (!id.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const booking = await client.query<BookingRow & { scheduled_passed: boolean }>(
        `SELECT ${bookingColumns},
                scheduled_at IS NOT NULL AND scheduled_at <= clock_timestamp() AS scheduled_passed
         FROM service_booking
         WHERE id = $1 AND (customer_id = $2 OR merchant_id = $2) FOR UPDATE`,
        [id.data, actor.subjectId],
      );
      if (!booking.rows.length) return { status: 404, code: "BOOKING_NOT_FOUND" };
      const current = booking.rows[0];
      const reporterIsCustomer = current.customer_id === actor.subjectId;
      if (!["accepted", "scheduled"].includes(current.status) || !current.scheduled_passed)
        return { status: 409, code: "NO_SHOW_NOT_AVAILABLE" };
      const updated = await client.query(
        `UPDATE service_booking
         SET no_show_reported_at = clock_timestamp(), no_show_reported_by = $2,
             updated_at = clock_timestamp(), version = version + 1
         WHERE id = $1 AND no_show_reported_at IS NULL RETURNING id`,
        [id.data, actor.subjectId],
      );
      if (!updated.rows.length) return { status: 409, code: "NO_SHOW_ALREADY_REPORTED" };
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: reporterIsCustomer ? "customer" : "merchant",
        action: "booking.no_show_reported",
        entityType: "service_booking",
        entityId: id.data,
        metadata: { reportedByRole: reporterIsCustomer ? "customer" : "merchant" },
      });
      return { status: 200, code: "OK" };
    });
    if (result.status !== 200)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "BOOKING_NOT_FOUND"
              ? "The booking was not found."
              : "A no-show can be reported once, after the scheduled time, for an accepted booking.",
        },
      });
    return response.status(200).json({ booking: { id: id.data, noShowReported: true } });
  }

  async function submitQuote(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = quoteInput.safeParse(request.body);
    if (!id.success || !parsed.success) return invalidInput(response);
    const input = parsed.data;
    const result = await inTransaction(pool, async (client) => {
      const booking = await client.query<BookingRow>(
        `SELECT ${bookingColumns} FROM service_booking WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
        [id.data, actor.subjectId],
      );
      if (!booking.rows.length) return { status: 404, code: "JOB_NOT_FOUND" };
      if (booking.rows[0].status !== "accepted") return { status: 409, code: "JOB_STATE_CONFLICT" };
      const profile = await client.query<{ verification_status: string }>(
        "SELECT verification_status FROM merchant_profile WHERE subject_id = $1 FOR SHARE",
        [actor.subjectId],
      );
      if (profile.rows[0]?.verification_status !== "verified")
        return { status: 403, code: "MERCHANT_NOT_ELIGIBLE" };
      await client.query(
        "UPDATE booking_quote SET status = 'superseded' WHERE booking_id = $1 AND status = 'submitted'",
        [id.data],
      );
      const quote = await client.query<{ id: string; created_at: Date }>(
        `INSERT INTO booking_quote
           (id, booking_id, merchant_id, visit_price_paise, labor_estimate_paise, parts_estimate_paise, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, created_at`,
        [
          randomUUID(),
          id.data,
          actor.subjectId,
          input.visitPricePaise,
          input.laborEstimatePaise,
          input.partsEstimatePaise,
          input.note,
        ],
      );
      // A new quote invalidates any earlier customer consent: the customer
      // must approve the exact new terms before work can start.
      await client.query(
        `UPDATE service_booking
         SET visit_price_paise = $2, labor_estimate_paise = $3, parts_estimate_paise = $4,
             customer_quote_accepted_at = NULL, customer_accepted_quote_hash = NULL,
             updated_at = clock_timestamp(), version = version + 1
         WHERE id = $1 AND merchant_id = $5 AND status = 'accepted'`,
        [
          id.data,
          input.visitPricePaise,
          input.laborEstimatePaise,
          input.partsEstimatePaise,
          actor.subjectId,
        ],
      );
      await client.query(
        `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
         VALUES ($1, 'customer.quote_updated', $2, $3::jsonb, $4)
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          randomUUID(),
          id.data,
          JSON.stringify({ bookingId: id.data }),
          `quote-updated:${quote.rows[0].id}`,
        ],
      );
      await writeInboxNotification(client, {
        subjectId: booking.rows[0].customer_id,
        eventType: "customer.quote_updated",
        title: "Updated quote to approve",
        body: "Your provider sent an updated quote. Please review and approve it before work starts.",
        bookingId: id.data,
        dedupeKey: `quote-updated:${quote.rows[0].id}`,
      });
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "merchant",
        action: "booking.quote_submitted",
        entityType: "service_booking",
        entityId: id.data,
        metadata: {
          totalPaise:
            input.visitPricePaise + input.laborEstimatePaise + (input.partsEstimatePaise ?? 0),
        },
      });
      return { status: 201, code: "OK", quoteId: quote.rows[0].id };
    });
    if (result.status >= 400)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "JOB_NOT_FOUND"
              ? "This assigned job was not found."
              : "A quote can be submitted for an accepted job that has not started.",
        },
      });
    return response.status(201).json({
      quote: {
        id: result.quoteId,
        bookingId: id.data,
        visitPricePaise: input.visitPricePaise,
        laborEstimatePaise: input.laborEstimatePaise,
        partsEstimatePaise: input.partsEstimatePaise,
        currency: "INR",
        paymentMethod: "cash_on_completion",
        customerApprovalRequired: true,
      },
    });
  }

  async function confirmCodByCustomer(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = codInput.safeParse(request.body);
    if (!id.success || !parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const booking = await client.query<BookingRow>(
        `SELECT ${bookingColumns} FROM service_booking WHERE id = $1 AND customer_id = $2 FOR UPDATE`,
        [id.data, actor.subjectId],
      );
      if (!booking.rows.length) return { status: 404, code: "BOOKING_NOT_FOUND" };
      const current = booking.rows[0];
      if (current.status !== "completed" || !current.merchant_id)
        return { status: 409, code: "BOOKING_STATE_CONFLICT" };
      const quotedTotal =
        Number(current.visit_price_paise) +
        Number(current.labor_estimate_paise) +
        Number(current.parts_estimate_paise ?? 0);
      const payment = await client.query<{ id: string; amount_paise: number; status: string }>(
        `INSERT INTO booking_payment (id, booking_id, amount_paise)
         VALUES ($1, $2, $3)
         ON CONFLICT (booking_id) DO NOTHING
         RETURNING id, amount_paise, status`,
        [randomUUID(), id.data, parsed.data.amountPaidPaise],
      );
      if (!payment.rows.length) {
        const existing = await client.query<{ amount_paise: number; status: string }>(
          "SELECT amount_paise, status FROM booking_payment WHERE booking_id = $1",
          [id.data],
        );
        if (
          existing.rows[0] &&
          Number(existing.rows[0].amount_paise) !== parsed.data.amountPaidPaise
        )
          return { status: 409, code: "PAYMENT_ALREADY_RECORDED" };
        return {
          status: 200,
          code: "OK",
          paymentStatus: existing.rows[0]?.status ?? "customer_confirmed",
          quotedTotal,
        };
      }
      // Invoice is issued from the approved quote terms, not the cash amount,
      // so a short/over payment stays visible instead of rewriting the bill.
      const invoiceNumber = await client.query<{ number: string }>(
        `SELECT 'INV-' || to_char(clock_timestamp(), 'YYYY') || '-' ||
                lpad(nextval('booking_invoice_number_seq')::text, 6, '0') AS number`,
      );
      await client.query(
        `INSERT INTO booking_invoice
           (id, booking_id, invoice_number, visit_price_paise, labor_estimate_paise,
            parts_estimate_paise, total_paise)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (booking_id) DO NOTHING`,
        [
          randomUUID(),
          id.data,
          invoiceNumber.rows[0].number,
          Number(current.visit_price_paise),
          Number(current.labor_estimate_paise),
          current.parts_estimate_paise === null ? null : Number(current.parts_estimate_paise),
          quotedTotal,
        ],
      );
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "customer",
        action: "booking.cod_customer_confirmed",
        entityType: "service_booking",
        entityId: id.data,
        metadata: { amountPaidPaise: parsed.data.amountPaidPaise, quotedTotalPaise: quotedTotal },
      });
      return { status: 201, code: "OK", paymentStatus: "customer_confirmed", quotedTotal };
    });
    if (result.status >= 400)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "BOOKING_NOT_FOUND"
              ? "The booking was not found."
              : "Cash payment can be confirmed once, after completion, for the recorded amount.",
        },
      });
    return response.status(result.status).json({
      payment: {
        bookingId: id.data,
        method: "cash",
        amountPaidPaise: parsed.data.amountPaidPaise,
        quotedTotalPaise: result.quotedTotal,
        status: result.paymentStatus,
      },
    });
  }

  async function confirmCodByMerchant(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    if (!id.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const booking = await client.query<BookingRow>(
        `SELECT ${bookingColumns} FROM service_booking WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
        [id.data, actor.subjectId],
      );
      if (!booking.rows.length) return { status: 404, code: "JOB_NOT_FOUND" };
      // Cash confirmation is only meaningful on a completed booking. In
      // particular a disputed booking's payment is frozen until the dispute
      // closes, even if the customer confirmed cash before disputing.
      if (booking.rows[0].status !== "completed")
        return { status: 409, code: "BOOKING_STATE_CONFLICT" };
      const updated = await client.query<{ status: string }>(
        `UPDATE booking_payment
         SET status = 'confirmed', merchant_confirmed_at = clock_timestamp(),
             updated_at = clock_timestamp()
         WHERE booking_id = $1 AND status = 'customer_confirmed'
         RETURNING status`,
        [id.data],
      );
      if (!updated.rows.length) {
        const existing = await client.query<{ status: string }>(
          "SELECT status FROM booking_payment WHERE booking_id = $1",
          [id.data],
        );
        if (existing.rows[0]?.status === "confirmed") return { status: 200, code: "OK" };
        return { status: 409, code: "PAYMENT_NOT_RECORDED" };
      }
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "merchant",
        action: "booking.cod_merchant_confirmed",
        entityType: "service_booking",
        entityId: id.data,
      });
      return { status: 200, code: "OK" };
    });
    if (result.status !== 200)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "JOB_NOT_FOUND"
              ? "This assigned job was not found."
              : result.code === "BOOKING_STATE_CONFLICT"
                ? "Cash payment can only be confirmed on a completed booking that is not under dispute."
                : "The customer has not confirmed cash payment yet.",
        },
      });
    return response
      .status(200)
      .json({ payment: { bookingId: id.data, method: "cash", status: "confirmed" } });
  }

  async function getInvoice(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    if (!id.success) return invalidInput(response);
    const staff = actor.roles.includes("admin") || actor.roles.includes("support");
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT i.invoice_number, i.visit_price_paise, i.labor_estimate_paise,
                i.parts_estimate_paise, i.total_paise, i.currency, i.tax_status, i.issued_at,
                b.id AS booking_id, s.name AS service_name, m.business_name,
                p.amount_paise AS amount_paid_paise, p.status AS payment_status
         FROM booking_invoice i
         JOIN service_booking b ON b.id = i.booking_id
         JOIN service_catalog s ON s.id = b.service_id
         LEFT JOIN merchant_profile m ON m.subject_id = b.merchant_id
         LEFT JOIN booking_payment p ON p.booking_id = b.id
         WHERE b.id = $1 AND ($2::boolean OR b.customer_id = $3 OR b.merchant_id = $3)`,
        [id.data, staff, actor.subjectId],
      );
      if (!result.rows.length)
        return notFound(response, "INVOICE_NOT_FOUND", "The invoice was not found.");
      return response.status(200).json({ invoice: result.rows[0] });
    } finally {
      client.release();
    }
  }

  async function createDispute(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = disputeInput.safeParse(request.body);
    if (!id.success || !parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const booking = await client.query<BookingRow>(
        `SELECT ${bookingColumns} FROM service_booking
         WHERE id = $1 AND (customer_id = $2 OR merchant_id = $2) FOR UPDATE`,
        [id.data, actor.subjectId],
      );
      if (!booking.rows.length) return { status: 404, code: "BOOKING_NOT_FOUND" };
      const current = booking.rows[0];
      if (!["accepted", "scheduled", "in_progress", "completed"].includes(current.status))
        return { status: 409, code: "DISPUTE_NOT_AVAILABLE" };
      const raisedByRole = current.customer_id === actor.subjectId ? "customer" : "merchant";
      const dispute = await client.query<{ id: string; status: string; created_at: Date }>(
        `INSERT INTO booking_dispute
           (id, booking_id, raised_by, raised_by_role, category, description, previous_booking_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (booking_id) WHERE status IN ('open', 'in_review') DO NOTHING
         RETURNING id, status, created_at`,
        [
          randomUUID(),
          id.data,
          actor.subjectId,
          raisedByRole,
          parsed.data.category,
          parsed.data.description,
          current.status,
        ],
      );
      if (!dispute.rows.length) return { status: 409, code: "DISPUTE_ALREADY_OPEN" };
      await client.query(
        `UPDATE service_booking SET status = 'disputed', updated_at = clock_timestamp(),
           version = version + 1 WHERE id = $1`,
        [id.data],
      );
      // Freeze any recorded cash payment while the dispute is open.
      // merchant_confirmed_at is preserved so resolution can restore the
      // exact pre-dispute payment state (confirmed vs customer_confirmed).
      await client.query(
        `UPDATE booking_payment SET status = 'disputed', updated_at = clock_timestamp()
         WHERE booking_id = $1 AND status IN ('customer_confirmed', 'confirmed')`,
        [id.data],
      );
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: raisedByRole,
        action: "dispute.created",
        entityType: "booking_dispute",
        entityId: dispute.rows[0].id,
        metadata: { bookingId: id.data, category: parsed.data.category },
      });
      return { status: 201, code: "OK", dispute: dispute.rows[0] };
    });
    if (result.status >= 400)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "BOOKING_NOT_FOUND"
              ? "The booking was not found."
              : "A dispute is already open or the booking state does not allow one.",
        },
      });
    return response.status(201).json({ dispute: result.dispute });
  }

  async function listMyDisputes(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const pagination = parsePagination(request);
    if (!pagination) return invalidInput(response);
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT d.id, d.booking_id, d.raised_by_role, d.category, d.description, d.status,
                d.resolution, d.resolved_at, d.created_at, d.updated_at,
                count(*) OVER() AS total_count
         FROM booking_dispute d
         JOIN service_booking b ON b.id = d.booking_id
         WHERE b.customer_id = $1 OR b.merchant_id = $1
         ORDER BY d.created_at DESC, d.id DESC LIMIT $2 OFFSET $3`,
        [actor.subjectId, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        `SELECT count(*)::int AS total FROM booking_dispute d
         JOIN service_booking b ON b.id = d.booking_id
         WHERE b.customer_id = $1 OR b.merchant_id = $1`,
        [actor.subjectId],
      );
      return response.status(200).json(paginated(result.rows, pagination, total));
    } finally {
      client.release();
    }
  }

  async function adminListDisputes(request: Request, response: Response) {
    const pagination = parsePagination(request);
    const status = z
      .enum(["open", "in_review", "resolved", "rejected"])
      .optional()
      .safeParse(request.query.status);
    if (!pagination || !status.success) return invalidInput(response);
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT d.id, d.booking_id, d.raised_by, d.raised_by_role, d.category, d.description,
                d.status, d.previous_booking_status, d.resolution, d.resolved_by, d.resolved_at,
                d.created_at, d.updated_at, count(*) OVER() AS total_count
         FROM booking_dispute d
         WHERE ($1::text IS NULL OR d.status = $1)
         ORDER BY d.created_at DESC, d.id DESC LIMIT $2 OFFSET $3`,
        [status.data ?? null, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        "SELECT count(*)::int AS total FROM booking_dispute WHERE ($1::text IS NULL OR status = $1)",
        [status.data ?? null],
      );
      return response.status(200).json(paginated(result.rows, pagination, total));
    } finally {
      client.release();
    }
  }

  async function resolveDispute(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = disputeResolveInput.safeParse(request.body);
    if (!id.success || !parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const dispute = await client.query<{
        id: string;
        booking_id: string;
        status: string;
        previous_booking_status: string;
      }>(
        `SELECT id, booking_id, status, previous_booking_status
         FROM booking_dispute WHERE id = $1 FOR UPDATE`,
        [id.data],
      );
      if (!dispute.rows.length) return { status: 404, code: "DISPUTE_NOT_FOUND" };
      const current = dispute.rows[0];
      if (!["open", "in_review"].includes(current.status))
        return { status: 409, code: "DISPUTE_CLOSED" };
      const closing = parsed.data.decision !== "in_review";
      // Default on close: restore the exact pre-dispute status. A booking
      // disputed mid-job goes back to accepted/scheduled/in_progress, never
      // silently to completed; completed happens only when it already was
      // completed or support explicitly chooses it. Legacy rows whose
      // previous status cannot be restored need that explicit choice.
      const restorable = ["accepted", "scheduled", "in_progress", "completed", "cancelled"];
      const restored = closing
        ? (parsed.data.bookingStatus ??
          (restorable.includes(current.previous_booking_status)
            ? current.previous_booking_status
            : null))
        : null;
      if (closing && restored === null) return { status: 409, code: "BOOKING_STATE_CONFLICT" };
      if (closing && restored !== null) {
        // Booking first, dispute second: inTransaction commits on return, so
        // the rowcount check must precede every other mutation. If the
        // booking is no longer disputed the dispute stays open untouched.
        // completed_at/cancelled_* are kept consistent with the restored
        // status: set (preserving an original timestamp) only for their own
        // status, cleared otherwise.
        const updatedBooking = await client.query<{ id: string }>(
          `UPDATE service_booking SET status = $2,
               completed_at = CASE WHEN $2 = 'completed'
                 THEN COALESCE(completed_at, clock_timestamp()) ELSE NULL END,
               cancelled_at = CASE WHEN $2 = 'cancelled'
                 THEN COALESCE(cancelled_at, clock_timestamp()) ELSE NULL END,
               cancelled_by = CASE WHEN $2 = 'cancelled'
                 THEN COALESCE(cancelled_by, $3::uuid) ELSE NULL END,
               cancellation_reason = CASE WHEN $2 = 'cancelled'
                 THEN CASE WHEN cancellation_reason = '' THEN 'dispute_resolution'
                           ELSE cancellation_reason END
                 ELSE '' END,
               updated_at = clock_timestamp(), version = version + 1
           WHERE id = $1 AND status = 'disputed'
           RETURNING id`,
          [current.booking_id, restored, actor.subjectId],
        );
        if (!updatedBooking.rows.length) return { status: 409, code: "BOOKING_STATE_CONFLICT" };
        // Payment follows the booking: cancelled keeps the cash record
        // blocked as disputed (merchant confirmation cleared); any other
        // restored status unfreezes it to its pre-dispute state.
        if (restored === "cancelled") {
          await client.query(
            `UPDATE booking_payment SET status = 'disputed', merchant_confirmed_at = NULL,
                 updated_at = clock_timestamp()
             WHERE booking_id = $1`,
            [current.booking_id],
          );
        } else {
          await client.query(
            `UPDATE booking_payment
             SET status = CASE WHEN merchant_confirmed_at IS NOT NULL
                    THEN 'confirmed' ELSE 'customer_confirmed' END,
                 updated_at = clock_timestamp()
             WHERE booking_id = $1 AND status = 'disputed'`,
            [current.booking_id],
          );
        }
      }
      await client.query(
        `UPDATE booking_dispute
         SET status = $2, resolution = $3,
             resolved_by = CASE WHEN $4::boolean THEN $5::uuid ELSE resolved_by END,
             resolved_at = CASE WHEN $4::boolean THEN clock_timestamp() ELSE resolved_at END,
             updated_at = clock_timestamp()
         WHERE id = $1`,
        [id.data, parsed.data.decision, parsed.data.resolution, closing, actor.subjectId],
      );
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: actor.roles.includes("admin") ? "admin" : "support",
        action: closing ? "dispute.closed" : "dispute.in_review",
        entityType: "booking_dispute",
        entityId: id.data,
        metadata: {
          bookingId: current.booking_id,
          decision: parsed.data.decision,
          previousBookingStatus: current.previous_booking_status,
          restoredBookingStatus: restored,
        },
      });
      return { status: 200, code: "OK" };
    });
    if (result.status !== 200)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "DISPUTE_NOT_FOUND"
              ? "The dispute was not found."
              : result.code === "BOOKING_STATE_CONFLICT"
                ? "The booking is no longer in a disputed state, or its previous status cannot be restored automatically. Choose completed or cancelled explicitly."
                : "This dispute is already closed.",
        },
      });
    return response.status(200).json({ dispute: { id: id.data, status: parsed.data.decision } });
  }

  async function assignTechnician(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = assignInput.safeParse(request.body);
    if (!id.success || !parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const booking = await client.query<BookingRow>(
        `SELECT ${bookingColumns} FROM service_booking WHERE id = $1 AND merchant_id = $2 FOR UPDATE`,
        [id.data, actor.subjectId],
      );
      if (!booking.rows.length) return { status: 404, code: "JOB_NOT_FOUND" };
      if (!["accepted", "scheduled", "in_progress"].includes(booking.rows[0].status))
        return { status: 409, code: "JOB_STATE_CONFLICT" };
      const technician = await client.query<{ id: string; display_name: string }>(
        `SELECT id, display_name FROM technician_profile
         WHERE id = $1 AND merchant_id = $2 AND active = true FOR SHARE`,
        [parsed.data.technicianId, actor.subjectId],
      );
      if (!technician.rows.length) return { status: 404, code: "TECHNICIAN_NOT_FOUND" };
      await client.query(
        `UPDATE service_booking SET technician_id = $2, technician_accepted_at = NULL, updated_at = clock_timestamp(),
           version = version + 1 WHERE id = $1 AND merchant_id = $3`,
        [id.data, parsed.data.technicianId, actor.subjectId],
      );
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "merchant",
        action: "booking.technician_assigned",
        entityType: "service_booking",
        entityId: id.data,
        metadata: { technicianId: parsed.data.technicianId },
      });
      return { status: 200, code: "OK", technician: technician.rows[0] };
    });
    if (result.status !== 200)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "TECHNICIAN_NOT_FOUND"
              ? "Choose one of your active technicians."
              : result.code === "JOB_NOT_FOUND"
                ? "This assigned job was not found."
                : "A technician can be assigned to an accepted or in-progress job.",
        },
      });
    return response.status(200).json({ booking: { id: id.data, technician: result.technician } });
  }

  async function technicianListJobs(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const pagination = parsePagination(request);
    if (!pagination) return invalidInput(response);
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT b.id, b.status, b.scheduled_at, b.visit_price_paise, b.labor_estimate_paise,
                b.parts_estimate_paise, b.currency, b.payment_method, b.created_at,
                s.name AS service_name, a.label AS address_label, a.address_text, a.locality,
                a.latitude, a.longitude, m.business_name, count(*) OVER() AS total_count
         FROM service_booking b
         JOIN technician_profile t ON t.id = b.technician_id AND t.subject_id = $1 AND t.active = true
         JOIN service_catalog s ON s.id = b.service_id
         JOIN customer_address a ON a.id = b.address_id AND a.customer_id = b.customer_id
         JOIN merchant_profile m ON m.subject_id = b.merchant_id
         WHERE b.status IN ('accepted', 'scheduled', 'in_progress', 'completed', 'disputed')
         ORDER BY b.scheduled_at ASC NULLS LAST, b.created_at DESC, b.id DESC
         LIMIT $2 OFFSET $3`,
        [actor.subjectId, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        `SELECT count(*)::int AS total FROM service_booking b
         JOIN technician_profile t ON t.id = b.technician_id AND t.subject_id = $1 AND t.active = true
         WHERE b.status IN ('accepted', 'scheduled', 'in_progress', 'completed', 'disputed')`,
        [actor.subjectId],
      );
      return response.status(200).json(paginated(result.rows, pagination, total));
    } finally {
      client.release();
    }
  }

  async function technicianStartJob(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    if (!id.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const booking = await client.query<
        BookingRow & {
          customer_quote_accepted_at: Date | null;
          customer_accepted_quote_hash: Buffer | null;
          currency: string;
          payment_method: string;
        }
      >(
        `SELECT b.id, b.customer_id, b.merchant_id, b.service_id, b.status, b.scheduled_at,
                b.visit_price_paise, b.labor_estimate_paise, b.parts_estimate_paise, b.dispatch_round,
                b.customer_quote_accepted_at, b.customer_accepted_quote_hash, b.currency, b.payment_method
         FROM service_booking b
         JOIN technician_profile t ON t.id = b.technician_id AND t.subject_id = $2 AND t.active = true
         WHERE b.id = $1 FOR UPDATE OF b`,
        [id.data, actor.subjectId],
      );
      if (!booking.rows.length) return { status: 404, code: "JOB_NOT_FOUND" };
      const current = booking.rows[0];
      if (current.status === "in_progress") return { status: 200, code: "OK" };
      if (current.status !== "accepted") return { status: 409, code: "JOB_STATE_CONFLICT" };
      // A suspended/rejected merchant's jobs must not start through the
      // technician path either (merchant start and technician quote already
      // enforce this).
      const merchant = await client.query<{ verification_status: string }>(
        "SELECT verification_status FROM merchant_profile WHERE subject_id = $1 FOR SHARE",
        [current.merchant_id],
      );
      if (merchant.rows[0]?.verification_status !== "verified")
        return { status: 403, code: "MERCHANT_NOT_ELIGIBLE" };
      if (
        !current.customer_quote_accepted_at ||
        !current.customer_accepted_quote_hash?.equals(bookingQuoteHash(current))
      )
        return { status: 409, code: "CUSTOMER_QUOTE_NOT_APPROVED" };
      await client.query(
        `UPDATE service_booking SET status = 'in_progress', updated_at = clock_timestamp(),
           version = version + 1 WHERE id = $1 AND status = 'accepted'`,
        [id.data],
      );
      await client.query(
        `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
         VALUES ($1, 'customer.booking_in_progress', $2, $3::jsonb, $4)
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          randomUUID(),
          id.data,
          JSON.stringify({ bookingId: id.data }),
          `booking-in-progress:${id.data}`,
        ],
      );
      await writeInboxNotification(client, {
        subjectId: current.customer_id,
        eventType: "customer.booking_in_progress",
        title: "Your service has started",
        body: "The technician has started work on your booking.",
        bookingId: id.data,
        dedupeKey: `booking-in-progress:${id.data}`,
      });
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "technician",
        action: "booking.started",
        entityType: "service_booking",
        entityId: id.data,
      });
      return { status: 200, code: "OK" };
    });
    if (result.status !== 200)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "JOB_NOT_FOUND"
              ? "This assigned job was not found."
              : result.code === "MERCHANT_NOT_ELIGIBLE"
                ? "This provider is not currently eligible to start work."
                : result.code === "CUSTOMER_QUOTE_NOT_APPROVED"
                  ? "Wait for the customer to approve the current quote before starting."
                  : "Only an accepted job can be started.",
        },
      });
    return response.status(200).json({ job: { id: id.data, status: "in_progress" } });
  }

  type TechnicianBookingRow = BookingRow & {
    technician_accepted_at: Date | null;
    technician_id: string | null;
  };

  async function assignedBooking(
    client: Parameters<Parameters<typeof inTransaction>[1]>[0],
    bookingId: string,
    subjectId: string,
  ) {
    return client.query<TechnicianBookingRow>(
      `SELECT b.id, b.customer_id, b.merchant_id, b.service_id, b.status, b.scheduled_at,
              b.visit_price_paise, b.labor_estimate_paise, b.parts_estimate_paise, b.dispatch_round,
              b.technician_accepted_at, b.technician_id
       FROM service_booking b
       JOIN technician_profile t ON t.id = b.technician_id AND t.subject_id = $2 AND t.active = true
       WHERE b.id = $1 FOR UPDATE OF b`,
      [bookingId, subjectId],
    );
  }

  async function technicianAcceptJob(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    if (!id.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const booking = await assignedBooking(client, id.data, actor.subjectId);
      if (!booking.rows.length) return { status: 404, code: "JOB_NOT_FOUND" };
      const current = booking.rows[0];
      if (!["accepted", "scheduled"].includes(current.status))
        return { status: 409, code: "JOB_STATE_CONFLICT" };
      if (current.technician_accepted_at) return { status: 200, code: "ALREADY_ACCEPTED" };
      await client.query(
        `UPDATE service_booking SET technician_accepted_at = clock_timestamp(),
           updated_at = clock_timestamp(), version = version + 1 WHERE id = $1`,
        [id.data],
      );
      await writeInboxNotification(client, {
        subjectId: current.customer_id,
        eventType: "customer.technician_accepted",
        title: "Technician confirmed",
        body: "The assigned technician confirmed your booking.",
        bookingId: id.data,
        dedupeKey: `technician-accepted:${id.data}:${current.technician_id ?? actor.subjectId}`,
      });
      if (current.merchant_id)
        await writeInboxNotification(client, {
          subjectId: current.merchant_id,
          eventType: "merchant.technician_accepted",
          title: "Technician accepted a job",
          body: "The assigned technician confirmed the booking.",
          bookingId: id.data,
          dedupeKey: `technician-accepted:${id.data}:${current.technician_id ?? actor.subjectId}`,
        });
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "technician",
        action: "booking.technician_accepted",
        entityType: "service_booking",
        entityId: id.data,
      });
      return { status: 200, code: "OK" };
    });
    if (result.status !== 200)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "JOB_NOT_FOUND"
              ? "This assigned job was not found."
              : "Only an accepted or scheduled assigned job can be confirmed.",
        },
      });
    return response
      .status(200)
      .json({ job: { id: id.data, technicianAccepted: true, status: "accepted" } });
  }

  async function technicianSubmitQuote(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = quoteInput.safeParse(request.body);
    if (!id.success || !parsed.success) return invalidInput(response);
    const input = parsed.data;
    const result = await inTransaction(pool, async (client) => {
      const booking = await assignedBooking(client, id.data, actor.subjectId);
      if (!booking.rows.length) return { status: 404, code: "JOB_NOT_FOUND", quoteId: null };
      const current = booking.rows[0];
      // Mirrors the merchant quote rules: accepted job, verified merchant,
      // supersede prior quote, and clear customer consent for re-approval.
      if (current.status !== "accepted" || !current.merchant_id)
        return { status: 409, code: "JOB_STATE_CONFLICT", quoteId: null };
      const profile = await client.query<{ verification_status: string }>(
        "SELECT verification_status FROM merchant_profile WHERE subject_id = $1 FOR SHARE",
        [current.merchant_id],
      );
      if (profile.rows[0]?.verification_status !== "verified")
        return { status: 403, code: "MERCHANT_NOT_ELIGIBLE", quoteId: null };
      await client.query(
        "UPDATE booking_quote SET status = 'superseded' WHERE booking_id = $1 AND status = 'submitted'",
        [id.data],
      );
      const quote = await client.query<{ id: string }>(
        `INSERT INTO booking_quote
           (id, booking_id, merchant_id, visit_price_paise, labor_estimate_paise, parts_estimate_paise, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          randomUUID(),
          id.data,
          current.merchant_id,
          input.visitPricePaise,
          input.laborEstimatePaise,
          input.partsEstimatePaise,
          input.note,
        ],
      );
      await client.query(
        `UPDATE service_booking
         SET visit_price_paise = $2, labor_estimate_paise = $3, parts_estimate_paise = $4,
             customer_quote_accepted_at = NULL, customer_accepted_quote_hash = NULL,
             updated_at = clock_timestamp(), version = version + 1
         WHERE id = $1 AND status = 'accepted'`,
        [id.data, input.visitPricePaise, input.laborEstimatePaise, input.partsEstimatePaise],
      );
      await client.query(
        `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
         VALUES ($1, 'customer.quote_updated', $2, $3::jsonb, $4)
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          randomUUID(),
          id.data,
          JSON.stringify({ bookingId: id.data }),
          `quote-updated:${quote.rows[0].id}`,
        ],
      );
      await writeInboxNotification(client, {
        subjectId: current.customer_id,
        eventType: "customer.quote_updated",
        title: "Updated quote to approve",
        body: "Your provider sent an updated quote. Please review and approve it before work starts.",
        bookingId: id.data,
        dedupeKey: `quote-updated:${quote.rows[0].id}`,
      });
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "technician",
        action: "booking.quote_submitted",
        entityType: "service_booking",
        entityId: id.data,
        metadata: {
          totalPaise:
            input.visitPricePaise + input.laborEstimatePaise + (input.partsEstimatePaise ?? 0),
          merchantId: current.merchant_id,
        },
      });
      return { status: 201, code: "OK", quoteId: quote.rows[0].id };
    });
    if (result.status >= 400)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "JOB_NOT_FOUND"
              ? "This assigned job was not found."
              : "A quote can be submitted for an accepted job that has not started.",
        },
      });
    return response.status(201).json({
      quote: {
        id: result.quoteId,
        bookingId: id.data,
        visitPricePaise: input.visitPricePaise,
        laborEstimatePaise: input.laborEstimatePaise,
        partsEstimatePaise: input.partsEstimatePaise,
        currency: "INR",
        paymentMethod: "cash_on_completion",
        customerApprovalRequired: true,
      },
    });
  }

  async function technicianCompleteJob(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    if (!id.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const booking = await assignedBooking(client, id.data, actor.subjectId);
      if (!booking.rows.length) return { status: 404, code: "JOB_NOT_FOUND" };
      const current = booking.rows[0];
      if (current.status === "completed") return { status: 200, code: "ALREADY_COMPLETED" };
      if (current.status !== "in_progress") return { status: 409, code: "JOB_STATE_CONFLICT" };
      await client.query(
        `UPDATE service_booking
         SET status = 'completed', completed_at = clock_timestamp(),
             updated_at = clock_timestamp(), version = version + 1
         WHERE id = $1 AND status = 'in_progress'`,
        [id.data],
      );
      await client.query(
        `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
         VALUES ($1, 'customer.booking_completed', $2, $3::jsonb, $4)
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          randomUUID(),
          id.data,
          JSON.stringify({ bookingId: id.data, merchantId: current.merchant_id }),
          `booking-technician-completed:${id.data}`,
        ],
      );
      await writeInboxNotification(client, {
        subjectId: current.customer_id,
        eventType: "customer.booking_completed",
        title: "Service completed",
        body: "Please confirm completion, pay in cash, and review your provider.",
        bookingId: id.data,
        dedupeKey: `booking-technician-completed:${id.data}`,
      });
      if (current.merchant_id)
        await writeInboxNotification(client, {
          subjectId: current.merchant_id,
          eventType: "merchant.booking_completed",
          title: "Job completed by technician",
          body: "The assigned technician marked the job completed.",
          bookingId: id.data,
          dedupeKey: `booking-technician-completed:${id.data}`,
        });
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "technician",
        action: "booking.technician_completed",
        entityType: "service_booking",
        entityId: id.data,
      });
      return { status: 200, code: "OK" };
    });
    if (result.status !== 200)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "JOB_NOT_FOUND"
              ? "This assigned job was not found."
              : "Only a started job can be marked completed.",
        },
      });
    return response.status(200).json({ job: { id: id.data, status: "completed" } });
  }

  return {
    cancelByCustomer,
    cancelByMerchant,
    reschedule,
    reportNoShow,
    submitQuote,
    confirmCodByCustomer,
    confirmCodByMerchant,
    getInvoice,
    createDispute,
    listMyDisputes,
    adminListDisputes,
    resolveDispute,
    assignTechnician,
    technicianListJobs,
    technicianStartJob,
    technicianAcceptJob,
    technicianSubmitQuote,
    technicianCompleteJob,
  };
}
