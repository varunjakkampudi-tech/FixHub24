import { createHash, randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { Pool, QueryResultRow } from "pg";
import { z } from "zod";

import { actorOf, authRequired, invalidInput, notFound, type Actor } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { capacityEligibleJoinSql } from "./capacity.js";
import { inTransaction } from "./database.js";
import { eligibleCandidates } from "./marketplace.js";
import { writeBookingCustomerNotification, writeInboxNotification } from "./notifications.js";

/**
 * Customer data export and rebook handlers.
 *
 * Both handlers are subject-scoped: every query is constrained to the
 * signed-in actor, so another customer's rows can never be read or cloned.
 * Route wiring must still apply the session + customer-role middleware, the
 * same way the other customer handlers are mounted.
 */

const auditRoles = new Set(["customer", "merchant", "technician", "support", "admin"]);

function auditRole(actor: Actor): string {
  if (actor.roles.includes("customer")) return "customer";
  return actor.roles.find((role) => auditRoles.has(role)) ?? "customer";
}

const scheduledTime = z.string().datetime({ offset: true });

const rebookInput = z
  .object({
    // scheduledFor is the rebook field name; scheduledAt is accepted as an
    // alias because that is what createBooking uses.
    scheduledFor: scheduledTime.optional(),
    scheduledAt: scheduledTime.optional(),
    note: z
      .string()
      .trim()
      .max(2000)
      .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]*$/u)
      .optional(),
    addressId: z.string().uuid().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.scheduledFor === undefined ||
      value.scheduledAt === undefined ||
      Date.parse(value.scheduledFor) === Date.parse(value.scheduledAt),
    "Provide only one scheduled time",
  )
  .refine((value) => {
    const scheduled = value.scheduledFor ?? value.scheduledAt;
    if (!scheduled) return true;
    const instant = Date.parse(scheduled);
    return instant >= Date.now() + 10 * 60_000 && instant <= Date.now() + 90 * 24 * 60 * 60_000;
  }, "Choose a time at least ten minutes from now and within ninety days");

type Candidate = {
  merchant_id: string;
  business_name: string;
  visit_price_paise: number | string;
  labor_from_paise: number | string;
  latitude: number | string | null;
  longitude: number | string | null;
  service_radius_km: number | string;
};

function numberOrNull(value: number | string | null): number | null {
  return value === null ? null : Number(value);
}

export function createCustomerDataHandlers(
  pool: Pick<Pool, "connect">,
  options: { offerTtlMinutes?: number } = {},
) {
  const offerTtlMinutes = options.offerTtlMinutes ?? 15;

  /**
   * GET own data export. Explicit column lists only: session/login secrets,
   * quote hashes, encrypted phone material, idempotency hashes and other
   * users' identifiers are never selected. Merchant business names are
   * included because the customer already sees them on their bookings.
   */
  async function exportData(_request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const exportedAt = new Date();
    const result = await inTransaction(pool, async (client) => {
      // One consistent snapshot across all sections, with the audit row
      // committed alongside it.
      await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const profile = await client.query(
        `SELECT id, email_normalized, display_name, locale, status,
                email_verified_at, created_at, updated_at
         FROM identity_subject WHERE id = $1`,
        [actor.subjectId],
      );
      if (!profile.rows.length) return null;
      const roles = await client.query<{ role: string }>(
        "SELECT role FROM identity_role WHERE subject_id = $1 ORDER BY role",
        [actor.subjectId],
      );
      // Soft-deleted addresses are the customer's own history, so they are
      // exported too, marked with deleted_at.
      const addresses = await client.query(
        `SELECT id, label, address_text AS address, locality, latitude, longitude,
                created_at, updated_at, deleted_at
         FROM customer_address WHERE customer_id = $1
         ORDER BY created_at ASC, id ASC`,
        [actor.subjectId],
      );
      const bookings = await client.query(
        `SELECT b.id, b.service_id, s.slug AS service_slug, s.name AS service_name,
                s.category AS service_category, b.address_id, m.business_name,
                b.status, b.scheduled_at, b.customer_note, b.visit_price_paise,
                b.labor_estimate_paise, b.parts_estimate_paise, b.currency,
                b.payment_method, b.customer_quote_accepted_at, b.cancelled_at,
                b.cancellation_reason, b.reschedule_count, b.no_show_reported_at,
                b.completed_at, b.created_at, b.updated_at
         FROM service_booking b
         JOIN service_catalog s ON s.id = b.service_id
         LEFT JOIN merchant_profile m ON m.subject_id = b.merchant_id
         WHERE b.customer_id = $1
         ORDER BY b.created_at ASC, b.id ASC`,
        [actor.subjectId],
      );
      const reviews = await client.query(
        `SELECT r.id, r.booking_id, s.name AS service_name, m.business_name,
                r.rating, r.comment, r.created_at
         FROM booking_review r
         JOIN service_booking b ON b.id = r.booking_id AND b.customer_id = r.customer_id
         JOIN service_catalog s ON s.id = b.service_id
         LEFT JOIN merchant_profile m ON m.subject_id = r.merchant_id
         WHERE r.customer_id = $1
         ORDER BY r.created_at ASC, r.id ASC`,
        [actor.subjectId],
      );
      const supportTickets = await client.query(
        `SELECT id, booking_id, subject, description, status, response_text,
                version, created_at, updated_at
         FROM support_ticket WHERE subject_id = $1
         ORDER BY created_at ASC, id ASC`,
        [actor.subjectId],
      );
      const supportResponses = await client.query(
        `SELECT r.id, r.ticket_id, r.response_text, r.status, r.version, r.created_at
         FROM support_ticket_response r
         JOIN support_ticket t ON t.id = r.ticket_id
         WHERE t.subject_id = $1
         ORDER BY r.created_at ASC, r.id ASC`,
        [actor.subjectId],
      );

      // Newer personal records (chat, photos, favourites, notifications,
      // disputes, WhatsApp contact state) are part of the customer's data
      // too. Explicit columns only: no storage keys, push endpoints/secrets,
      // encrypted phone material, or other subjects' identifiers.
      const chatMessages = await client.query(
        `SELECT id, booking_id, sender_role, body, created_at
         FROM booking_chat_message WHERE sender_id = $1
         ORDER BY created_at ASC, id ASC`,
        [actor.subjectId],
      );
      const bookingPhotos = await client.query(
        `SELECT p.id, p.booking_id, p.content_type, p.byte_size,
                p.original_filename, p.created_at,
                (p.uploaded_by = $1) AS uploaded_by_you
         FROM booking_photo p
         JOIN service_booking b ON b.id = p.booking_id
         WHERE p.uploaded_by = $1 OR b.customer_id = $1
         ORDER BY p.created_at ASC, p.id ASC`,
        [actor.subjectId],
      );
      const favouriteMerchants = await client.query(
        `SELECT f.merchant_id, m.business_name, f.created_at
         FROM customer_favourite_merchant f
         JOIN merchant_profile m ON m.subject_id = f.merchant_id
         WHERE f.customer_id = $1 ORDER BY f.created_at ASC, f.merchant_id ASC`,
        [actor.subjectId],
      );
      const favouriteServices = await client.query(
        `SELECT f.service_id, s.slug AS service_slug, s.name AS service_name, f.created_at
         FROM customer_favourite_service f
         JOIN service_catalog s ON s.id = f.service_id
         WHERE f.customer_id = $1 ORDER BY f.created_at ASC, f.service_id ASC`,
        [actor.subjectId],
      );
      const notifications = await client.query(
        `SELECT id, event_type, title, body, booking_id, read_at, created_at
         FROM user_notification WHERE subject_id = $1
         ORDER BY created_at ASC, id ASC`,
        [actor.subjectId],
      );
      const disputes = await client.query(
        `SELECT id, booking_id, category, description, status, resolution,
                resolved_at, created_at, updated_at
         FROM booking_dispute WHERE raised_by = $1
         ORDER BY created_at ASC, id ASC`,
        [actor.subjectId],
      );
      const whatsappContact = await client.query(
        `SELECT phone_last_four, phone_verified_at, consent_granted_at,
                consent_policy_version, consent_revoked_at, updated_at
         FROM whatsapp_contact WHERE subject_id = $1`,
        [actor.subjectId],
      );

      const profileRow = profile.rows[0] as Record<string, unknown>;
      const responsesByTicket = new Map<string, unknown[]>();
      for (const row of supportResponses.rows as Array<Record<string, unknown>>) {
        const { ticket_id: ticketId, ...rest } = row;
        const list = responsesByTicket.get(String(ticketId)) ?? [];
        list.push(rest);
        responsesByTicket.set(String(ticketId), list);
      }
      const body = {
        exportedAt: exportedAt.toISOString(),
        formatVersion: 2,
        profile: {
          id: profileRow.id,
          email: profileRow.email_normalized,
          displayName: profileRow.display_name,
          locale: profileRow.locale,
          status: profileRow.status,
          emailVerifiedAt: profileRow.email_verified_at,
          createdAt: profileRow.created_at,
          updatedAt: profileRow.updated_at,
          roles: roles.rows.map((row) => row.role),
        },
        addresses: (addresses.rows as Array<Record<string, unknown>>).map((row) => ({
          ...row,
          latitude: numberOrNull(row.latitude as number | string | null),
          longitude: numberOrNull(row.longitude as number | string | null),
        })),
        bookings: (bookings.rows as Array<Record<string, unknown>>).map((row) => ({
          ...row,
          visit_price_paise: Number(row.visit_price_paise),
          labor_estimate_paise: Number(row.labor_estimate_paise),
          parts_estimate_paise: numberOrNull(row.parts_estimate_paise as number | string | null),
        })),
        reviews: reviews.rows,
        supportTickets: (supportTickets.rows as Array<Record<string, unknown>>).map((row) => ({
          ...row,
          responses: responsesByTicket.get(String(row.id)) ?? [],
        })),
        chatMessages: chatMessages.rows,
        bookingPhotos: bookingPhotos.rows,
        favouriteMerchants: favouriteMerchants.rows,
        favouriteServices: favouriteServices.rows,
        notifications: notifications.rows,
        disputes: disputes.rows,
        whatsappContact: whatsappContact.rows[0] ?? null,
      };
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: auditRole(actor),
        action: "customer.data_exported",
        entityType: "identity_subject",
        entityId: actor.subjectId,
        metadata: {
          addresses: body.addresses.length,
          bookings: body.bookings.length,
          reviews: body.reviews.length,
          supportTickets: body.supportTickets.length,
          chatMessages: body.chatMessages.length,
          bookingPhotos: body.bookingPhotos.length,
          notifications: body.notifications.length,
          disputes: body.disputes.length,
        },
      });
      return body;
    });
    if (!result) return notFound(response, "PROFILE_NOT_FOUND", "The profile was not found.");
    const filename = `fixhub24-data-export-${exportedAt.toISOString().slice(0, 10)}.json`;
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    return response.status(200).json(result);
  }

  /**
   * POST /customer/bookings/:id/rebook
   *
   * Clones service, address and note from an owned completed/cancelled
   * booking (note/address/time may be overridden in the body) and then runs
   * the same dispatch as createBooking: active service, owned non-deleted
   * address, eligible verified providers within radius, cheapest price
   * snapshot, booking in 'offered' state, one offer + outbox event + inbox
   * notification per eligible provider, and the customer request.created
   * event. Requires an Idempotency-Key, like createBooking.
   */
  async function rebook(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = rebookInput.safeParse(request.body ?? {});
    if (!id.success || !parsed.success) return invalidInput(response);
    const idempotencyKey = request.get("Idempotency-Key");
    if (!idempotencyKey || !/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
      return response.status(400).json({
        error: {
          code: "IDEMPOTENCY_KEY_REQUIRED",
          message: "Provide a valid Idempotency-Key header.",
        },
      });
    }
    const scheduled = parsed.data.scheduledFor ?? parsed.data.scheduledAt;
    const payload = {
      sourceBookingId: id.data,
      scheduledFor: scheduled ? new Date(scheduled).toISOString() : null,
      note: parsed.data.note ?? null,
      addressId: parsed.data.addressId ?? null,
    };
    const requestHash = createHash("sha256").update(JSON.stringify(payload)).digest();
    const routeKey = `POST:/api/v1/customer/bookings/${id.data}/rebook`;
    const result = await inTransaction(pool, async (client) => {
      const releaseReservation = () =>
        client.query(
          "DELETE FROM request_idempotency WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
          [actor.subjectId, routeKey, idempotencyKey],
        );
      const reservation = await client.query(
        `INSERT INTO request_idempotency (subject_id, route_key, idempotency_key, request_hash)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING idempotency_key`,
        [actor.subjectId, routeKey, idempotencyKey, requestHash],
      );
      if (!reservation.rows.length) {
        const previous = await client.query<{
          request_hash: Buffer;
          response_body: QueryResultRow;
        }>(
          `SELECT request_hash, response_body FROM request_idempotency
           WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3 FOR UPDATE`,
          [actor.subjectId, routeKey, idempotencyKey],
        );
        if (!previous.rows.length || !previous.rows[0].request_hash.equals(requestHash)) {
          return {
            status: 409,
            body: {
              error: {
                code: "IDEMPOTENCY_KEY_REUSED",
                message: "Use a new key for a different request.",
              },
            },
          };
        }
        if (previous.rows[0].response_body)
          return { status: 200, body: previous.rows[0].response_body };
        return {
          status: 409,
          body: {
            error: {
              code: "REQUEST_IN_PROGRESS",
              message: "A request with this key is still being processed.",
            },
          },
        };
      }

      const source = await client.query<{
        service_id: string;
        address_id: string;
        customer_note: string;
        status: string;
      }>(
        `SELECT service_id, address_id, customer_note, status
         FROM service_booking WHERE id = $1 AND customer_id = $2 FOR SHARE`,
        [id.data, actor.subjectId],
      );
      if (!source.rows.length) {
        await releaseReservation();
        return {
          status: 404,
          body: { error: { code: "BOOKING_NOT_FOUND", message: "The booking was not found." } },
        };
      }
      // Only a finished booking can be rebooked; an active one would create
      // a duplicate live request for the same job.
      if (source.rows[0].status !== "completed" && source.rows[0].status !== "cancelled") {
        await releaseReservation();
        return {
          status: 409,
          body: {
            error: {
              code: "BOOKING_NOT_REBOOKABLE",
              message: "Only a completed or cancelled booking can be rebooked.",
            },
          },
        };
      }

      const addressId = payload.addressId ?? source.rows[0].address_id;
      const address = await client.query<{
        latitude: number | string | null;
        longitude: number | string | null;
      }>(
        "SELECT latitude, longitude FROM customer_address WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL",
        [addressId, actor.subjectId],
      );
      if (!address.rows.length) {
        await releaseReservation();
        return {
          status: 404,
          body: {
            error: { code: "ADDRESS_NOT_FOUND", message: "Choose one of your saved addresses." },
          },
        };
      }
      const service = await client.query<{ id: string; name: string }>(
        "SELECT id, name FROM service_catalog WHERE id = $1 AND active = true",
        [source.rows[0].service_id],
      );
      if (!service.rows.length) {
        await releaseReservation();
        return {
          status: 404,
          body: { error: { code: "SERVICE_NOT_FOUND", message: "Choose an active service." } },
        };
      }

      const candidates = await client.query<Candidate>(
        `SELECT m.subject_id AS merchant_id, m.business_name, m.latitude, m.longitude, m.service_radius_km,
                ms.visit_price_paise, ms.labor_from_paise
         FROM merchant_profile m
         JOIN merchant_service ms ON ms.merchant_id = m.subject_id AND ms.active = true
         ${capacityEligibleJoinSql("$2::timestamptz")}
         WHERE ms.service_id = $1 AND m.verification_status = 'verified' AND m.accepting_jobs = true
           AND m.subject_id <> $3
         ORDER BY m.business_name`,
        [source.rows[0].service_id, payload.scheduledFor, actor.subjectId],
      );
      const eligible = eligibleCandidates(
        candidates.rows,
        address.rows[0].latitude !== null && address.rows[0].longitude !== null
          ? {
              latitude: Number(address.rows[0].latitude),
              longitude: Number(address.rows[0].longitude),
            }
          : null,
      );
      if (!eligible.length) {
        await releaseReservation();
        return {
          status: 409,
          body: {
            error: {
              code: "NO_ELIGIBLE_PROVIDER",
              message: "No verified provider is currently available for this service and location.",
            },
          },
        };
      }

      const cheapest = eligible.reduce((best, candidate) =>
        Number(candidate.visit_price_paise) + Number(candidate.labor_from_paise) <
        Number(best.visit_price_paise) + Number(best.labor_from_paise)
          ? candidate
          : best,
      );
      const bookingId = randomUUID();
      const note = payload.note ?? source.rows[0].customer_note;
      await client.query(
        `INSERT INTO service_booking
          (id, customer_id, service_id, address_id, status, scheduled_at, customer_note, visit_price_paise, labor_estimate_paise)
         VALUES ($1, $2, $3, $4, 'offered', $5, $6, $7, $8)`,
        [
          bookingId,
          actor.subjectId,
          source.rows[0].service_id,
          addressId,
          payload.scheduledFor,
          note,
          Number(cheapest.visit_price_paise),
          Number(cheapest.labor_from_paise),
        ],
      );
      for (const candidate of eligible) {
        const offerId = randomUUID();
        await client.query(
          `INSERT INTO booking_offer (id, booking_id, merchant_id, visit_price_paise, labor_price_paise, expires_at)
           VALUES ($1, $2, $3, $4, $5, clock_timestamp() + ($6::int * interval '1 minute'))`,
          [
            offerId,
            bookingId,
            candidate.merchant_id,
            Number(candidate.visit_price_paise),
            Number(candidate.labor_from_paise),
            offerTtlMinutes,
          ],
        );
        await client.query(
          `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
           VALUES ($1, 'merchant.booking_offer', $2, $3::jsonb, $4)`,
          [
            randomUUID(),
            bookingId,
            JSON.stringify({
              bookingId,
              offerId,
              merchantId: candidate.merchant_id,
              serviceId: source.rows[0].service_id,
            }),
            `booking-offer:${offerId}`,
          ],
        );
        await writeInboxNotification(client, {
          subjectId: candidate.merchant_id,
          eventType: "merchant.booking_offer",
          title: "New service request",
          body: "A new booking request is waiting for your response.",
          bookingId,
          dedupeKey: `booking-offer:${offerId}`,
        });
      }
      await client.query(
        `INSERT INTO transactional_outbox (id, event_type, aggregate_id, payload, idempotency_key)
         VALUES ($1, 'request.created', $2, '{}'::jsonb, $3)`,
        [randomUUID(), bookingId, `request-created:${bookingId}`],
      );
      await writeBookingCustomerNotification(client, {
        eventType: "request.created",
        title: "Request received",
        body: "We are matching your request with local providers.",
        bookingId,
        dedupeKey: `request-created:${bookingId}`,
      });
      const body = {
        booking: {
          id: bookingId,
          sourceBookingId: id.data,
          serviceId: source.rows[0].service_id,
          serviceName: service.rows[0].name,
          addressId,
          scheduledAt: payload.scheduledFor,
          status: "offered",
          paymentMethod: "cash_on_completion",
          currency: "INR",
          estimate: {
            visitPaise: Number(cheapest.visit_price_paise),
            laborFromPaise: Number(cheapest.labor_from_paise),
            totalFromPaise: Number(cheapest.visit_price_paise) + Number(cheapest.labor_from_paise),
          },
          eligibleProviderCandidates: eligible.length,
          notificationStatus: "not_dispatched",
          notice:
            "Request and eligible offers are saved. WhatsApp delivery is attempted asynchronously only when enabled and permitted; an accepted offer in FixHub24 confirms assignment.",
          createdAt: new Date().toISOString(),
        },
      };
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: auditRole(actor),
        action: "booking.rebooked",
        entityType: "service_booking",
        entityId: bookingId,
        metadata: {
          sourceBookingId: id.data,
          serviceId: source.rows[0].service_id,
          offers: eligible.length,
        },
      });
      await client.query(
        "UPDATE request_idempotency SET response_body = $4 WHERE subject_id = $1 AND route_key = $2 AND idempotency_key = $3",
        [actor.subjectId, routeKey, idempotencyKey, JSON.stringify(body)],
      );
      return { status: 201, body };
    });
    return response.status(result.status).json(result.body);
  }

  return { exportData, rebook };
}
