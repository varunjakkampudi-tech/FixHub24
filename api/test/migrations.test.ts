// @vitest-environment node
import type { Pool, PoolClient } from "pg";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";

import { applyMigrations } from "../migrations";

const migrations = [
  "001_identity.sql",
  "002_marketplace.sql",
  "003_nullable_parts_estimate.sql",
  "004_customer_quote_consent.sql",
  "005_whatsapp_contact.sql",
  "006_notification_outbox_leases.sql",
  "007_notification_provider_attempts.sql",
  "008_support_requests.sql",
  "009_onboarding_technicians_audit.sql",
  "010_booking_lifecycle.sql",
  "011_customer_account_notifications.sql",
  "012_data_integrity_indexes.sql",
  "013_privacy_legal_hold.sql",
  "014_customer_favourites.sql",
  "015_booking_chat.sql",
  "016_booking_photos.sql",
  "017_push_subscriptions.sql",
  "018_merchant_capacity.sql",
  "019_telugu_first_locale_default.sql",
  "020_english_locale_default.sql",
  "021_rate_limit_counter.sql",
];

function migrationPool(seed: Record<string, string> = {}, onStatement?: (sql: string) => void) {
  const rows = new Map(Object.entries(seed).map(([name, checksum]) => [name, { checksum }]));
  const executed: string[] = [];
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    const normalized = sql.trim();
    onStatement?.(normalized);
    if (normalized.startsWith("SELECT name FROM schema_migration"))
      return { rows: [...rows.keys()].map((name) => ({ name })) };
    if (normalized.startsWith("SELECT checksum FROM schema_migration")) {
      const stored = rows.get(String(values[0]));
      return { rows: stored ? [{ checksum: stored.checksum }] : [] };
    }
    if (normalized.startsWith("INSERT INTO schema_migration")) {
      rows.set(String(values[0]), { checksum: String(values[1]) });
      return { rows: [] };
    }
    if (normalized.startsWith("CREATE TABLE identity_subject")) executed.push("001_identity.sql");
    if (normalized.startsWith("CREATE TABLE identity_role")) executed.push("002_marketplace.sql");
    if (
      normalized.startsWith("ALTER TABLE service_booking") &&
      normalized.includes("DROP NOT NULL")
    )
      executed.push("003_nullable_parts_estimate.sql");
    if (
      normalized.startsWith("ALTER TABLE service_booking") &&
      normalized.includes("ADD COLUMN customer_quote_accepted_at")
    )
      executed.push("004_customer_quote_consent.sql");
    if (normalized.startsWith("CREATE TABLE whatsapp_contact"))
      executed.push("005_whatsapp_contact.sql");
    if (
      normalized.startsWith("ALTER TABLE transactional_outbox") &&
      normalized.includes("ADD COLUMN claimed_at")
    )
      executed.push("006_notification_outbox_leases.sql");
    if (
      normalized.startsWith("ALTER TABLE transactional_outbox") &&
      normalized.includes("ADD COLUMN provider_attempt_started_at")
    )
      executed.push("007_notification_provider_attempts.sql");
    if (normalized.startsWith("CREATE TABLE support_ticket"))
      executed.push("008_support_requests.sql");
    if (normalized.includes("CREATE TABLE merchant_application"))
      executed.push("009_onboarding_technicians_audit.sql");
    if (normalized.includes("ADD COLUMN technician_id")) executed.push("010_booking_lifecycle.sql");
    if (normalized.includes("CREATE TABLE user_notification"))
      executed.push("011_customer_account_notifications.sql");
    if (normalized.includes("CREATE INDEX merchant_service_service_active_idx"))
      executed.push("012_data_integrity_indexes.sql");
    if (normalized.includes("CREATE TABLE privacy_legal_hold"))
      executed.push("013_privacy_legal_hold.sql");
    if (normalized.includes("CREATE TABLE customer_favourite_merchant"))
      executed.push("014_customer_favourites.sql");
    if (normalized.includes("CREATE TABLE booking_chat_message"))
      executed.push("015_booking_chat.sql");
    if (normalized.includes("CREATE TABLE booking_photo")) executed.push("016_booking_photos.sql");
    if (normalized.includes("CREATE TABLE push_subscription"))
      executed.push("017_push_subscriptions.sql");
    if (normalized.includes("max_concurrent_bookings")) executed.push("018_merchant_capacity.sql");
    if (normalized.includes("ALTER COLUMN locale SET DEFAULT 'te-IN'"))
      executed.push("019_telugu_first_locale_default.sql");
    if (normalized.includes("ALTER COLUMN locale SET DEFAULT 'en-IN'"))
      executed.push("020_english_locale_default.sql");
    if (normalized.includes("CREATE TABLE rate_limit_counter"))
      executed.push("021_rate_limit_counter.sql");
    return { rows: [] };
  });
  const release = vi.fn<(destroy?: boolean) => void>();
  const client = { query, release } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  return { pool, rows, executed, query, release };
}

describe("database migrations", () => {
  it("applies migrations in order and records them idempotently", async () => {
    const fixture = migrationPool();
    expect(await applyMigrations(fixture.pool)).toEqual(migrations);
    expect(fixture.executed).toEqual(migrations);
    expect(fixture.rows.size).toBe(21);
    expect(await applyMigrations(fixture.pool)).toEqual([]);
    expect(fixture.executed).toHaveLength(21);
  });

  it.each([false, true])(
    "stops applying migrations after failure (rollback also fails: %s)",
    async (rollbackFails) => {
      const injected = new Error("synthetic migration DDL failure");
      const fixture = migrationPool({}, (sql) => {
        if (sql.startsWith("ALTER TABLE service_booking") && sql.includes("DROP NOT NULL"))
          throw injected;
        if (rollbackFails && sql === "ROLLBACK") throw new Error("synthetic rollback failure");
      });

      await expect(applyMigrations(fixture.pool)).rejects.toBe(injected);

      // This fake records calls; it does not simulate PostgreSQL transaction semantics.
      const statements = fixture.query.mock.calls.map(([sql]) => sql.trim());
      expect(statements[0]).toBe("BEGIN");
      expect(statements.at(-1)).toBe("ROLLBACK");
      expect(statements).not.toContain("COMMIT");
      expect(fixture.executed).toEqual(migrations.slice(0, 2));
      expect(fixture.rows.has("003_nullable_parts_estimate.sql")).toBe(false);
      expect(fixture.release.mock.calls).toEqual(rollbackFails ? [[true]] : [[]]);
    },
  );

  it("fails closed when the source migration set omits a recorded migration", async () => {
    const fixture = migrationPool({ "000_removed.sql": "previous-checksum" });
    await expect(applyMigrations(fixture.pool)).rejects.toThrow("missing from source");
    expect(fixture.executed).toHaveLength(0);
  });

  it("fails closed when an applied migration checksum has drifted", async () => {
    const fixture = migrationPool({ "001_identity.sql": "wrong-checksum" });
    await expect(applyMigrations(fixture.pool)).rejects.toThrow(
      "Applied migration checksum changed",
    );
    expect(fixture.executed).toHaveLength(0);
  });

  it("upgrades a database with the original identity and marketplace migrations already applied", async () => {
    const identitySql = await readFile(
      new URL("../migrations/001_identity.sql", import.meta.url),
      "utf8",
    );
    const identityChecksum = createHash("sha256")
      .update(identitySql.replace(/\r\n/g, "\n"))
      .digest("hex");
    // This is the checksum recorded by the pre-PR-17 migration history at f5c4b93.
    // Do not derive it from the current source: this test must catch edits to 002.
    const originalMarketplaceChecksum =
      "d60f1e18469f43ec987d6bf268af468439c49fba18edd4016f53e3f3d12fc674";
    const currentMarketplaceSql = await readFile(
      new URL("../migrations/002_marketplace.sql", import.meta.url),
      "utf8",
    );
    expect(
      createHash("sha256").update(currentMarketplaceSql.replace(/\r\n/g, "\n")).digest("hex"),
    ).toBe(originalMarketplaceChecksum);
    const previous = {
      "001_identity.sql": identityChecksum,
      "002_marketplace.sql": originalMarketplaceChecksum,
    };
    const fixture = migrationPool(previous);
    expect(await applyMigrations(fixture.pool)).toEqual(migrations.slice(2));
    expect(fixture.executed).toEqual(migrations.slice(2));
  });

  it("recovers databases that recorded the exact accidental PR 17 marketplace checksum", async () => {
    const identitySql = await readFile(
      new URL("../migrations/001_identity.sql", import.meta.url),
      "utf8",
    );
    const identityChecksum = createHash("sha256")
      .update(identitySql.replace(/\r\n/g, "\n"))
      .digest("hex");
    const fixture = migrationPool({
      "001_identity.sql": identityChecksum,
      "002_marketplace.sql": "f474bbedece28a7503b92fc24d82e84114c3ed585ed58aa2adfa9fcdc41f4e35",
    });
    expect(await applyMigrations(fixture.pool)).toEqual(migrations.slice(2));
    expect(fixture.executed).toEqual(migrations.slice(2));
  });
});
