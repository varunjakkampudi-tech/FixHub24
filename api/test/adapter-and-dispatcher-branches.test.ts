// @vitest-environment node
import type { Response } from "express";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";

import { actorOf, authRequired, conflict, invalidInput, notFound } from "../actor";
import { parseWebOrigins, runtimeConfigFromEnvironment } from "../config";
import { createDatabasePool, inTransaction } from "../database";
import { offerBookingToEligibleMerchants } from "../dispatch";
import { createResendEmailSender, resendConfigFromEnvironment } from "../email";
import { createNotificationOutboxDispatcher } from "../notification-outbox";
import {
  createTwilioBookingNotificationSender,
  createTwilioWhatsAppSender,
  twilioConfigFromEnvironment,
} from "../twilio";
import { encryptPhone } from "../whatsapp-contact";

/**
 * Uncovered pure-logic / adapter / dispatcher branches.
 * Mocked pool + mocked fetch only; no real Postgres, provider, or timers.
 */

function fakeResponse(auth?: unknown) {
  const res = {
    locals: auth === undefined ? {} : { auth },
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
  };
  return res as unknown as Response & typeof res;
}

describe("actor helpers fail closed on malformed session locals", () => {
  it("returns undefined without a string subject and filters non-string roles", () => {
    expect(actorOf(fakeResponse())).toBeUndefined();
    expect(actorOf(fakeResponse({ subjectId: 42, roles: ["customer"] }))).toBeUndefined();
    expect(actorOf(fakeResponse({ subjectId: "subject-1" }))).toEqual({
      subjectId: "subject-1",
      roles: [],
    });
    expect(actorOf(fakeResponse({ subjectId: "subject-1", roles: "customer" }))).toEqual({
      subjectId: "subject-1",
      roles: [],
    });
    expect(
      actorOf(fakeResponse({ subjectId: "subject-1", roles: ["customer", 7, null, "merchant"] })),
    ).toEqual({ subjectId: "subject-1", roles: ["customer", "merchant"] });
  });

  it("writes the shared error envelopes with default and custom messages", () => {
    const auth = fakeResponse();
    authRequired(auth);
    expect(auth.statusCode).toBe(401);
    expect(auth.body).toEqual({
      error: { code: "AUTH_REQUIRED", message: "Sign in to continue." },
    });

    const invalid = fakeResponse();
    invalidInput(invalid);
    expect(invalid.statusCode).toBe(400);
    expect(invalid.body).toEqual({
      error: { code: "INVALID_INPUT", message: "Check the submitted information." },
    });
    const custom = fakeResponse();
    invalidInput(custom, "Choose a date.");
    expect(custom.body).toEqual({ error: { code: "INVALID_INPUT", message: "Choose a date." } });

    const missing = fakeResponse();
    notFound(missing, "THING_NOT_FOUND", "The thing was not found.");
    expect(missing.statusCode).toBe(404);
    expect(missing.body).toEqual({
      error: { code: "THING_NOT_FOUND", message: "The thing was not found." },
    });

    const clash = fakeResponse();
    conflict(clash, "THING_TAKEN", "The thing is taken.");
    expect(clash.statusCode).toBe(409);
    expect(clash.body).toEqual({ error: { code: "THING_TAKEN", message: "The thing is taken." } });
  });
});

const productionEnv = {
  NODE_ENV: "production",
  FIXHUB24_ENVIRONMENT: "production",
  FIXHUB24_WEB_ORIGINS: "https://app.example.org",
  DATABASE_URL: "postgres://user:pass@db.example.org:5432/fixhub24",
  AUTH_HMAC_SECRET: "a-production-auth-secret-with-32-plus-bytes",
  RESEND_API_KEY: "re_production_key_with_enough_length",
  RESEND_FROM_EMAIL: "FixHub24 <noreply@mail.example.org>",
} satisfies NodeJS.ProcessEnv;

describe("runtime config branches not covered by the production-refusal suite", () => {
  it("rejects origins that are not exact http(s) origins", () => {
    expect(parseWebOrigins(undefined)).toEqual(["http://localhost:5173", "http://127.0.0.1:5173"]);
    expect(parseWebOrigins(" https://app.example.org , https://admin.example.org ")).toEqual([
      "https://app.example.org",
      "https://admin.example.org",
    ]);
    for (const raw of [
      "https://app.example.org/path",
      "https://app.example.org?next=/",
      "ftp://app.example.org",
      " , ",
    ]) {
      expect(() => parseWebOrigins(raw), raw).toThrow(/exact origins/);
    }
    // A scheme-less value is still refused at boot (URL parsing throws).
    expect(() => parseWebOrigins("app.example.org")).toThrow();
  });

  it("parses explicit false docs, non-production trust-proxy, and rejects bad subnets", () => {
    const config = runtimeConfigFromEnvironment({
      NODE_ENV: "development",
      FIXHUB24_ENABLE_API_DOCS: "false",
      FIXHUB24_TRUST_PROXY: "true",
      FIXHUB24_METRICS_TOKEN: "   ",
    });
    expect(config.docsEnabled).toBe(false);
    expect(config.trustProxy).toBe(true);
    expect(config.metricsToken).toBeUndefined();
    expect(
      runtimeConfigFromEnvironment({ NODE_ENV: "test", FIXHUB24_TRUST_PROXY: "10.0.0.0/8, ::1" })
        .trustProxy,
    ).toBe("10.0.0.0/8, ::1");
    expect(() =>
      runtimeConfigFromEnvironment({ NODE_ENV: "test", FIXHUB24_TRUST_PROXY: "proxy.example.org" }),
    ).toThrow(/subnet list/);
    expect(() =>
      runtimeConfigFromEnvironment({ NODE_ENV: "test", FIXHUB24_TRUST_PROXY: "0" }),
    ).toThrow(/hop count/);
  });

  it("rejects an unknown declared environment and out-of-range dispatch interval", () => {
    expect(() =>
      runtimeConfigFromEnvironment({ NODE_ENV: "test", FIXHUB24_ENVIRONMENT: "staging" }),
    ).toThrow(/FIXHUB24_ENVIRONMENT/);
    for (const raw of ["-1", "3600001", "1.5", "soon"]) {
      expect(
        () =>
          runtimeConfigFromEnvironment({
            NODE_ENV: "test",
            FIXHUB24_DISPATCH_INTERVAL_MS: raw,
          }),
        raw,
      ).toThrow(/DISPATCH_INTERVAL/);
    }
    expect(
      runtimeConfigFromEnvironment({ NODE_ENV: "test", FIXHUB24_DISPATCH_INTERVAL_MS: "0" })
        .dispatchIntervalMs,
    ).toBe(0);
  });

  it("strength-checks the WhatsApp HMAC secret when configured in production", () => {
    expect(
      runtimeConfigFromEnvironment({
        ...productionEnv,
        WHATSAPP_CONTACT_HMAC_SECRET: "a-distinct-whatsapp-hmac-secret-32-bytes",
      }).production,
    ).toBe(true);
    expect(() =>
      runtimeConfigFromEnvironment({
        ...productionEnv,
        WHATSAPP_CONTACT_HMAC_SECRET: "short",
      }),
    ).toThrow(/WHATSAPP_CONTACT_HMAC_SECRET must contain at least 32 bytes/);
    expect(() =>
      runtimeConfigFromEnvironment({
        ...productionEnv,
        WHATSAPP_CONTACT_HMAC_SECRET: "placeholder-with-enough-padding-bytes",
      }),
    ).toThrow(/weak\/placeholder/);
  });
});

const twilioConfig = {
  accountSid: `AC${"a".repeat(32)}`,
  apiKey: `SK${"b".repeat(32)}`,
  apiSecret: "c".repeat(40),
  from: "whatsapp:+14155238886",
  contentSid: `HX${"d".repeat(32)}`,
};
const twilioEnv = {
  TWILIO_ACCOUNT_SID: twilioConfig.accountSid,
  TWILIO_API_KEY_SID: twilioConfig.apiKey,
  TWILIO_API_KEY_SECRET: twilioConfig.apiSecret,
  TWILIO_WHATSAPP_FROM: twilioConfig.from,
  TWILIO_WHATSAPP_CONTENT_SID: twilioConfig.contentSid,
} satisfies NodeJS.ProcessEnv;

describe("Twilio adapter validation branches", () => {
  it("rejects malformed credentials, sender, and content SID from the environment", () => {
    expect(() =>
      twilioConfigFromEnvironment({ ...twilioEnv, TWILIO_ACCOUNT_SID: "AC-not-hex" }),
    ).toThrow(/credentials are malformed/);
    expect(() =>
      twilioConfigFromEnvironment({ ...twilioEnv, TWILIO_API_KEY_SID: "SK-not-hex" }),
    ).toThrow(/credentials are malformed/);
    expect(() =>
      twilioConfigFromEnvironment({ ...twilioEnv, TWILIO_API_KEY_SECRET: "short" }),
    ).toThrow(/credentials are malformed/);
    expect(() =>
      twilioConfigFromEnvironment({ ...twilioEnv, TWILIO_WHATSAPP_FROM: "+14155238886" }),
    ).toThrow(/sender or Content SID is malformed/);
    expect(() =>
      twilioConfigFromEnvironment({ ...twilioEnv, TWILIO_WHATSAPP_CONTENT_SID: "HX-nope" }),
    ).toThrow(/sender or Content SID is malformed/);
    // A lone service-template SID still counts as "partially configured".
    expect(() =>
      twilioConfigFromEnvironment({ TWILIO_WHATSAPP_SERVICE_CONTENT_SID: twilioConfig.contentSid }),
    ).toThrow(/configured together/);
  });

  it("refuses to build a sender from an invalid config or template override", () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    expect(() =>
      createTwilioWhatsAppSender({ ...twilioConfig, apiSecret: "short" }, fetchImpl),
    ).toThrow(/configuration is invalid/);
    expect(() => createTwilioWhatsAppSender(twilioConfig, fetchImpl, "HX-invalid")).toThrow(
      /configuration is invalid/,
    );
  });

  it("rejects template variable sets outside the provider contract without fetching", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const send = createTwilioWhatsAppSender(twilioConfig, fetchImpl);
    const tooMany = Object.fromEntries(
      Array.from({ length: 11 }, (_, i) => [String(i + 1), "value"]),
    );
    for (const variables of [
      {},
      tooMany,
      { "1a": "value" },
      { "1": "x".repeat(501) },
      { "1": 42 as unknown as string },
    ]) {
      await expect(send({ toE164: "+919876543210", variables })).rejects.toThrow(
        /template variables are invalid/,
      );
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("aborts a stalled provider request at the eight-second bound", async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = vi.fn(
        (_url: URL, options?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            options?.signal?.addEventListener("abort", () => reject(new Error("request aborted")), {
              once: true,
            });
          }),
      );
      const send = createTwilioWhatsAppSender(twilioConfig, fetchImpl as unknown as typeof fetch);
      const sending = send({ toE164: "+919876543210", variables: { "1": "REF-1" } });
      const observed = sending.then(
        () => ({ error: null as unknown }),
        (error: unknown) => ({ error }),
      );
      await vi.advanceTimersByTimeAsync(8_000);
      await expect(observed).resolves.toMatchObject({
        error: expect.objectContaining({ message: "request aborted" }),
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects booking notifications whose fields match neither approved template", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const send = createTwilioBookingNotificationSender(
      twilioConfig,
      {
        contextContentSid: twilioConfig.contentSid,
        statusContentSid: `HX${"e".repeat(32)}`,
      },
      fetchImpl,
    );
    await expect(send("+919876543210", { "1": "a", "2": "b" })).rejects.toThrow(
      /template fields are invalid/,
    );
    await expect(send("+919876543210", {})).rejects.toThrow(/template fields are invalid/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("Resend adapter validation branches", () => {
  it("rejects placeholder sender domains and loopback API bases in production", () => {
    const base = {
      NODE_ENV: "production",
      RESEND_API_KEY: "re_production_key_with_enough_length",
    } satisfies NodeJS.ProcessEnv;
    for (const from of [
      "FixHub24 <noreply@localhost>",
      "FixHub24 <noreply@mail.example.test>",
      "FixHub24 <noreply@sub.example.com>",
    ]) {
      expect(() => resendConfigFromEnvironment({ ...base, RESEND_FROM_EMAIL: from }), from).toThrow(
        /verified sending domain/,
      );
    }
    expect(() =>
      resendConfigFromEnvironment({
        ...base,
        RESEND_FROM_EMAIL: "FixHub24 <noreply@mail.example.org>",
        RESEND_API_BASE_URL: "https://127.0.0.1:9999",
      }),
    ).toThrow(/non-loopback HTTPS/);
    // Outside production the same placeholder domain is a local-dev choice.
    expect(
      resendConfigFromEnvironment({
        RESEND_API_KEY: "re_local",
        RESEND_FROM_EMAIL: "FixHub24 <noreply@example.test>",
      })?.from,
    ).toBe("FixHub24 <noreply@example.test>");
  });

  it("requires HTTPS except for a localhost endpoint and hides non-JSON failures", async () => {
    expect(() =>
      createResendEmailSender({
        apiKey: "re_local",
        from: "FixHub24 <noreply@example.test>",
        apiBaseUrl: "http://mail.example.org",
      }),
    ).toThrow(/must use HTTPS/);

    const fetchImpl = vi.fn().mockResolvedValue(new Response("not json", { status: 502 }));
    const send = createResendEmailSender(
      {
        apiKey: "re_local",
        from: "FixHub24 <noreply@example.test>",
        apiBaseUrl: "http://localhost:9999",
      },
      fetchImpl as unknown as typeof fetch,
    );
    await expect(send("customer@example.test", "012345")).rejects.toThrow("Email delivery failed");
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe("http://localhost:9999/emails");
  });
});

describe("database pool / transaction failure branches", () => {
  it("builds a pool with the default error handler and closes it cleanly", async () => {
    const pool = createDatabasePool({
      DATABASE_URL: "postgres://user:pass@127.0.0.1:5432/fixhub24",
      NODE_ENV: "test",
    });
    expect(pool).not.toBeNull();
    // Emitting a pool error must be swallowed by the default handler (which
    // deliberately logs nothing) rather than crashing the process.
    expect(() => pool?.emit("error", new Error("idle client failed"))).not.toThrow();
    await pool?.end();
  });

  it("does not attempt rollback when BEGIN itself fails and releases once", async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql === "BEGIN") throw new Error("connection lost");
      return { rows: [] };
    });
    const release = vi.fn();
    const pool = {
      connect: vi.fn(async () => ({ query, release }) as unknown as PoolClient),
    } as unknown as Pick<Pool, "connect">;
    await expect(inTransaction(pool, async () => "never")).rejects.toThrow("connection lost");
    expect(query.mock.calls.map(([sql]) => sql)).toEqual(["BEGIN"]);
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith();
  });
});

describe("dispatch offer creation branches", () => {
  const booking = {
    id: "30000000-0000-4000-8000-000000000003",
    service_id: "10000000-0000-4000-8000-000000000001",
    latitude: "16.75",
    longitude: "81.68",
  };

  it("offers nothing when the booking has no coordinates, without querying", async () => {
    const query = vi.fn(async () => ({ rows: [] }));
    const client = { query, release: vi.fn() } as unknown as PoolClient;
    await expect(
      offerBookingToEligibleMerchants(client, { ...booking, latitude: null }, 15),
    ).resolves.toBe(0);
    await expect(
      offerBookingToEligibleMerchants(client, { ...booking, longitude: null }, 15),
    ).resolves.toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  it("skips merchants whose offer insert loses the conflict and notifies only created offers", async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const candidates = [
      {
        merchant_id: "merchant-conflict",
        visit_price_paise: "40000",
        labor_from_paise: "45000",
        latitude: "16.75",
        longitude: "81.68",
        service_radius_km: "5",
      },
      {
        merchant_id: "merchant-created",
        visit_price_paise: 40000,
        labor_from_paise: 45000,
        latitude: 16.75,
        longitude: 81.68,
        service_radius_km: 5,
      },
      {
        merchant_id: "merchant-no-coordinates",
        visit_price_paise: 40000,
        labor_from_paise: 45000,
        latitude: null,
        longitude: null,
        service_radius_km: 5,
      },
      {
        merchant_id: "merchant-too-far",
        visit_price_paise: 40000,
        labor_from_paise: 45000,
        latitude: 17.5,
        longitude: 82.5,
        service_radius_km: 5,
      },
    ];
    const query = vi.fn(async (sql: string, values: unknown[] = []) => {
      calls.push({ sql, values });
      if (sql.includes("FROM merchant_profile m")) return { rows: candidates };
      if (sql.includes("INSERT INTO booking_offer")) {
        return values[2] === "merchant-created"
          ? { rows: [{ id: "offer-created", offered_at: new Date("2026-12-18T00:00:00Z") }] }
          : { rows: [] };
      }
      return { rows: [] };
    });
    const client = { query, release: vi.fn() } as unknown as PoolClient;

    await expect(offerBookingToEligibleMerchants(client, booking, 20)).resolves.toBe(1);
    const offerInserts = calls.filter((c) => c.sql.includes("INSERT INTO booking_offer"));
    expect(offerInserts.map((c) => c.values[2])).toEqual(["merchant-conflict", "merchant-created"]);
    expect(offerInserts[0]?.values[5]).toBe(20);
    const outbox = calls.filter((c) => c.sql.includes("INSERT INTO transactional_outbox"));
    const inbox = calls.filter((c) => c.sql.includes("INSERT INTO user_notification"));
    expect(outbox).toHaveLength(1);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]?.values[1]).toBe("merchant-created");
  });
});

// --- Notification outbox dispatcher branches ---

const outboxKey = Buffer.alloc(32, 9);
const recipientId = "00000000-0000-4000-8000-000000000002";
const bookingId = "00000000-0000-4000-8000-000000000003";
const merchantId = "00000000-0000-4000-8000-000000000006";

type OutboxOptions = {
  eventType?: string;
  payload?: unknown;
  attemptCount?: number;
  bookingStatus?: string;
  bookingMerchantId?: string | null;
  contact?: "valid" | "garbage" | "opted-out";
  markAttemptRows?: unknown[];
  resolutionError?: boolean;
  identityError?: boolean;
  rollbackError?: boolean;
  claimGate?: Promise<void>;
  onClaim?: () => void;
};

function outboxFixture(options: OutboxOptions = {}) {
  const encrypted = encryptPhone("+919876543210", recipientId, outboxKey);
  const event = {
    id: "00000000-0000-4000-8000-000000000005",
    aggregate_id: bookingId,
    event_type: options.eventType ?? "customer.booking_accepted",
    payload: options.payload ?? { bookingId },
    attempt_count: options.attemptCount ?? 1,
    claim_token: "claim-token-1",
  };
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const releases: unknown[][] = [];
  let claimed = false;
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    if (sql === "ROLLBACK" && options.rollbackError) throw new Error("rollback failed");
    if (sql.startsWith("SELECT count(*)::int AS attempts")) return { rows: [{ attempts: 0 }] };
    if (sql.startsWith("WITH candidate")) {
      options.onClaim?.();
      if (options.claimGate) await options.claimGate;
      if (claimed) return { rows: [] };
      claimed = true;
      return { rows: [event] };
    }
    if (sql.includes("FROM service_booking b")) {
      if (options.resolutionError) throw new Error("transient database error");
      return {
        rows: [
          {
            recipientId,
            label: "Provider accepted",
            service: "Electrical repair",
            locality: "Tanuku",
          },
        ],
      };
    }
    if (sql.includes("SELECT status, merchant_id FROM service_booking"))
      return {
        rows: [
          {
            status: options.bookingStatus ?? "completed",
            merchant_id:
              options.bookingMerchantId === undefined ? merchantId : options.bookingMerchantId,
          },
        ],
      };
    if (sql.includes("SELECT status FROM service_booking"))
      return { rows: [{ status: options.bookingStatus ?? "accepted" }] };
    if (sql.includes("FROM merchant_profile WHERE subject_id"))
      return { rows: [{ verification_status: "verified", accepting_jobs: true }] };
    if (sql.startsWith("SELECT status FROM identity_subject")) {
      if (options.identityError) throw new Error("identity lookup failed");
      return { rows: [{ status: "active" }] };
    }
    if (sql.includes("FROM whatsapp_contact w")) {
      const garbage = options.contact === "garbage";
      return {
        rows: [
          {
            phone_ciphertext: garbage ? Buffer.alloc(16, 1) : encrypted.ciphertext,
            phone_iv: garbage ? Buffer.alloc(12, 2) : encrypted.iv,
            phone_auth_tag: garbage ? Buffer.alloc(16, 3) : encrypted.authTag,
            phone_verified_at: new Date(),
            consent_policy_version: "transactional-whatsapp-v1",
            consent_revoked_at: null,
            whatsapp_preference_enabled: options.contact === "opted-out" ? false : null,
          },
        ],
      };
    }
    if (sql.includes("SET provider_attempt_started_at = clock_timestamp()"))
      return { rows: options.markAttemptRows ?? [{ id: event.id }], rowCount: 1 };
    return { rows: [], rowCount: 1 };
  });
  const pool = {
    connect: vi.fn(async () => {
      const release = vi.fn((...args: unknown[]) => {
        releases.push(args);
      });
      return { query, release } as unknown as PoolClient;
    }),
  } as unknown as Pick<Pool, "connect">;
  const send = vi.fn(async () => ({ messageSid: `SM${"a".repeat(32)}`, status: "queued" }));
  return {
    dispatcher: createNotificationOutboxDispatcher(pool, outboxKey, send, {
      random: () => 0.5,
    }),
    send,
    calls,
    releases,
    claimUpdates: () =>
      calls.filter(
        (c) => c.sql.startsWith("UPDATE transactional_outbox") && c.sql.includes("status = $3"),
      ),
  };
}

describe("notification outbox dispatcher branches", () => {
  it("refuses a non-32-byte encryption key at construction", () => {
    const pool = { connect: vi.fn() } as unknown as Pick<Pool, "connect">;
    expect(() =>
      createNotificationOutboxDispatcher(pool, Buffer.alloc(16), async () => ({
        messageSid: "SM",
        status: "queued",
      })),
    ).toThrow(/encryption key is invalid/);
  });

  it("suppresses malformed-JSON and unsupported events without sending", async () => {
    const malformed = outboxFixture({ payload: "{not-json" });
    await expect(malformed.dispatcher.dispatchBatch(1)).resolves.toEqual({
      sent: 0,
      suppressed: 1,
      failed: 0,
      retry: 0,
    });
    expect(malformed.send).not.toHaveBeenCalled();
    expect(malformed.claimUpdates()[0]?.values[2]).toBe("suppressed");
    expect(malformed.claimUpdates()[0]?.values[3]).toBe("event_not_current_or_unsupported");

    const unsupported = outboxFixture({ eventType: "customer.booking_unknown" });
    await expect(unsupported.dispatcher.dispatchBatch(1)).resolves.toMatchObject({
      suppressed: 1,
    });
    expect(unsupported.send).not.toHaveBeenCalled();
  });

  it("suppresses a completed-booking event now owned by a different merchant", async () => {
    const fixture = outboxFixture({
      eventType: "merchant.booking_completed",
      payload: { bookingId, merchantId },
      bookingStatus: "completed",
      bookingMerchantId: "00000000-0000-4000-8000-000000000099",
    });
    await expect(fixture.dispatcher.dispatchBatch(1)).resolves.toMatchObject({ suppressed: 1 });
    expect(fixture.send).not.toHaveBeenCalled();
    expect(fixture.claimUpdates()[0]?.values[3]).toBe("event_not_current_or_unsupported");
  });

  it("suppresses undecryptable contacts and explicit preference opt-outs", async () => {
    const garbage = outboxFixture({ contact: "garbage" });
    await expect(garbage.dispatcher.dispatchBatch(1)).resolves.toMatchObject({ suppressed: 1 });
    expect(garbage.send).not.toHaveBeenCalled();
    expect(garbage.claimUpdates()[0]?.values[3]).toBe("contact_unavailable");

    const optedOut = outboxFixture({ contact: "opted-out" });
    await expect(optedOut.dispatcher.dispatchBatch(1)).resolves.toMatchObject({ suppressed: 1 });
    expect(optedOut.send).not.toHaveBeenCalled();
    expect(optedOut.claimUpdates()[0]?.values[3]).toBe("missing_consent_or_verified_contact");
  });

  it("reports failure without sending when the provider-attempt lease was lost", async () => {
    const fixture = outboxFixture({ markAttemptRows: [] });
    await expect(fixture.dispatcher.dispatchBatch(1)).resolves.toEqual({
      sent: 0,
      suppressed: 0,
      failed: 1,
      retry: 0,
    });
    expect(fixture.send).not.toHaveBeenCalled();
  });

  it("destroys the client when rollback fails and schedules a bounded retry", async () => {
    const fixture = outboxFixture({ identityError: true, rollbackError: true });
    await expect(fixture.dispatcher.dispatchBatch(1)).resolves.toMatchObject({ retry: 1 });
    expect(fixture.send).not.toHaveBeenCalled();
    expect(fixture.releases).toContainEqual([true]);
    const update = fixture.claimUpdates()[0];
    expect(update?.values[2]).toBe("pending");
    expect(update?.values[3]).toBe("provider_delivery_failed");
    // attempt 1, injected random 0.5: 5000ms * (0.75 + 0.5 * 0.5) = 5000ms.
    expect(update?.values[5]).toBe(5000);
  });

  it("fails terminally instead of retrying when resolution errors on the last attempt", async () => {
    const fixture = outboxFixture({ resolutionError: true, attemptCount: 8 });
    await expect(fixture.dispatcher.dispatchBatch(1)).resolves.toMatchObject({ failed: 1 });
    const update = fixture.claimUpdates()[0];
    expect(update?.values[2]).toBe("failed");
    expect(update?.values[3]).toBe("event_resolution_failed");
  });

  it("accepts a JSON-string payload and sends only the status variable", async () => {
    const fixture = outboxFixture({ payload: JSON.stringify({ bookingId }) });
    await expect(fixture.dispatcher.dispatchBatch(1)).resolves.toMatchObject({ sent: 1 });
    expect(fixture.send).toHaveBeenCalledWith("+919876543210", { "1": "Provider accepted" });
  });

  it("does no claiming for a zero or negative batch limit", async () => {
    const fixture = outboxFixture();
    await expect(fixture.dispatcher.dispatchBatch(0)).resolves.toEqual({
      sent: 0,
      suppressed: 0,
      failed: 0,
      retry: 0,
    });
    await expect(fixture.dispatcher.dispatchBatch(-3)).resolves.toEqual({
      sent: 0,
      suppressed: 0,
      failed: 0,
      retry: 0,
    });
    expect(fixture.calls).toHaveLength(0);
  });

  it("returns empty counts for a concurrent dispatch while one is running", async () => {
    let releaseClaim!: () => void;
    let signalClaim!: () => void;
    const claimGate = new Promise<void>((resolve) => {
      releaseClaim = resolve;
    });
    const claimReached = new Promise<void>((resolve) => {
      signalClaim = resolve;
    });
    const fixture = outboxFixture({ claimGate, onClaim: signalClaim });
    const first = fixture.dispatcher.dispatchBatch(1);
    await claimReached;
    await expect(fixture.dispatcher.dispatchBatch(1)).resolves.toEqual({
      sent: 0,
      suppressed: 0,
      failed: 0,
      retry: 0,
    });
    releaseClaim();
    await expect(first).resolves.toMatchObject({ sent: 1 });
    expect(fixture.send).toHaveBeenCalledTimes(1);
  });
});
