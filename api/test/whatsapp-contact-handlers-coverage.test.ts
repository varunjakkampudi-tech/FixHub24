// @vitest-environment node
import express from "express";
import request from "supertest";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";

import {
  createWhatsAppContactHandlers,
  decryptPhone,
  encryptPhone,
  phoneLookupHmac,
} from "../whatsapp-contact";

/**
 * WhatsApp contact handler branches with a small stateful fake database:
 * consent lifecycle, resend throttling, provider failure, contact-changed
 * races and verification attempt bounds. No real provider or Postgres.
 */

const config = {
  hmacSecret: "a-long-enough-test-secret-for-hmac",
  encryptionKey: Buffer.alloc(32, 7),
};
const phone = "+919876543210";
const otherPhone = "+919876543211";

type Contact = {
  phone_hmac: Buffer;
  phone_last_four: string;
  phone_verified_at: Date | null;
  consent_granted_at: Date;
  consent_policy_version: string;
  consent_revoked_at: Date | null;
};
type Challenge = {
  phone_hmac: Buffer;
  code_hmac: Buffer;
  attempt_count: number;
  last_sent_at: Date;
  expires_at: Date;
  consumed_at: Date | null;
};

function fixture(
  options: { roles?: string[]; send?: (to: string, code: string) => Promise<void> } = {},
) {
  const state = {
    identityStatus: "active",
    contact: null as Contact | null,
    challenge: null as Challenge | null,
    events: [] as string[],
    verifyUpdateRowCount: 1,
    failRollback: false,
    failRevokeQuery: false,
    revokeOnShareCheck: false,
    consumeOnShareCheck: false,
  };
  const sent: Array<{ to: string; code: string }> = [];
  const send =
    options.send ??
    (async (to: string, code: string) => {
      sent.push({ to, code });
    });
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    if (sql === "ROLLBACK" && state.failRollback) throw new Error("rollback failed");
    if (sql.includes("FROM identity_subject")) return { rows: [{ status: state.identityStatus }] };
    if (sql.includes("FROM whatsapp_contact wc")) {
      if (!state.contact) return { rows: [] };
      return {
        rows: [
          {
            phone_last_four: state.contact.phone_last_four,
            phone_verified_at: state.contact.phone_verified_at,
            consent_granted_at: state.contact.consent_granted_at,
            consent_policy_version: state.contact.consent_policy_version,
            consent_revoked_at: state.contact.consent_revoked_at,
            verification_pending: Boolean(
              state.challenge &&
              !state.challenge.consumed_at &&
              state.challenge.expires_at.getTime() > Date.now(),
            ),
          },
        ],
      };
    }
    if (sql.includes("INSERT INTO whatsapp_contact")) {
      const samePhone = state.contact && state.contact.phone_hmac.equals(values[4] as Buffer);
      state.contact = {
        phone_hmac: values[4] as Buffer,
        phone_last_four: String(values[5]),
        phone_verified_at: samePhone ? state.contact!.phone_verified_at : null,
        consent_granted_at: values[6] as Date,
        consent_policy_version: String(values[7]),
        consent_revoked_at: null,
      };
      return { rows: [] };
    }
    if (sql.includes("INSERT INTO whatsapp_consent_event")) {
      state.events.push(
        sql.includes("'consent_revoked'")
          ? "consent_revoked"
          : sql.includes("'phone_verified'")
            ? "phone_verified"
            : String(values[2]),
      );
      return { rows: [] };
    }
    if (sql.includes("INSERT INTO whatsapp_verification_challenge")) {
      state.challenge = {
        phone_hmac: values[1] as Buffer,
        code_hmac: values[2] as Buffer,
        attempt_count: 0,
        last_sent_at: values[3] as Date,
        expires_at: values[4] as Date,
        consumed_at: null,
      };
      return { rows: [] };
    }
    if (sql.includes("SELECT last_sent_at FROM whatsapp_verification_challenge")) {
      return { rows: state.challenge ? [{ last_sent_at: state.challenge.last_sent_at }] : [] };
    }
    if (sql.includes("FROM whatsapp_verification_challenge")) {
      if (sql.includes("FOR SHARE") && state.consumeOnShareCheck && state.challenge)
        state.challenge.consumed_at = new Date();
      return { rows: state.challenge ? [state.challenge] : [] };
    }
    if (sql.includes("FROM whatsapp_contact")) {
      // Simulate a concurrent revoke landing between the commit that stored
      // the challenge and the send-phase re-check.
      if (sql.includes("FOR SHARE") && state.revokeOnShareCheck && state.contact)
        state.contact.consent_revoked_at = new Date();
      if (state.failRevokeQuery && sql.includes("consent_policy_version"))
        throw new Error("database unavailable");
      return { rows: state.contact ? [state.contact] : [] };
    }
    if (sql.includes("UPDATE whatsapp_verification_challenge") && sql.includes("attempt_count")) {
      if (state.challenge) {
        if (state.challenge.attempt_count >= 4) state.challenge.consumed_at = new Date();
        state.challenge.attempt_count = Math.min(state.challenge.attempt_count + 1, 5);
      }
      return { rows: [] };
    }
    if (sql.includes("UPDATE whatsapp_verification_challenge SET consumed_at")) {
      if (state.challenge) state.challenge.consumed_at = new Date();
      return { rows: [] };
    }
    if (sql.includes("UPDATE whatsapp_contact SET phone_verified_at")) {
      if (state.verifyUpdateRowCount === 1 && state.contact)
        state.contact.phone_verified_at = new Date();
      return { rows: [], rowCount: state.verifyUpdateRowCount };
    }
    if (sql.includes("UPDATE whatsapp_contact SET consent_revoked_at")) {
      if (state.contact) state.contact.consent_revoked_at = new Date();
      return { rows: [] };
    }
    return { rows: [] };
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.locals.auth = {
      subjectId: "00000000-0000-4000-8000-000000000001",
      roles: options.roles ?? ["customer"],
    };
    next();
  });
  const handlers = createWhatsAppContactHandlers(pool, config, send);
  app.get("/contact", handlers.getContact);
  app.post("/verification", handlers.requestVerification);
  app.post("/verify", handlers.verifyContact);
  app.post("/revoke", handlers.revokeConsent);
  // Surface handler rethrows as 500 instead of hanging the request.
  app.use(
    (_err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(500).json({ error: { code: "INTERNAL" } });
    },
  );
  return { app, state, sent, client };
}

const requestCode = (app: express.Express, phoneE164 = phone) =>
  request(app).post("/verification").send({ phoneE164, consent: true });

describe("whatsapp contact configuration and crypto guards", () => {
  it("refuses weak configuration and invalid encryption inputs", () => {
    const pool = { connect: vi.fn() } as unknown as Pick<Pool, "connect">;
    const send = async () => undefined;
    expect(() =>
      createWhatsAppContactHandlers(pool, { ...config, encryptionKey: Buffer.alloc(16) }, send),
    ).toThrow();
    expect(() =>
      createWhatsAppContactHandlers(pool, { ...config, hmacSecret: "short" }, send),
    ).toThrow();
    expect(() => encryptPhone(phone, "subject", Buffer.alloc(16))).toThrow();
    expect(() => encryptPhone("9876543210", "subject", config.encryptionKey)).toThrow();
    const encrypted = encryptPhone(phone, "subject", config.encryptionKey);
    expect(() => decryptPhone(encrypted, "subject", Buffer.alloc(16))).toThrow();
    expect(() =>
      decryptPhone({ ...encrypted, iv: Buffer.alloc(8) }, "subject", config.encryptionKey),
    ).toThrow();
    expect(() =>
      decryptPhone({ ...encrypted, authTag: Buffer.alloc(8) }, "subject", config.encryptionKey),
    ).toThrow();
    const tampered = Buffer.from(encrypted.ciphertext);
    tampered[0] = (tampered[0] ?? 0) ^ 1;
    expect(() =>
      decryptPhone({ ...encrypted, ciphertext: tampered }, "subject", config.encryptionKey),
    ).toThrow();
  });

  it("requires a customer or merchant role on every handler", async () => {
    const { app } = fixture({ roles: ["admin"] });
    await request(app).get("/contact").expect(403);
    await requestCode(app).expect(403);
    await request(app).post("/verify").send({ code: "123456" }).expect(403);
    await request(app).post("/revoke").send({ confirm: true }).expect(403);
  });
});

describe("whatsapp contact read and verification request", () => {
  it("returns null contact, then masked verified/pending/revoked states", async () => {
    const { app, state } = fixture();
    const empty = await request(app).get("/contact").expect(200);
    expect(empty.body).toEqual({ contact: null });
    expect(empty.headers["cache-control"]).toBe("no-store");

    await requestCode(app).expect(202);
    const pending = await request(app).get("/contact").expect(200);
    expect(pending.body.contact).toMatchObject({
      phone: "•••• 3210",
      verified: false,
      consented: true,
      verificationPending: true,
    });
    expect(JSON.stringify(pending.body)).not.toContain(phone);

    if (state.contact) state.contact.phone_verified_at = new Date();
    if (state.challenge) state.challenge.consumed_at = new Date();
    const verified = await request(app).get("/contact").expect(200);
    expect(verified.body.contact).toMatchObject({ verified: true, verificationPending: false });

    await request(app).post("/revoke").send({ confirm: true }).expect(200);
    const revoked = await request(app).get("/contact").expect(200);
    expect(revoked.body.contact.consented).toBe(false);
  });

  it("validates consent and phone, and refuses unavailable accounts", async () => {
    const { app, state, sent } = fixture();
    await request(app).post("/verification").send({ phoneE164: phone, consent: false }).expect(400);
    await request(app)
      .post("/verification")
      .send({ phoneE164: "9876543210", consent: true })
      .expect(400);
    await request(app)
      .post("/verification")
      .send({ phoneE164: phone, consent: true, extra: 1 })
      .expect(400);
    state.identityStatus = "deletion_pending";
    const unavailable = await requestCode(app).expect(403);
    expect(unavailable.body.error.code).toBe("ACCOUNT_UNAVAILABLE");
    expect(sent).toHaveLength(0);
    expect(state.contact).toBeNull();
  });

  it("throttles resends and short-circuits an already verified same phone", async () => {
    const { app, state, sent } = fixture();
    await requestCode(app).expect(202);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.code).toMatch(/^\d{6}$/);
    const throttled = await requestCode(app).expect(429);
    expect(throttled.body.error.code).toBe("RATE_LIMITED");
    expect(sent).toHaveLength(1);

    // Once verified, re-requesting the same number sends nothing new.
    if (state.contact) state.contact.phone_verified_at = new Date();
    const already = await requestCode(app).expect(200);
    expect(already.body.contact).toMatchObject({ verified: true, consented: true });
    expect(sent).toHaveLength(1);

    // A different number after the resend window records phone_changed and
    // revokes consent for the previous number first.
    if (state.challenge) state.challenge.last_sent_at = new Date(Date.now() - 61_000);
    await requestCode(app, otherPhone).expect(202);
    expect(state.events).toContain("consent_revoked");
    expect(state.events).toContain("phone_changed");
    expect(state.contact?.phone_last_four).toBe("3211");
    expect(state.contact?.phone_verified_at).toBeNull();
  });

  it("consumes the challenge when the provider send fails", async () => {
    const { app, state } = fixture({
      send: async () => {
        throw new Error("provider down");
      },
    });
    const failed = await requestCode(app).expect(503);
    expect(failed.body.error.code).toBe("DELIVERY_UNAVAILABLE");
    expect(JSON.stringify(failed.body)).not.toContain("provider down");
    expect(state.challenge?.consumed_at).not.toBeNull();
  });

  it("refuses to send when consent or the challenge changed mid-request", async () => {
    for (const flip of ["revokeOnShareCheck", "consumeOnShareCheck"] as const) {
      const send = vi.fn(async () => undefined);
      const f = fixture({ send });
      f.state[flip] = true;
      const result = await requestCode(f.app).expect(409);
      expect(result.body.error.code).toBe("CONTACT_CHANGED");
      expect(send).not.toHaveBeenCalled();
    }
  });
});

describe("whatsapp contact verification", () => {
  it("verifies the sent code exactly once and records the event", async () => {
    const { app, state, sent } = fixture();
    await requestCode(app).expect(202);
    const code = sent[0]?.code ?? "";
    await request(app).post("/verify").send({ code: "12345" }).expect(400);
    const wrong = code === "000000" ? "111111" : "000000";
    const rejected = await request(app).post("/verify").send({ code: wrong }).expect(401);
    expect(rejected.body.error.code).toBe("INVALID_CODE");
    expect(state.challenge?.attempt_count).toBe(1);
    const verified = await request(app).post("/verify").send({ code }).expect(200);
    expect(verified.body.contact).toMatchObject({ phone: "•••• 3210", verified: true });
    expect(state.events).toContain("phone_verified");
    // The consumed challenge cannot verify again.
    await request(app).post("/verify").send({ code }).expect(401);
  });

  it("rejects expired, exhausted, revoked and mismatched challenges generically", async () => {
    const scenarios: Array<(f: ReturnType<typeof fixture>) => void> = [
      (f) => {
        if (f.state.challenge) f.state.challenge.expires_at = new Date(Date.now() - 1);
      },
      (f) => {
        if (f.state.challenge) f.state.challenge.attempt_count = 5;
      },
      (f) => {
        if (f.state.contact) f.state.contact.consent_revoked_at = new Date();
      },
      (f) => {
        if (f.state.challenge)
          f.state.challenge.phone_hmac = phoneLookupHmac(config.hmacSecret, otherPhone);
      },
      (f) => {
        f.state.challenge = null;
      },
      (f) => {
        f.state.contact = null;
      },
      (f) => {
        f.state.identityStatus = "suspended";
      },
    ];
    for (const mutate of scenarios) {
      const f = fixture();
      await requestCode(f.app).expect(202);
      const code = f.sent[0]?.code ?? "123456";
      mutate(f);
      const result = await request(f.app).post("/verify").send({ code }).expect(401);
      expect(result.body.error.code).toBe("INVALID_CODE");
      expect(f.state.contact?.phone_verified_at ?? null).toBeNull();
    }
  });

  it("consumes the challenge on the fifth wrong attempt", async () => {
    const { app, state, sent } = fixture();
    await requestCode(app).expect(202);
    const correct = sent[0]?.code ?? "";
    const wrong = correct === "000000" ? "111111" : "000000";
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app).post("/verify").send({ code: wrong }).expect(401);
    }
    expect(state.challenge?.attempt_count).toBe(5);
    expect(state.challenge?.consumed_at).not.toBeNull();
    await request(app).post("/verify").send({ code: correct }).expect(401);
  });

  it("reports contact-changed when the verified update matches no row", async () => {
    const { app, state, sent } = fixture();
    await requestCode(app).expect(202);
    state.verifyUpdateRowCount = 0;
    const result = await request(app)
      .post("/verify")
      .send({ code: sent[0]?.code ?? "" })
      .expect(409);
    expect(result.body.error.code).toBe("CONTACT_CHANGED");
  });
});

describe("whatsapp consent revocation", () => {
  it("requires confirmation and handles missing or already-revoked consent", async () => {
    const { app, state } = fixture();
    const unconfirmed = await request(app).post("/revoke").send({ confirm: false }).expect(400);
    expect(unconfirmed.body.error.code).toBe("CONFIRMATION_REQUIRED");
    const missing = await request(app).post("/revoke").send({ confirm: true }).expect(200);
    expect(missing.body).toEqual({ consented: false });

    await requestCode(app).expect(202);
    const revoked = await request(app).post("/revoke").send({ confirm: true }).expect(200);
    expect(revoked.body).toEqual({ consented: false });
    expect(state.contact?.consent_revoked_at).not.toBeNull();
    expect(state.challenge?.consumed_at).not.toBeNull();
    expect(state.events.filter((e) => e === "consent_revoked")).toHaveLength(1);
    // Revoking again is a no-op without a second event.
    await request(app).post("/revoke").send({ confirm: true }).expect(200);
    expect(state.events.filter((e) => e === "consent_revoked")).toHaveLength(1);
  });

  it("refuses revocation for unavailable accounts", async () => {
    const { app, state } = fixture();
    await requestCode(app).expect(202);
    state.identityStatus = "suspended";
    const result = await request(app).post("/revoke").send({ confirm: true }).expect(403);
    expect(result.body.error.code).toBe("ACCOUNT_UNAVAILABLE");
    expect(state.contact?.consent_revoked_at).toBeNull();
  });

  it("rolls back and rethrows database failures, destroying the client if rollback fails", async () => {
    const failing = fixture();
    await requestCode(failing.app).expect(202);
    failing.state.failRevokeQuery = true;
    await request(failing.app).post("/revoke").send({ confirm: true }).expect(500);
    expect(failing.client.release).toHaveBeenCalledWith(false);

    const destroying = fixture();
    await requestCode(destroying.app).expect(202);
    destroying.state.failRevokeQuery = true;
    destroying.state.failRollback = true;
    await request(destroying.app).post("/revoke").send({ confirm: true }).expect(500);
    expect(destroying.client.release).toHaveBeenCalledWith(true);
  });
});
