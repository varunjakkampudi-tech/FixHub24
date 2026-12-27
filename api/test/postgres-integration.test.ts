// @vitest-environment node
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";

import { createApiApp } from "../app";
import { createDatabasePool, inTransaction } from "../database";
import { offerBookingToEligibleMerchants } from "../dispatch";
import { applyMigrations } from "../migrations";

/**
 * Real-PostgreSQL integration suite. Runs only when TEST_DATABASE_URL points
 * at a throwaway database whose name contains "test" (the CI
 * integration-postgres job provides one). Locally without PostgreSQL the
 * suite is skipped and must never be reported as verified.
 */
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const databaseName = testDatabaseUrl ? new URL(testDatabaseUrl).pathname.slice(1) : "";
const enabled = Boolean(testDatabaseUrl) && databaseName.includes("test");
if (process.env.CI && process.env.REQUIRE_POSTGRES_INTEGRATION === "1" && !enabled) {
  throw new Error(
    "REQUIRE_POSTGRES_INTEGRATION=1 but TEST_DATABASE_URL is missing or does not name a *test* database",
  );
}

const secret = "integration-hmac-secret-that-is-long-enough-32";
// Isolation: CI runs this suite twice against the same throwaway database
// (once directly, once via `npm run test:api`), and seeded merchants are not
// cleaned up between runs. Using the shared seeded service made the second
// run's dispatch offer the booking to the first run's merchants too
// (created=4, expected 2). A per-run unique service makes eligibility
// deterministic regardless of leftover rows or parallel suites.
const serviceId = randomUUID();

function digest(purpose: string, value: string): Buffer {
  return createHmac("sha256", secret).update(`${purpose}\0${value}`).digest();
}

describe.skipIf(!enabled)("real PostgreSQL integration", () => {
  let pool: Pool;
  const customerId = randomUUID();
  const merchantA = randomUUID();
  const merchantB = randomUUID();
  const addressId = randomUUID();
  const bookingId = randomUUID();
  const sessions = new Map<string, { cookie: string; csrf: string }>();

  async function seedSubject(id: string, role: string): Promise<void> {
    await pool.query(
      `INSERT INTO identity_subject (id, email_normalized, email_verified_at)
       VALUES ($1, $2, clock_timestamp())`,
      [id, `${id}@integration.test`],
    );
    await pool.query("INSERT INTO identity_role (subject_id, role) VALUES ($1, $2)", [id, role]);
    const token = randomBytes(32).toString("base64url");
    const csrf = randomBytes(32).toString("base64url");
    await pool.query(
      `INSERT INTO identity_session (id, subject_id, token_hmac, csrf_hmac, expires_at)
       VALUES ($1, $2, $3, $4, clock_timestamp() + interval '1 day')`,
      [randomUUID(), id, digest("session", token), digest("csrf", csrf)],
    );
    sessions.set(id, { cookie: `fixhub24_session=${token}; fixhub24_csrf=${csrf}`, csrf });
  }

  async function seedMerchant(id: string, name: string): Promise<void> {
    await seedSubject(id, "merchant");
    await pool.query(
      `INSERT INTO merchant_profile
         (subject_id, business_name, verification_status, accepting_jobs,
          service_radius_km, latitude, longitude)
       VALUES ($1, $2, 'verified', true, 10, 16.750000, 81.680000)`,
      [id, name],
    );
    await pool.query(
      `INSERT INTO merchant_service (merchant_id, service_id, visit_price_paise, labor_from_paise)
       VALUES ($1, $2, 19900, 49900)`,
      [id, serviceId],
    );
  }

  beforeAll(async () => {
    pool = createDatabasePool({
      DATABASE_URL: testDatabaseUrl,
      NODE_ENV: "test",
      DATABASE_POOL_MAX: "10",
    })!;
    await applyMigrations(pool);
    await pool.query(
      `INSERT INTO service_catalog (id, slug, name, category, description)
       VALUES ($1, $2, 'Integration test service', 'electrician', 'Per-run isolated service.')`,
      [serviceId, `integration-${serviceId}`],
    );
    await seedSubject(customerId, "customer");
    await seedMerchant(merchantA, "Integration Merchant A");
    await seedMerchant(merchantB, "Integration Merchant B");
    await pool.query(
      `INSERT INTO customer_address (id, customer_id, label, address_text, locality, latitude, longitude)
       VALUES ($1, $2, 'Home', 'Integration test address, Tanuku', 'Tanuku', 16.751000, 81.681000)`,
      [addressId, customerId],
    );
    await pool.query(
      `INSERT INTO service_booking
         (id, customer_id, service_id, address_id, status, visit_price_paise, labor_estimate_paise)
       VALUES ($1, $2, $3, $4, 'offered', 19900, 49900)`,
      [bookingId, customerId, serviceId, addressId],
    );
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("applies migrations idempotently", async () => {
    await expect(applyMigrations(pool)).resolves.toEqual([]);
    const recorded = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM schema_migration",
    );
    expect(Number(recorded.rows[0].count)).toBeGreaterThanOrEqual(11);
  });

  it("offers the booking to both eligible merchants with outbox rows", async () => {
    const created = await inTransaction(pool, (client) =>
      offerBookingToEligibleMerchants(
        client,
        { id: bookingId, service_id: serviceId, latitude: 16.751, longitude: 81.681 },
        15,
      ),
    );
    expect(created).toBe(2);
    const offers = await pool.query<{ merchant_id: string; status: string }>(
      "SELECT merchant_id, status FROM booking_offer WHERE booking_id = $1 ORDER BY merchant_id",
      [bookingId],
    );
    expect(offers.rows).toHaveLength(2);
    expect(new Set(offers.rows.map((row) => row.merchant_id))).toEqual(
      new Set([merchantA, merchantB]),
    );
    expect(offers.rows.every((row) => row.status === "pending")).toBe(true);
    const outbox = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM transactional_outbox
       WHERE aggregate_id = $1 AND event_type = 'merchant.booking_offer'`,
      [bookingId],
    );
    expect(Number(outbox.rows[0].count)).toBe(2);
  });

  it("first valid acceptance wins under concurrency; replay is idempotent", async () => {
    const app = createApiApp({
      environment: "test",
      allowedOrigins: ["http://localhost:5173"],
      databasePool: pool,
      marketplacePool: pool,
      authConfig: { hmacSecret: secret, production: false, webOrigins: [] },
      sendAuthEmail: async () => undefined,
    });
    const offers = await pool.query<{ id: string; merchant_id: string }>(
      "SELECT id, merchant_id FROM booking_offer WHERE booking_id = $1",
      [bookingId],
    );
    const attempt = (merchantId: string) => {
      const offer = offers.rows.find((row) => row.merchant_id === merchantId)!;
      const session = sessions.get(merchantId)!;
      return request(app)
        .post(`/api/v1/merchant/offers/${offer.id}/response`)
        .set("Cookie", session.cookie)
        .set("x-csrf-token", session.csrf)
        .set("Idempotency-Key", `integration-accept-${merchantId}`)
        .send({ decision: "accept" });
    };

    const [resultA, resultB] = await Promise.all([attempt(merchantA), attempt(merchantB)]);
    const statuses = [resultA.status, resultB.status].sort();
    expect(statuses).toEqual([200, 409]);

    const booking = await pool.query<{ status: string; merchant_id: string }>(
      "SELECT status, merchant_id FROM service_booking WHERE id = $1",
      [bookingId],
    );
    expect(booking.rows[0].status).toBe("accepted");
    expect([merchantA, merchantB]).toContain(booking.rows[0].merchant_id);

    const finalOffers = await pool.query<{ status: string }>(
      "SELECT status FROM booking_offer WHERE booking_id = $1",
      [bookingId],
    );
    expect(finalOffers.rows.filter((row) => row.status === "accepted")).toHaveLength(1);
    expect(finalOffers.rows.filter((row) => row.status === "pending")).toHaveLength(0);

    // Winner replaying with the same idempotency key returns the stored 200.
    const winner = booking.rows[0].merchant_id;
    const replay = await attempt(winner);
    expect(replay.status).toBe(200);
  });

  it("real-backend auth journey: email code -> verify -> session -> replay rejected", async () => {
    // Full OTP path against real PostgreSQL: only the email transport is
    // captured in-process (the code itself is generated, HMAC-stored,
    // rate-limited and consumed by the real handlers/DB).
    const sent: Array<{ email: string; code: string }> = [];
    const app = createApiApp({
      environment: "test",
      allowedOrigins: ["http://localhost:5173"],
      databasePool: pool,
      marketplacePool: pool,
      authConfig: { hmacSecret: secret, production: false, webOrigins: [] },
      sendAuthEmail: async (email, code) => {
        sent.push({ email, code });
      },
    });
    const email = `otp-${randomUUID()}@integration.test`;

    await request(app).get("/api/v1/auth/me").expect(401);
    await request(app).post("/api/v1/auth/code").send({ email }).expect(202);
    expect(sent).toHaveLength(1);
    expect(sent[0].email).toBe(email);
    expect(sent[0].code).toMatch(/^\d{6}$/);

    const wrong = sent[0].code === "000000" ? "000001" : "000000";
    await request(app).post("/api/v1/auth/verify").send({ email, code: wrong }).expect(401);

    const verified = await request(app)
      .post("/api/v1/auth/verify")
      .send({ email, code: sent[0].code })
      .expect(200);
    expect(verified.body).toEqual({ authenticated: true, roles: ["customer"] });
    const cookies = verified.headers["set-cookie"] as unknown as string[];
    const cookie = cookies.map((c) => c.split(";", 1)[0]).join("; ");
    expect(cookie).toContain("fixhub24_session=");
    expect(cookie).toContain("fixhub24_csrf=");

    const me = await request(app).get("/api/v1/auth/me").set("Cookie", cookie).expect(200);
    expect(me.body.authenticated).toBe(true);
    expect(me.body.roles).toEqual(["customer"]);

    // Consumed code cannot be replayed.
    await request(app).post("/api/v1/auth/verify").send({ email, code: sent[0].code }).expect(401);
  });

  it("shared rate-limit store counts across app instances in real PostgreSQL", async () => {
    await pool.query("DELETE FROM rate_limit_counter WHERE bucket = 'api'");
    const makeApp = () =>
      createApiApp({
        environment: "test",
        allowedOrigins: ["http://localhost:5173"],
        databasePool: pool,
        marketplacePool: pool,
        sharedRateLimitStore: true,
        rateLimit: { windowMs: 60_000, limit: 2 },
      });
    const appA = makeApp();
    const appB = makeApp();
    await request(appA).get("/api/v1/services").expect(404);
    await request(appB).get("/api/v1/services").expect(404);
    const limited = await request(appB).get("/api/v1/services").expect(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    const stored = await pool.query<{ key_hash: string; hits: number }>(
      "SELECT key_hash, hits FROM rate_limit_counter WHERE bucket = 'api'",
    );
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0].hits).toBe(3);
    // Only the SHA-256 digest of the limiter key is persisted.
    expect(stored.rows[0].key_hash).toMatch(/^[0-9a-f]{64}$/);
    await pool.query("DELETE FROM rate_limit_counter WHERE bucket = 'api'");
  });
});
