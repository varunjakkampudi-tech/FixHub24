// @vitest-environment node
import { readFile } from "node:fs/promises";
import express from "express";
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createFavouriteHandlers } from "../favourites";
import { createProviderProfileHandlers } from "../provider-profiles";

const customer = "11111111-1111-4111-8111-111111111111";
const otherCustomer = "22222222-2222-4222-8222-222222222222";
const merchantA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const merchantB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const merchantPending = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const merchantSuspendedIdentity = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const servicePlumbing = "10000000-0000-4000-8000-000000000002";
const serviceAc = "10000000-0000-4000-8000-000000000003";
const serviceInactive = "10000000-0000-4000-8000-000000000099";
const missing = "99999999-9999-4999-8999-999999999999";

type Merchant = {
  businessName: string;
  verificationStatus: string;
  acceptingJobs: boolean;
  serviceRadiusKm: string;
  identityStatus: string;
};
type Service = {
  slug: string;
  name: string;
  category: string;
  description: string;
  active: boolean;
};

/**
 * In-memory fake pool: it interprets only the statements these two handler
 * modules issue, against seeded merchant/service/review state, so ownership,
 * visibility, and aggregation rules are exercised end to end over HTTP.
 */
function fixture() {
  const merchants = new Map<string, Merchant>([
    [
      merchantA,
      {
        businessName: "Alpha Plumbing",
        verificationStatus: "verified",
        acceptingJobs: true,
        serviceRadiusKm: "7.50",
        identityStatus: "active",
      },
    ],
    [
      merchantB,
      {
        businessName: "Beta Cooling",
        verificationStatus: "verified",
        acceptingJobs: false,
        serviceRadiusKm: "5.00",
        identityStatus: "active",
      },
    ],
    [
      merchantPending,
      {
        businessName: "Pending Works",
        verificationStatus: "pending",
        acceptingJobs: true,
        serviceRadiusKm: "5.00",
        identityStatus: "active",
      },
    ],
    [
      merchantSuspendedIdentity,
      {
        businessName: "Suspended Account Works",
        verificationStatus: "verified",
        acceptingJobs: true,
        serviceRadiusKm: "5.00",
        identityStatus: "suspended",
      },
    ],
  ]);
  const services = new Map<string, Service>([
    [
      servicePlumbing,
      {
        slug: "plumbing-general",
        name: "General plumbing service",
        category: "plumbing",
        description: "Inspection and common plumbing repairs.",
        active: true,
      },
    ],
    [
      serviceAc,
      {
        slug: "ac-repair",
        name: "Air conditioning service",
        category: "ac",
        description: "Air conditioning inspection and repair.",
        active: true,
      },
    ],
    [
      serviceInactive,
      {
        slug: "retired-service",
        name: "Retired service",
        category: "appliance",
        description: "",
        active: false,
      },
    ],
  ]);
  const merchantServices = [
    { merchantId: merchantA, serviceId: servicePlumbing, active: true, visit: 19900, labor: 49900 },
    { merchantId: merchantA, serviceId: serviceAc, active: false, visit: 29900, labor: 59900 },
    { merchantId: merchantA, serviceId: serviceInactive, active: true, visit: 100, labor: 200 },
    { merchantId: merchantB, serviceId: serviceAc, active: true, visit: 34900, labor: 69900 },
  ];
  // Only completed-booking reviews may count toward a public rating.
  const reviews = [
    { merchantId: merchantA, rating: 5, bookingStatus: "completed" },
    { merchantId: merchantA, rating: 4, bookingStatus: "completed" },
    { merchantId: merchantA, rating: 4, bookingStatus: "completed" },
    { merchantId: merchantA, rating: 1, bookingStatus: "disputed" },
    { merchantId: merchantB, rating: 2, bookingStatus: "cancelled" },
  ];
  const favouriteMerchants = new Map<string, Date>();
  const favouriteServices = new Map<string, Date>();
  const audit: unknown[][] = [];
  const sql: string[] = [];
  let identityStatus = "active";
  let tick = 0;
  const nextTime = () => new Date(Date.UTC(2026, 11, 19, 6, tick++));

  const ratingOf = (merchantId: string) => {
    const counted = reviews.filter(
      (review) => review.merchantId === merchantId && review.bookingStatus === "completed",
    );
    return {
      average: counted.length
        ? counted.reduce((sum, review) => sum + review.rating, 0) / counted.length
        : null,
      count: counted.length,
      distribution: Object.fromEntries(
        [1, 2, 3, 4, 5].map((star) => [
          String(star),
          counted.filter((review) => review.rating === star).length,
        ]),
      ),
    };
  };
  const providerRow = (id: string) => {
    const merchant = merchants.get(id)!;
    const rating = ratingOf(id);
    return {
      id,
      business_name: merchant.businessName,
      accepting_jobs: merchant.acceptingJobs,
      service_radius_km: merchant.serviceRadiusKm,
      services: merchantServices
        .filter(
          (entry) =>
            entry.merchantId === id && entry.active && services.get(entry.serviceId)?.active,
        )
        .map((entry) => {
          const service = services.get(entry.serviceId)!;
          return {
            id: entry.serviceId,
            slug: service.slug,
            name: service.name,
            category: service.category,
            description: service.description,
            visitPricePaise: entry.visit,
            laborFromPaise: entry.labor,
          };
        }),
      rating_average: rating.average,
      rating_count: rating.count,
    };
  };
  const isPublic = (id: string) => {
    const merchant = merchants.get(id);
    return merchant?.verificationStatus === "verified" && merchant.identityStatus === "active";
  };
  const publicFiltered = (values: unknown[]) => {
    const [serviceId, category, acceptingJobs] = values;
    return [...merchants.keys()]
      .filter(isPublic)
      .filter(
        (id) =>
          !serviceId ||
          merchantServices.some(
            (entry) =>
              entry.merchantId === id &&
              entry.active &&
              entry.serviceId === serviceId &&
              services.get(entry.serviceId)?.active,
          ),
      )
      .filter(
        (id) =>
          !category ||
          merchantServices.some(
            (entry) =>
              entry.merchantId === id &&
              entry.active &&
              services.get(entry.serviceId)?.active &&
              services.get(entry.serviceId)?.category === category,
          ),
      )
      .filter((id) => acceptingJobs === null || merchants.get(id)!.acceptingJobs === acceptingJobs)
      .map(providerRow)
      .sort(
        (a, b) =>
          (b.rating_average ?? -1) - (a.rating_average ?? -1) ||
          b.rating_count - a.rating_count ||
          a.business_name.localeCompare(b.business_name) ||
          a.id.localeCompare(b.id),
      );
  };

  const query = vi.fn(async (statement: string, values: unknown[] = []) => {
    sql.push(statement);
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(statement.trim())) return { rows: [] };
    if (statement.includes("INSERT INTO audit_log")) {
      audit.push(values);
      return { rows: [] };
    }
    if (statement.includes("SELECT status FROM identity_subject"))
      return { rows: [{ status: identityStatus }] };

    for (const [table, store] of [
      ["customer_favourite_merchant", favouriteMerchants],
      ["customer_favourite_service", favouriteServices],
    ] as const) {
      const key = `${String(values[0])}:${String(values[1])}`;
      if (statement.includes(`INSERT INTO ${table}`)) {
        if (store.has(key)) return { rows: [] };
        const createdAt = nextTime();
        store.set(key, createdAt);
        return { rows: [{ created_at: createdAt }] };
      }
      if (statement.includes(`DELETE FROM ${table}`)) {
        const existed = store.delete(key);
        return { rows: existed ? [{ created_at: nextTime() }] : [] };
      }
      if (statement.includes(`SELECT created_at FROM ${table}`)) {
        const createdAt = store.get(key);
        return { rows: createdAt ? [{ created_at: createdAt }] : [] };
      }
      if (statement.includes(`SELECT count(*)::int AS total FROM ${table}`)) {
        const total = [...store.keys()].filter((entry) =>
          entry.startsWith(`${String(values[0])}:`),
        ).length;
        return { rows: [{ total }] };
      }
    }

    if (statement.includes("FROM customer_favourite_merchant f")) {
      const [owner, limit, offset] = values as [string, number, number];
      const rows = [...favouriteMerchants.entries()]
        .filter(([key]) => key.startsWith(`${owner}:`))
        .map(([key, favouritedAt]) => ({ merchantId: key.split(":")[1], favouritedAt }))
        .filter(({ merchantId }) => merchants.has(merchantId))
        .sort(
          (a, b) =>
            b.favouritedAt.getTime() - a.favouritedAt.getTime() ||
            b.merchantId.localeCompare(a.merchantId),
        )
        .map(({ merchantId, favouritedAt }) => {
          const merchant = merchants.get(merchantId)!;
          const rating = ratingOf(merchantId);
          return {
            merchant_id: merchantId,
            business_name: merchant.businessName,
            verification_status: merchant.verificationStatus,
            accepting_jobs: merchant.acceptingJobs,
            service_radius_km: merchant.serviceRadiusKm,
            rating_average: rating.average,
            rating_count: rating.count,
            favourited_at: favouritedAt,
            total_count: favouriteMerchants.size
              ? [...favouriteMerchants.keys()].filter((key) => key.startsWith(`${owner}:`)).length
              : 0,
          };
        });
      return { rows: rows.slice(offset, offset + limit) };
    }
    if (statement.includes("FROM customer_favourite_service f")) {
      const [owner, limit, offset] = values as [string, number, number];
      const rows = [...favouriteServices.entries()]
        .filter(([key]) => key.startsWith(`${owner}:`))
        .map(([key, favouritedAt]) => ({ serviceId: key.split(":")[1], favouritedAt }))
        .filter(({ serviceId }) => services.has(serviceId))
        .sort(
          (a, b) =>
            b.favouritedAt.getTime() - a.favouritedAt.getTime() ||
            b.serviceId.localeCompare(a.serviceId),
        )
        .map(({ serviceId, favouritedAt }) => {
          const service = services.get(serviceId)!;
          return {
            service_id: serviceId,
            slug: service.slug,
            name: service.name,
            category: service.category,
            description: service.description,
            active: service.active,
            favourited_at: favouritedAt,
            total_count: [...favouriteServices.keys()].filter((key) => key.startsWith(`${owner}:`))
              .length,
          };
        });
      return { rows: rows.slice(offset, offset + limit) };
    }

    if (statement.includes("SELECT m.subject_id FROM merchant_profile"))
      return { rows: isPublic(String(values[0])) ? [{ subject_id: values[0] }] : [] };
    if (statement.includes("SELECT id FROM service_catalog WHERE id = $1 AND active = true"))
      return { rows: services.get(String(values[0]))?.active ? [{ id: values[0] }] : [] };

    if (statement.includes("SELECT count(*)::int AS total FROM merchant_profile"))
      return { rows: [{ total: publicFiltered(values).length }] };
    if (statement.includes("count(*) OVER() AS total_count")) {
      const rows = publicFiltered(values);
      const [, , , limit, offset] = values as [unknown, unknown, unknown, number, number];
      return {
        rows: rows
          .slice(offset, offset + limit)
          .map((row) => ({ ...row, total_count: rows.length })),
      };
    }
    if (statement.includes("rating_distribution")) {
      const id = String(values[0]);
      if (!isPublic(id)) return { rows: [] };
      return {
        rows: [{ ...providerRow(id), rating_distribution: ratingOf(id).distribution }],
      };
    }
    throw new Error(`Unexpected SQL in fake pool: ${statement}`);
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;

  const favourites = createFavouriteHandlers(pool);
  const providers = createProviderProfileHandlers(pool);
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const subject = req.get("x-subject-id");
    if (subject) res.locals.auth = { subjectId: subject, roles: ["customer"] };
    next();
  });
  app.get("/favourites", favourites.listFavourites);
  app.get("/favourites/merchants", favourites.listFavouriteMerchants);
  app.get("/favourites/services", favourites.listFavouriteServices);
  app.put("/favourites/merchants/:merchantId", favourites.addFavouriteMerchant);
  app.delete("/favourites/merchants/:merchantId", favourites.removeFavouriteMerchant);
  app.put("/favourites/services/:serviceId", favourites.addFavouriteService);
  app.delete("/favourites/services/:serviceId", favourites.removeFavouriteService);
  app.get("/providers", providers.listProviderProfiles);
  app.get("/providers/:merchantId", providers.getProviderProfile);

  return {
    app,
    pool,
    merchants,
    audit,
    sql,
    setIdentityStatus: (status: string) => {
      identityStatus = status;
    },
  };
}

const asCustomer = (req: request.Test) => req.set("x-subject-id", customer);

describe("customer favourites", () => {
  it("requires sign-in and never touches the database without an actor", async () => {
    const { app, pool } = fixture();
    await request(app).get("/favourites").expect(401);
    await request(app).put(`/favourites/merchants/${merchantA}`).expect(401);
    await request(app).delete(`/favourites/services/${servicePlumbing}`).expect(401);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("adds, lists with rating, and removes a favourite merchant idempotently", async () => {
    const { app, audit } = fixture();
    const added = await asCustomer(request(app).put(`/favourites/merchants/${merchantA}`)).expect(
      201,
    );
    expect(added.body).toMatchObject({
      item: { kind: "merchant", merchantId: merchantA },
      created: true,
    });
    expect(added.headers["cache-control"]).toBe("no-store");

    const again = await asCustomer(request(app).put(`/favourites/merchants/${merchantA}`)).expect(
      200,
    );
    expect(again.body.created).toBe(false);
    expect(again.body.item.favouritedAt).toBe(added.body.item.favouritedAt);

    const listed = await asCustomer(request(app).get("/favourites")).expect(200);
    expect(listed.body.pagination).toEqual({ limit: 50, offset: 0, total: 1 });
    expect(listed.body.items).toEqual([
      expect.objectContaining({
        kind: "merchant",
        merchantId: merchantA,
        businessName: "Alpha Plumbing",
        verificationStatus: "verified",
        acceptingJobs: true,
        serviceRadiusKm: 7.5,
        rating: { average: 4.33, count: 3 },
      }),
    ]);

    // Another customer sees none of it and cannot remove it.
    const other = await request(app)
      .get("/favourites")
      .set("x-subject-id", otherCustomer)
      .expect(200);
    expect(other.body.items).toEqual([]);
    const otherRemove = await request(app)
      .delete(`/favourites/merchants/${merchantA}`)
      .set("x-subject-id", otherCustomer)
      .expect(200);
    expect(otherRemove.body.item.deleted).toBe(false);

    const removed = await asCustomer(
      request(app).delete(`/favourites/merchants/${merchantA}`),
    ).expect(200);
    expect(removed.body.item).toEqual({ kind: "merchant", merchantId: merchantA, deleted: true });
    const removedAgain = await asCustomer(
      request(app).delete(`/favourites/merchants/${merchantA}`),
    ).expect(200);
    expect(removedAgain.body.item.deleted).toBe(false);
    // Audit only for the real add and the real remove.
    expect(audit.map((entry) => entry[3])).toEqual([
      "customer.favourite_merchant_added",
      "customer.favourite_merchant_removed",
    ]);
  });

  it("adds, lists, and removes a favourite service", async () => {
    const { app } = fixture();
    await asCustomer(request(app).put(`/favourites/services/${servicePlumbing}`)).expect(201);
    const listed = await asCustomer(request(app).get("/favourites?kind=service")).expect(200);
    expect(listed.body.items).toEqual([
      expect.objectContaining({
        kind: "service",
        serviceId: servicePlumbing,
        slug: "plumbing-general",
        category: "plumbing",
        active: true,
      }),
    ]);
    const removed = await asCustomer(
      request(app).delete(`/favourites/services/${servicePlumbing}`),
    ).expect(200);
    expect(removed.body.item.deleted).toBe(true);
  });

  it("refuses unverified, suspended-account, missing, and self merchants alike", async () => {
    const { app } = fixture();
    for (const id of [merchantPending, merchantSuspendedIdentity, missing]) {
      const res = await asCustomer(request(app).put(`/favourites/merchants/${id}`)).expect(404);
      expect(res.body.error.code).toBe("PROVIDER_NOT_FOUND");
    }
    await asCustomer(request(app).put(`/favourites/services/${serviceInactive}`)).expect(404);
    await asCustomer(request(app).put(`/favourites/services/${missing}`)).expect(404);
    await asCustomer(request(app).put(`/favourites/merchants/${customer}`)).expect(400);
    await asCustomer(request(app).put("/favourites/merchants/not-a-uuid")).expect(400);
    await asCustomer(request(app).get("/favourites?kind=booking")).expect(400);
    await asCustomer(request(app).get("/favourites?limit=0")).expect(400);
  });

  it("keeps a bookmark visible after suspension and re-add stays idempotent", async () => {
    const { app, merchants } = fixture();
    await asCustomer(request(app).put(`/favourites/merchants/${merchantA}`)).expect(201);
    merchants.get(merchantA)!.verificationStatus = "suspended";
    const listed = await asCustomer(request(app).get("/favourites/merchants")).expect(200);
    expect(listed.body.items[0].verificationStatus).toBe("suspended");
    const again = await asCustomer(request(app).put(`/favourites/merchants/${merchantA}`)).expect(
      200,
    );
    expect(again.body.created).toBe(false);
  });

  it("paginates with a true total even beyond the last page", async () => {
    const { app } = fixture();
    await asCustomer(request(app).put(`/favourites/merchants/${merchantA}`)).expect(201);
    await asCustomer(request(app).put(`/favourites/merchants/${merchantB}`)).expect(201);
    const page = await asCustomer(request(app).get("/favourites?limit=1&offset=1")).expect(200);
    expect(page.body.items).toHaveLength(1);
    expect(page.body.items[0].merchantId).toBe(merchantA); // newest first
    expect(page.body.pagination.total).toBe(2);
    const beyond = await asCustomer(request(app).get("/favourites?limit=1&offset=9")).expect(200);
    expect(beyond.body.items).toEqual([]);
    expect(beyond.body.pagination.total).toBe(2);
  });

  it("refuses new favourites for a non-active identity", async () => {
    const { app, setIdentityStatus } = fixture();
    setIdentityStatus("deletion_pending");
    const res = await asCustomer(request(app).put(`/favourites/merchants/${merchantA}`)).expect(
      403,
    );
    expect(res.body.error.code).toBe("ACCOUNT_UNAVAILABLE");
  });
});

describe("public provider profiles", () => {
  it("lists verified merchants only, with honest ratings, services, and coverage", async () => {
    const { app, sql } = fixture();
    const res = await request(app).get("/providers").expect(200);
    expect(res.body.pagination).toEqual({ limit: 50, offset: 0, total: 2 });
    expect(res.body.items.map((item: { id: string }) => item.id)).toEqual([merchantA, merchantB]);
    const [alpha, beta] = res.body.items;
    expect(alpha).toMatchObject({
      businessName: "Alpha Plumbing",
      acceptingJobs: true,
      coverage: { serviceRadiusKm: 7.5 },
      rating: { average: 4.33, count: 3 },
      currency: "INR",
    });
    // Only active merchant services in the active catalogue are public.
    expect(alpha.services).toEqual([
      expect.objectContaining({
        id: servicePlumbing,
        category: "plumbing",
        visitPricePaise: 19900,
        laborFromPaise: 49900,
      }),
    ]);
    // No completed-booking reviews: null average, never a fabricated score.
    expect(beta.rating).toEqual({ average: null, count: 0 });

    const body = JSON.stringify(res.body);
    for (const leaked of [
      "Pending Works",
      "Suspended Account Works",
      "public_phone",
      "contact_phone",
      "latitude",
      "longitude",
      "email",
      "application",
    ])
      expect(body).not.toContain(leaked);
    const statements = sql.join("\n");
    for (const column of [
      "public_phone",
      "contact_phone",
      "latitude",
      "longitude",
      "email_normalized",
      "application_id",
      "review_note",
    ])
      expect(statements).not.toContain(column);
    expect(statements).toContain("verification_status = 'verified'");
    expect(statements).toContain("b.status = 'completed'");
  });

  it("filters by category, service, and accepting-jobs, and paginates", async () => {
    const { app } = fixture();
    const byCategory = await request(app).get("/providers?category=ac").expect(200);
    expect(byCategory.body.items.map((item: { id: string }) => item.id)).toEqual([merchantB]);
    const byService = await request(app).get(`/providers?serviceId=${servicePlumbing}`).expect(200);
    expect(byService.body.items.map((item: { id: string }) => item.id)).toEqual([merchantA]);
    const accepting = await request(app).get("/providers?acceptingJobs=true").expect(200);
    expect(accepting.body.items.map((item: { id: string }) => item.id)).toEqual([merchantA]);
    const beyond = await request(app).get("/providers?limit=1&offset=9").expect(200);
    expect(beyond.body.items).toEqual([]);
    expect(beyond.body.pagination.total).toBe(2);

    await request(app).get("/providers?category=cleaning").expect(400);
    await request(app).get("/providers?serviceId=nope").expect(400);
    await request(app).get("/providers?acceptingJobs=yes").expect(400);
    await request(app).get("/providers?limit=101").expect(400);
  });

  it("returns detail with rating distribution; unverified and missing look the same", async () => {
    const { app } = fixture();
    const detail = await request(app).get(`/providers/${merchantA}`).expect(200);
    expect(detail.body.item.rating).toEqual({
      average: 4.33,
      count: 3,
      distribution: { "1": 0, "2": 0, "3": 0, "4": 2, "5": 1 },
    });
    const noReviews = await request(app).get(`/providers/${merchantB}`).expect(200);
    expect(noReviews.body.item.rating).toEqual({
      average: null,
      count: 0,
      distribution: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 },
    });
    for (const id of [merchantPending, merchantSuspendedIdentity, missing]) {
      const res = await request(app).get(`/providers/${id}`).expect(404);
      expect(res.body.error.code).toBe("PROVIDER_NOT_FOUND");
    }
    await request(app).get("/providers/not-a-uuid").expect(400);
  });
});

describe("migration 014", () => {
  it("creates both favourite tables with FKs, uniqueness, self-check, and indexes", async () => {
    const migration = await readFile(
      new URL("../migrations/014_customer_favourites.sql", import.meta.url),
      "utf8",
    );
    expect(migration).toContain("CREATE TABLE customer_favourite_merchant");
    expect(migration).toContain("CREATE TABLE customer_favourite_service");
    expect(migration).toContain(
      "customer_id uuid NOT NULL REFERENCES identity_subject(id) ON DELETE CASCADE",
    );
    expect(migration).toContain(
      "merchant_id uuid NOT NULL REFERENCES merchant_profile(subject_id) ON DELETE CASCADE",
    );
    expect(migration).toContain(
      "service_id uuid NOT NULL REFERENCES service_catalog(id) ON DELETE CASCADE",
    );
    expect(migration).toContain("PRIMARY KEY (customer_id, merchant_id)");
    expect(migration).toContain("PRIMARY KEY (customer_id, service_id)");
    expect(migration).toContain("CHECK (customer_id <> merchant_id)");
    for (const index of [
      "customer_favourite_merchant_owner_idx",
      "customer_favourite_merchant_merchant_idx",
      "customer_favourite_service_owner_idx",
      "customer_favourite_service_service_idx",
    ])
      expect(migration).toContain(index);
  });
});
