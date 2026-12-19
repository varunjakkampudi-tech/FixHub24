// @vitest-environment node
import {
  createDecipheriv,
  createECDH,
  createHmac,
  createPublicKey,
  hkdfSync,
  randomBytes,
  verify as cryptoVerify,
} from "node:crypto";
import { readFile } from "node:fs/promises";
import express from "express";
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import {
  base64UrlDecode,
  base64UrlEncode,
  createPushHandlers,
  createVapidAuthorization,
  dispatchPushToSubject,
  encryptPushPayload,
  generateVapidKeys,
  parsePushEndpoint,
  parsePushSubscriptionInput,
  pushConfigFromEnvironment,
  sendPushNotification,
  type PushConfig,
} from "../push";

const subjectA = "11111111-1111-4111-8111-111111111111";
const subjectB = "22222222-2222-4222-8222-222222222222";

const vapid = generateVapidKeys();
const config: PushConfig = { ...vapid, subject: "mailto:push@example.test" };

function browserSubscription(endpoint = "https://fcm.googleapis.com/fcm/send/device-1") {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const auth = randomBytes(16);
  return {
    ua,
    auth,
    body: {
      endpoint,
      expirationTime: null,
      keys: {
        p256dh: base64UrlEncode(ua.getPublicKey()),
        auth: base64UrlEncode(auth),
      },
    },
  };
}

type StoredRow = {
  id: string;
  subject_id: string;
  endpoint: string;
  endpoint_hash: Buffer;
  p256dh: string;
  auth_secret: string;
  expiration_time: Date | null;
  user_agent: string | null;
  created_at: Date;
  updated_at: Date;
  last_success_at: Date | null;
  last_failure_at: Date | null;
  failure_count: number;
};

/**
 * In-memory fake pool interpreting only the statements api/push.ts issues,
 * so ownership, upsert, cap, and pruning rules run end to end over HTTP.
 */
function fixture() {
  const rows = new Map<string, StoredRow>(); // by endpoint_hash hex
  const audit: unknown[][] = [];
  let identityStatus = "active";
  let tick = 0;
  const nextTime = () => new Date(Date.UTC(2026, 11, 19, 7, tick++));

  const query = vi.fn(async (statement: string, values: unknown[] = []) => {
    const sql = statement.replace(/\s+/g, " ");
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql.trim())) return { rows: [] };
    if (sql.includes("SELECT status FROM identity_subject"))
      return { rows: [{ status: identityStatus }] };
    if (sql.includes("INSERT INTO audit_log")) {
      audit.push(values);
      return { rows: [] };
    }
    if (sql.includes("SELECT id, subject_id FROM push_subscription WHERE endpoint_hash")) {
      const row = rows.get((values[0] as Buffer).toString("hex"));
      return { rows: row ? [{ id: row.id, subject_id: row.subject_id }] : [] };
    }
    if (sql.includes("SELECT count(*)::int AS count FROM push_subscription")) {
      const count = [...rows.values()].filter((row) => row.subject_id === values[0]).length;
      return { rows: [{ count }] };
    }
    if (sql.includes("INSERT INTO push_subscription")) {
      const [id, subjectId, endpoint, hash, p256dh, authSecret, expiration, userAgent] = values as [
        string,
        string,
        string,
        Buffer,
        string,
        string,
        Date | null,
        string | null,
      ];
      const key = hash.toString("hex");
      const existing = rows.get(key);
      if (existing) {
        Object.assign(existing, {
          subject_id: subjectId,
          endpoint,
          p256dh,
          auth_secret: authSecret,
          expiration_time: expiration,
          user_agent: userAgent,
          failure_count: 0,
          updated_at: nextTime(),
        });
        return { rows: [{ id: existing.id, created: false }] };
      }
      const now = nextTime();
      rows.set(key, {
        id,
        subject_id: subjectId,
        endpoint,
        endpoint_hash: hash,
        p256dh,
        auth_secret: authSecret,
        expiration_time: expiration,
        user_agent: userAgent,
        created_at: now,
        updated_at: now,
        last_success_at: null,
        last_failure_at: null,
        failure_count: 0,
      });
      return { rows: [{ id, created: true }] };
    }
    if (sql.includes("SELECT id, endpoint, expiration_time")) {
      const own = [...rows.values()]
        .filter((row) => row.subject_id === values[0])
        .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
      return { rows: own };
    }
    if (sql.includes("SELECT id, endpoint, p256dh, auth_secret FROM push_subscription")) {
      const own = [...rows.values()].filter((row) => row.subject_id === values[0]);
      return {
        rows: own.map((row) => ({
          id: row.id,
          endpoint: row.endpoint,
          p256dh: row.p256dh,
          auth_secret: row.auth_secret,
        })),
      };
    }
    if (sql.includes("DELETE FROM push_subscription WHERE subject_id = $1 AND endpoint_hash")) {
      const key = (values[1] as Buffer).toString("hex");
      const row = rows.get(key);
      if (!row || row.subject_id !== values[0]) return { rows: [] };
      rows.delete(key);
      return { rows: [{ id: row.id }] };
    }
    if (sql.includes("DELETE FROM push_subscription WHERE subject_id = $1 AND id")) {
      const entry = [...rows.entries()].find(
        ([, row]) => row.subject_id === values[0] && row.id === values[1],
      );
      if (!entry) return { rows: [] };
      rows.delete(entry[0]);
      return { rows: [{ id: entry[1].id }] };
    }
    if (sql.includes("DELETE FROM push_subscription WHERE id = $1")) {
      const entry = [...rows.entries()].find(([, row]) => row.id === values[0]);
      if (entry) rows.delete(entry[0]);
      return { rows: [] };
    }
    if (sql.includes("UPDATE push_subscription")) {
      const row = [...rows.values()].find((candidate) => candidate.id === values[0]);
      if (row) {
        if (sql.includes("last_success_at")) {
          row.last_success_at = nextTime();
          row.failure_count = 0;
        } else {
          row.last_failure_at = nextTime();
          row.failure_count += 1;
        }
      }
      return { rows: [] };
    }
    throw new Error(`Unexpected SQL in push fixture: ${sql}`);
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  return {
    pool,
    rows,
    audit,
    setIdentityStatus: (status: string) => {
      identityStatus = status;
    },
  };
}

function appWith(pool: Pick<Pool, "connect">, pushConfig: PushConfig | null) {
  const handlers = createPushHandlers(pool, pushConfig);
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const subject = req.header("x-test-subject");
    if (subject) res.locals.auth = { subjectId: subject, roles: ["customer"] };
    next();
  });
  app.get("/api/v1/push/status", handlers.getPushStatus);
  app.get("/api/v1/push/subscriptions", handlers.listOwnSubscriptions);
  app.post("/api/v1/push/subscriptions", handlers.subscribe);
  app.delete("/api/v1/push/subscriptions", handlers.unsubscribe);
  return app;
}

/** Receiver-side RFC 8291 decryption, independent of the sender code path. */
function decryptPush(
  body: Buffer,
  uaPrivateKey: Buffer,
  uaPublicKey: Buffer,
  authSecret: Buffer,
): Buffer {
  const salt = body.subarray(0, 16);
  const recordSize = body.readUInt32BE(16);
  const keyIdLength = body.readUInt8(20);
  expect(recordSize).toBe(4096);
  const asPublic = body.subarray(21, 21 + keyIdLength);
  const ciphertext = body.subarray(21 + keyIdLength);

  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(uaPrivateKey);
  const sharedSecret = ecdh.computeSecret(asPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "utf8"), uaPublicKey, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", sharedSecret, authSecret, keyInfo, 32));
  const prk = createHmac("sha256", salt).update(ikm).digest();
  const expand = (info: string, length: number) =>
    createHmac("sha256", prk)
      .update(Buffer.concat([Buffer.from(info, "utf8"), Buffer.from([1])]))
      .digest()
      .subarray(0, length);
  const cek = expand("Content-Encoding: aes128gcm\0", 16);
  const nonce = expand("Content-Encoding: nonce\0", 12);
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const record = Buffer.concat([
    decipher.update(ciphertext.subarray(0, ciphertext.length - 16)),
    decipher.final(),
  ]);
  expect(record[record.length - 1]).toBe(0x02); // final-record delimiter
  return record.subarray(0, record.length - 1);
}

describe("push configuration", () => {
  it("is disabled with no VAPID environment and refuses partial configuration", () => {
    expect(pushConfigFromEnvironment({})).toBeNull();
    expect(() => pushConfigFromEnvironment({ FIXHUB24_VAPID_PUBLIC_KEY: vapid.publicKey })).toThrow(
      /must be set together/,
    );
    expect(() =>
      pushConfigFromEnvironment({
        FIXHUB24_VAPID_PUBLIC_KEY: vapid.publicKey,
        FIXHUB24_VAPID_PRIVATE_KEY: generateVapidKeys().privateKey,
        FIXHUB24_VAPID_SUBJECT: "mailto:push@example.test",
      }),
    ).toThrow(/do not form a pair/);
    expect(() =>
      pushConfigFromEnvironment({
        FIXHUB24_VAPID_PUBLIC_KEY: vapid.publicKey,
        FIXHUB24_VAPID_PRIVATE_KEY: vapid.privateKey,
        FIXHUB24_VAPID_SUBJECT: "not-a-subject",
      }),
    ).toThrow(/mailto/);
    expect(
      pushConfigFromEnvironment({
        FIXHUB24_VAPID_PUBLIC_KEY: vapid.publicKey,
        FIXHUB24_VAPID_PRIVATE_KEY: vapid.privateKey,
        FIXHUB24_VAPID_SUBJECT: "mailto:push@example.test",
      }),
    ).toEqual(config);
  });
});

describe("subscription validation", () => {
  it("accepts a real browser subscription shape", () => {
    const { body } = browserSubscription();
    const parsed = parsePushSubscriptionInput(body);
    expect(parsed?.endpoint).toBe(body.endpoint);
    expect(parsed?.p256dh).toBe(body.keys.p256dh);
  });

  it("rejects non-https, credentialed, IP-literal and loopback endpoints", () => {
    const { body } = browserSubscription();
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/x",
      "https://user:pass@fcm.googleapis.com/fcm/send/x",
      "https://127.0.0.1/push",
      "https://[::1]/push",
      "https://localhost/push",
      "https://printer.local/push",
      "https://fcm.googleapis.com:8443/fcm/send/x",
      "not a url",
    ]) {
      expect(parsePushSubscriptionInput({ ...body, endpoint }), endpoint).toBeNull();
    }
  });

  it("rejects malformed keys", () => {
    const { body } = browserSubscription();
    const offCurve = Buffer.concat([Buffer.from([0x04]), randomBytes(64)]);
    expect(
      parsePushSubscriptionInput({
        ...body,
        keys: { p256dh: base64UrlEncode(offCurve), auth: body.keys.auth },
      }),
    ).toBeNull();
    expect(
      parsePushSubscriptionInput({
        ...body,
        keys: { p256dh: body.keys.p256dh, auth: base64UrlEncode(randomBytes(8)) },
      }),
    ).toBeNull();
    expect(parsePushSubscriptionInput({ endpoint: body.endpoint })).toBeNull();
    expect(parsePushSubscriptionInput(null)).toBeNull();
  });
});

describe("push handlers", () => {
  it("fail closed with 503 when VAPID is not configured, but own-data removal still works", async () => {
    const { pool } = fixture();
    const app = appWith(pool, null);
    const { body } = browserSubscription();

    const status = await request(app).get("/api/v1/push/status").expect(503);
    expect(status.body).toMatchObject({ enabled: false, publicKey: null });
    expect(status.body.error.code).toBe("PUSH_DISABLED");

    const subscribe = await request(app)
      .post("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectA)
      .send(body)
      .expect(503);
    expect(subscribe.body.error.code).toBe("PUSH_DISABLED");

    const list = await request(app)
      .get("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectA)
      .expect(200);
    expect(list.body).toEqual({ enabled: false, items: [] });

    const remove = await request(app)
      .delete("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectA)
      .send({ endpoint: body.endpoint })
      .expect(200);
    expect(remove.body).toEqual({ deleted: false });
  });

  it("subscribes idempotently, lists only own devices without endpoints, unsubscribes", async () => {
    const { pool, audit } = fixture();
    const app = appWith(pool, config);
    const { body } = browserSubscription();

    const status = await request(app).get("/api/v1/push/status").expect(200);
    expect(status.body).toEqual({ enabled: true, publicKey: config.publicKey });

    await request(app).post("/api/v1/push/subscriptions").send(body).expect(401);

    const created = await request(app)
      .post("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectA)
      .set("user-agent", "Test Browser")
      .send(body)
      .expect(201);
    expect(created.body.created).toBe(true);

    const again = await request(app)
      .post("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectA)
      .send(body)
      .expect(200);
    expect(again.body).toEqual({ item: { id: created.body.item.id }, created: false });

    const list = await request(app)
      .get("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectA)
      .expect(200);
    expect(list.body.enabled).toBe(true);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].endpointHost).toBe("fcm.googleapis.com");
    expect(JSON.stringify(list.body)).not.toContain("/fcm/send/");

    const otherList = await request(app)
      .get("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectB)
      .expect(200);
    expect(otherList.body.items).toEqual([]);

    // Another subject cannot delete it; the owner can, idempotently.
    const foreign = await request(app)
      .delete("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectB)
      .send({ endpoint: body.endpoint })
      .expect(200);
    expect(foreign.body).toEqual({ deleted: false });
    const removed = await request(app)
      .delete("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectA)
      .send({ endpoint: body.endpoint })
      .expect(200);
    expect(removed.body).toEqual({ deleted: true });
    const removedAgain = await request(app)
      .delete("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectA)
      .send({ id: created.body.item.id })
      .expect(200);
    expect(removedAgain.body).toEqual({ deleted: false });

    // Audit rows exist and never carry the endpoint capability.
    expect(audit.length).toBeGreaterThan(0);
    expect(JSON.stringify(audit)).not.toContain("fcm.googleapis.com");
  });

  it("moves a device to the new account and enforces the per-subject cap", async () => {
    const { pool, rows } = fixture();
    const app = appWith(pool, config);
    const device = browserSubscription();
    await request(app)
      .post("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectA)
      .send(device.body)
      .expect(201);
    await request(app)
      .post("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectB)
      .send(device.body)
      .expect(200);
    expect([...rows.values()][0].subject_id).toBe(subjectB);

    for (let index = 0; index < 10; index += 1) {
      const extra = browserSubscription(`https://fcm.googleapis.com/fcm/send/a-${index}`);
      await request(app)
        .post("/api/v1/push/subscriptions")
        .set("x-test-subject", subjectA)
        .send(extra.body)
        .expect(201);
    }
    const overflow = browserSubscription("https://fcm.googleapis.com/fcm/send/a-overflow");
    const capped = await request(app)
      .post("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectA)
      .send(overflow.body)
      .expect(409);
    expect(capped.body.error.code).toBe("PUSH_SUBSCRIPTION_LIMIT");
  });

  it("refuses subscriptions for a non-active identity", async () => {
    const state = fixture();
    state.setIdentityStatus("suspended");
    const app = appWith(state.pool, config);
    const { body } = browserSubscription();
    const response = await request(app)
      .post("/api/v1/push/subscriptions")
      .set("x-test-subject", subjectA)
      .send(body)
      .expect(403);
    expect(response.body.error.code).toBe("ACCOUNT_UNAVAILABLE");
  });
});

describe("payload encryption and VAPID", () => {
  it("encrypts so only the subscription keys can decrypt (RFC 8291 roundtrip)", () => {
    const { ua, auth, body } = browserSubscription();
    const plaintext = Buffer.from(
      JSON.stringify({ title: "Booking update", body: "Technician is on the way" }),
      "utf8",
    );
    const encrypted = encryptPushPayload(
      { p256dh: body.keys.p256dh, authSecret: body.keys.auth },
      plaintext,
    );
    expect(encrypted.includes(plaintext)).toBe(false);
    const decrypted = decryptPush(encrypted, ua.getPrivateKey(), ua.getPublicKey(), auth);
    expect(decrypted.equals(plaintext)).toBe(true);
  });

  it("signs a verifiable VAPID JWT bound to the push-service origin", () => {
    const now = 1_800_000_000;
    const authorization = createVapidAuthorization(
      config,
      "https://fcm.googleapis.com/fcm/send/device-1",
      now,
    );
    const match = /^vapid t=([^,]+), k=(.+)$/.exec(authorization);
    expect(match).not.toBeNull();
    const [, jwt, key] = match!;
    expect(key).toBe(config.publicKey);
    const [header, payload, signature] = jwt.split(".");
    expect(JSON.parse(base64UrlDecode(header)!.toString("utf8"))).toEqual({
      typ: "JWT",
      alg: "ES256",
    });
    const claims = JSON.parse(base64UrlDecode(payload)!.toString("utf8"));
    expect(claims).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: now + 12 * 60 * 60,
      sub: "mailto:push@example.test",
    });
    const publicBytes = base64UrlDecode(config.publicKey)!;
    const publicKey = createPublicKey({
      key: {
        kty: "EC",
        crv: "P-256",
        x: base64UrlEncode(publicBytes.subarray(1, 33)),
        y: base64UrlEncode(publicBytes.subarray(33, 65)),
      },
      format: "jwk",
    });
    expect(
      cryptoVerify(
        "sha256",
        Buffer.from(`${header}.${payload}`, "utf8"),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        base64UrlDecode(signature)!,
      ),
    ).toBe(true);
  });
});

describe("sending and dispatch", () => {
  it("posts an encrypted, VAPID-signed request and maps push-service outcomes", async () => {
    const { ua, auth, body } = browserSubscription();
    const subscription = {
      id: "sub-1",
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      authSecret: body.keys.auth,
    };
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const fetchOk = vi.fn(async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return new Response(null, { status: 201 });
    }) as unknown as typeof fetch;

    const delivered = await sendPushNotification(
      config,
      subscription,
      { title: "Booking update", body: "On the way", url: "/account/bookings", tag: "booking-1" },
      { fetchImpl: fetchOk, ttlSeconds: 3600, urgency: "high", topic: "booking-1" },
    );
    expect(delivered).toEqual({ outcome: "delivered", statusCode: 201 });
    expect(seen[0].url).toBe(body.endpoint);
    const headers = seen[0].init.headers as Record<string, string>;
    expect(headers.Authorization).toMatch(/^vapid t=/);
    expect(headers["Content-Encoding"]).toBe("aes128gcm");
    expect(headers.TTL).toBe("3600");
    expect(headers.Urgency).toBe("high");
    expect(headers.Topic).toBe("booking-1");
    expect(seen[0].init.redirect).toBe("error");
    const decrypted = decryptPush(
      Buffer.from(seen[0].init.body as Uint8Array),
      ua.getPrivateKey(),
      ua.getPublicKey(),
      auth,
    );
    expect(JSON.parse(decrypted.toString("utf8"))).toMatchObject({
      title: "Booking update",
      url: "/account/bookings",
    });

    const gone = await sendPushNotification(
      config,
      subscription,
      { title: "Hi" },
      {
        fetchImpl: (async () => new Response(null, { status: 410 })) as typeof fetch,
      },
    );
    expect(gone).toEqual({ outcome: "gone", statusCode: 410 });
    const rejected = await sendPushNotification(
      config,
      subscription,
      { title: "Hi" },
      {
        fetchImpl: (async () => new Response("no", { status: 500 })) as typeof fetch,
      },
    );
    expect(rejected).toEqual({ outcome: "failed", statusCode: 500, errorCode: "PUSH_REJECTED" });
    const network = await sendPushNotification(
      config,
      subscription,
      { title: "Hi" },
      {
        fetchImpl: (async () => {
          throw new TypeError("fetch failed");
        }) as typeof fetch,
      },
    );
    expect(network).toEqual({ outcome: "failed", errorCode: "PUSH_NETWORK" });
    await expect(
      sendPushNotification(config, subscription, { title: "Hi", url: "https://evil.example/" }),
    ).rejects.toThrow(/same-origin/);
  });

  it("dispatches to own devices, prunes gone subscriptions, and reports disabled honestly", async () => {
    const { pool, rows } = fixture();
    const app = appWith(pool, config);
    const alive = browserSubscription("https://fcm.googleapis.com/fcm/send/alive");
    const dead = browserSubscription("https://updates.push.services.mozilla.com/wpush/v2/dead");
    for (const device of [alive, dead]) {
      await request(app)
        .post("/api/v1/push/subscriptions")
        .set("x-test-subject", subjectA)
        .send(device.body)
        .expect(201);
    }
    const fetchImpl = vi.fn(async (url: string) =>
      url.includes("mozilla")
        ? new Response(null, { status: 410 })
        : new Response(null, { status: 201 }),
    ) as unknown as typeof fetch;

    const summary = await dispatchPushToSubject(
      pool,
      config,
      subjectA,
      { title: "Booking update" },
      { fetchImpl },
    );
    expect(summary).toEqual({
      status: "completed",
      attempted: 2,
      delivered: 1,
      pruned: 1,
      failed: 0,
    });
    expect(rows.size).toBe(1);
    expect([...rows.values()][0].endpoint).toContain("/alive");
    expect([...rows.values()][0].last_success_at).not.toBeNull();

    const noDevices = await dispatchPushToSubject(
      pool,
      config,
      subjectB,
      { title: "Hi" },
      {
        fetchImpl,
      },
    );
    expect(noDevices).toEqual({
      status: "completed",
      attempted: 0,
      delivered: 0,
      pruned: 0,
      failed: 0,
    });

    const disabledFetch = vi.fn() as unknown as typeof fetch;
    const disabled = await dispatchPushToSubject(
      pool,
      null,
      subjectA,
      { title: "Hi" },
      {
        fetchImpl: disabledFetch,
      },
    );
    expect(disabled).toEqual({
      status: "disabled",
      attempted: 0,
      delivered: 0,
      pruned: 0,
      failed: 0,
    });
    expect(disabledFetch).not.toHaveBeenCalled();
  });
});

describe("migration 017", () => {
  it("creates push_subscription with cascade, unique endpoint hash, and checks", async () => {
    const sql = await readFile(
      new URL("../migrations/017_push_subscriptions.sql", import.meta.url),
      "utf8",
    );
    expect(sql).toContain("CREATE TABLE push_subscription");
    expect(sql).toContain("REFERENCES identity_subject(id) ON DELETE CASCADE");
    expect(sql).toContain("endpoint_hash bytea NOT NULL UNIQUE");
    expect(sql).toContain("CHECK (endpoint LIKE 'https://%')");
    expect(sql).toContain("push_subscription_subject_idx");
  });
});

describe("push endpoint allowlist (SSRF boundary)", () => {
  it("accepts real push services", () => {
    for (const url of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://db5p.notify.windows.com/?token=abc",
    ])
      expect(parsePushEndpoint(url)).not.toBeNull();
  });
  it("rejects arbitrary public hosts that could rebind to private IPs", () => {
    for (const url of [
      "https://attacker.example/push",
      "https://fcm.googleapis.com.evil.example/push",
      "https://evilpush.services.mozilla.com.attacker.example/push",
    ])
      expect(parsePushEndpoint(url)).toBeNull();
  });
});
