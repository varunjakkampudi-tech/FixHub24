import "dotenv/config";

import { retentionPolicyGateFromEnvironment } from "./config.js";
import { createDatabasePool } from "./database.js";
import { photoStorageFromEnvironment } from "./photos.js";
import { parseRetentionArgs, retentionPeriodsFromEnvironment, runRetention } from "./retention.js";

/**
 * Retention/erasure executor job:
 *   npm run build:api
 *   node dist-api/run-retention.js                      # dry-run counts (default)
 *   node dist-api/run-retention.js --execute \
 *     --confirm-policy-version <approved policy version>
 *
 * Dry-run only counts and needs the retention-period environment variables
 * (taken from the approved policy; there are no defaults). Execute also
 * requires FIXHUB24_RETENTION_POLICY_APPROVED=true with
 * FIXHUB24_RETENTION_POLICY_VERSION recording a real legal/owner approval —
 * until that approval exists, execute must stay off.
 * Full procedure: docs/runbooks/retention-erasure.md.
 *
 * Output is a single JSON report of counts only — no subject ids, email
 * addresses, or personal text.
 */
try {
  const args = parseRetentionArgs(process.argv.slice(2));
  const gate = retentionPolicyGateFromEnvironment(process.env);
  const periods = retentionPeriodsFromEnvironment(process.env);

  const pool = createDatabasePool(process.env, (code) => {
    console.error(`Database pool error: ${code}`);
  });
  if (!pool) throw new Error("DATABASE_URL is required to run the retention executor");
  try {
    const report = await runRetention(pool, {
      gate,
      periods,
      mode: args.mode,
      confirmPolicyVersion: args.confirmPolicyVersion,
      limit: args.limit,
      photoStorage: photoStorageFromEnvironment(),
    });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await pool.end();
  }
} catch (error) {
  // Validator messages name variables, never values. Database errors are
  // reported by code only, never raw text.
  const message =
    error instanceof Error && !("code" in error)
      ? error.message
      : `Retention executor failed (${error instanceof Error && "code" in error ? String(error.code) : "unknown error"})`;
  console.error(message);
  process.exitCode = 1;
}
