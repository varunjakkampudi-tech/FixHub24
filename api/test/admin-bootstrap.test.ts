// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";

import {
  assertBootstrapAdminArgs,
  bootstrapAdminConfigFromEnvironment,
  bootstrapFirstAdmin,
} from "../admin-bootstrap";
import { runtimeConfigFromEnvironment } from "../config";

const secret = "bootstrap-secret-that-is-unique-and-long-enough";
const email = "operator@example.test";

function validEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    FIXHUB24_BOOTSTRAP_ADMIN_ENABLED: "true",
    FIXHUB24_BOOTSTRAP_ADMIN_EMAIL: email,
    FIXHUB24_BOOTSTRAP_ADMIN_SECRET: secret,
    ...overrides,
  };
}

type SubjectRow = { id: string; status: string; email_verified_at: string | null } | null;

function bootstrapPool(options: { adminCount?: number; subject?: SubjectRow } = {}) {
  const subjectId = randomUUID();
  const subject: SubjectRow =
    options.subject === undefined
      ? { id: subjectId, status: "active", email_verified_at: "2026-12-18T00:00:00.000Z" }
      : options.subject;
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    if (sql.includes("FROM identity_role WHERE role = 'admin'"))
      return { rows: [{ count: String(options.adminCount ?? 0) }], rowCount: 1 };
    if (sql.includes("FROM identity_subject") && sql.includes("email_normalized"))
      return { rows: subject ? [subject] : [], rowCount: subject ? 1 : 0 };
    if (sql.includes("UPDATE identity_session")) return { rows: [], rowCount: 2 };
    return { rows: [], rowCount: 1 };
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  return { pool, calls, subjectId };
}

describe("first-admin bootstrap config", () => {
  it("is disabled by default and requires the exact gate value", () => {
    expect(() => bootstrapAdminConfigFromEnvironment({})).toThrow(/disabled by default/);
    expect(() =>
      bootstrapAdminConfigFromEnvironment(validEnv({ FIXHUB24_BOOTSTRAP_ADMIN_ENABLED: "1" })),
    ).toThrow(/disabled by default/);
  });

  it("normalises the email and accepts a strong distinct secret", () => {
    const config = bootstrapAdminConfigFromEnvironment(
      validEnv({ FIXHUB24_BOOTSTRAP_ADMIN_EMAIL: "  Operator@Example.Test " }),
    );
    expect(config.email).toBe(email);
  });

  it("refuses an invalid email, short secret, weak secret, and reused secret", () => {
    expect(() =>
      bootstrapAdminConfigFromEnvironment(validEnv({ FIXHUB24_BOOTSTRAP_ADMIN_EMAIL: "nope" })),
    ).toThrow(/FIXHUB24_BOOTSTRAP_ADMIN_EMAIL/);
    expect(() =>
      bootstrapAdminConfigFromEnvironment(validEnv({ FIXHUB24_BOOTSTRAP_ADMIN_SECRET: "short" })),
    ).toThrow(/32 bytes/);
    expect(() =>
      bootstrapAdminConfigFromEnvironment(
        validEnv({ FIXHUB24_BOOTSTRAP_ADMIN_SECRET: "changeme-changeme-changeme-changeme-1" }),
      ),
    ).toThrow(/weak\/placeholder/);
    expect(() =>
      bootstrapAdminConfigFromEnvironment(validEnv({ AUTH_HMAC_SECRET: secret })),
    ).toThrow(/must not reuse.*AUTH_HMAC_SECRET/);
    expect(() =>
      bootstrapAdminConfigFromEnvironment(validEnv({ FIXHUB24_BOOTSTRAP_ADMIN_SECRET: "" })),
    ).toThrow(/is required/);
  });

  it("requires --confirm-email to match exactly and refuses unknown arguments", () => {
    expect(() => assertBootstrapAdminArgs(["--confirm-email", email], email)).not.toThrow();
    expect(() => assertBootstrapAdminArgs([], email)).toThrow(/--confirm-email/);
    expect(() =>
      assertBootstrapAdminArgs(["--confirm-email", "other@example.test"], email),
    ).toThrow(/--confirm-email/);
    expect(() => assertBootstrapAdminArgs(["--force"], email)).toThrow(/Unknown argument/);
  });

  it("production API boot refuses a leftover bootstrap gate or secret", () => {
    const productionEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      FIXHUB24_ENVIRONMENT: "production",
      FIXHUB24_WEB_ORIGINS: "https://app.example.org",
      DATABASE_URL: "postgres://user:pass@db.example.org:5432/fixhub24",
      AUTH_HMAC_SECRET: "a-unique-random-production-secret-value-0123456789",
      RESEND_API_KEY: "re_a-unique-resend-key-value-0123456789",
      RESEND_FROM_EMAIL: "FixHub24 <noreply@mail.example.org>",
    };
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_BOOTSTRAP_ADMIN_ENABLED: "true" }),
    ).toThrow(/FIXHUB24_BOOTSTRAP_ADMIN_ENABLED must not be set/);
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_BOOTSTRAP_ADMIN_SECRET: secret }),
    ).toThrow(/FIXHUB24_BOOTSTRAP_ADMIN_SECRET must not be set/);
  });
});

describe("first-admin bootstrap grant", () => {
  it("grants admin to an existing verified subject, revokes sessions, and audits", async () => {
    const { pool, calls, subjectId } = bootstrapPool();
    const result = await bootstrapFirstAdmin(pool, { email, secret });
    expect(result).toEqual({ status: "granted", subjectId, sessionsRevoked: 2 });

    const sql = calls.map((call) => call.sql);
    expect(sql.some((statement) => statement.includes("pg_advisory_xact_lock"))).toBe(true);
    const grant = calls.find((call) => call.sql.includes("INSERT INTO identity_role"));
    expect(grant?.sql).toContain("'admin', NULL");
    expect(grant?.values).toEqual([subjectId]);
    const audit = calls.find((call) => call.sql.includes("INSERT INTO audit_log"));
    expect(audit?.values).toContain("identity_role.bootstrap_granted");
    expect(audit?.values).toContain("system");
    expect(JSON.parse(String(audit?.values[6]))).toEqual({
      role: "admin",
      method: "env_gated_cli",
      sessionsRevoked: 2,
    });
    expect(sql.at(-1)).toBe("COMMIT");

    // Neither the secret nor the email is persisted anywhere; the email is
    // used only as the subject lookup parameter.
    const persisted = calls.filter(
      (call) => call.sql.includes("INSERT INTO") || call.sql.includes("UPDATE identity_session"),
    );
    for (const call of persisted) {
      expect(call.values).not.toContain(secret);
      expect(call.values).not.toContain(email);
    }
    expect(JSON.stringify(calls.map((call) => call.values))).not.toContain(secret);
  });

  it("refuses when any admin already exists, audits the refusal, and grants nothing", async () => {
    const { pool, calls, subjectId } = bootstrapPool({ adminCount: 1 });
    const result = await bootstrapFirstAdmin(pool, { email, secret });
    expect(result).toEqual({ status: "refused", reason: "admin_exists", subjectId });
    expect(calls.some((call) => call.sql.includes("INSERT INTO identity_role"))).toBe(false);
    expect(calls.some((call) => call.sql.includes("UPDATE identity_session"))).toBe(false);
    const audit = calls.find((call) => call.sql.includes("INSERT INTO audit_log"));
    expect(audit?.values).toContain("identity_role.bootstrap_refused");
    expect(JSON.parse(String(audit?.values[6]))).toMatchObject({ reason: "admin_exists" });
    // Refusal audit commits; it is not rolled back with the refused grant.
    expect(calls.map((call) => call.sql).at(-1)).toBe("COMMIT");
  });

  it.each([
    ["subject_not_found", null],
    [
      "subject_not_active",
      { id: randomUUID(), status: "suspended", email_verified_at: "2026-12-18T00:00:00.000Z" },
    ],
    [
      "subject_not_active",
      {
        id: randomUUID(),
        status: "deletion_pending",
        email_verified_at: "2026-12-18T00:00:00.000Z",
      },
    ],
    ["email_not_verified", { id: randomUUID(), status: "active", email_verified_at: null }],
  ] as const)("refuses with %s and creates no account or credential", async (reason, subject) => {
    const { pool, calls } = bootstrapPool({ subject });
    const result = await bootstrapFirstAdmin(pool, { email, secret });
    expect(result.status).toBe("refused");
    expect(result).toMatchObject({ reason });
    // No identity is created by the bootstrap: sign-in must happen first.
    expect(calls.some((call) => call.sql.includes("INSERT INTO identity_subject"))).toBe(false);
    expect(calls.some((call) => call.sql.includes("INSERT INTO identity_role"))).toBe(false);
    const audit = calls.find((call) => call.sql.includes("INSERT INTO audit_log"));
    expect(audit?.values).toContain("identity_role.bootstrap_refused");
    expect(JSON.stringify(audit?.values)).not.toContain(email);
    expect(JSON.stringify(audit?.values)).not.toContain(secret);
  });
});
