import "dotenv/config";

import {
  assertBootstrapAdminArgs,
  bootstrapAdminConfigFromEnvironment,
  bootstrapFirstAdmin,
} from "./admin-bootstrap.js";
import { createDatabasePool } from "./database.js";

/**
 * One-time first-admin bootstrap job:
 *   npm run build:api
 *   FIXHUB24_BOOTSTRAP_ADMIN_ENABLED=true \
 *   FIXHUB24_BOOTSTRAP_ADMIN_EMAIL=<operator mailbox> \
 *   FIXHUB24_BOOTSTRAP_ADMIN_SECRET=<unique random secret, 32+ bytes> \
 *     node dist-api/bootstrap-admin.js --confirm-email <operator mailbox>
 *
 * The operator must first sign in through the normal email-OTP flow so the
 * identity exists with a verified email. Refuses if any admin already
 * exists. Remove the bootstrap environment values immediately afterwards;
 * production API boot refuses to start while they are present.
 * Full procedure: docs/runbooks/first-admin-bootstrap.md.
 *
 * Output is a single JSON line with status/reason/subject id only — never
 * the email address or the secret. Exit code 0 only on a grant.
 */
try {
  const config = bootstrapAdminConfigFromEnvironment(process.env);
  assertBootstrapAdminArgs(process.argv.slice(2), config.email);

  const pool = createDatabasePool(process.env, (code) => {
    console.error(`Database pool error: ${code}`);
  });
  if (!pool) throw new Error("DATABASE_URL is required to run the first-admin bootstrap");
  try {
    const result = await bootstrapFirstAdmin(pool, config);
    console.log(JSON.stringify(result));
    if (result.status !== "granted") process.exitCode = 1;
  } finally {
    await pool.end();
  }
} catch (error) {
  // Messages from the config/argument validators name variables, never
  // values. Database errors are reported by code only, never raw text,
  // which could embed connection details.
  const message =
    error instanceof Error && !("code" in error)
      ? error.message
      : `First-admin bootstrap failed (${error instanceof Error && "code" in error ? String(error.code) : "unknown error"})`;
  console.error(message);
  process.exitCode = 1;
}
