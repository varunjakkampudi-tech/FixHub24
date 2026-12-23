import type { Request, Response } from "express";
import type { Pool } from "pg";
import { z } from "zod";

import { actorOf, authRequired, invalidInput, notFound } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";

const profileInput = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[^\u0000-\u001f\u007f-\u009f]+$/u)
      .nullable()
      .optional(),
    locale: z.enum(["en-IN", "te-IN"]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update");

const addressPatchInput = z
  .object({
    label: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[^\u0000-\u001f\u007f-\u009f]+$/u)
      .optional(),
    address: z
      .string()
      .trim()
      .min(5)
      .max(500)
      .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]*$/u)
      .optional(),
    locality: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .regex(/^[^\u0000-\u001f\u007f-\u009f]+$/u)
      .optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update")
  .refine(
    (value) => (value.latitude === undefined) === (value.longitude === undefined),
    "Latitude and longitude must be updated together",
  )
  .refine(
    (value) => (value.latitude === null) === (value.longitude === null),
    "Latitude and longitude must both be set or both be cleared",
  );

type ProfileRow = {
  id: string;
  email_normalized: string;
  display_name: string | null;
  locale: string;
  status: string;
  created_at: Date;
  updated_at: Date;
};

function profileResponse(row: ProfileRow) {
  return {
    id: row.id,
    email: row.email_normalized,
    displayName: row.display_name,
    locale: row.locale,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const profileColumns = "id, email_normalized, display_name, locale, status, created_at, updated_at";
const addressColumns =
  "id, label, address_text AS address, locality, latitude, longitude, created_at, updated_at";

function addressResponse(row: Record<string, unknown>) {
  return {
    ...row,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
  };
}

export function createCustomerHandlers(pool: Pick<Pool, "connect">) {
  async function getProfile(_request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const client = await pool.connect();
    try {
      const result = await client.query<ProfileRow>(
        `SELECT ${profileColumns} FROM identity_subject WHERE id = $1`,
        [actor.subjectId],
      );
      if (!result.rows.length)
        return notFound(response, "PROFILE_NOT_FOUND", "The profile was not found.");
      return response.status(200).json({ profile: profileResponse(result.rows[0]) });
    } finally {
      client.release();
    }
  }

  async function updateProfile(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const parsed = profileInput.safeParse(request.body);
    if (!parsed.success) return invalidInput(response);
    const input = parsed.data;
    const result = await inTransaction(pool, async (client) => {
      const updated = await client.query<ProfileRow>(
        `UPDATE identity_subject SET
           display_name = CASE WHEN $2::boolean THEN $3 ELSE display_name END,
           locale = COALESCE($4, locale),
           updated_at = clock_timestamp()
         WHERE id = $1
         RETURNING ${profileColumns}`,
        [
          actor.subjectId,
          input.displayName !== undefined,
          input.displayName ?? null,
          input.locale ?? null,
        ],
      );
      if (!updated.rows.length) return null;
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: actor.roles[0] ?? "customer",
        action: "profile.updated",
        entityType: "identity_subject",
        entityId: actor.subjectId,
        metadata: {
          displayNameChanged: input.displayName !== undefined,
          locale: input.locale ?? null,
        },
      });
      return updated.rows[0];
    });
    if (!result) return notFound(response, "PROFILE_NOT_FOUND", "The profile was not found.");
    return response.status(200).json({ profile: profileResponse(result) });
  }

  async function updateAddress(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = addressPatchInput.safeParse(request.body);
    if (!id.success || !parsed.success) return invalidInput(response);
    const input = parsed.data;
    const result = await inTransaction(pool, async (client) => {
      const updated = await client.query(
        `UPDATE customer_address SET
           label = COALESCE($3, label),
           address_text = COALESCE($4, address_text),
           locality = COALESCE($5, locality),
           latitude = CASE WHEN $6::boolean THEN $7 ELSE latitude END,
           longitude = CASE WHEN $6::boolean THEN $8 ELSE longitude END,
           updated_at = clock_timestamp()
         WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL
         RETURNING ${addressColumns}`,
        [
          id.data,
          actor.subjectId,
          input.label ?? null,
          input.address ?? null,
          input.locality ?? null,
          input.latitude !== undefined,
          input.latitude ?? null,
          input.longitude ?? null,
        ],
      );
      if (!updated.rows.length) return null;
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: actor.roles[0] ?? "customer",
        action: "customer.address_updated",
        entityType: "customer_address",
        entityId: id.data,
        metadata: { fields: Object.keys(input).join(",") },
      });
      return updated.rows[0] as Record<string, unknown>;
    });
    if (!result)
      return notFound(response, "ADDRESS_NOT_FOUND", "Choose one of your saved addresses.");
    return response.status(200).json({ item: addressResponse(result) });
  }

  async function deleteAddress(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    if (!id.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      // Soft delete: bookings referencing this address keep working, and the
      // address disappears from the owner's saved list and new bookings.
      const deleted = await client.query<{ referenced: boolean }>(
        `UPDATE customer_address a
         SET deleted_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE a.id = $1 AND a.customer_id = $2 AND a.deleted_at IS NULL
         RETURNING EXISTS (
           SELECT 1 FROM service_booking b WHERE b.address_id = a.id
         ) AS referenced`,
        [id.data, actor.subjectId],
      );
      if (!deleted.rows.length) return null;
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: actor.roles[0] ?? "customer",
        action: "customer.address_deleted",
        entityType: "customer_address",
        entityId: id.data,
        metadata: { referencedByBooking: deleted.rows[0].referenced === true },
      });
      return deleted.rows[0];
    });
    if (!result)
      return notFound(response, "ADDRESS_NOT_FOUND", "Choose one of your saved addresses.");
    return response
      .status(200)
      .json({ item: { id: id.data, deleted: true, referencedByBooking: result.referenced } });
  }

  return { getProfile, updateProfile, updateAddress, deleteAddress };
}
