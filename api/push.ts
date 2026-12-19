import {
  createCipheriv,
  createECDH,
  createHash,
  createHmac,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  randomUUID,
  sign as cryptoSign,
  type KeyObject,
} from "node:crypto";
import type { Request, Response } from "express";
import type { Pool } from "pg";
import { z } from "zod";

import { actorOf, authRequired, invalidInput, type Actor } from "./actor.js";
import { writeAuditLog } from "./audit.js";
import { inTransaction } from "./database.js";

/**
 * Web Push (RFC 8030 delivery, RFC 8291 payload encryption, RFC 8292 VAPID)
 * implemented with Node built-ins only — no new dependency.
 *
 * Fail-closed gating: push is enabled only when a complete, valid VAPID
 * key pair plus subject are configured (see pushConfigFromEnvironment).
 * With no keys, the status/subscribe handlers answer 503 PUSH_DISABLED and
 * dispatchPushToSubject reports { status: "disabled" } without touching
 * the network. Listing and removing your own subscriptions keep working
 * while disabled, so a device can always be unregistered.
 *
 * Wire with requireSession (any signed-in role), e.g.
 *   GET    /api/v1/push/status          -> { enabled, publicKey }
 *   GET    /api/v1/push/subscriptions   -> own devices (host only)
 *   POST   /api/v1/push/subscriptions   -> subscribe this device (upsert)
 *   DELETE /api/v1/push/subscriptions   -> { endpoint } or { id }, idempotent
 * The status handler itself needs no session (the public key is public),
 * so it may also be mounted publicly; the others require an actor.
 *
 * Sending is not wired to any notification flow here: callers (for example
 * the notification outbox dispatcher) invoke dispatchPushToSubject with a
 * subject id and a small payload. The service worker must handle the
 * `push` and `notificationclick` events for anything to be displayed.
 */

export type PushConfig = {
  /** base64url uncompressed P-256 public key (65 bytes). Safe to publish. */
  publicKey: string;
  /** base64url P-256 private scalar (32 bytes). Secret; environment only. */
  privateKey: string;
  /** VAPID subject: a mailto: address or https: URL identifying the sender. */
  subject: string;
};

export type PushPayload = {
  title: string;
  body?: string;
  /** Same-origin path the notification opens, e.g. "/account/bookings". */
  url?: string;
  tag?: string;
};

export type StoredPushSubscription = {
  id: string;
  endpoint: string;
  p256dh: string;
  authSecret: string;
};

export const PUSH_MAX_SUBSCRIPTIONS_PER_SUBJECT = 10;
/** Plaintext cap so the encrypted body stays within push-service limits. */
export const PUSH_MAX_PAYLOAD_BYTES = 3_800;

const RECORD_SIZE = 4_096;
const VAPID_TOKEN_TTL_SECONDS = 12 * 60 * 60;
const SEND_TIMEOUT_MS = 10_000;

// ---------------------------------------------------------------------------
// base64url + P-256 helpers
// ---------------------------------------------------------------------------

export function base64UrlEncode(value: Buffer): string {
  return value.toString("base64url");
}

/** Strict base64url decode; returns null for anything malformed. */
export function base64UrlDecode(value: unknown): Buffer | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 4_096) return null;
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(value)) return null;
  const decoded = Buffer.from(value, "base64url");
  // Reject non-canonical encodings (ignored characters, wrong padding bits).
  if (decoded.toString("base64url") !== value.replace(/=+$/, "")) return null;
  return decoded;
}

// P-256 curve parameters, for validating subscription public points.
const P256_P = BigInt("0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff");
const P256_B = BigInt("0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b");

function isOnP256Curve(point: Buffer): boolean {
  if (point.length !== 65 || point[0] !== 0x04) return false;
  const x = BigInt(`0x${point.subarray(1, 33).toString("hex")}`);
  const y = BigInt(`0x${point.subarray(33, 65).toString("hex")}`);
  if (x >= P256_P || y >= P256_P) return false;
  // y^2 = x^3 - 3x + b (mod p)
  const lhs = (y * y) % P256_P;
  const rhs = (((x * x) % P256_P) * x - 3n * x + P256_B) % P256_P;
  return lhs === (rhs + P256_P) % P256_P;
}

function publicKeyFromPrivate(privateScalar: Buffer): Buffer {
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(privateScalar);
  return ecdh.getPublicKey();
}

/** Generate a fresh VAPID key pair. Run once; store the private key as a secret. */
export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const privateKey = ecdh.getPrivateKey();
  const padded =
    privateKey.length === 32
      ? privateKey
      : Buffer.concat([Buffer.alloc(32 - privateKey.length), privateKey]);
  return {
    publicKey: base64UrlEncode(ecdh.getPublicKey()),
    privateKey: base64UrlEncode(padded),
  };
}

// ---------------------------------------------------------------------------
// Configuration (fail closed)
// ---------------------------------------------------------------------------

export class PushConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PushConfigError";
  }
}

type ValidatedPushConfig = PushConfig & {
  publicKeyBytes: Buffer;
  signingKey: KeyObject;
};

const validatedConfigs = new WeakMap<PushConfig, ValidatedPushConfig>();

function validatePushConfig(config: PushConfig): ValidatedPushConfig {
  const cached = validatedConfigs.get(config);
  if (cached) return cached;

  const publicKeyBytes = base64UrlDecode(config.publicKey);
  if (!publicKeyBytes || !isOnP256Curve(publicKeyBytes))
    throw new PushConfigError(
      "VAPID public key must be the base64url uncompressed P-256 point (65 bytes)",
    );
  const privateKeyBytes = base64UrlDecode(config.privateKey);
  if (!privateKeyBytes || privateKeyBytes.length !== 32)
    throw new PushConfigError("VAPID private key must be the base64url P-256 scalar (32 bytes)");
  let derived: Buffer;
  try {
    derived = publicKeyFromPrivate(privateKeyBytes);
  } catch {
    throw new PushConfigError("VAPID private key is not a valid P-256 scalar");
  }
  if (!derived.equals(publicKeyBytes))
    throw new PushConfigError("VAPID public and private keys do not form a pair");

  const subject = config.subject?.trim() ?? "";
  const subjectOk =
    (/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(subject) && subject.length <= 256) ||
    (() => {
      try {
        const url = new URL(subject);
        return url.protocol === "https:" && subject.length <= 256;
      } catch {
        return false;
      }
    })();
  if (!subjectOk)
    throw new PushConfigError("VAPID subject must be a mailto: address or an https: URL");

  const signingKey = createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: base64UrlEncode(publicKeyBytes.subarray(1, 33)),
      y: base64UrlEncode(publicKeyBytes.subarray(33, 65)),
      d: base64UrlEncode(privateKeyBytes),
    },
    format: "jwk",
  });
  const validated: ValidatedPushConfig = { ...config, subject, publicKeyBytes, signingKey };
  validatedConfigs.set(config, validated);
  return validated;
}

/**
 * Read VAPID configuration from the environment.
 * Returns null (push disabled) when none of the variables are set; throws
 * PushConfigError when only some are set or they are invalid, so a partial
 * deployment configuration refuses to boot instead of silently disabling
 * or half-enabling push.
 */
export function pushConfigFromEnvironment(
  environment: NodeJS.ProcessEnv = process.env,
): PushConfig | null {
  const publicKey = environment.FIXHUB24_VAPID_PUBLIC_KEY?.trim() || undefined;
  const privateKey = environment.FIXHUB24_VAPID_PRIVATE_KEY?.trim() || undefined;
  const subject = environment.FIXHUB24_VAPID_SUBJECT?.trim() || undefined;
  if (!publicKey && !privateKey && !subject) return null;
  if (!publicKey || !privateKey || !subject)
    throw new PushConfigError(
      "FIXHUB24_VAPID_PUBLIC_KEY, FIXHUB24_VAPID_PRIVATE_KEY and FIXHUB24_VAPID_SUBJECT must be set together, or not at all",
    );
  const config: PushConfig = { publicKey, privateKey, subject };
  validatePushConfig(config);
  return config;
}

// ---------------------------------------------------------------------------
// Subscription input validation
// ---------------------------------------------------------------------------

export type PushSubscriptionInput = {
  endpoint: string;
  p256dh: string;
  authSecret: string;
  expirationTime: Date | null;
};

/**
 * Endpoints are server-fetched at dispatch time, so they are validated as
 * an SSRF boundary: https only, no credentials, no IP literals, no
 * loopback/private-looking hostnames, default port only. Real push
 * services (FCM, Mozilla, Apple, Windows) all use public DNS names.
 */
export function parsePushEndpoint(raw: unknown): URL | null {
  if (typeof raw !== "string" || raw.length < 12 || raw.length > 2_048) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password || url.hash) return null;
  if (url.port !== "" && url.port !== "443") return null;
  const host = url.hostname.toLowerCase();
  if (!host.includes(".")) return null;
  if (host === "localhost" || host.endsWith(".localhost")) return null;
  if (/\.(local|internal|home|lan|intranet|corp)$/.test(host)) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null; // IPv4 literal
  if (host.includes(":") || host.startsWith("[")) return null; // IPv6 literal
  // Allowlist real push services only: a public-looking hostname can still
  // resolve to a private address (DNS rebinding), so anything else is an
  // SSRF surface at dispatch time.
  const allowed =
    host === "fcm.googleapis.com" ||
    host === "web.push.apple.com" ||
    host.endsWith(".push.services.mozilla.com") ||
    host.endsWith(".notify.windows.com");
  if (!allowed) return null;
  return url;
}

const subscriptionInputSchema = z.object({
  endpoint: z.string(),
  expirationTime: z.number().int().nonnegative().nullable().optional(),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string(),
  }),
});

/** Validate a PushSubscription.toJSON() body. Returns null when invalid. */
export function parsePushSubscriptionInput(body: unknown): PushSubscriptionInput | null {
  const parsed = subscriptionInputSchema.safeParse(body);
  if (!parsed.success) return null;
  const endpoint = parsePushEndpoint(parsed.data.endpoint);
  if (!endpoint) return null;
  const p256dh = base64UrlDecode(parsed.data.keys.p256dh);
  if (!p256dh || !isOnP256Curve(p256dh)) return null;
  const authSecret = base64UrlDecode(parsed.data.keys.auth);
  if (!authSecret || authSecret.length < 16 || authSecret.length > 64) return null;
  const expirationTime =
    parsed.data.expirationTime == null ? null : new Date(parsed.data.expirationTime);
  if (expirationTime && Number.isNaN(expirationTime.getTime())) return null;
  return {
    endpoint: endpoint.toString(),
    p256dh: base64UrlEncode(p256dh),
    authSecret: base64UrlEncode(authSecret),
    expirationTime,
  };
}

function endpointHash(endpoint: string): Buffer {
  return createHash("sha256").update(endpoint, "utf8").digest();
}

// ---------------------------------------------------------------------------
// Payload encryption (RFC 8291 aes128gcm) and VAPID (RFC 8292)
// ---------------------------------------------------------------------------

function hkdfExpand(prk: Buffer, info: Buffer, length: number): Buffer {
  const blocks: Buffer[] = [];
  let previous = Buffer.alloc(0);
  for (let counter = 1; blocks.reduce((sum, block) => sum + block.length, 0) < length; counter++) {
    previous = createHmac("sha256", prk)
      .update(Buffer.concat([previous, info, Buffer.from([counter])]))
      .digest();
    blocks.push(previous);
  }
  return Buffer.concat(blocks).subarray(0, length);
}

/**
 * Encrypt one payload for a subscription per RFC 8291 (aes128gcm content
 * encoding, RFC 8188). `salt`/`ephemeralPrivateKey` are injectable only so
 * tests can decrypt deterministically; production calls leave them random.
 */
export function encryptPushPayload(
  subscription: { p256dh: string; authSecret: string },
  plaintext: Buffer,
  options: { salt?: Buffer; ephemeralPrivateKey?: Buffer } = {},
): Buffer {
  const uaPublic = base64UrlDecode(subscription.p256dh);
  const authSecret = base64UrlDecode(subscription.authSecret);
  if (!uaPublic || !isOnP256Curve(uaPublic) || !authSecret || authSecret.length < 16)
    throw new PushConfigError("Stored push subscription keys are invalid");
  if (plaintext.length > PUSH_MAX_PAYLOAD_BYTES)
    throw new RangeError(`Push payload exceeds ${PUSH_MAX_PAYLOAD_BYTES} bytes`);

  const ecdh = createECDH("prime256v1");
  if (options.ephemeralPrivateKey) ecdh.setPrivateKey(options.ephemeralPrivateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(uaPublic);

  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "utf8"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", sharedSecret, authSecret, keyInfo, 32));

  const salt = options.salt ?? randomBytes(16);
  if (salt.length !== 16) throw new RangeError("Push encryption salt must be 16 bytes");
  const prk = createHmac("sha256", salt).update(ikm).digest();
  const cek = hkdfExpand(prk, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16);
  const nonce = hkdfExpand(prk, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12);

  // Single record: plaintext plus the 0x02 final-record delimiter.
  const record = Buffer.concat([plaintext, Buffer.from([0x02])]);
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(record), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, ciphertext]);
}

/** Build the RFC 8292 `Authorization: vapid t=<jwt>, k=<public key>` value. */
export function createVapidAuthorization(
  config: PushConfig,
  endpoint: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): string {
  const validated = validatePushConfig(config);
  const audience = new URL(endpoint).origin;
  const header = base64UrlEncode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = base64UrlEncode(
    Buffer.from(
      JSON.stringify({
        aud: audience,
        exp: nowSeconds + VAPID_TOKEN_TTL_SECONDS,
        sub: validated.subject,
      }),
    ),
  );
  const signingInput = `${header}.${payload}`;
  const signature = cryptoSign("sha256", Buffer.from(signingInput, "utf8"), {
    key: validated.signingKey,
    dsaEncoding: "ieee-p1363",
  });
  return `vapid t=${signingInput}.${base64UrlEncode(signature)}, k=${validated.publicKey}`;
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

export type PushSendOptions = {
  fetchImpl?: typeof fetch;
  /** Seconds the push service may queue the message (RFC 8030 TTL). */
  ttlSeconds?: number;
  urgency?: "very-low" | "low" | "normal" | "high";
  /** Collapse key: a newer message with the same topic replaces a queued one. */
  topic?: string;
};

export type PushSendResult =
  | { outcome: "delivered"; statusCode: number }
  | { outcome: "gone"; statusCode: 404 | 410 }
  | { outcome: "failed"; statusCode?: number; errorCode: string };

function serializePayload(payload: PushPayload): Buffer {
  if (typeof payload?.title !== "string" || !payload.title.trim() || payload.title.length > 120)
    throw new RangeError("Push payload title must be 1-120 characters");
  if (payload.body !== undefined && (typeof payload.body !== "string" || payload.body.length > 500))
    throw new RangeError("Push payload body must be at most 500 characters");
  if (
    payload.url !== undefined &&
    (typeof payload.url !== "string" ||
      !payload.url.startsWith("/") ||
      payload.url.startsWith("//") ||
      payload.url.length > 512)
  )
    throw new RangeError("Push payload url must be a same-origin path");
  if (
    payload.tag !== undefined &&
    (typeof payload.tag !== "string" || payload.tag.length === 0 || payload.tag.length > 64)
  )
    throw new RangeError("Push payload tag must be 1-64 characters");
  const serialized = Buffer.from(JSON.stringify(payload), "utf8");
  if (serialized.length > PUSH_MAX_PAYLOAD_BYTES)
    throw new RangeError(`Push payload exceeds ${PUSH_MAX_PAYLOAD_BYTES} bytes`);
  return serialized;
}

/**
 * Send one encrypted notification to one subscription. Network and
 * push-service failures are reported, not thrown; invalid configuration,
 * subscription keys, or payload throw (programmer/operator error).
 * A `gone` outcome means the subscription is dead and must be pruned.
 */
export async function sendPushNotification(
  config: PushConfig,
  subscription: StoredPushSubscription,
  payload: PushPayload,
  options: PushSendOptions = {},
): Promise<PushSendResult> {
  const plaintext = serializePayload(payload);
  if (!parsePushEndpoint(subscription.endpoint))
    throw new PushConfigError("Stored push subscription endpoint is invalid");
  const ttl = options.ttlSeconds ?? 86_400;
  if (!Number.isInteger(ttl) || ttl < 0 || ttl > 2_419_200)
    throw new RangeError("Push TTL must be an integer between 0 and 2419200 seconds");
  if (options.topic !== undefined && !/^[A-Za-z0-9_-]{1,32}$/.test(options.topic))
    throw new RangeError("Push topic must be 1-32 URL-safe characters");

  const body = encryptPushPayload(subscription, plaintext);
  const headers: Record<string, string> = {
    Authorization: createVapidAuthorization(config, subscription.endpoint),
    "Content-Encoding": "aes128gcm",
    "Content-Type": "application/octet-stream",
    TTL: String(ttl),
    Urgency: options.urgency ?? "normal",
  };
  if (options.topic) headers.Topic = options.topic;

  const fetchImpl = options.fetchImpl ?? fetch;
  // Awaited fetch result, not the Express Response imported above.
  let response: Awaited<ReturnType<typeof fetch>>;
  try {
    response = await fetchImpl(subscription.endpoint, {
      method: "POST",
      headers,
      body: new Uint8Array(body),
      // Never follow a redirect from a stored endpoint to another host.
      redirect: "error",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (cause) {
    const name = cause instanceof Error ? cause.name : "";
    return {
      outcome: "failed",
      errorCode: name === "TimeoutError" || name === "AbortError" ? "PUSH_TIMEOUT" : "PUSH_NETWORK",
    };
  }
  // Drain the body so the connection can be reused; content is not trusted
  // or surfaced (push services return provider-specific text).
  // Drain with a hard cap: a hostile endpoint must not stream unbounded
  // data into memory inside the timeout window.
  try {
    const reader = response.body?.getReader();
    if (reader) {
      let drained = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        drained += value?.byteLength ?? 0;
        if (drained > 65_536) {
          await reader.cancel().catch(() => undefined);
          break;
        }
      }
    }
  } catch {
    // Body content is never trusted or surfaced.
  }
  if (response.status >= 200 && response.status < 300)
    return { outcome: "delivered", statusCode: response.status };
  if (response.status === 404 || response.status === 410)
    return { outcome: "gone", statusCode: response.status };
  return { outcome: "failed", statusCode: response.status, errorCode: "PUSH_REJECTED" };
}

export type PushDispatchSummary = {
  status: "disabled" | "completed";
  attempted: number;
  delivered: number;
  /** Subscriptions deleted because the push service reported them gone. */
  pruned: number;
  failed: number;
};

/**
 * Send a notification to every device a subject has subscribed, pruning
 * subscriptions the push service reports as gone (404/410). With no VAPID
 * configuration this is a no-op reporting `disabled` — callers must not
 * treat that as delivery.
 */
export async function dispatchPushToSubject(
  pool: Pick<Pool, "connect">,
  config: PushConfig | null,
  subjectId: string,
  payload: PushPayload,
  options: PushSendOptions = {},
): Promise<PushDispatchSummary> {
  serializePayload(payload); // fail fast on programmer error, even when disabled
  if (!config) return { status: "disabled", attempted: 0, delivered: 0, pruned: 0, failed: 0 };
  validatePushConfig(config);

  const client = await pool.connect();
  let subscriptions: StoredPushSubscription[];
  try {
    const result = await client.query<{
      id: string;
      endpoint: string;
      p256dh: string;
      auth_secret: string;
    }>(
      `SELECT id, endpoint, p256dh, auth_secret FROM push_subscription
       WHERE subject_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`,
      [subjectId, PUSH_MAX_SUBSCRIPTIONS_PER_SUBJECT],
    );
    subscriptions = result.rows.map((row) => ({
      id: row.id,
      endpoint: row.endpoint,
      p256dh: row.p256dh,
      authSecret: row.auth_secret,
    }));
  } finally {
    client.release();
  }

  const summary: PushDispatchSummary = {
    status: "completed",
    attempted: subscriptions.length,
    delivered: 0,
    pruned: 0,
    failed: 0,
  };
  await Promise.all(
    subscriptions.map(async (subscription) => {
      let result: PushSendResult;
      try {
        result = await sendPushNotification(config, subscription, payload, options);
      } catch {
        // A corrupt stored row must not block the subject's other devices.
        summary.failed += 1;
        return;
      }
      if (result.outcome === "delivered") summary.delivered += 1;
      else if (result.outcome === "gone") summary.pruned += 1;
      else summary.failed += 1;
      // Bookkeeping is best-effort: the send already happened, and failing
      // the whole dispatch here would make a retry duplicate notifications.
      // A missed prune is retried on the next dispatch.
      try {
        const bookkeeping = await pool.connect();
        try {
          if (result.outcome === "gone") {
            await bookkeeping.query("DELETE FROM push_subscription WHERE id = $1", [
              subscription.id,
            ]);
          } else if (result.outcome === "delivered") {
            await bookkeeping.query(
              `UPDATE push_subscription
               SET last_success_at = clock_timestamp(), failure_count = 0,
                   updated_at = clock_timestamp()
               WHERE id = $1`,
              [subscription.id],
            );
          } else {
            await bookkeeping.query(
              `UPDATE push_subscription
               SET last_failure_at = clock_timestamp(),
                   failure_count = failure_count + 1,
                   updated_at = clock_timestamp()
               WHERE id = $1`,
              [subscription.id],
            );
          }
        } finally {
          bookkeeping.release();
        }
      } catch {
        // Intentionally ignored; see comment above.
      }
    }),
  );
  return summary;
}

// ---------------------------------------------------------------------------
// HTTP handlers
// ---------------------------------------------------------------------------

const AUDIT_ROLES = new Set(["customer", "merchant", "technician", "support", "admin"]);

function auditRole(actor: Actor): string {
  return actor.roles.find((role) => AUDIT_ROLES.has(role)) ?? "customer";
}

function pushDisabled(response: Response) {
  response.setHeader("Cache-Control", "no-store");
  return response.status(503).json({
    enabled: false,
    publicKey: null,
    error: {
      code: "PUSH_DISABLED",
      message: "Push notifications are not available yet.",
    },
  });
}

type SubscriptionRow = {
  id: string;
  endpoint: string;
  expiration_time: Date | string | null;
  user_agent: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  last_success_at: Date | string | null;
};

export function createPushHandlers(pool: Pick<Pool, "connect">, config: PushConfig | null) {
  if (config) validatePushConfig(config); // refuse to wire a broken key pair

  async function getPushStatus(_request: Request, response: Response) {
    if (!config) return pushDisabled(response);
    response.setHeader("Cache-Control", "no-store");
    return response.status(200).json({ enabled: true, publicKey: config.publicKey });
  }

  async function listOwnSubscriptions(_request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const client = await pool.connect();
    try {
      const result = await client.query<SubscriptionRow>(
        `SELECT id, endpoint, expiration_time, user_agent, created_at, updated_at,
                last_success_at
         FROM push_subscription
         WHERE subject_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT $2`,
        [actor.subjectId, PUSH_MAX_SUBSCRIPTIONS_PER_SUBJECT],
      );
      response.setHeader("Cache-Control", "no-store");
      return response.status(200).json({
        enabled: config !== null,
        // The endpoint itself is a capability and is never returned; the
        // host is enough for a person to recognise the push service.
        items: result.rows.map((row) => ({
          id: row.id,
          endpointHost: (() => {
            try {
              return new URL(row.endpoint).hostname;
            } catch {
              return null;
            }
          })(),
          expirationTime: row.expiration_time,
          userAgent: row.user_agent,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          lastSuccessAt: row.last_success_at,
        })),
      });
    } finally {
      client.release();
    }
  }

  async function subscribe(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    if (!config) return pushDisabled(response);
    const input = parsePushSubscriptionInput(request.body);
    if (!input) return invalidInput(response, "That push subscription is not valid.");
    const userAgentHeader = request.headers["user-agent"];
    const userAgent = typeof userAgentHeader === "string" ? userAgentHeader.slice(0, 256) : null;
    const hash = endpointHash(input.endpoint);

    type SubscribeResult =
      { status: 200 | 201; id: string; created: boolean } | { status: 403 } | { status: 409 };
    const result = await inTransaction(pool, async (client): Promise<SubscribeResult> => {
      // Serialize against account deletion, as favourites do: do not create
      // new private records for an identity that is no longer active.
      const identity = await client.query<{ status: string }>(
        "SELECT status FROM identity_subject WHERE id = $1 FOR SHARE",
        [actor.subjectId],
      );
      if (identity.rows[0]?.status !== "active") return { status: 403 };

      const existing = await client.query<{ id: string; subject_id: string }>(
        "SELECT id, subject_id FROM push_subscription WHERE endpoint_hash = $1 FOR UPDATE",
        [hash],
      );
      if (!existing.rows.length || existing.rows[0].subject_id !== actor.subjectId) {
        const count = await client.query<{ count: number | string }>(
          "SELECT count(*)::int AS count FROM push_subscription WHERE subject_id = $1",
          [actor.subjectId],
        );
        if (Number(count.rows[0]?.count ?? 0) >= PUSH_MAX_SUBSCRIPTIONS_PER_SUBJECT)
          return { status: 409 };
      }

      // Upsert on the endpoint: re-subscribing the same device refreshes its
      // keys, and a device that changed account moves to the new owner
      // instead of notifying the previous one.
      const upserted = await client.query<{ id: string; created: boolean }>(
        `INSERT INTO push_subscription
           (id, subject_id, endpoint, endpoint_hash, p256dh, auth_secret,
            expiration_time, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (endpoint_hash) DO UPDATE SET
           subject_id = EXCLUDED.subject_id,
           endpoint = EXCLUDED.endpoint,
           p256dh = EXCLUDED.p256dh,
           auth_secret = EXCLUDED.auth_secret,
           expiration_time = EXCLUDED.expiration_time,
           user_agent = EXCLUDED.user_agent,
           failure_count = 0,
           updated_at = clock_timestamp()
         RETURNING id, (xmax = 0) AS created`,
        [
          randomUUID(),
          actor.subjectId,
          input.endpoint,
          hash,
          input.p256dh,
          input.authSecret,
          input.expirationTime,
          userAgent,
        ],
      );
      const row = upserted.rows[0];
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: auditRole(actor),
        action: "push.subscription_saved",
        entityType: "push_subscription",
        entityId: row.id,
        metadata: { created: row.created },
      });
      return { status: row.created ? 201 : 200, id: row.id, created: row.created };
    });

    response.setHeader("Cache-Control", "no-store");
    if (result.status === 403)
      return response.status(403).json({
        error: { code: "ACCOUNT_UNAVAILABLE", message: "This account cannot enable push." },
      });
    if (result.status === 409)
      return response.status(409).json({
        error: {
          code: "PUSH_SUBSCRIPTION_LIMIT",
          message: `Push is already enabled on ${PUSH_MAX_SUBSCRIPTIONS_PER_SUBJECT} devices. Remove one first.`,
        },
      });
    return response
      .status(result.status)
      .json({ item: { id: result.id }, created: result.created });
  }

  const unsubscribeInput = z
    .object({
      endpoint: z.string().optional(),
      id: z.string().uuid().optional(),
    })
    .refine((value) => Boolean(value.endpoint) !== Boolean(value.id), {
      message: "Provide exactly one of endpoint or id",
    });

  async function unsubscribe(request: Request, response: Response) {
    const actor = actorOf(response);
    if (!actor) return authRequired(response);
    const parsed = unsubscribeInput.safeParse(request.body);
    if (!parsed.success) return invalidInput(response);
    const endpoint = parsed.data.endpoint ? parsePushEndpoint(parsed.data.endpoint) : null;
    if (parsed.data.endpoint && !endpoint) return invalidInput(response);

    // Idempotent and own-scoped: removing a subscription that is not there
    // (or belongs to someone else) is a successful no-op, deleted: false.
    // Works while push is disabled so devices can always unregister.
    const deletedId = await inTransaction(pool, async (client) => {
      const removed = endpoint
        ? await client.query<{ id: string }>(
            "DELETE FROM push_subscription WHERE subject_id = $1 AND endpoint_hash = $2 RETURNING id",
            [actor.subjectId, endpointHash(endpoint.toString())],
          )
        : await client.query<{ id: string }>(
            "DELETE FROM push_subscription WHERE subject_id = $1 AND id = $2 RETURNING id",
            [actor.subjectId, parsed.data.id],
          );
      const id = removed.rows[0]?.id;
      if (!id) return null;
      await writeAuditLog(client, {
        actorId: actor.subjectId,
        actorRole: auditRole(actor),
        action: "push.subscription_removed",
        entityType: "push_subscription",
        entityId: id,
        metadata: {},
      });
      return id;
    });
    response.setHeader("Cache-Control", "no-store");
    return response.status(200).json({ deleted: deletedId !== null });
  }

  return { getPushStatus, listOwnSubscriptions, subscribe, unsubscribe };
}
