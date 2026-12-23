import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";

import { actorOf, authRequired, conflict, invalidInput, notFound, type Actor } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";
import { pageTotal, paginated, parsePagination } from "./pagination.js";

/**
 * In-app booking chat (migration 015): text messages scoped to one booking,
 * exchanged only between that booking's customer and its assigned merchant /
 * assigned technician. Membership is resolved from service_booking on every
 * request, so reassignment revokes access immediately. A booking the actor
 * does not participate in is indistinguishable from a missing one (404);
 * nothing about the thread, its participants, or its existence leaks.
 *
 * Wire behind requireSession (any of customer/merchant/technician; the
 * handler re-checks that the session role matches how the actor participates
 * in this booking), e.g.
 *   GET  /api/v1/bookings/:bookingId/chat/messages?limit=&offset=
 *   POST /api/v1/bookings/:bookingId/chat/messages          { body }
 *   POST /api/v1/bookings/:bookingId/chat/read
 *   GET  /api/v1/bookings/:bookingId/chat/unread-count
 *   GET  /api/v1/chat/unread-count                          (all bookings)
 */

export const CHAT_MESSAGE_MAX_LENGTH = 2000;

/** Statuses in which a new message may be sent (a provider is assigned). */
const SENDABLE_STATUSES = new Set([
  "accepted",
  "scheduled",
  "in_progress",
  "completed",
  "disputed",
]);

const idInput = z.string().uuid();
const messageInput = z
  .object({
    body: z
      .string()
      .trim()
      .min(1)
      .max(CHAT_MESSAGE_MAX_LENGTH)
      .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]*$/u),
  })
  .strict();

type ParticipantRole = "customer" | "merchant" | "technician";

type BookingRow = {
  id: string;
  status: string;
  customer_id: string;
  merchant_id: string | null;
  technician_subject_id: string | null;
};

type MessageRow = {
  id: string;
  booking_id: string;
  sender_id: string;
  sender_role: ParticipantRole;
  body: string;
  created_at: Date | string;
  total_count?: number | string;
};

/**
 * How the actor participates in this booking, or null when they do not.
 * The matching session role is required too: an identity that is the
 * booking's customer but signed in without the customer role fails closed
 * ("forbidden") rather than chatting under the wrong hat. An identity that
 * somehow fills two slots resolves to the first slot whose role it holds.
 */
function participantRole(booking: BookingRow, actor: Actor): ParticipantRole | "forbidden" | null {
  const slots: Array<[ParticipantRole, string | null]> = [
    ["customer", booking.customer_id],
    ["merchant", booking.merchant_id],
    ["technician", booking.technician_subject_id],
  ];
  const mine = slots.filter(([, subjectId]) => subjectId === actor.subjectId);
  if (!mine.length) return null;
  const held = mine.find(([role]) => actor.roles.includes(role));
  return held ? held[0] : "forbidden";
}

async function loadBooking(
  client: PoolClient,
  bookingId: string,
  lock = false,
): Promise<BookingRow | undefined> {
  const result = await client.query<BookingRow>(
    `SELECT b.id, b.status, b.customer_id, b.merchant_id,
            t.subject_id AS technician_subject_id
     FROM service_booking b
     LEFT JOIN technician_profile t
       ON t.id = b.technician_id AND t.active = true
     WHERE b.id = $1${lock ? " FOR SHARE OF b" : ""}`,
    [bookingId],
  );
  return result.rows[0];
}

function bookingNotFound(response: Response) {
  return notFound(response, "BOOKING_NOT_FOUND", "That booking was not found.");
}

function forbidden(response: Response) {
  return response.status(403).json({
    error: { code: "FORBIDDEN", message: "This account cannot use chat for that booking." },
  });
}

/** Sender identity stays private: role + mine is all the other side needs. */
function messageItem(row: MessageRow, actor: Actor) {
  return {
    id: row.id,
    bookingId: row.booking_id,
    senderRole: row.sender_role,
    mine: row.sender_id === actor.subjectId,
    body: row.body,
    createdAt: row.created_at,
  };
}

const UNREAD_COUNT_SQL = `SELECT count(*)::int AS unread_count
     FROM booking_chat_message m
     LEFT JOIN booking_chat_read r
       ON r.booking_id = m.booking_id AND r.subject_id = $2
     WHERE m.booking_id = $1 AND m.sender_id <> $2
       AND (r.last_read_at IS NULL OR m.created_at > r.last_read_at)`;

export function createBookingChatHandlers(
  pool: Pick<Pool, "connect">,
  onMessage?: (event: { bookingId: string; senderId: string; recipientIds: string[] }) => void,
) {
  /**
   * Shared gate for the per-booking handlers: actor, booking id shape, and
   * participant membership, in that order, before any thread data is read.
   */
  function gate(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return { error: authRequired(response) };
    const parsed = idInput.safeParse(request.params.bookingId ?? request.params.id);
    if (!parsed.success) return { error: invalidInput(response) };
    return { actor, bookingId: parsed.data };
  }

  async function listBookingChatMessages(request: Request, response: Response) {
    const gated = gate(request, response);
    if ("error" in gated) return gated.error;
    const pagination = parsePagination(request);
    if (!pagination) return invalidInput(response);
    const client = await pool.connect();
    try {
      const booking = await loadBooking(client, gated.bookingId);
      const role = booking ? participantRole(booking, gated.actor) : null;
      if (!booking || role === null) return bookingNotFound(response);
      if (role === "forbidden") return forbidden(response);
      // Oldest first, so offset pages walk the thread in reading order and
      // the newest page is offset = total - limit.
      const result = await client.query<MessageRow>(
        `SELECT id, booking_id, sender_id, sender_role, body, created_at,
                count(*) OVER() AS total_count
         FROM booking_chat_message
         WHERE booking_id = $1
         ORDER BY created_at ASC, id ASC
         LIMIT $2 OFFSET $3`,
        [gated.bookingId, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        "SELECT count(*)::int AS total FROM booking_chat_message WHERE booking_id = $1",
        [gated.bookingId],
      );
      const page = paginated(result.rows, pagination, total);
      response.setHeader("Cache-Control", "no-store");
      return response.status(200).json({
        items: page.items.map((row) => messageItem(row, gated.actor)),
        pagination: page.pagination,
        bookingStatus: booking.status,
        canSend: SENDABLE_STATUSES.has(booking.status) && booking.merchant_id !== null,
      });
    } finally {
      client.release();
    }
  }

  async function postBookingChatMessage(request: Request, response: Response) {
    const gated = gate(request, response);
    if ("error" in gated) return gated.error;
    const parsed = messageInput.safeParse(request.body);
    if (!parsed.success)
      return invalidInput(
        response,
        `Write a message between 1 and ${CHAT_MESSAGE_MAX_LENGTH} characters.`,
      );
    const { actor, bookingId } = gated;
    type PostResult =
      | { status: 201; row: MessageRow; recipientIds: string[] }
      | { status: 403; code: string; message: string }
      | { status: 404 }
      | { status: 409; message: string };
    const result: PostResult = await inTransaction(pool, async (client) => {
      // Lock the booking row so a concurrent reassignment/cancellation
      // cannot slip between the membership check and the insert.
      const booking = await loadBooking(client, bookingId, true);
      const role = booking ? participantRole(booking, actor) : null;
      if (!booking || role === null) return { status: 404 as const };
      if (role === "forbidden")
        return {
          status: 403 as const,
          code: "FORBIDDEN",
          message: "This account cannot use chat for that booking.",
        };
      if (booking.merchant_id === null || !SENDABLE_STATUSES.has(booking.status))
        return {
          status: 409 as const,
          message:
            booking.status === "cancelled"
              ? "Chat is closed because this booking was cancelled."
              : "Chat opens once a provider is assigned to this booking.",
        };
      // Serialize against account deletion, as favourites/support do: no new
      // private records for an identity that is no longer active.
      const identity = await client.query<{ status: string }>(
        "SELECT status FROM identity_subject WHERE id = $1 FOR SHARE",
        [actor.subjectId],
      );
      if (identity.rows[0]?.status !== "active")
        return {
          status: 403 as const,
          code: "ACCOUNT_UNAVAILABLE",
          message: "This account cannot send messages.",
        };
      const inserted = await client.query<MessageRow>(
        `INSERT INTO booking_chat_message (id, booking_id, sender_id, sender_role, body)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, booking_id, sender_id, sender_role, body, created_at`,
        [randomUUID(), bookingId, actor.subjectId, role, parsed.data.body],
      );
      // Audit the send, never the content: length and role are enough to
      // reconstruct who messaged when without copying private text.
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: role,
        action: "booking.chat_message_sent",
        entityType: "service_booking",
        entityId: bookingId,
        metadata: { senderRole: role, bodyLength: parsed.data.body.length },
      });
      const recipientIds = [
        booking.customer_id,
        booking.merchant_id,
        booking.technician_subject_id,
      ].filter((id): id is string => Boolean(id) && id !== actor.subjectId);
      return { status: 201 as const, row: inserted.rows[0], recipientIds };
    });
    response.setHeader("Cache-Control", "no-store");
    if (result.status === 404) return bookingNotFound(response);
    if (result.status === 403)
      return response.status(403).json({ error: { code: result.code, message: result.message } });
    if (result.status === 409) return conflict(response, "CHAT_NOT_AVAILABLE", result.message);
    onMessage?.({ bookingId, senderId: actor.subjectId, recipientIds: result.recipientIds });
    return response.status(201).json({ item: messageItem(result.row, actor) });
  }

  async function markBookingChatRead(request: Request, response: Response) {
    const gated = gate(request, response);
    if ("error" in gated) return gated.error;
    const { actor, bookingId } = gated;
    const result = await inTransaction(pool, async (client) => {
      const booking = await loadBooking(client, bookingId, true);
      const role = booking ? participantRole(booking, actor) : null;
      if (!booking || role === null) return { status: 404 as const };
      if (role === "forbidden") return { status: 403 as const };
      const read = await client.query<{ last_read_at: Date | string }>(
        `INSERT INTO booking_chat_read (booking_id, subject_id, last_read_at)
         VALUES ($1, $2, clock_timestamp())
         ON CONFLICT (booking_id, subject_id)
         DO UPDATE SET last_read_at = GREATEST(booking_chat_read.last_read_at, EXCLUDED.last_read_at)
         RETURNING last_read_at`,
        [bookingId, actor.subjectId],
      );
      // Counted after the upsert, so a message that landed concurrently is
      // reported honestly instead of a hard-coded zero. No audit row: read
      // receipts are high-volume, low-value, and already stored above.
      const unread = await client.query<{ unread_count: number | string }>(UNREAD_COUNT_SQL, [
        bookingId,
        actor.subjectId,
      ]);
      return {
        status: 200 as const,
        readAt: read.rows[0].last_read_at,
        unreadCount: Number(unread.rows[0]?.unread_count ?? 0),
      };
    });
    response.setHeader("Cache-Control", "no-store");
    if (result.status === 404) return bookingNotFound(response);
    if (result.status === 403) return forbidden(response);
    return response
      .status(200)
      .json({ bookingId, readAt: result.readAt, unreadCount: result.unreadCount });
  }

  async function getBookingChatUnreadCount(request: Request, response: Response) {
    const gated = gate(request, response);
    if ("error" in gated) return gated.error;
    const client = await pool.connect();
    try {
      const booking = await loadBooking(client, gated.bookingId);
      const role = booking ? participantRole(booking, gated.actor) : null;
      if (!booking || role === null) return bookingNotFound(response);
      if (role === "forbidden") return forbidden(response);
      const unread = await client.query<{ unread_count: number | string }>(UNREAD_COUNT_SQL, [
        gated.bookingId,
        gated.actor.subjectId,
      ]);
      response.setHeader("Cache-Control", "no-store");
      return response.status(200).json({
        bookingId: gated.bookingId,
        unreadCount: Number(unread.rows[0]?.unread_count ?? 0),
      });
    } finally {
      client.release();
    }
  }

  /** Total unread across every booking the actor participates in (badges). */
  async function getChatUnreadCount(_request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const client = await pool.connect();
    try {
      const unread = await client.query<{ unread_count: number | string }>(
        `SELECT count(*)::int AS unread_count
         FROM booking_chat_message m
         JOIN service_booking b ON b.id = m.booking_id
         LEFT JOIN technician_profile t
           ON t.id = b.technician_id AND t.active = true
         LEFT JOIN booking_chat_read r
           ON r.booking_id = m.booking_id AND r.subject_id = $1
         WHERE m.sender_id <> $1
           AND (r.last_read_at IS NULL OR m.created_at > r.last_read_at)
           AND ((b.customer_id = $1 AND $2) OR (b.merchant_id = $1 AND $3)
                OR (t.subject_id = $1 AND $4))`,
        [
          actor.subjectId,
          actor.roles.includes("customer"),
          actor.roles.includes("merchant"),
          actor.roles.includes("technician"),
        ],
      );
      response.setHeader("Cache-Control", "no-store");
      return response.status(200).json({ unreadCount: Number(unread.rows[0]?.unread_count ?? 0) });
    } finally {
      client.release();
    }
  }

  return {
    listBookingChatMessages,
    postBookingChatMessage,
    markBookingChatRead,
    getBookingChatUnreadCount,
    getChatUnreadCount,
  };
}
