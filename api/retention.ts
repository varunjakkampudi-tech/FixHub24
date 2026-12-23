import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";

import { writeAuditLog } from "./audit.js";
import type { RetentionPolicyGate } from "./config.js";
import { inTransaction } from "./database.js";
import type { PhotoStorage } from "./photos.js";

/**
 * Retention/erasure executor (CLI: api/run-retention.ts,
 * runbook: docs/runbooks/retention-erasure.md).
 *
 * Policy boundary, honestly stated: no retention policy is approved yet, so
 * this code invents no periods and deletes nothing by default.
 * - Every retention period must be supplied by the operator through the
 *   environment, taken from the approved policy document. A missing period
 *   refuses the run, in dry-run too, so counts are never produced against
 *   made-up numbers.
 * - Dry-run (the default mode) only counts. It is available before policy
 *   approval so the policy decision can be informed by real volumes.
 * - Execute mode additionally requires the approved-policy gate
 *   (FIXHUB24_RETENTION_POLICY_APPROVED=true plus a policy version, see
 *   api/config.ts) and a `--confirm-policy-version` argument matching that
 *   version. The flag records an external legal/owner approval; setting it
 *   without that approval is an operator policy violation, not something
 *   code can detect.
 *
 * What execute does:
 * - Deletes expired operational rows per category (login challenges,
 *   sessions, idempotency records, sent outbox rows, user notifications),
 *   batched per run.
 * - Processes open `account_deletion` privacy requests past the grace
 *   period: personal data is deleted or anonymised in place (see
 *   eraseSubject), the request is completed with the policy version, and
 *   an audit row is written per subject plus one run summary.
 * - Subjects under an active legal hold (privacy_legal_hold, migration
 *   013), with a non-customer role / merchant / technician profile, an
 *   active booking, an open dispute, or an unresolved support ticket are
 *   skipped and counted, never partially erased. Their request stays open.
 *
 * What it deliberately does not do:
 * - `audit_log` rows are never deleted here; audit retention/archival needs
 *   its own approved process.
 * - Booking, quote, payment, invoice, and review-rating records are
 *   retained as transaction records with personal text scrubbed; the
 *   identity row itself is anonymised, not deleted, because RESTRICT
 *   foreign keys from those records (and audit_log/privacy_request) make
 *   hard deletion impossible without destroying transaction history.
 * - Backups, provider-side copies (email/WhatsApp), and logs are outside
 *   this executor; the runbook covers them as separate obligations.
 */

export type RetentionPeriods = {
  loginChallengeDays: number;
  sessionDays: number;
  idempotencyDays: number;
  outboxDays: number;
  notificationDays: number;
  erasureGraceDays: number;
};

const periodVariables: Array<{
  key: keyof RetentionPeriods;
  variable: string;
  minimum: number;
  maximum: number;
}> = [
  {
    key: "loginChallengeDays",
    variable: "FIXHUB24_RETENTION_LOGIN_CHALLENGE_DAYS",
    minimum: 1,
    maximum: 3650,
  },
  { key: "sessionDays", variable: "FIXHUB24_RETENTION_SESSION_DAYS", minimum: 1, maximum: 3650 },
  {
    key: "idempotencyDays",
    variable: "FIXHUB24_RETENTION_IDEMPOTENCY_DAYS",
    minimum: 1,
    maximum: 3650,
  },
  { key: "outboxDays", variable: "FIXHUB24_RETENTION_OUTBOX_DAYS", minimum: 1, maximum: 3650 },
  {
    key: "notificationDays",
    variable: "FIXHUB24_RETENTION_NOTIFICATION_DAYS",
    minimum: 1,
    maximum: 3650,
  },
  {
    key: "erasureGraceDays",
    variable: "FIXHUB24_RETENTION_ERASURE_GRACE_DAYS",
    minimum: 0,
    maximum: 365,
  },
];

/**
 * Read every retention period from the environment. There are no defaults:
 * until a policy is approved there is no correct number to default to, and
 * after approval the numbers must come from that policy, not from code.
 */
export function retentionPeriodsFromEnvironment(environment: NodeJS.ProcessEnv): RetentionPeriods {
  const missing: string[] = [];
  const periods = {} as RetentionPeriods;
  for (const { key, variable, minimum, maximum } of periodVariables) {
    const raw = environment[variable]?.trim();
    if (!raw) {
      missing.push(variable);
      continue;
    }
    if (!/^\d+$/.test(raw) || Number(raw) < minimum || Number(raw) > maximum)
      throw new Error(`${variable} must be an integer between ${minimum} and ${maximum}`);
    periods[key] = Number(raw);
  }
  if (missing.length)
    throw new Error(
      `Retention periods must be set from the approved policy; missing: ${missing.join(", ")}`,
    );
  return periods;
}

export type RetentionArgs = {
  mode: "dry-run" | "execute";
  confirmPolicyVersion?: string;
  limit: number;
};

/** Parse CLI arguments. Default mode is dry-run; execute must be explicit. */
export function parseRetentionArgs(argv: string[]): RetentionArgs {
  let mode: RetentionArgs["mode"] = "dry-run";
  let modeSeen = false;
  let confirmPolicyVersion: string | undefined;
  let limit = 100;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry-run" || arg === "--execute") {
      if (modeSeen) throw new Error("Pass only one of --dry-run or --execute");
      modeSeen = true;
      mode = arg === "--execute" ? "execute" : "dry-run";
    } else if (arg === "--confirm-policy-version") {
      confirmPolicyVersion = argv[index + 1];
      index += 1;
      if (!confirmPolicyVersion) throw new Error("--confirm-policy-version requires a value");
    } else if (arg === "--limit") {
      const raw = argv[index + 1];
      index += 1;
      if (!raw || !/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 1000)
        throw new Error("--limit must be an integer between 1 and 1000");
      limit = Number(raw);
    } else {
      throw new Error(
        `Unknown argument: ${arg}. Usage: run-retention [--dry-run | --execute --confirm-policy-version <version>] [--limit <n>]`,
      );
    }
  }
  return { mode, confirmPolicyVersion, limit };
}

type CategoryKey =
  "loginChallenges" | "sessions" | "idempotencyRecords" | "outboxRows" | "notifications";

type Category = {
  key: CategoryKey;
  periodKey: Exclude<keyof RetentionPeriods, "erasureGraceDays">;
  countSql: string;
  deleteSql: string;
};

// Only terminal/expired operational rows are eligible. Pending/processing/
// failed outbox rows are retained for operations investigation regardless of
// age; a live login challenge or session can never match its cutoff.
const categories: Category[] = [
  {
    key: "loginChallenges",
    periodKey: "loginChallengeDays",
    countSql: "SELECT count(*)::text AS count FROM email_login_challenge WHERE expires_at < $1",
    deleteSql: `DELETE FROM email_login_challenge
      WHERE id IN (SELECT id FROM email_login_challenge WHERE expires_at < $1 ORDER BY expires_at LIMIT $2)`,
  },
  {
    key: "sessions",
    periodKey: "sessionDays",
    countSql: `SELECT count(*)::text AS count FROM identity_session
      WHERE COALESCE(revoked_at, expires_at) < $1`,
    deleteSql: `DELETE FROM identity_session
      WHERE id IN (SELECT id FROM identity_session
        WHERE COALESCE(revoked_at, expires_at) < $1
        ORDER BY COALESCE(revoked_at, expires_at) LIMIT $2)`,
  },
  {
    key: "idempotencyRecords",
    periodKey: "idempotencyDays",
    countSql: "SELECT count(*)::text AS count FROM request_idempotency WHERE created_at < $1",
    deleteSql: `DELETE FROM request_idempotency
      WHERE ctid IN (SELECT ctid FROM request_idempotency WHERE created_at < $1 ORDER BY created_at LIMIT $2)`,
  },
  {
    key: "outboxRows",
    periodKey: "outboxDays",
    countSql: `SELECT count(*)::text AS count FROM transactional_outbox
      WHERE status = 'sent' AND processed_at < $1`,
    deleteSql: `DELETE FROM transactional_outbox
      WHERE id IN (SELECT id FROM transactional_outbox
        WHERE status = 'sent' AND processed_at < $1 ORDER BY processed_at LIMIT $2)`,
  },
  {
    key: "notifications",
    periodKey: "notificationDays",
    countSql: "SELECT count(*)::text AS count FROM user_notification WHERE created_at < $1",
    deleteSql: `DELETE FROM user_notification
      WHERE id IN (SELECT id FROM user_notification WHERE created_at < $1 ORDER BY created_at LIMIT $2)`,
  },
];

type ErasureCandidate = {
  request_id: string;
  subject_id: string;
  subject_status: string;
  email_normalized: string;
  roles: string[];
  has_merchant_profile: boolean;
  has_technician_profile: boolean;
  has_active_booking: boolean;
  has_open_dispute: boolean;
  has_open_support_ticket: boolean;
  has_legal_hold: boolean;
};

const candidateSelect = `
  SELECT pr.id AS request_id, pr.subject_id, s.status AS subject_status,
         s.email_normalized,
         COALESCE((SELECT array_agg(r.role ORDER BY r.role) FROM identity_role r
                   WHERE r.subject_id = s.id), '{}'::text[]) AS roles,
         EXISTS (SELECT 1 FROM merchant_profile mp WHERE mp.subject_id = s.id)
           AS has_merchant_profile,
         EXISTS (SELECT 1 FROM technician_profile tp WHERE tp.subject_id = s.id)
           AS has_technician_profile,
         EXISTS (SELECT 1 FROM service_booking b WHERE b.customer_id = s.id
                 AND b.status IN ('requested', 'offered', 'accepted', 'scheduled',
                                  'in_progress', 'disputed'))
           AS has_active_booking,
         EXISTS (SELECT 1 FROM booking_dispute d WHERE d.raised_by = s.id
                 AND d.status IN ('open', 'in_review'))
           AS has_open_dispute,
         EXISTS (SELECT 1 FROM support_ticket t WHERE t.subject_id = s.id
                 AND t.status <> 'resolved')
           AS has_open_support_ticket,
         EXISTS (SELECT 1 FROM privacy_legal_hold h WHERE h.subject_id = s.id
                 AND h.released_at IS NULL)
           AS has_legal_hold
  FROM privacy_request pr
  JOIN identity_subject s ON s.id = pr.subject_id
  WHERE pr.kind = 'account_deletion' AND pr.status IN ('requested', 'under_review')`;

export type ErasureBlockReason =
  | "legal_hold"
  | "non_customer_account"
  | "active_booking"
  | "open_dispute"
  | "open_support_ticket"
  | "subject_not_deletion_pending";

export function classifyErasureCandidate(
  candidate: ErasureCandidate,
): { eligible: true } | { eligible: false; reason: ErasureBlockReason } {
  if (candidate.has_legal_hold) return { eligible: false, reason: "legal_hold" };
  // Staff/merchant/technician accounts go through the privacy-support
  // process, matching the account-deletion endpoint's customer-only rule.
  if (
    candidate.has_merchant_profile ||
    candidate.has_technician_profile ||
    candidate.roles.some((role) => role !== "customer")
  )
    return { eligible: false, reason: "non_customer_account" };
  if (candidate.has_active_booking) return { eligible: false, reason: "active_booking" };
  if (candidate.has_open_dispute) return { eligible: false, reason: "open_dispute" };
  if (candidate.has_open_support_ticket) return { eligible: false, reason: "open_support_ticket" };
  // 'deleted' with a still-open request is an idempotent completion;
  // anything else (active/suspended) needs manual review, not automation.
  if (!["deletion_pending", "deleted"].includes(candidate.subject_status))
    return { eligible: false, reason: "subject_not_deletion_pending" };
  return { eligible: true };
}

export type RetentionReport = {
  mode: "dry-run" | "execute";
  policyApproved: boolean;
  policyVersion: string | null;
  runId?: string;
  categories: Record<CategoryKey, { eligible: number; deleted?: number }>;
  erasure: {
    candidates: number;
    eligible: number;
    blocked: Partial<Record<ErasureBlockReason, number>>;
    truncated: boolean;
    completed?: number;
    changedDuringRun?: number;
    rowsByTable?: Record<string, number>;
    photoFilesDeleted?: number;
    photoFileDeleteFailures?: number;
  };
};

const dayMs = 24 * 60 * 60 * 1000;

/**
 * Delete or anonymise one subject's personal data inside the caller's
 * transaction. Returns affected row counts per table. The identity row is
 * anonymised in place (RESTRICT foreign keys from transaction/audit records
 * prevent hard deletion); the placeholder email is unique per subject and
 * undeliverable, and the old email is used only to find email-keyed rows
 * (login challenges, technician invites) before it is overwritten.
 */
async function eraseSubject(
  client: PoolClient,
  candidate: ErasureCandidate,
  policyVersion: string,
): Promise<{ rowsByTable: Record<string, number>; photoStorageKeys: string[] }> {
  const subjectId = candidate.subject_id;
  const oldEmail = candidate.email_normalized;
  // Photo bytes live outside PostgreSQL; collect the keys (own uploads and
  // photos on the subject's own bookings, which can show their home) so the
  // caller can delete the files after this transaction commits.
  const photoKeys = await client.query<{ storage_key: string }>(
    `SELECT p.storage_key FROM booking_photo p
     JOIN service_booking b ON b.id = p.booking_id
     WHERE p.uploaded_by = $1 OR b.customer_id = $1`,
    [subjectId],
  );
  const statements: Array<[string, string, unknown[]]> = [
    // Email-keyed rows first, while the old address is still known here.
    [
      "email_login_challenge",
      "DELETE FROM email_login_challenge WHERE email_normalized = $1",
      [oldEmail],
    ],
    [
      "technician_profile_invites",
      `UPDATE technician_profile
       SET invited_email_normalized = NULL, display_name = 'Deleted', phone_e164 = NULL,
           active = false, updated_at = clock_timestamp()
       WHERE invited_email_normalized = $1 AND subject_id IS NULL`,
      [oldEmail],
    ],
    // Direct personal records with no transaction-history value.
    ["identity_session", "DELETE FROM identity_session WHERE subject_id = $1", [subjectId]],
    ["identity_role", "DELETE FROM identity_role WHERE subject_id = $1", [subjectId]],
    // Cascades to whatsapp_verification_challenge; consent events deleted next.
    ["whatsapp_contact", "DELETE FROM whatsapp_contact WHERE subject_id = $1", [subjectId]],
    [
      "whatsapp_consent_event",
      "DELETE FROM whatsapp_consent_event WHERE subject_id = $1",
      [subjectId],
    ],
    ["user_notification", "DELETE FROM user_notification WHERE subject_id = $1", [subjectId]],
    [
      "notification_preference",
      "DELETE FROM notification_preference WHERE subject_id = $1",
      [subjectId],
    ],
    ["request_idempotency", "DELETE FROM request_idempotency WHERE subject_id = $1", [subjectId]],
    // Newer personal records (migrations 014-017): chat, favourites, push
    // subscriptions, and booking photos. Own chat bodies are scrubbed in
    // place so the other participant's thread keeps its shape without the
    // erased subject's words; photo rows go and files are deleted by the
    // caller after commit (see photoStorageKeys).
    [
      "booking_chat_message",
      `UPDATE booking_chat_message SET body = 'Deleted by privacy erasure.'
       WHERE sender_id = $1 AND body <> 'Deleted by privacy erasure.'`,
      [subjectId],
    ],
    ["booking_chat_read", "DELETE FROM booking_chat_read WHERE subject_id = $1", [subjectId]],
    [
      "customer_favourite_merchant",
      "DELETE FROM customer_favourite_merchant WHERE customer_id = $1",
      [subjectId],
    ],
    [
      "customer_favourite_service",
      "DELETE FROM customer_favourite_service WHERE customer_id = $1",
      [subjectId],
    ],
    ["push_subscription", "DELETE FROM push_subscription WHERE subject_id = $1", [subjectId]],
    [
      "booking_photo",
      `DELETE FROM booking_photo p USING service_booking b
       WHERE b.id = p.booking_id AND (p.uploaded_by = $1 OR b.customer_id = $1)`,
      [subjectId],
    ],
    // Addresses referenced by a booking cannot be deleted (RESTRICT);
    // anonymise those, delete the rest.
    [
      "customer_address_deleted",
      `DELETE FROM customer_address a WHERE a.customer_id = $1
       AND NOT EXISTS (SELECT 1 FROM service_booking b WHERE b.address_id = a.id)`,
      [subjectId],
    ],
    [
      "customer_address_anonymised",
      `UPDATE customer_address
       SET label = 'Deleted', address_text = 'Deleted address', locality = 'Deleted',
           latitude = NULL, longitude = NULL,
           deleted_at = COALESCE(deleted_at, clock_timestamp()),
           updated_at = clock_timestamp()
       WHERE customer_id = $1`,
      [subjectId],
    ],
    // Transaction records retained; personal free text scrubbed.
    [
      "service_booking",
      `UPDATE service_booking SET customer_note = '', cancellation_reason = ''
       WHERE customer_id = $1 AND (customer_note <> '' OR cancellation_reason <> '')`,
      [subjectId],
    ],
    [
      "booking_review",
      "UPDATE booking_review SET comment = '' WHERE customer_id = $1 AND comment <> ''",
      [subjectId],
    ],
    [
      "booking_dispute",
      `UPDATE booking_dispute
       SET description = 'Deleted by privacy erasure.', resolution = ''
       WHERE raised_by = $1`,
      [subjectId],
    ],
    [
      "support_ticket",
      `UPDATE support_ticket
       SET subject = 'Deleted request', description = 'Deleted by privacy erasure.',
           response_text = CASE WHEN response_text IS NULL THEN NULL
                                ELSE 'Deleted by privacy erasure.' END
       WHERE subject_id = $1`,
      [subjectId],
    ],
    [
      "support_ticket_response",
      `UPDATE support_ticket_response SET response_text = 'Deleted by privacy erasure.'
       WHERE ticket_id IN (SELECT id FROM support_ticket WHERE subject_id = $1)`,
      [subjectId],
    ],
    [
      "merchant_application",
      `UPDATE merchant_application
       SET business_name = 'Deleted', contact_phone = NULL, locality = 'Deleted',
           latitude = NULL, longitude = NULL, review_note = ''
       WHERE subject_id = $1`,
      [subjectId],
    ],
    // The identity itself: anonymise in place, terminal status.
    [
      "identity_subject",
      `UPDATE identity_subject
       SET email_normalized = 'deleted+' || id::text || '@invalid.example',
           display_name = NULL, email_verified_at = NULL, locale = 'en-IN',
           status = 'deleted', updated_at = clock_timestamp()
       WHERE id = $1`,
      [subjectId],
    ],
    [
      "privacy_request",
      `UPDATE privacy_request
       SET status = 'completed', resolved_at = clock_timestamp(), policy_version = $2,
           resolution_note = 'Erasure/anonymisation executed under the approved retention policy.'
       WHERE id = $1 AND status IN ('requested', 'under_review')`,
      [candidate.request_id, policyVersion],
    ],
  ];

  const rowsByTable: Record<string, number> = {};
  for (const [table, sql, values] of statements) {
    const result = await client.query(sql, values);
    rowsByTable[table] = result.rowCount ?? 0;
  }
  await writeAuditLog(client, {
    actorId: null,
    actorRole: "system",
    action: "privacy.erasure_completed",
    entityType: "privacy_request",
    entityId: candidate.request_id,
    metadata: { policyVersion, anonymised: true },
  });
  return { rowsByTable, photoStorageKeys: photoKeys.rows.map((row) => row.storage_key) };
}

export async function runRetention(
  pool: Pick<Pool, "connect">,
  options: {
    gate: RetentionPolicyGate;
    periods: RetentionPeriods;
    mode: "dry-run" | "execute";
    confirmPolicyVersion?: string;
    limit: number;
    now?: Date;
    /** Photo byte storage; required to erase photo files, counted honestly when absent. */
    photoStorage?: Pick<PhotoStorage, "delete"> | null;
  },
): Promise<RetentionReport> {
  const { gate, periods, mode, limit } = options;
  const now = options.now ?? new Date();

  // Execute gate is checked before any database access.
  if (mode === "execute") {
    if (!gate.policyApproved || !gate.policyVersion)
      throw new Error(
        "Retention execution is disabled: FIXHUB24_RETENTION_POLICY_APPROVED=true and FIXHUB24_RETENTION_POLICY_VERSION must record an approved policy before anything is deleted",
      );
    if (options.confirmPolicyVersion !== gate.policyVersion)
      throw new Error(
        "--confirm-policy-version must exactly match FIXHUB24_RETENTION_POLICY_VERSION; refusing to execute under an unconfirmed policy version",
      );
  }

  const report: RetentionReport = {
    mode,
    policyApproved: gate.policyApproved,
    policyVersion: gate.policyVersion ?? null,
    categories: {} as RetentionReport["categories"],
    erasure: { candidates: 0, eligible: 0, blocked: {}, truncated: false },
  };

  // Category counts (and, in execute mode, batched deletes) in one
  // transaction under the executor advisory lock.
  await inTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      "fixhub24-retention-executor",
    ]);
    for (const category of categories) {
      const cutoff = new Date(now.getTime() - periods[category.periodKey] * dayMs);
      const counted = await client.query<{ count: string }>(category.countSql, [cutoff]);
      const eligible = Number(counted.rows[0]?.count ?? 0);
      report.categories[category.key] = { eligible };
      if (mode === "execute" && eligible > 0) {
        const deleted = await client.query(category.deleteSql, [cutoff, limit]);
        report.categories[category.key].deleted = deleted.rowCount ?? 0;
      } else if (mode === "execute") {
        report.categories[category.key].deleted = 0;
      }
    }
  });

  // Erasure candidates past the grace period. Fetch one extra row to report
  // truncation honestly instead of silently capping the counts.
  const graceCutoff = new Date(now.getTime() - periods.erasureGraceDays * dayMs);
  const candidates = await inTransaction(pool, async (client) => {
    const result = await client.query<ErasureCandidate>(
      `${candidateSelect} AND pr.requested_at <= $1 ORDER BY pr.requested_at, pr.id LIMIT $2`,
      [graceCutoff, limit + 1],
    );
    return result.rows;
  });
  report.erasure.truncated = candidates.length > limit;
  const considered = candidates.slice(0, limit);
  report.erasure.candidates = considered.length;
  const eligibleCandidates: ErasureCandidate[] = [];
  for (const candidate of considered) {
    const classification = classifyErasureCandidate(candidate);
    if (classification.eligible) {
      report.erasure.eligible += 1;
      eligibleCandidates.push(candidate);
    } else {
      report.erasure.blocked[classification.reason] =
        (report.erasure.blocked[classification.reason] ?? 0) + 1;
    }
  }

  if (mode === "dry-run") return report;

  // Execute: each subject in its own transaction, re-checked under lock so
  // a hold/booking/status change since the scan cannot be erased over.
  const policyVersion = gate.policyVersion!;
  report.erasure.completed = 0;
  report.erasure.changedDuringRun = 0;
  report.erasure.rowsByTable = {};
  report.erasure.photoFilesDeleted = 0;
  report.erasure.photoFileDeleteFailures = 0;
  for (const candidate of eligibleCandidates) {
    const outcome = await inTransaction(pool, async (client) => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        "fixhub24-retention-executor",
      ]);
      await client.query("SELECT id FROM identity_subject WHERE id = $1 FOR UPDATE", [
        candidate.subject_id,
      ]);
      const fresh = await client.query<ErasureCandidate>(`${candidateSelect} AND pr.id = $1`, [
        candidate.request_id,
      ]);
      const current = fresh.rows[0];
      if (!current || !classifyErasureCandidate(current).eligible) return null;
      return eraseSubject(client, current, policyVersion);
    });
    if (!outcome) {
      report.erasure.changedDuringRun += 1;
      continue;
    }
    report.erasure.completed += 1;
    for (const [table, count] of Object.entries(outcome.rowsByTable))
      report.erasure.rowsByTable[table] = (report.erasure.rowsByTable[table] ?? 0) + count;
    // Files are deleted only after the erasure transaction has committed;
    // a missing storage handle or a failed delete is counted, never hidden.
    for (const key of outcome.photoStorageKeys) {
      if (!options.photoStorage) {
        report.erasure.photoFileDeleteFailures = (report.erasure.photoFileDeleteFailures ?? 0) + 1;
        continue;
      }
      try {
        await options.photoStorage.delete(key);
        report.erasure.photoFilesDeleted = (report.erasure.photoFilesDeleted ?? 0) + 1;
      } catch {
        report.erasure.photoFileDeleteFailures = (report.erasure.photoFileDeleteFailures ?? 0) + 1;
      }
    }
  }

  // One run-summary audit row. Counts only: no subject ids, emails, or text.
  const runId = randomUUID();
  report.runId = runId;
  const categoriesDeleted = Object.values(report.categories).reduce(
    (total, category) => total + (category.deleted ?? 0),
    0,
  );
  await inTransaction(pool, async (client) => {
    await writeAuditLog(client, {
      actorId: null,
      actorRole: "system",
      action: "retention.run_completed",
      entityType: "retention_run",
      entityId: runId,
      metadata: {
        policyVersion,
        categoriesDeleted,
        erasuresCompleted: report.erasure.completed ?? 0,
        erasuresBlocked: Object.values(report.erasure.blocked).reduce(
          (total, count) => total + (count ?? 0),
          0,
        ),
      },
    });
  });
  return report;
}
