import "dotenv/config";

import { createDatabasePool } from "./database.js";
import { applyMigrations } from "./migrations.js";

/**
 * Standalone migration job: `npm run migrate:api`.
 * Run this as a separate deploy step (with FIXHUB24_RUN_MIGRATIONS_ON_BOOT=false
 * on the API) so schema changes are applied once, before new code serves.
 *
 * Backup/restore hook: take a verified backup (e.g. pg_dump) immediately
 * before running this against production, and rehearse restore on staging.
 * Migrations are forward-only; recovery from a bad migration is restore from
 * that backup, not a down-migration. The operational runbook is owned by the
 * deployment documentation.
 */
const pool = createDatabasePool(process.env, (code) => {
  console.error(`Database pool error: ${code}`);
});
if (!pool) {
  console.error("DATABASE_URL is required to run migrations");
  process.exit(1);
}
try {
  const applied = await applyMigrations(pool);
  console.log(
    applied.length ? `Applied migrations: ${applied.join(", ")}` : "No pending migrations",
  );
} finally {
  await pool.end();
}
