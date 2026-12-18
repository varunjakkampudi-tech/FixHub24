// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";

import { retentionPolicyGateFromEnvironment, runtimeConfigFromEnvironment } from "../config";
import {
  classifyErasureCandidate,
  parseRetentionArgs,
  retentionPeriodsFromEnvironment,
  runRetention,
  type RetentionPeriods,
} from "../retention";

const periods: RetentionPeriods = {
  loginChallengeDays: 30,
  sessionDays: 90,
  idempotencyDays: 30,
  outboxDays: 90,
  notificationDays: 180,
  erasureGraceDays: 7,
};
const approvedGate = { policyApproved: true, policyVersion: "privacy-2027-01" };
const now = new Date("2027-01-15T00:00:00.000Z");

function candidate(overrides: Record<string, unknown> = {}) {
  return {
    request_id: randomUUID(),
    subject_id: randomUUID(),
    subject_status: "deletion_pending",
    email_normalized: "person@example.test",
    roles: ["customer"],
    has_merchant_profile: false,
    has_technician_profile: false,
    has_active_booking: false,
    has_open_dispute: false,
    has_open_support_ticket: false,
    has_legal_hold: false,
    ...overrides,
  };
}

function retentionPool(candidates: ReturnType<typeof candidate>[], counts = 3) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    if (sql.includes("count(*)::text AS count"))
      return { rows: [{ count: String(counts) }], rowCount: 1 };
    if (sql.includes("FROM privacy_request pr")) {
      // Candidate scan (LIMIT) vs per-subject re-check (request id filter).
      if (sql.includes("pr.id = $1"))
        return { rows: candidates.filter((row) => row.request_id === values[0]), rowCount: 1 };
      return { rows: candidates, rowCount: candidates.length };
    }
    return { rows: [], rowCount: 1 };
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  return { pool, calls };
}

describe("retention policy gate and periods", () => {
  it("defaults to not approved and requires a version when approved", () => {
    expect(retentionPolicyGateFromEnvironment({})).toEqual({ policyApproved: false });
    expect(
      retentionPolicyGateFromEnvironment({
        FIXHUB24_RETENTION_POLICY_APPROVED: "true",
        FIXHUB24_RETENTION_POLICY_VERSION: "privacy-2027-01",
      }),
    ).toEqual(approvedGate);
    expect(() =>
      retentionPolicyGateFromEnvironment({ FIXHUB24_RETENTION_POLICY_APPROVED: "true" }),
    ).toThrow(/FIXHUB24_RETENTION_POLICY_VERSION is required/);
    expect(() =>
      retentionPolicyGateFromEnvironment({ FIXHUB24_RETENTION_POLICY_APPROVED: "yes" }),
    ).toThrow(/must be "true" or "false"/);
    expect(() =>
      retentionPolicyGateFromEnvironment({
        FIXHUB24_RETENTION_POLICY_VERSION: "not a version!",
      }),
    ).toThrow(/FIXHUB24_RETENTION_POLICY_VERSION/);
  });

  it("runtime config carries the gate, default off", () => {
    const config = runtimeConfigFromEnvironment({ NODE_ENV: "test" });
    expect(config.retentionPolicyApproved).toBe(false);
    expect(config.retentionPolicyVersion).toBeUndefined();
  });

  it("requires every period from the environment, with no invented defaults", () => {
    expect(() => retentionPeriodsFromEnvironment({})).toThrow(
      /missing: FIXHUB24_RETENTION_LOGIN_CHALLENGE_DAYS.*FIXHUB24_RETENTION_ERASURE_GRACE_DAYS/,
    );
    const env: NodeJS.ProcessEnv = {
      FIXHUB24_RETENTION_LOGIN_CHALLENGE_DAYS: "30",
      FIXHUB24_RETENTION_SESSION_DAYS: "90",
      FIXHUB24_RETENTION_IDEMPOTENCY_DAYS: "30",
      FIXHUB24_RETENTION_OUTBOX_DAYS: "90",
      FIXHUB24_RETENTION_NOTIFICATION_DAYS: "180",
      FIXHUB24_RETENTION_ERASURE_GRACE_DAYS: "0",
    };
    expect(retentionPeriodsFromEnvironment(env)).toEqual({ ...periods, erasureGraceDays: 0 });
    expect(() =>
      retentionPeriodsFromEnvironment({ ...env, FIXHUB24_RETENTION_SESSION_DAYS: "0" }),
    ).toThrow(/FIXHUB24_RETENTION_SESSION_DAYS must be an integer between 1 and 3650/);
    expect(() =>
      retentionPeriodsFromEnvironment({ ...env, FIXHUB24_RETENTION_ERASURE_GRACE_DAYS: "366" }),
    ).toThrow(/between 0 and 365/);
  });

  it("parses CLI arguments with dry-run as the default", () => {
    expect(parseRetentionArgs([])).toEqual({ mode: "dry-run", limit: 100 });
    expect(
      parseRetentionArgs([
        "--execute",
        "--confirm-policy-version",
        "privacy-2027-01",
        "--limit",
        "5",
      ]),
    ).toEqual({ mode: "execute", confirmPolicyVersion: "privacy-2027-01", limit: 5 });
    expect(() => parseRetentionArgs(["--dry-run", "--execute"])).toThrow(/only one/);
    expect(() => parseRetentionArgs(["--limit", "0"])).toThrow(/--limit/);
    expect(() => parseRetentionArgs(["--force"])).toThrow(/Unknown argument/);
  });
});

describe("erasure candidate classification", () => {
  it("classifies holds and blockers before eligibility", () => {
    expect(classifyErasureCandidate(candidate())).toEqual({ eligible: true });
    expect(classifyErasureCandidate(candidate({ has_legal_hold: true }))).toEqual({
      eligible: false,
      reason: "legal_hold",
    });
    expect(classifyErasureCandidate(candidate({ roles: ["customer", "admin"] }))).toEqual({
      eligible: false,
      reason: "non_customer_account",
    });
    expect(classifyErasureCandidate(candidate({ has_merchant_profile: true }))).toMatchObject({
      reason: "non_customer_account",
    });
    expect(classifyErasureCandidate(candidate({ has_active_booking: true }))).toMatchObject({
      reason: "active_booking",
    });
    expect(classifyErasureCandidate(candidate({ has_open_dispute: true }))).toMatchObject({
      reason: "open_dispute",
    });
    expect(classifyErasureCandidate(candidate({ has_open_support_ticket: true }))).toMatchObject({
      reason: "open_support_ticket",
    });
    expect(classifyErasureCandidate(candidate({ subject_status: "active" }))).toMatchObject({
      reason: "subject_not_deletion_pending",
    });
    // Already-anonymised subject with an open request completes idempotently.
    expect(classifyErasureCandidate(candidate({ subject_status: "deleted", roles: [] }))).toEqual({
      eligible: true,
    });
  });
});

describe("retention executor", () => {
  it("execute refuses before any database access while the policy gate is off", async () => {
    const { pool, calls } = retentionPool([]);
    await expect(
      runRetention(pool, {
        gate: { policyApproved: false },
        periods,
        mode: "execute",
        confirmPolicyVersion: "privacy-2027-01",
        limit: 100,
        now,
      }),
    ).rejects.toThrow(/Retention execution is disabled/);
    expect(pool.connect).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it("execute refuses a mismatched policy-version confirmation", async () => {
    const { pool } = retentionPool([]);
    await expect(
      runRetention(pool, {
        gate: approvedGate,
        periods,
        mode: "execute",
        confirmPolicyVersion: "privacy-2026-99",
        limit: 100,
        now,
      }),
    ).rejects.toThrow(/--confirm-policy-version must exactly match/);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("dry-run reports counts, classifies candidates, and writes nothing", async () => {
    const eligible = candidate();
    const held = candidate({ has_legal_hold: true });
    const blocked = candidate({ has_active_booking: true });
    const { pool, calls } = retentionPool([eligible, held, blocked]);
    const report = await runRetention(pool, {
      gate: { policyApproved: false },
      periods,
      mode: "dry-run",
      limit: 100,
      now,
    });
    expect(report.mode).toBe("dry-run");
    expect(report.policyApproved).toBe(false);
    expect(report.categories.loginChallenges).toEqual({ eligible: 3 });
    expect(report.categories.notifications).toEqual({ eligible: 3 });
    expect(report.erasure).toMatchObject({
      candidates: 3,
      eligible: 1,
      blocked: { legal_hold: 1, active_booking: 1 },
      truncated: false,
    });
    const writes = calls.filter((call) => /^\s*(DELETE|UPDATE|INSERT)/.test(call.sql));
    expect(writes).toHaveLength(0);
    // Cutoffs come from the supplied periods relative to `now`.
    const challengeCount = calls.find((call) => call.sql.includes("FROM email_login_challenge"));
    expect((challengeCount?.values[0] as Date).toISOString()).toBe("2026-12-16T00:00:00.000Z");
  });

  it("execute deletes categories in batches, erases eligible subjects, skips held ones, and audits", async () => {
    const eligible = candidate();
    const held = candidate({ has_legal_hold: true });
    const { pool, calls } = retentionPool([eligible, held]);
    const report = await runRetention(pool, {
      gate: approvedGate,
      periods,
      mode: "execute",
      confirmPolicyVersion: "privacy-2027-01",
      limit: 100,
      now,
    });

    expect(report.categories.loginChallenges).toEqual({ eligible: 3, deleted: 1 });
    expect(report.categories.outboxRows.deleted).toBe(1);
    expect(report.erasure.completed).toBe(1);
    expect(report.erasure.blocked).toEqual({ legal_hold: 1 });
    expect(report.erasure.rowsByTable?.identity_subject).toBe(1);
    expect(report.runId).toBeTruthy();

    const sql = calls.map((call) => call.sql);
    // Batched, terminal-only category deletes.
    const outboxDelete = sql.find((statement) =>
      statement.includes("DELETE FROM transactional_outbox"),
    );
    expect(outboxDelete).toContain("status = 'sent'");
    expect(outboxDelete).toContain("LIMIT $2");
    // Erasure anonymises in place and completes the request with provenance.
    const subjectUpdate = sql.find((statement) => statement.includes("UPDATE identity_subject"));
    expect(subjectUpdate).toContain("'deleted+' || id::text || '@invalid.example'");
    expect(subjectUpdate).toContain("status = 'deleted'");
    const requestUpdate = calls.find((call) => call.sql.includes("UPDATE privacy_request"));
    expect(requestUpdate?.sql).toContain("policy_version = $2");
    expect(requestUpdate?.values).toEqual([eligible.request_id, "privacy-2027-01"]);
    // Held subject is untouched: no statement targets it.
    for (const call of calls) expect(call.values).not.toContain(held.subject_id);
    // Audit: per-subject completion + run summary, counts only.
    const audits = calls.filter((call) => call.sql.includes("INSERT INTO audit_log"));
    expect(audits.map((call) => call.values[3])).toEqual([
      "privacy.erasure_completed",
      "retention.run_completed",
    ]);
    const summary = JSON.parse(String(audits[1].values[6]));
    expect(summary).toMatchObject({
      policyVersion: "privacy-2027-01",
      erasuresCompleted: 1,
      erasuresBlocked: 1,
    });
    // The old email is used only to find email-keyed rows, never audited.
    for (const audit of audits)
      expect(JSON.stringify(audit.values)).not.toContain("person@example.test");
    // audit_log itself is never a deletion target.
    expect(sql.some((statement) => statement.includes("DELETE FROM audit_log"))).toBe(false);
  });

  it("execute re-checks eligibility under lock and skips subjects that changed", async () => {
    const eligible = candidate();
    const { calls } = retentionPool([eligible]);
    // Simulate a legal hold landing between scan and erasure: the fresh
    // re-check row reports the hold.
    const query = vi.fn(async (sql: string, values: unknown[] = []) => {
      calls.push({ sql, values });
      if (sql.includes("count(*)::text AS count")) return { rows: [{ count: "0" }], rowCount: 1 };
      if (sql.includes("FROM privacy_request pr")) {
        if (sql.includes("pr.id = $1"))
          return { rows: [{ ...eligible, has_legal_hold: true }], rowCount: 1 };
        return { rows: [eligible], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });
    const client = { query, release: vi.fn() } as unknown as PoolClient;
    const changingPool = {
      connect: vi.fn().mockResolvedValue(client),
    } as unknown as Pick<Pool, "connect">;

    const report = await runRetention(changingPool, {
      gate: approvedGate,
      periods,
      mode: "execute",
      confirmPolicyVersion: "privacy-2027-01",
      limit: 100,
      now,
    });
    expect(report.erasure.completed).toBe(0);
    expect(report.erasure.changedDuringRun).toBe(1);
    expect(calls.some((call) => call.sql.includes("UPDATE identity_subject"))).toBe(false);
  });

  it("reports truncation when candidates exceed the limit", async () => {
    const many = [candidate(), candidate(), candidate()];
    const { pool } = retentionPool(many);
    const report = await runRetention(pool, {
      gate: { policyApproved: false },
      periods,
      mode: "dry-run",
      limit: 2,
      now,
    });
    expect(report.erasure.truncated).toBe(true);
    expect(report.erasure.candidates).toBe(2);
  });
});
