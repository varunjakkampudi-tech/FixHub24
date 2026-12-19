import type { Request, Response } from "express";
import type { Pool } from "pg";
import { z } from "zod";

import { invalidInput, notFound } from "./actor.js";
import { pageTotal, paginated, parsePagination } from "./pagination.js";

/**
 * Public provider profiles: verified merchants only, for signed-out and
 * signed-in visitors alike. Wire without session middleware, e.g.
 *   GET /api/v1/providers?category=&serviceId=&acceptingJobs=&limit=&offset=
 *   GET /api/v1/providers/:merchantId
 *
 * Only public marketplace facts are selected: business name, whether jobs are
 * being accepted, coverage radius, active services with merchant-set prices,
 * and the rating aggregated from real reviews. Personal contact details
 * (public_phone, email, display name), precise coordinates, and onboarding /
 * KYC material (application, contact phone, locality, review notes) are never
 * selected, so they cannot leak through these handlers.
 */

const listInput = z
  .object({
    category: z.enum(["electrician", "plumbing", "ac", "appliance"]).optional(),
    serviceId: z.string().uuid().optional(),
    acceptingJobs: z.enum(["true", "false"]).optional(),
  })
  .passthrough();

type ProviderService = {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  visitPricePaise: number;
  laborFromPaise: number;
};

type ProviderRow = {
  id: string;
  business_name: string;
  accepting_jobs: boolean;
  service_radius_km: number | string;
  services: unknown;
  rating_average: number | string | null;
  rating_count: number | string;
  rating_distribution?: Record<string, number | string> | null;
  total_count?: number | string;
};

// Ratings come only from reviews on completed bookings with this merchant:
// booking_review rows are created that way, and the join keeps the public
// aggregate honest even if a stray row ever exists. avg() over no reviews is
// NULL, which is reported as a null average with count 0 — never a fake 0/5.
const ratingColumns = `
  (SELECT avg(r.rating)::float8 FROM booking_review r
     JOIN service_booking b ON b.id = r.booking_id
      AND b.merchant_id = r.merchant_id AND b.status = 'completed'
    WHERE r.merchant_id = m.subject_id) AS rating_average,
  (SELECT count(*)::int FROM booking_review r
     JOIN service_booking b ON b.id = r.booking_id
      AND b.merchant_id = r.merchant_id AND b.status = 'completed'
    WHERE r.merchant_id = m.subject_id) AS rating_count`;

const servicesColumn = `
  COALESCE((
    SELECT jsonb_agg(
             jsonb_build_object(
               'id', s.id,
               'slug', s.slug,
               'name', s.name,
               'category', s.category,
               'description', s.description,
               'visitPricePaise', ms.visit_price_paise,
               'laborFromPaise', ms.labor_from_paise
             ) ORDER BY s.category, s.name, s.slug)
    FROM merchant_service ms
    JOIN service_catalog s ON s.id = ms.service_id AND s.active = true
    WHERE ms.merchant_id = m.subject_id AND ms.active = true
  ), '[]'::jsonb) AS services`;

const profileColumns = `
  m.subject_id AS id, m.business_name, m.accepting_jobs, m.service_radius_km,
  ${servicesColumn}, ${ratingColumns}`;

// Verified merchant profile AND active identity: a suspended/deleted account
// disappears from public listing even if its profile row still says verified.
const publicWhere = `
  m.verification_status = 'verified'
  AND EXISTS (
    SELECT 1 FROM identity_subject u
    WHERE u.id = m.subject_id AND u.status = 'active'
  )`;

function servicesOf(value: unknown): ProviderService[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null,
    )
    .map((entry) => ({
      id: String(entry.id),
      slug: String(entry.slug),
      name: String(entry.name),
      category: String(entry.category),
      description: String(entry.description ?? ""),
      visitPricePaise: Number(entry.visitPricePaise ?? 0),
      laborFromPaise: Number(entry.laborFromPaise ?? 0),
    }));
}

function profileResponse(row: ProviderRow, detail: boolean) {
  const ratingCount = Number(row.rating_count ?? 0);
  const rating: {
    average: number | null;
    count: number;
    distribution?: Record<string, number>;
  } = {
    average:
      ratingCount === 0 || row.rating_average === null
        ? null
        : Math.round(Number(row.rating_average) * 100) / 100,
    count: ratingCount,
  };
  if (detail) {
    const distribution = row.rating_distribution ?? {};
    rating.distribution = Object.fromEntries(
      ["1", "2", "3", "4", "5"].map((star) => [star, Number(distribution[star] ?? 0)]),
    );
  }
  return {
    id: row.id,
    businessName: row.business_name,
    acceptingJobs: row.accepting_jobs,
    coverage: { serviceRadiusKm: Number(row.service_radius_km) },
    services: servicesOf(row.services),
    rating,
    currency: "INR" as const,
  };
}

export function createProviderProfileHandlers(pool: Pick<Pool, "connect">) {
  async function listProviderProfiles(request: Request, response: Response) {
    const pagination = parsePagination(request);
    const filters = listInput.safeParse(request.query);
    if (!pagination || !filters.success) return invalidInput(response);
    const serviceId = filters.data.serviceId ?? null;
    const category = filters.data.category ?? null;
    const acceptingJobs =
      filters.data.acceptingJobs === undefined ? null : filters.data.acceptingJobs === "true";
    // One filter fragment shared by the page and count queries so the total
    // can never drift from the rows actually listed.
    const filterSql = `
      AND ($1::uuid IS NULL OR EXISTS (
        SELECT 1 FROM merchant_service ms
        JOIN service_catalog s ON s.id = ms.service_id AND s.active = true
        WHERE ms.merchant_id = m.subject_id AND ms.active = true AND ms.service_id = $1
      ))
      AND ($2::text IS NULL OR EXISTS (
        SELECT 1 FROM merchant_service ms
        JOIN service_catalog s ON s.id = ms.service_id AND s.active = true
        WHERE ms.merchant_id = m.subject_id AND ms.active = true AND s.category = $2
      ))
      AND ($3::boolean IS NULL OR m.accepting_jobs = $3)`;
    const client = await pool.connect();
    try {
      const result = await client.query<ProviderRow>(
        `SELECT ${profileColumns}, count(*) OVER() AS total_count
         FROM merchant_profile m
         WHERE ${publicWhere} ${filterSql}
         ORDER BY rating_average DESC NULLS LAST, rating_count DESC,
                  m.business_name ASC, m.subject_id ASC
         LIMIT $4 OFFSET $5`,
        [serviceId, category, acceptingJobs, pagination.limit, pagination.offset],
      );
      const total = await pageTotal(
        client,
        result.rows,
        pagination,
        `SELECT count(*)::int AS total FROM merchant_profile m
         WHERE ${publicWhere} ${filterSql}`,
        [serviceId, category, acceptingJobs],
      );
      const page = paginated(result.rows, pagination, total);
      return response.status(200).json({
        items: page.items.map((row) => profileResponse(row as ProviderRow, false)),
        pagination: page.pagination,
      });
    } finally {
      client.release();
    }
  }

  async function getProviderProfile(request: Request, response: Response) {
    const id = z
      .string()
      .uuid()
      .safeParse(request.params.merchantId ?? request.params.id);
    if (!id.success) return invalidInput(response);
    const client = await pool.connect();
    try {
      const result = await client.query<ProviderRow>(
        `SELECT ${profileColumns},
                (SELECT jsonb_build_object(
                          '1', count(*) FILTER (WHERE r.rating = 1)::int,
                          '2', count(*) FILTER (WHERE r.rating = 2)::int,
                          '3', count(*) FILTER (WHERE r.rating = 3)::int,
                          '4', count(*) FILTER (WHERE r.rating = 4)::int,
                          '5', count(*) FILTER (WHERE r.rating = 5)::int)
                 FROM booking_review r
                 JOIN service_booking b ON b.id = r.booking_id
                  AND b.merchant_id = r.merchant_id AND b.status = 'completed'
                 WHERE r.merchant_id = m.subject_id) AS rating_distribution
         FROM merchant_profile m
         WHERE m.subject_id = $1 AND ${publicWhere}`,
        [id.data],
      );
      // Unverified, suspended, and missing providers are indistinguishable.
      if (!result.rows.length)
        return notFound(response, "PROVIDER_NOT_FOUND", "That provider is not available.");
      return response.status(200).json({ item: profileResponse(result.rows[0], true) });
    } finally {
      client.release();
    }
  }

  return { listProviderProfiles, getProviderProfile };
}
