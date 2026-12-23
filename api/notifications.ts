import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";

import { actorOf, authRequired, conflict, invalidInput, notFound } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";
import { pageTotal, paginated, parsePagination } from "./pagination.js";

export type InboxNotification = {
  subjectId: string;
  eventType: string;
  title: string;
  body?: string;
  bookingId?: string | null;
  /** Same key as the paired outbox event where one exists; makes retries no-ops. */
  dedupeKey?: string;
};

/**
 * Write one inbox row inside the caller's transaction, alongside the
 * transactional_outbox event that drives provider delivery. Titles/bodies
 * must stay free of addresses, phones, emails, and other personal data.
 */
export async function writeInboxNotification(
  client: PoolClient,
  notification: InboxNotification,
): Promise<void> {
  await client.query(
    `INSERT INTO user_notification (id, subject_id, event_type, title, body, booking_id, dedupe_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (subject_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
    [
      randomUUID(),
      notification.subjectId,
      notification.eventType,
      notification.title,
      notification.body ?? "",
      notification.bookingId ?? null,
      notification.dedupeKey ?? null,
    ],
  );
}

/** Inbox row for the customer who owns a booking (resolves customer_id in SQL). */
export async function writeBookingCustomerNotification(
  client: PoolClient,
  notification: Omit<InboxNotification, "subjectId"> & { bookingId: string },
): Promise<void> {
  await client.query(
    `INSERT INTO user_notification (id, subject_id, event_type, title, body, booking_id, dedupe_key)
     SELECT $1, customer_id, $2, $3, $4, id, $5 FROM service_booking WHERE id = $6
     ON CONFLICT (subject_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
    [
      randomUUID(),
      notification.eventType,
      notification.title,
      notification.body ?? "",
      notification.dedupeKey ?? null,
      notification.bookingId,
    ],
  );
}

const preferenceInput = z
  .object({
    emailEnabled: z.boolean(),
    whatsappEnabled: z.boolean(),
  })
  .strict();

type PreferenceRow = {
  email_enabled: boolean;
  whatsapp_enabled: boolean;
  whatsapp_verified: boolean;
  whatsapp_consent_active: boolean;
};

function preferenceResponse(row: PreferenceRow) {
  return {
    emailEnabled: row.email_enabled,
    // A stored toggle never overrides a missing/revoked WhatsApp consent.
    whatsappEnabled: row.whatsapp_enabled && row.whatsapp_consent_active,
    whatsappVerified: row.whatsapp_verified,
    whatsappConsentActive: row.whatsapp_consent_active,
  };
}

const preferenceColumns = `
  COALESCE(p.email_enabled, true) AS email_enabled,
  COALESCE(p.whatsapp_enabled, false) AS whatsapp_enabled,
  (w.phone_verified_at IS NOT NULL) AS whatsapp_verified,
  (w.subject_id IS NOT NULL AND w.phone_verified_at IS NOT NULL
    AND w.consent_revoked_at IS NULL) AS whatsapp_consent_active`;

export function createNotificationHandlers(pool: Pick<Pool, "connect">) {
  async function listNotifications(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const pagination = parsePagination(request);
    const unreadOnly = z.enum(["true", "false"]).optional().safeParse(request.query.unreadOnly);
    if (!pagination || !unreadOnly.success) return invalidInput(response);
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT id, event_type, title, body, booking_id, read_at, created_at,
                count(*) OVER() AS total_count,
                (SELECT count(*)::int FROM user_notification
                  WHERE subject_id = $1 AND read_at IS NULL) AS unread_count
         FROM user_notification
         WHERE subject_id = $1 AND ($2::boolean = false OR read_at IS NULL)
         ORDER BY created_at DESC, id DESC LIMIT $3 OFFSET $4`,
        [actor.subjectId, unreadOnly.data === "true", pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        `SELECT count(*)::int AS total FROM user_notification
         WHERE subject_id = $1 AND ($2::boolean = false OR read_at IS NULL)`,
        [actor.subjectId, unreadOnly.data === "true"],
      );
      const page = paginated(
        (result.rows as Array<Record<string, unknown>>).map(
          ({ unread_count: _unreadCount, ...row }) => row,
        ),
        pagination,
        total,
      );
      // The unread subquery rides on page rows; an empty page (offset beyond
      // the end, or unreadOnly with only read items) must not report 0 unread.
      let unreadCount =
        result.rows.length > 0
          ? Number((result.rows[0] as { unread_count: number }).unread_count)
          : 0;
      if (result.rows.length === 0) {
        const unread = await client.query<{ unread_count: number }>(
          "SELECT count(*)::int AS unread_count FROM user_notification WHERE subject_id = $1 AND read_at IS NULL",
          [actor.subjectId],
        );
        unreadCount = Number(unread.rows[0]?.unread_count ?? 0);
      }
      return response.status(200).json({ ...page, unreadCount });
    } finally {
      client.release();
    }
  }

  async function markNotificationRead(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    if (!id.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const updated = await client.query<{ id: string; read_at: Date }>(
        `UPDATE user_notification
         SET read_at = COALESCE(read_at, clock_timestamp())
         WHERE id = $1 AND subject_id = $2
         RETURNING id, read_at`,
        [id.data, actor.subjectId],
      );
      if (!updated.rows.length) return null;
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: actor.roles[0] ?? "customer",
        action: "notification.read",
        entityType: "user_notification",
        entityId: id.data,
      });
      return updated.rows[0];
    });
    if (!result)
      return notFound(response, "NOTIFICATION_NOT_FOUND", "The notification was not found.");
    return response.status(200).json({ notification: result });
  }

  async function getPreferences(_request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const client = await pool.connect();
    try {
      const result = await client.query<PreferenceRow>(
        `SELECT ${preferenceColumns}
         FROM identity_subject s
         LEFT JOIN notification_preference p ON p.subject_id = s.id
         LEFT JOIN whatsapp_contact w ON w.subject_id = s.id
         WHERE s.id = $1`,
        [actor.subjectId],
      );
      if (!result.rows.length)
        return notFound(response, "ACCOUNT_NOT_FOUND", "The account was not found.");
      return response.status(200).json({ preferences: preferenceResponse(result.rows[0]) });
    } finally {
      client.release();
    }
  }

  async function putPreferences(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const parsed = preferenceInput.safeParse(request.body);
    if (!parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const consent = await client.query<{ consent_active: boolean; verified: boolean }>(
        `SELECT (phone_verified_at IS NOT NULL AND consent_revoked_at IS NULL) AS consent_active,
                (phone_verified_at IS NOT NULL) AS verified
         FROM whatsapp_contact WHERE subject_id = $1 FOR SHARE`,
        [actor.subjectId],
      );
      const consentActive = consent.rows[0]?.consent_active === true;
      const whatsappVerified = consent.rows[0]?.verified === true;
      if (parsed.data.whatsappEnabled && !consentActive) return { status: 409 as const, row: null };
      const saved = await client.query<PreferenceRow>(
        `INSERT INTO notification_preference (subject_id, email_enabled, whatsapp_enabled)
         VALUES ($1, $2, $3)
         ON CONFLICT (subject_id) DO UPDATE
           SET email_enabled = EXCLUDED.email_enabled,
               whatsapp_enabled = EXCLUDED.whatsapp_enabled,
               updated_at = clock_timestamp()
         RETURNING email_enabled, whatsapp_enabled,
                   $5::boolean AS whatsapp_verified,
                   $4::boolean AS whatsapp_consent_active`,
        [
          actor.subjectId,
          parsed.data.emailEnabled,
          parsed.data.whatsappEnabled,
          consentActive,
          whatsappVerified,
        ],
      );
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: actor.roles[0] ?? "customer",
        action: "notification_preferences.updated",
        entityType: "notification_preference",
        entityId: actor.subjectId,
        metadata: {
          emailEnabled: parsed.data.emailEnabled,
          whatsappEnabled: parsed.data.whatsappEnabled,
        },
      });
      return { status: 200 as const, row: saved.rows[0] };
    });
    if (result.status === 409 || !result.row)
      return conflict(
        response,
        "WHATSAPP_CONSENT_REQUIRED",
        "Verify your WhatsApp number and grant consent before enabling WhatsApp notifications.",
      );
    return response.status(200).json({ preferences: preferenceResponse(result.row) });
  }

  return { listNotifications, markNotificationRead, getPreferences, putPreferences };
}
