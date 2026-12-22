// @vitest-environment node
import { createHmac, randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";

import { authConfigFromEnvironment, createAuthHandlers } from "../auth";

/**
 * Auth handler branches beyond the happy-path sign-in: configuration guards,
 * rate limiting, delivery failure, code attempt handling, technician linking,
 * session/CSRF enforcement, logout and account-deletion requests.
 * Mocked-pool evidence only.
 */

const secret = "test-hmac-secret-that-is-long-enough-32-bytes";
const email = "user@example.test";
const codeDigest = (challengeId: string, code: string, forEmail = email) =>
  createHmac("sha256", secret).update(`login-code:${challengeId}:${forEmail}\0${code}`).digest();

type Responder = (sql: string, values: unknown[]) => { rows: unknown[] } | undefined;

function fixture(
  respond: Responder = () => undefined,
  options: {
    production?: boolean;
    sendEmail?: (email: string, code: string) => Promise<void>;
    auth?: { subjectId: string; roles: string[] } | null;
  } = {},
) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const sent: Array<{ email: string; code: string }> = [];
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    return respond(sql, values) ?? { rows: [] };
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  const handlers = createAuthHandlers(
    pool,
    { hmacSecret: secret, production: options.production ?? false, webOrigins: [] },
    options.sendEmail ??
      (async (to, code) => {
        sent.push({ email: to, code });
      }),
  );
  const app = express();
  app.use(express.json());
  app.post("/code", handlers.requestCode);
  app.post("/verify", handlers.verifyCode);
  app.get("/me", handlers.requireSession, (_req, res) =>
    res.status(200).json({ auth: res.locals.auth }),
  );
  app.post("/me", handlers.requireSession, (_req, res) => res.status(200).json({ ok: true }));
  app.get("/admin", handlers.requireSession, handlers.requireAnyRole("admin"), (_req, res) =>
    res.status(200).json({ ok: true }),
  );
  app.post("/logout", handlers.logout);
  app.post(
    "/deletion",
    (_req, res, next) => {
      if (options.auth !== null)
        res.locals.auth = options.auth ?? { subjectId: "customer-1", roles: ["customer"] };
      next();
    },
    handlers.requestAccountDeletion,
  );
  app.use(
    (_err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(500).json({ error: { code: "INTERNAL" } });
    },
  );
  return { app, calls, sent, client, handlers };
}

describe("auth configuration from environment", () => {
  it("returns null without a secret and rejects weak or placeholder secrets", () => {
    expect(authConfigFromEnvironment({})).toBeNull();
    expect(() => authConfigFromEnvironment({ AUTH_HMAC_SECRET: "short" })).toThrow();
    expect(() => authConfigFromEnvironment({ AUTH_HMAC_SECRET: " ".repeat(40) })).toThrow();
    expect(() =>
      authConfigFromEnvironment({ AUTH_HMAC_SECRET: `changeme-${"x".repeat(40)}` }),
    ).toThrow();
    expect(() =>
      authConfigFromEnvironment({ AUTH_HMAC_SECRET: `Password-${"x".repeat(40)}` }),
    ).toThrow();
  });

  it("parses web origins and the production flag", () => {
    const config = authConfigFromEnvironment({
      AUTH_HMAC_SECRET: secret,
      NODE_ENV: "production",
      FIXHUB24_WEB_ORIGINS: " https://example.test , https://www.example.test,, ",
    });
    expect(config).toEqual({
      hmacSecret: secret,
      production: true,
      webOrigins: ["https://example.test", "https://www.example.test"],
    });
    expect(authConfigFromEnvironment({ AUTH_HMAC_SECRET: secret })?.webOrigins).toEqual([
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ]);
  });
});

describe("auth code request", () => {
  it("validates email and normalizes case before issuing a challenge", async () => {
    const { app, calls, sent } = fixture((sql) =>
      sql.includes("SELECT count(*)") ? { rows: [{ count: "0" }] } : undefined,
    );
    await request(app).post("/code").send({ email: "not-an-email" }).expect(400);
    await request(app).post("/code").send({ email, extra: 1 }).expect(400);
    const issued = await request(app)
      .post("/code")
      .send({ email: "  User@Example.TEST " })
      .expect(202);
    // No locale was supplied, so the English (en-IN) default message is used;
    // it must stay non-enumerating about whether the address can receive mail.
    expect(issued.body.message).toBe(
      "If this address can receive sign-in messages, a code has been sent.",
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]?.email).toBe(email);
    expect(sent[0]?.code).toMatch(/^\d{6}$/);
    const insert = calls.find((c) => c.sql.includes("INSERT INTO email_login_challenge"));
    expect(insert?.values[1]).toBe(email);
    // The stored digest matches the sent code; the code itself is never stored.
    expect(
      (insert?.values[2] as Buffer).equals(codeDigest(String(insert?.values[0]), sent[0]!.code)),
    ).toBe(true);
  });

  it("rate-limits after five recent challenges without sending email", async () => {
    const { app, calls, sent } = fixture((sql) =>
      sql.includes("SELECT count(*)") ? { rows: [{ count: "5" }] } : undefined,
    );
    const limited = await request(app).post("/code").send({ email }).expect(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    expect(sent).toHaveLength(0);
    expect(calls.some((c) => c.sql.includes("INSERT INTO email_login_challenge"))).toBe(false);
    expect(calls.map((c) => c.sql)).toContain("ROLLBACK");
  });

  it("consumes the challenge when email delivery fails", async () => {
    const { app, calls } = fixture(
      (sql) => (sql.includes("SELECT count(*)") ? { rows: [{ count: "0" }] } : undefined),
      {
        sendEmail: async () => {
          throw new Error("smtp down");
        },
      },
    );
    const failed = await request(app).post("/code").send({ email }).expect(503);
    expect(failed.body.error.code).toBe("DELIVERY_UNAVAILABLE");
    expect(JSON.stringify(failed.body)).not.toContain("smtp down");
    expect(calls.some((c) => c.sql.includes("UPDATE email_login_challenge SET consumed_at"))).toBe(
      true,
    );
  });

  it("rolls back database failures and destroys the client if rollback fails", async () => {
    const failing = fixture((sql) => {
      if (sql.includes("SELECT count(*)")) throw new Error("db down");
      return undefined;
    });
    await request(failing.app).post("/code").send({ email }).expect(500);
    expect(failing.client.release).toHaveBeenCalledWith();

    const destroying = fixture((sql) => {
      if (sql === "ROLLBACK") throw new Error("rollback failed");
      if (sql.includes("SELECT count(*)")) throw new Error("db down");
      return undefined;
    });
    await request(destroying.app).post("/code").send({ email }).expect(500);
    expect(destroying.client.release).toHaveBeenCalledWith(true);
  });
});

describe("auth code verification", () => {
  const challengeId = randomUUID();
  function verifyFixture(overrides: {
    challenges?: unknown[];
    subjectRows?: unknown[];
    linkedRows?: unknown[];
    roleRows?: unknown[];
    production?: boolean;
  }) {
    return fixture(
      (sql) => {
        if (sql.includes("SELECT id, code_hmac, attempt_count"))
          return {
            rows: overrides.challenges ?? [
              { id: challengeId, code_hmac: codeDigest(challengeId, "123456"), attempt_count: 0 },
            ],
          };
        if (sql.includes("INSERT INTO identity_subject"))
          return { rows: overrides.subjectRows ?? [{ id: "subject-1" }] };
        if (sql.includes("UPDATE technician_profile")) return { rows: overrides.linkedRows ?? [] };
        if (sql.includes("SELECT role FROM identity_role"))
          return { rows: overrides.roleRows ?? [{ role: "customer" }] };
        return undefined;
      },
      { production: overrides.production },
    );
  }

  it("validates input and rejects missing or wrong codes with attempt accounting", async () => {
    const { app, calls } = verifyFixture({});
    await request(app).post("/verify").send({ email, code: "12345" }).expect(400);
    await request(app).post("/verify").send({ email: "bad", code: "123456" }).expect(400);
    const wrong = await request(app).post("/verify").send({ email, code: "000000" }).expect(401);
    expect(wrong.body.error.code).toBe("INVALID_CODE");
    expect(calls.some((c) => c.sql.includes("attempt_count = LEAST"))).toBe(true);

    const none = verifyFixture({ challenges: [] });
    await request(none.app).post("/verify").send({ email, code: "123456" }).expect(401);
    expect(none.calls.map((c) => c.sql)).toContain("ROLLBACK");
  });

  it("refuses sign-in for unavailable accounts after consuming challenges", async () => {
    const { app } = verifyFixture({ subjectRows: [] });
    const result = await request(app).post("/verify").send({ email, code: "123456" }).expect(403);
    expect(result.body.error.code).toBe("ACCOUNT_UNAVAILABLE");
  });

  it("links invited technicians and grants the technician role", async () => {
    const { app, calls } = verifyFixture({
      linkedRows: [{ merchant_id: "merchant-1" }],
      roleRows: [{ role: "customer" }, { role: "technician" }],
    });
    const result = await request(app).post("/verify").send({ email, code: "123456" }).expect(200);
    expect(result.body).toEqual({ authenticated: true, roles: ["customer", "technician"] });
    const grant = calls.find((c) => c.sql.includes("'technician'"));
    expect(grant?.values).toEqual(["subject-1", "merchant-1"]);
  });

  it("creates the default customer role for a first sign-in", async () => {
    const { app, calls } = verifyFixture({ roleRows: [] });
    const result = await request(app).post("/verify").send({ email, code: "123456" }).expect(200);
    expect(result.body.roles).toEqual(["customer"]);
    expect(calls.some((c) => c.sql.includes("INSERT INTO identity_role"))).toBe(true);
    const cookies = result.headers["set-cookie"] as unknown as string[];
    expect(cookies.some((c) => c.startsWith("fixhub24_session=") && c.includes("HttpOnly"))).toBe(
      true,
    );
    expect(cookies.some((c) => c.startsWith("fixhub24_csrf="))).toBe(true);
  });

  it("uses __Host- Secure cookies in production", async () => {
    const { app } = verifyFixture({ production: true });
    const result = await request(app).post("/verify").send({ email, code: "123456" }).expect(200);
    const cookies = result.headers["set-cookie"] as unknown as string[];
    expect(cookies.every((c) => c.startsWith("__Host-fixhub24_") && c.includes("; Secure"))).toBe(
      true,
    );
  });

  it("rolls back verification database failures", async () => {
    const failing = fixture((sql) => {
      if (sql.includes("SELECT id, code_hmac")) throw new Error("db down");
      return undefined;
    });
    await request(failing.app).post("/verify").send({ email, code: "123456" }).expect(500);
    expect(failing.calls.map((c) => c.sql)).toContain("ROLLBACK");

    const destroying = fixture((sql) => {
      if (sql === "ROLLBACK") throw new Error("rollback failed");
      if (sql.includes("SELECT id, code_hmac")) throw new Error("db down");
      return undefined;
    });
    await request(destroying.app).post("/verify").send({ email, code: "123456" }).expect(500);
    expect(destroying.client.release).toHaveBeenCalledWith(true);
  });
});

describe("auth session, CSRF, roles and logout", () => {
  const sessionRows = [{ subject_id: "subject-1", roles: ["customer"] }];
  const cookie = "fixhub24_session=token-1; fixhub24_csrf=csrf-1";

  it("requires both cookies and does not clear cookies when none are presented", async () => {
    const { app } = fixture(() => ({ rows: sessionRows }));
    const missing = await request(app).get("/me").expect(401);
    expect(missing.body.error.code).toBe("AUTH_REQUIRED");
    expect(missing.headers["set-cookie"]).toBeUndefined();
    await request(app).get("/me").set("Cookie", "fixhub24_session=token-1").expect(401);
    await request(app)
      .get("/me")
      .set("Cookie", "fixhub24_session=%E0%A4%A; fixhub24_csrf=csrf-1")
      .expect(401);
  });

  it("clears cookies for an invalid session and keeps them on CSRF failure", async () => {
    const invalid = fixture(() => ({ rows: [] }));
    const rejected = await request(invalid.app).get("/me").set("Cookie", cookie).expect(401);
    const cleared = rejected.headers["set-cookie"] as unknown as string[];
    expect(cleared.every((c) => c.includes("Max-Age=0"))).toBe(true);

    const { app } = fixture(() => ({ rows: sessionRows }));
    const csrf = await request(app).post("/me").set("Cookie", cookie).expect(403);
    expect(csrf.body.error.code).toBe("CSRF_FAILED");
    expect(csrf.headers["set-cookie"]).toBeUndefined();
    await request(app)
      .post("/me")
      .set("Cookie", cookie)
      .set("x-csrf-token", "wrong-length")
      .expect(403);
    await request(app).post("/me").set("Cookie", cookie).set("x-csrf-token", "csrf-1").expect(200);
    const me = await request(app).get("/me").set("Cookie", cookie).expect(200);
    expect(me.body.auth).toEqual({ subjectId: "subject-1", roles: ["customer"] });
  });

  it("enforces roles after authentication", async () => {
    const customer = fixture(() => ({ rows: sessionRows }));
    const denied = await request(customer.app).get("/admin").set("Cookie", cookie).expect(403);
    expect(denied.body.error.code).toBe("ROLE_REQUIRED");
    const admin = fixture(() => ({ rows: [{ subject_id: "a1", roles: ["admin"] }] }));
    await request(admin.app).get("/admin").set("Cookie", cookie).expect(200);
  });

  it("passes session lookup failures to the error handler", async () => {
    const { app } = fixture((sql) => {
      if (sql.includes("FROM identity_session")) throw new Error("db down");
      return undefined;
    });
    await request(app).get("/me").set("Cookie", cookie).expect(500);
  });

  it("logout revokes the presented session and clears cookies, with or without a token", async () => {
    const { app, calls } = fixture();
    const out = await request(app).post("/logout").set("Cookie", cookie).expect(204);
    expect(calls.some((c) => c.sql.includes("UPDATE identity_session SET revoked_at"))).toBe(true);
    const cleared = out.headers["set-cookie"] as unknown as string[];
    expect(cleared).toHaveLength(2);
    expect(cleared.every((c) => c.includes("Max-Age=0"))).toBe(true);

    const anonymous = fixture();
    await request(anonymous.app).post("/logout").expect(204);
    expect(anonymous.calls).toHaveLength(0);
  });
});

describe("auth account-deletion request", () => {
  it("requires confirmation and a customer-only account", async () => {
    const { app } = fixture();
    const unconfirmed = await request(app).post("/deletion").send({ confirm: false }).expect(400);
    expect(unconfirmed.body.error.code).toBe("CONFIRMATION_REQUIRED");

    for (const auth of [
      null,
      { subjectId: "m1", roles: ["merchant"] },
      { subjectId: "c1", roles: ["customer", "merchant"] },
      { subjectId: "c1", roles: [] },
    ]) {
      const f = fixture(() => undefined, { auth });
      const denied = await request(f.app).post("/deletion").send({ confirm: true }).expect(403);
      expect(denied.body.error.code).toBe("ACTION_DENIED");
    }
  });

  it("records a new request, disables access and clears cookies", async () => {
    const { app, calls } = fixture((sql) => {
      if (sql.includes("FROM privacy_request")) return { rows: [] };
      if (sql.includes("INSERT INTO privacy_request")) return { rows: [{ id: "request-1" }] };
      return undefined;
    });
    const result = await request(app).post("/deletion").send({ confirm: true }).expect(202);
    expect(result.body).toMatchObject({ requestId: "request-1", status: "requested" });
    expect(result.body.message).toContain("not confirmation that all records have been deleted");
    expect(calls.some((c) => c.sql.includes("status = 'deletion_pending'"))).toBe(true);
    expect(calls.some((c) => c.sql.includes("UPDATE identity_session SET revoked_at"))).toBe(true);
    const cleared = result.headers["set-cookie"] as unknown as string[];
    expect(cleared.every((c) => c.includes("Max-Age=0"))).toBe(true);
  });

  it("reuses an existing open request instead of creating a duplicate", async () => {
    const { app, calls } = fixture((sql) =>
      sql.includes("FROM privacy_request")
        ? { rows: [{ id: "request-existing", status: "under_review" }] }
        : undefined,
    );
    const result = await request(app).post("/deletion").send({ confirm: true }).expect(202);
    expect(result.body).toMatchObject({ requestId: "request-existing", status: "under_review" });
    expect(calls.some((c) => c.sql.includes("INSERT INTO privacy_request"))).toBe(false);
  });
});
