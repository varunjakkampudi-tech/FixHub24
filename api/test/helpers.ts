import { createHmac, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { vi } from "vitest";

import { createApiApp } from "../app";

export const testSecret = "test-hmac-secret-that-is-long-enough-32-bytes";

/**
 * Mock PostgreSQL pool for handler tests. `respond` receives each SQL
 * statement and may return rows; auth/session statements are answered here so
 * tests can sign in with a chosen role. This is a unit-test double only — it
 * never runs in the API runtime.
 */
export function mockApp(
  role: string,
  respond: (sql: string, values: unknown[]) => { rows: unknown[] } | undefined = () => undefined,
) {
  const subjectId = randomUUID();
  const sql: string[] = [];
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  let codeHash: Buffer | undefined;
  let challengeId: string = randomUUID();
  const query = vi.fn(async (statement: string, values: unknown[] = []) => {
    sql.push(statement);
    calls.push({ sql: statement, values });
    if (statement.includes("SELECT count(*)::text AS count FROM email_login_challenge"))
      return { rows: [{ count: "0" }] };
    if (statement.includes("INSERT INTO email_login_challenge")) {
      challengeId = String(values[0]);
      codeHash = createHmac("sha256", testSecret)
        .update(`login-code:${String(values[0])}:${String(values[1])}\0${"123456"}`)
        .digest();
      return { rows: [] };
    }
    if (statement.includes("SELECT id, code_hmac, attempt_count FROM email_login_challenge"))
      return {
        rows: [{ id: challengeId, code_hmac: codeHash, attempt_count: 0 }],
      };
    if (statement.includes("UPDATE technician_profile SET subject_id")) return { rows: [] };
    if (statement.includes("INSERT INTO identity_subject")) return { rows: [{ id: subjectId }] };
    if (statement.includes("SELECT role FROM identity_role")) return { rows: [{ role }] };
    if (statement.includes("SELECT s.subject_id"))
      return { rows: [{ subject_id: subjectId, roles: [role] }] };
    return respond(statement, values) ?? { rows: [] };
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  const app = createApiApp({
    environment: "test",
    allowedOrigins: ["http://localhost:5173"],
    databasePool: pool,
    marketplacePool: pool,
    authConfig: { hmacSecret: testSecret, production: false, webOrigins: [] },
    sendAuthEmail: async () => undefined,
  });
  return { app, pool, subjectId, sql, calls };
}

export async function signIn(app: ReturnType<typeof mockApp>["app"], email = "user@example.test") {
  await request(app).post("/api/v1/auth/code").send({ email }).expect(202);
  const verified = await request(app)
    .post("/api/v1/auth/verify")
    .send({ email, code: "123456" })
    .expect(200);
  const cookies = verified.headers["set-cookie"] as unknown as string[];
  const session = cookies.find((cookie) => cookie.startsWith("fixhub24_session="))!;
  const csrfCookie = cookies.find((cookie) => cookie.startsWith("fixhub24_csrf="))!;
  return {
    cookie: `${session.split(";", 1)[0]}; ${csrfCookie.split(";", 1)[0]}`,
    csrf: decodeURIComponent(csrfCookie.split(";", 1)[0].split("=", 2)[1]),
  };
}
