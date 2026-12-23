import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { Pool } from "pg";
import { z } from "zod";

import { actorOf, authRequired, conflict, invalidInput, notFound } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";
import { pageTotal, paginated, parsePagination } from "./pagination.js";

const categories = ["electrician", "plumbing", "ac", "appliance"] as const;
const phoneSchema = z.string().regex(/^\+[1-9]\d{7,14}$/);
const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());

const applicationInput = z
  .object({
    businessName: z.string().trim().min(2).max(120),
    contactPhone: phoneSchema.optional(),
    serviceCategories: z.array(z.enum(categories)).min(1).max(4),
    locality: z.string().trim().min(2).max(120),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    serviceRadiusKm: z.number().min(0.5).max(100).default(5),
  })
  .strict()
  .refine(
    (value) => (value.latitude === undefined) === (value.longitude === undefined),
    "Latitude and longitude must be provided together",
  );

const decisionInput = z
  .object({
    decision: z.enum(["approve", "reject"]),
    note: z.string().trim().max(2000).default(""),
  })
  .strict()
  .refine((value) => value.decision === "approve" || value.note.length >= 5, {
    message: "A rejection reason is required",
  });

const roleInput = z
  .object({
    subjectId: z.string().uuid(),
    role: z.enum(["customer", "merchant", "technician", "support", "admin"]),
  })
  .strict();

const profileInput = z
  .object({
    businessName: z.string().trim().min(2).max(120).optional(),
    publicPhone: phoneSchema.nullable().optional(),
    acceptingJobs: z.boolean().optional(),
    serviceRadiusKm: z.number().min(0.5).max(100).optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update")
  .refine(
    (value) =>
      (value.latitude === undefined && value.longitude === undefined) ||
      (value.latitude !== undefined && value.longitude !== undefined),
    "Latitude and longitude must be updated together",
  );

const merchantServiceInput = z
  .object({
    serviceId: z.string().uuid(),
    visitPricePaise: z.number().int().min(0).max(100_000_000),
    laborFromPaise: z.number().int().min(0).max(100_000_000),
    active: z.boolean().default(true),
  })
  .strict()
  .refine((value) => value.laborFromPaise >= value.visitPricePaise, {
    message: "Labor-from price must be at least the visit price",
  });

const technicianInput = z
  .object({
    displayName: z.string().trim().min(2).max(80),
    email: emailSchema.optional(),
    phone: phoneSchema.optional(),
    serviceCategories: z.array(z.enum(categories)).max(4).default([]),
  })
  .strict();

const technicianUpdateInput = z
  .object({
    displayName: z.string().trim().min(2).max(80).optional(),
    phone: phoneSchema.nullable().optional(),
    serviceCategories: z.array(z.enum(categories)).max(4).optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update");

const applicationFields = `id, subject_id, business_name, contact_phone, service_categories,
  locality, latitude, longitude, service_radius_km, status, review_note,
  reviewed_by, reviewed_at, created_at, updated_at`;
const technicianFields = `id, merchant_id, subject_id, invited_email_normalized AS invited_email,
  display_name, phone_e164 AS phone, service_categories, active, created_at, updated_at`;

export function createOnboardingHandlers(pool: Pick<Pool, "connect">) {
  async function submitApplication(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const parsed = applicationInput.safeParse(request.body);
    if (!parsed.success) return invalidInput(response);
    const input = parsed.data;
    const result = await inTransaction(pool, async (client) => {
      const identity = await client.query<{ status: string }>(
        "SELECT status FROM identity_subject WHERE id = $1 FOR SHARE",
        [actor.subjectId],
      );
      if (identity.rows[0]?.status !== "active")
        return {
          status: 403,
          body: { error: { code: "ACCOUNT_UNAVAILABLE", message: "This account cannot apply." } },
        };
      const existingProfile = await client.query(
        "SELECT subject_id FROM merchant_profile WHERE subject_id = $1",
        [actor.subjectId],
      );
      if (existingProfile.rows.length)
        return {
          status: 409,
          body: {
            error: {
              code: "MERCHANT_PROFILE_EXISTS",
              message: "This account already has a merchant profile.",
            },
          },
        };
      const inserted = await client.query(
        `INSERT INTO merchant_application
           (id, subject_id, business_name, contact_phone, service_categories, locality,
            latitude, longitude, service_radius_km)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (subject_id) WHERE status = 'pending' DO NOTHING
         RETURNING ${applicationFields}`,
        [
          randomUUID(),
          actor.subjectId,
          input.businessName,
          input.contactPhone ?? null,
          [...new Set(input.serviceCategories)],
          input.locality,
          input.latitude ?? null,
          input.longitude ?? null,
          input.serviceRadiusKm,
        ],
      );
      if (!inserted.rows.length)
        return {
          status: 409,
          body: {
            error: {
              code: "APPLICATION_PENDING",
              message: "An application is already awaiting review.",
            },
          },
        };
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "customer",
        action: "merchant_application.submitted",
        entityType: "merchant_application",
        entityId: inserted.rows[0].id,
        metadata: { locality: input.locality },
      });
      return { status: 201, body: { application: inserted.rows[0] } };
    });
    return response.status(result.status).json(result.body);
  }

  async function getMyApplication(_request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT ${applicationFields} FROM merchant_application
         WHERE subject_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [actor.subjectId],
      );
      return response.status(200).json({ application: result.rows[0] ?? null });
    } finally {
      client.release();
    }
  }

  async function withdrawApplication(_request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const result = await inTransaction(pool, async (client) => {
      const updated = await client.query<{ id: string }>(
        `UPDATE merchant_application SET status = 'withdrawn', updated_at = clock_timestamp()
         WHERE subject_id = $1 AND status = 'pending' RETURNING id`,
        [actor.subjectId],
      );
      if (!updated.rows.length) return null;
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "customer",
        action: "merchant_application.withdrawn",
        entityType: "merchant_application",
        entityId: updated.rows[0].id,
      });
      return updated.rows[0].id;
    });
    if (!result)
      return conflict(response, "NO_PENDING_APPLICATION", "No pending application to withdraw.");
    return response.status(200).json({ application: { id: result, status: "withdrawn" } });
  }

  async function adminListApplications(request: Request, response: Response) {
    const pagination = parsePagination(request);
    const status = z
      .enum(["pending", "approved", "rejected", "withdrawn"])
      .optional()
      .safeParse(request.query.status);
    if (!pagination || !status.success) return invalidInput(response);
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT ${applicationFields}, count(*) OVER() AS total_count
         FROM merchant_application
         WHERE ($1::text IS NULL OR status = $1)
         ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
        [status.data ?? null, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        "SELECT count(*)::int AS total FROM merchant_application WHERE ($1::text IS NULL OR status = $1)",
        [status.data ?? null],
      );
      return response.status(200).json(paginated(result.rows, pagination, total));
    } finally {
      client.release();
    }
  }

  async function adminDecideApplication(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = decisionInput.safeParse(request.body);
    if (!id.success || !parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const application = await client.query<{
        id: string;
        subject_id: string;
        business_name: string;
        contact_phone: string | null;
        latitude: string | null;
        longitude: string | null;
        service_radius_km: string;
        status: string;
      }>(
        `SELECT id, subject_id, business_name, contact_phone, latitude, longitude,
                service_radius_km, status
         FROM merchant_application WHERE id = $1 FOR UPDATE`,
        [id.data],
      );
      if (!application.rows.length)
        return {
          status: 404,
          body: {
            error: { code: "APPLICATION_NOT_FOUND", message: "The application was not found." },
          },
        };
      const current = application.rows[0];
      if (current.status !== "pending")
        return {
          status: 409,
          body: {
            error: {
              code: "APPLICATION_DECIDED",
              message: "This application was already decided.",
            },
          },
        };
      const approved = parsed.data.decision === "approve";
      await client.query(
        `UPDATE merchant_application
         SET status = $2, review_note = $3, reviewed_by = $4,
             reviewed_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE id = $1 AND status = 'pending'`,
        [id.data, approved ? "approved" : "rejected", parsed.data.note, actor.subjectId],
      );
      if (approved) {
        // Approval creates the verified profile but does not start dispatch:
        // the merchant must set services/prices and enable accepting_jobs.
        await client.query(
          `INSERT INTO merchant_profile
             (subject_id, business_name, public_phone, verification_status, accepting_jobs,
              service_radius_km, latitude, longitude, application_id)
           VALUES ($1, $2, $3, 'verified', false, $4, $5, $6, $7)
           ON CONFLICT (subject_id) DO UPDATE
             SET business_name = EXCLUDED.business_name,
                 verification_status = 'verified',
                 application_id = EXCLUDED.application_id,
                 updated_at = clock_timestamp()`,
          [
            current.subject_id,
            current.business_name,
            current.contact_phone,
            current.service_radius_km,
            current.latitude,
            current.longitude,
            id.data,
          ],
        );
        await client.query(
          `INSERT INTO identity_role (subject_id, role, granted_by) VALUES ($1, 'merchant', $2)
           ON CONFLICT (subject_id, role) DO NOTHING`,
          [current.subject_id, actor.subjectId],
        );
      }
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "admin",
        action: approved ? "merchant_application.approved" : "merchant_application.rejected",
        entityType: "merchant_application",
        entityId: id.data,
        metadata: { applicantId: current.subject_id },
      });
      return {
        status: 200,
        body: { application: { id: id.data, status: approved ? "approved" : "rejected" } },
      };
    });
    return response.status(result.status).json(result.body);
  }

  async function adminSetMerchantVerification(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const merchantId = z.string().uuid().safeParse(request.params.id);
    const parsed = z
      .object({
        verificationStatus: z.enum(["verified", "suspended", "rejected"]),
        note: z.string().trim().max(500).default(""),
      })
      .strict()
      .safeParse(request.body);
    if (!merchantId.success || !parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const updated = await client.query<{ subject_id: string }>(
        `UPDATE merchant_profile
         SET verification_status = $2,
             accepting_jobs = CASE WHEN $2 = 'verified' THEN accepting_jobs ELSE false END,
             updated_at = clock_timestamp()
         WHERE subject_id = $1 RETURNING subject_id`,
        [merchantId.data, parsed.data.verificationStatus],
      );
      if (!updated.rows.length) return null;
      if (parsed.data.verificationStatus !== "verified") {
        // SKIP LOCKED, as on the pause paths: an in-flight acceptance holds
        // its offer row and waits on this profile row, so waiting on that
        // offer here would deadlock. The acceptance rechecks verification
        // under the profile lock and fails cleanly instead.
        await client.query(
          `UPDATE booking_offer SET status = 'cancelled', responded_at = clock_timestamp()
           WHERE id IN (
             SELECT id FROM booking_offer
             WHERE merchant_id = $1 AND status = 'pending'
             FOR UPDATE SKIP LOCKED
           )`,
          [merchantId.data],
        );
      }
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "admin",
        action: "merchant.verification_changed",
        entityType: "merchant_profile",
        entityId: merchantId.data,
        // Audit metadata must never carry free text (it is exported); the
        // note itself is not stored, only that one was supplied.
        metadata: {
          verificationStatus: parsed.data.verificationStatus,
          noteSupplied: parsed.data.note.length > 0,
        },
      });
      return merchantId.data;
    });
    if (!result) return notFound(response, "MERCHANT_NOT_FOUND", "The merchant was not found.");
    return response
      .status(200)
      .json({ merchant: { id: result, verificationStatus: parsed.data.verificationStatus } });
  }

  async function adminGrantRole(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const parsed = roleInput.safeParse(request.body);
    if (!parsed.success) return invalidInput(response);
    const result = await inTransaction(pool, async (client) => {
      const subject = await client.query<{ status: string }>(
        "SELECT status FROM identity_subject WHERE id = $1 FOR SHARE",
        [parsed.data.subjectId],
      );
      if (!subject.rows.length) return { status: 404, code: "SUBJECT_NOT_FOUND" };
      if (subject.rows[0].status !== "active") return { status: 409, code: "ACCOUNT_UNAVAILABLE" };
      const inserted = await client.query(
        `INSERT INTO identity_role (subject_id, role, granted_by) VALUES ($1, $2, $3)
         ON CONFLICT (subject_id, role) DO NOTHING RETURNING role`,
        [parsed.data.subjectId, parsed.data.role, actor.subjectId],
      );
      if (inserted.rows.length) {
        // Privilege elevation ends existing sessions, as admin bootstrap
        // does: a session issued before the grant must not silently become
        // privileged without a fresh email-code sign-in.
        if (parsed.data.role === "admin" || parsed.data.role === "support") {
          await client.query(
            "UPDATE identity_session SET revoked_at = clock_timestamp() WHERE subject_id = $1 AND revoked_at IS NULL",
            [parsed.data.subjectId],
          );
        }
        await writeAuditLog(client, {
          actorId: actor.subjectId,
          actorRole: "admin",
          action: "identity_role.granted",
          entityType: "identity_subject",
          entityId: parsed.data.subjectId,
          metadata: { role: parsed.data.role },
        });
      }
      return { status: 200, code: inserted.rows.length ? "GRANTED" : "ALREADY_GRANTED" };
    });
    if (result.status !== 200)
      return response
        .status(result.status)
        .json({ error: { code: result.code, message: "The role could not be granted." } });
    return response
      .status(200)
      .json({ subjectId: parsed.data.subjectId, role: parsed.data.role, granted: true });
  }

  async function adminRevokeRole(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const parsed = roleInput.safeParse(request.body);
    if (!parsed.success) return invalidInput(response);
    // An admin cannot revoke their own admin role or the last admin role:
    // either would lock operations out of the platform.
    if (parsed.data.subjectId === actor.subjectId && parsed.data.role === "admin")
      return conflict(response, "SELF_REVOKE_DENIED", "You cannot revoke your own admin role.");
    const result = await inTransaction(pool, async (client) => {
      if (parsed.data.role === "admin") {
        // Serialize concurrent admin revocations and lock the admin role
        // rows: without this, two transactions could each count 2 admins,
        // each delete a different one, and leave zero. The advisory lock
        // also covers the count when rows are being inserted/deleted.
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
          "fixhub24-admin-role-revoke",
        ]);
        const admins = await client.query<{ subject_id: string }>(
          "SELECT subject_id FROM identity_role WHERE role = 'admin' ORDER BY subject_id FOR UPDATE",
        );
        if (admins.rows.length <= 1) return { status: 409, code: "LAST_ADMIN" };
      }
      const deleted = await client.query(
        "DELETE FROM identity_role WHERE subject_id = $1 AND role = $2 RETURNING role",
        [parsed.data.subjectId, parsed.data.role],
      );
      if (!deleted.rows.length) return { status: 404, code: "ROLE_NOT_FOUND" };
      // Role removal must also stop the profile-level effects that dispatch,
      // public listing, and technician assignment read without checking
      // identity_role: a de-roled merchant stops accepting and loses pending
      // offers; a de-roled technician is deactivated so no new assignment
      // can target them.
      if (parsed.data.role === "merchant") {
        await client.query(
          `UPDATE merchant_profile SET accepting_jobs = false,
             updated_at = clock_timestamp() WHERE subject_id = $1`,
          [parsed.data.subjectId],
        );
        await client.query(
          `UPDATE booking_offer SET status = 'cancelled', responded_at = clock_timestamp()
           WHERE id IN (
             SELECT id FROM booking_offer
             WHERE merchant_id = $1 AND status = 'pending'
             FOR UPDATE SKIP LOCKED
           )`,
          [parsed.data.subjectId],
        );
      }
      if (parsed.data.role === "technician") {
        await client.query(
          `UPDATE technician_profile SET active = false,
             updated_at = clock_timestamp() WHERE subject_id = $1`,
          [parsed.data.subjectId],
        );
      }
      // Revoking a role ends existing sessions so access stops immediately.
      await client.query(
        "UPDATE identity_session SET revoked_at = clock_timestamp() WHERE subject_id = $1 AND revoked_at IS NULL",
        [parsed.data.subjectId],
      );
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "admin",
        action: "identity_role.revoked",
        entityType: "identity_subject",
        entityId: parsed.data.subjectId,
        metadata: { role: parsed.data.role },
      });
      return { status: 200, code: "REVOKED" };
    });
    if (result.status !== 200)
      return response
        .status(result.status)
        .json({ error: { code: result.code, message: "The role could not be revoked." } });
    return response
      .status(200)
      .json({ subjectId: parsed.data.subjectId, role: parsed.data.role, granted: false });
  }

  async function adminListAuditLog(request: Request, response: Response) {
    const pagination = parsePagination(request);
    const entityType = z
      .string()
      .trim()
      .min(3)
      .max(60)
      .optional()
      .safeParse(request.query.entityType);
    const entityId = z.string().uuid().optional().safeParse(request.query.entityId);
    if (!pagination || !entityType.success || !entityId.success) return invalidInput(response);
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT id, actor_id, actor_role, action, entity_type, entity_id, metadata, created_at,
                count(*) OVER() AS total_count
         FROM audit_log
         WHERE ($1::text IS NULL OR entity_type = $1) AND ($2::uuid IS NULL OR entity_id = $2)
         ORDER BY created_at DESC, id DESC LIMIT $3 OFFSET $4`,
        [entityType.data ?? null, entityId.data ?? null, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        `SELECT count(*)::int AS total FROM audit_log
         WHERE ($1::text IS NULL OR entity_type = $1) AND ($2::uuid IS NULL OR entity_id = $2)`,
        [entityType.data ?? null, entityId.data ?? null],
      );
      return response.status(200).json(paginated(result.rows, pagination, total));
    } finally {
      client.release();
    }
  }

  async function merchantGetProfile(_request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const client = await pool.connect();
    try {
      const profile = await client.query(
        `SELECT subject_id AS id, business_name, public_phone, verification_status,
                accepting_jobs, service_radius_km, latitude, longitude, created_at, updated_at
         FROM merchant_profile WHERE subject_id = $1`,
        [actor.subjectId],
      );
      if (!profile.rows.length)
        return notFound(
          response,
          "MERCHANT_NOT_FOUND",
          "No merchant profile exists for this account.",
        );
      const services = await client.query(
        `SELECT ms.service_id, s.slug, s.name, s.category, ms.visit_price_paise,
                ms.labor_from_paise, ms.active
         FROM merchant_service ms JOIN service_catalog s ON s.id = ms.service_id
         WHERE ms.merchant_id = $1 ORDER BY s.category, s.name`,
        [actor.subjectId],
      );
      return response.status(200).json({ profile: profile.rows[0], services: services.rows });
    } finally {
      client.release();
    }
  }

  async function merchantUpdateProfile(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const parsed = profileInput.safeParse(request.body);
    if (!parsed.success) return invalidInput(response);
    const input = parsed.data;
    const result = await inTransaction(pool, async (client) => {
      const profile = await client.query<{
        verification_status: string;
        latitude: string | null;
        longitude: string | null;
      }>(
        "SELECT verification_status, latitude, longitude FROM merchant_profile WHERE subject_id = $1 FOR UPDATE",
        [actor.subjectId],
      );
      if (!profile.rows.length) return { status: 404, code: "MERCHANT_NOT_FOUND" };
      if (input.acceptingJobs === true) {
        const latitude = input.latitude !== undefined ? input.latitude : profile.rows[0].latitude;
        const longitude =
          input.longitude !== undefined ? input.longitude : profile.rows[0].longitude;
        const activeServices = await client.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM merchant_service WHERE merchant_id = $1 AND active = true",
          [actor.subjectId],
        );
        if (
          profile.rows[0].verification_status !== "verified" ||
          latitude === null ||
          longitude === null ||
          Number(activeServices.rows[0]?.count ?? 0) < 1
        )
          return { status: 409, code: "MERCHANT_NOT_READY" };
      }
      const updated = await client.query(
        `UPDATE merchant_profile SET
           business_name = COALESCE($2, business_name),
           public_phone = CASE WHEN $3::boolean THEN $4 ELSE public_phone END,
           accepting_jobs = COALESCE($5, accepting_jobs),
           service_radius_km = COALESCE($6, service_radius_km),
           latitude = CASE WHEN $7::boolean THEN $8 ELSE latitude END,
           longitude = CASE WHEN $7::boolean THEN $9 ELSE longitude END,
           updated_at = clock_timestamp()
         WHERE subject_id = $1
         RETURNING subject_id AS id, business_name, public_phone, verification_status,
                   accepting_jobs, service_radius_km, latitude, longitude, updated_at`,
        [
          actor.subjectId,
          input.businessName ?? null,
          input.publicPhone !== undefined,
          input.publicPhone ?? null,
          input.acceptingJobs ?? null,
          input.serviceRadiusKm ?? null,
          input.latitude !== undefined,
          input.latitude ?? null,
          input.longitude ?? null,
        ],
      );
      // Pausing via profile update withdraws pending offers too, matching
      // PATCH /merchant/availability, so no pause path leaves stale offers.
      let cancelledPendingOffers = 0;
      if (input.acceptingJobs === false) {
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
        action: "merchant.profile_updated",
        entityType: "merchant_profile",
        entityId: actor.subjectId,
        metadata: { acceptingJobs: input.acceptingJobs ?? null, cancelledPendingOffers },
      });
      return { status: 200, code: "OK", profile: updated.rows[0] };
    });
    if (result.status !== 200)
      return response.status(result.status).json({
        error: {
          code: result.code,
          message:
            result.code === "MERCHANT_NOT_READY"
              ? "Verification, a service location, and at least one active priced service are required before accepting jobs."
              : "No merchant profile exists for this account.",
        },
      });
    return response.status(200).json({ profile: result.profile });
  }

  async function merchantUpsertService(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const parsed = merchantServiceInput.safeParse(request.body);
    if (!parsed.success) return invalidInput(response);
    const input = parsed.data;
    const result = await inTransaction(pool, async (client) => {
      const profile = await client.query(
        "SELECT subject_id FROM merchant_profile WHERE subject_id = $1 FOR SHARE",
        [actor.subjectId],
      );
      if (!profile.rows.length) return { status: 404, code: "MERCHANT_NOT_FOUND" };
      const service = await client.query(
        "SELECT id FROM service_catalog WHERE id = $1 AND active = true",
        [input.serviceId],
      );
      if (!service.rows.length) return { status: 404, code: "SERVICE_NOT_FOUND" };
      const upserted = await client.query(
        `INSERT INTO merchant_service (merchant_id, service_id, visit_price_paise, labor_from_paise, active)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (merchant_id, service_id) DO UPDATE
           SET visit_price_paise = EXCLUDED.visit_price_paise,
               labor_from_paise = EXCLUDED.labor_from_paise,
               active = EXCLUDED.active
         RETURNING merchant_id, service_id, visit_price_paise, labor_from_paise, active`,
        [
          actor.subjectId,
          input.serviceId,
          input.visitPricePaise,
          input.laborFromPaise,
          input.active,
        ],
      );
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "merchant",
        action: "merchant.service_pricing_updated",
        entityType: "merchant_profile",
        entityId: actor.subjectId,
        metadata: { serviceId: input.serviceId, active: input.active },
      });
      return { status: 200, code: "OK", service: upserted.rows[0] };
    });
    if (result.status !== 200)
      return response
        .status(result.status)
        .json({ error: { code: result.code, message: "The service pricing could not be saved." } });
    return response.status(200).json({ service: result.service });
  }

  async function createTechnician(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const parsed = technicianInput.safeParse(request.body);
    if (!parsed.success) return invalidInput(response);
    const input = parsed.data;
    const result = await inTransaction(pool, async (client) => {
      const profile = await client.query<{ verification_status: string }>(
        "SELECT verification_status FROM merchant_profile WHERE subject_id = $1 FOR SHARE",
        [actor.subjectId],
      );
      if (!profile.rows.length) return { status: 404, code: "MERCHANT_NOT_FOUND" };
      // Creating a technician grants the technician role, so it requires a
      // verified merchant like every other merchant action; a suspended or
      // rejected merchant must not confer roles.
      if (profile.rows[0].verification_status !== "verified")
        return { status: 403, code: "MERCHANT_NOT_ELIGIBLE" };
      // If the invited email already has an account, link it now and grant the
      // technician role; otherwise the link happens on first sign-in (auth.ts).
      let subjectId: string | null = null;
      if (input.email) {
        const subject = await client.query<{ id: string }>(
          "SELECT id FROM identity_subject WHERE email_normalized = $1 AND status = 'active'",
          [input.email],
        );
        subjectId = subject.rows[0]?.id ?? null;
        if (subjectId) {
          // One technician profile per subject globally; a second merchant
          // inviting an already-linked technician is a conflict, not a 500.
          const existing = await client.query(
            "SELECT id FROM technician_profile WHERE subject_id = $1",
            [subjectId],
          );
          if (existing.rows.length) return { status: 409, code: "TECHNICIAN_EXISTS" };
        }
      }
      const inserted = await client.query(
        `INSERT INTO technician_profile
           (id, merchant_id, subject_id, invited_email_normalized, display_name, phone_e164, service_categories)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (merchant_id, invited_email_normalized)
           WHERE invited_email_normalized IS NOT NULL AND subject_id IS NULL
           DO NOTHING
         RETURNING ${technicianFields}`,
        [
          randomUUID(),
          actor.subjectId,
          subjectId,
          subjectId ? null : (input.email ?? null),
          input.displayName,
          input.phone ?? null,
          [...new Set(input.serviceCategories)],
        ],
      );
      if (!inserted.rows.length) return { status: 409, code: "TECHNICIAN_EXISTS" };
      if (subjectId) {
        await client.query(
          `INSERT INTO identity_role (subject_id, role, granted_by) VALUES ($1, 'technician', $2)
           ON CONFLICT (subject_id, role) DO NOTHING`,
          [subjectId, actor.subjectId],
        );
      }
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "merchant",
        action: "technician.created",
        entityType: "technician_profile",
        entityId: inserted.rows[0].id,
        metadata: { linkedAccount: subjectId !== null, invited: Boolean(input.email) },
      });
      return { status: 201, code: "OK", technician: inserted.rows[0] };
    });
    if (result.status >= 400)
      return response
        .status(result.status)
        .json({ error: { code: result.code, message: "The technician could not be added." } });
    return response.status(201).json({ technician: result.technician });
  }

  async function listTechnicians(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const pagination = parsePagination(request);
    if (!pagination) return invalidInput(response);
    const client = await pool.connect();
    try {
      const result = await client.query(
        `SELECT ${technicianFields}, count(*) OVER() AS total_count
         FROM technician_profile WHERE merchant_id = $1
         ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
        [actor.subjectId, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        "SELECT count(*)::int AS total FROM technician_profile WHERE merchant_id = $1",
        [actor.subjectId],
      );
      return response.status(200).json(paginated(result.rows, pagination, total));
    } finally {
      client.release();
    }
  }

  async function updateTechnician(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const id = z.string().uuid().safeParse(request.params.id);
    const parsed = technicianUpdateInput.safeParse(request.body);
    if (!id.success || !parsed.success) return invalidInput(response);
    const input = parsed.data;
    const result = await inTransaction(pool, async (client) => {
      const updated = await client.query(
        `UPDATE technician_profile SET
           display_name = COALESCE($3, display_name),
           phone_e164 = CASE WHEN $4::boolean THEN $5 ELSE phone_e164 END,
           service_categories = COALESCE($6, service_categories),
           active = COALESCE($7, active),
           updated_at = clock_timestamp()
         WHERE id = $1 AND merchant_id = $2
         RETURNING ${technicianFields}`,
        [
          id.data,
          actor.subjectId,
          input.displayName ?? null,
          input.phone !== undefined,
          input.phone ?? null,
          input.serviceCategories ? [...new Set(input.serviceCategories)] : null,
          input.active ?? null,
        ],
      );
      if (!updated.rows.length) return null;
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: "merchant",
        action: "technician.updated",
        entityType: "technician_profile",
        entityId: id.data,
        metadata: { active: input.active ?? null },
      });
      return updated.rows[0];
    });
    if (!result) return notFound(response, "TECHNICIAN_NOT_FOUND", "The technician was not found.");
    return response.status(200).json({ technician: result });
  }

  return {
    submitApplication,
    getMyApplication,
    withdrawApplication,
    adminListApplications,
    adminDecideApplication,
    adminSetMerchantVerification,
    adminGrantRole,
    adminRevokeRole,
    adminListAuditLog,
    merchantGetProfile,
    merchantUpdateProfile,
    merchantUpsertService,
    createTechnician,
    listTechnicians,
    updateTechnician,
  };
}
