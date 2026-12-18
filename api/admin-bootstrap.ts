import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { z } from "zod";

import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";

/**
 * First-admin bootstrap: the one-time, operator-run path that creates the
 * first `admin` role grant.
 *
 * Why this exists: roles other than `customer` are granted only by an
 * existing admin (api/onboarding.ts), merchant approval, or technician
 * invite, so a fresh database has no way to obtain its first admin except
 * an unaudited manual INSERT. This module replaces that with a deliberate,
 * audited CLI operation (api/bootstrap-admin.ts). There is deliberately no
 * HTTP endpoint: the network surface gains nothing, and OpenAPI is unchanged.
 *
 * Security model, honestly stated:
 * - The operator must already control the host/database environment. The
 *   env gate + strong secret + `--confirm-email` argument are deliberate-
 *   intent checks that prevent accidental or stray invocation; they are not
 *   authentication against someone who already controls the host.
 * - No account or credential is created here and there are no default
 *   credentials. The target identity must already exist, be `active`, and
 *   have a verified email — i.e. the operator first signs in through the
 *   normal email-OTP flow (which grants only `customer`), proving control
 *   of the mailbox, and only then is `admin` added.
 * - One-time: if any `admin` role row already exists, the grant is refused.
 *   Concurrent runs are serialised with an advisory transaction lock, so
 *   two simultaneous invocations cannot both win.
 * - Existing sessions of the target are revoked, forcing a fresh email-OTP
 *   sign-in after privilege elevation.
 * - Grant and refusal are both written to `audit_log` as actor `system`
 *   inside the same transaction. The secret and the email address are never
 *   written to the audit log, stdout, or stderr.
 * - Production API boot refuses to start while the bootstrap gate/secret is
 *   present in its environment (api/config.ts), so the gate cannot be left
 *   armed by accident. See docs/runbooks/first-admin-bootstrap.md.
 */

const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());

const weakSecretPattern =
  /^(secret|changeme|change-me|password|default|development|test|fixhub24|your-secret-here|replace-me|placeholder)([-_]|$)/i;

/** Other secrets the bootstrap secret must never reuse (secret separation). */
const separatedSecretVariables = [
  "AUTH_HMAC_SECRET",
  "WHATSAPP_CONTACT_HMAC_SECRET",
  "WHATSAPP_CONTACT_ENCRYPTION_KEY",
  "RESEND_API_KEY",
  "TWILIO_API_KEY_SECRET",
  "FIXHUB24_METRICS_TOKEN",
] as const;

export type BootstrapAdminConfig = {
  email: string;
  /** Validated for strength/separation; never logged or persisted. */
  secret: string;
};

/**
 * Parse and validate the bootstrap environment. Throws with variable names
 * only — never values — on any problem. Disabled by default: the gate must
 * be exactly "true".
 */
export function bootstrapAdminConfigFromEnvironment(
  environment: NodeJS.ProcessEnv,
): BootstrapAdminConfig {
  if (environment.FIXHUB24_BOOTSTRAP_ADMIN_ENABLED !== "true")
    throw new Error(
      'FIXHUB24_BOOTSTRAP_ADMIN_ENABLED must be exactly "true" to run the first-admin bootstrap; it is disabled by default',
    );

  const email = emailSchema.safeParse(environment.FIXHUB24_BOOTSTRAP_ADMIN_EMAIL ?? "");
  if (!email.success)
    throw new Error("FIXHUB24_BOOTSTRAP_ADMIN_EMAIL must be a valid email address");

  const secret = environment.FIXHUB24_BOOTSTRAP_ADMIN_SECRET;
  if (!secret || !secret.trim())
    throw new Error("FIXHUB24_BOOTSTRAP_ADMIN_SECRET is required to run the first-admin bootstrap");
  if (Buffer.byteLength(secret, "utf8") < 32)
    throw new Error("FIXHUB24_BOOTSTRAP_ADMIN_SECRET must contain at least 32 bytes");
  if (weakSecretPattern.test(secret.trim()))
    throw new Error(
      "FIXHUB24_BOOTSTRAP_ADMIN_SECRET is a known weak/placeholder value; generate a unique random secret",
    );
  for (const name of separatedSecretVariables) {
    if (environment[name] && environment[name] === secret)
      throw new Error(
        `FIXHUB24_BOOTSTRAP_ADMIN_SECRET must not reuse the same value as ${name}; use a distinct secret`,
      );
  }

  return { email: email.data, secret };
}

/**
 * Require an explicit `--confirm-email <email>` argument matching the
 * configured address, so a typo'd environment value cannot silently grant
 * admin to the wrong mailbox. Unknown arguments are refused.
 */
export function assertBootstrapAdminArgs(argv: string[], email: string): void {
  let confirmed: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--confirm-email") {
      confirmed = argv[index + 1];
      index += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}. Usage: bootstrap-admin --confirm-email <email>`);
    }
  }
  const parsed = emailSchema.safeParse(confirmed ?? "");
  if (!parsed.success || parsed.data !== email)
    throw new Error(
      "--confirm-email must exactly match FIXHUB24_BOOTSTRAP_ADMIN_EMAIL; refusing to grant admin to an unconfirmed address",
    );
}

export type BootstrapAdminResult =
  | { status: "granted"; subjectId: string; sessionsRevoked: number }
  | {
      status: "refused";
      reason: "admin_exists" | "subject_not_found" | "subject_not_active" | "email_not_verified";
      subjectId?: string;
    };

/**
 * Grant the first `admin` role, or refuse. Refusals commit their audit row
 * and return normally (the CLI maps them to a non-zero exit); only
 * infrastructure failures throw and roll back.
 */
export async function bootstrapFirstAdmin(
  pool: Pick<Pool, "connect">,
  config: BootstrapAdminConfig,
): Promise<BootstrapAdminResult> {
  return inTransaction(pool, async (client) => {
    // Serialise concurrent bootstrap attempts; the admin-exists check below
    // is only meaningful if no second run can interleave with it.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      "fixhub24-first-admin-bootstrap",
    ]);

    const subject = await client.query<{
      id: string;
      status: string;
      email_verified_at: Date | string | null;
    }>(
      `SELECT id, status, email_verified_at FROM identity_subject
       WHERE email_normalized = $1 FOR UPDATE`,
      [config.email],
    );
    const target = subject.rows[0];

    const refuse = async (
      reason: Extract<BootstrapAdminResult, { status: "refused" }>["reason"],
    ): Promise<BootstrapAdminResult> => {
      await writeAuditLog(client, {
        actorId: null,
        actorRole: "system",
        action: "identity_role.bootstrap_refused",
        entityType: target ? "identity_subject" : "admin_bootstrap",
        entityId: target?.id ?? randomUUID(),
        metadata: { role: "admin", method: "env_gated_cli", reason },
      });
      return { status: "refused", reason, ...(target ? { subjectId: target.id } : {}) };
    };

    const admins = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM identity_role WHERE role = 'admin'",
    );
    if (Number(admins.rows[0]?.count ?? 0) > 0) return refuse("admin_exists");
    if (!target) return refuse("subject_not_found");
    if (target.status !== "active") return refuse("subject_not_active");
    if (!target.email_verified_at) return refuse("email_not_verified");

    // granted_by stays NULL: no existing admin granted this. The audit row
    // below is the provenance record.
    await client.query(
      `INSERT INTO identity_role (subject_id, role, granted_by) VALUES ($1, 'admin', NULL)`,
      [target.id],
    );
    const revoked = await client.query(
      `UPDATE identity_session SET revoked_at = clock_timestamp()
       WHERE subject_id = $1 AND revoked_at IS NULL`,
      [target.id],
    );
    const sessionsRevoked = revoked.rowCount ?? 0;
    await writeAuditLog(client, {
      actorId: null,
      actorRole: "system",
      action: "identity_role.bootstrap_granted",
      entityType: "identity_subject",
      entityId: target.id,
      metadata: { role: "admin", method: "env_gated_cli", sessionsRevoked },
    });
    return { status: "granted", subjectId: target.id, sessionsRevoked };
  });
}
