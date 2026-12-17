import { z } from "zod";

/**
 * Runtime environment validation with fail-closed production boot refusal.
 *
 * The API has exactly one runtime stack: Express + PostgreSQL. The former
 * in-memory demo stack (routes/services/repository/fake Redis/fake webhook)
 * was deleted; its environment variables are refused in production so a stale
 * deployment config cannot silently re-enable demo behaviour.
 */

export type ApiEnvironment = "development" | "test" | "production";

export type RuntimeConfig = {
  environment: ApiEnvironment;
  production: boolean;
  webOrigins: string[];
  docsEnabled: boolean;
  trustProxy: boolean | number | string;
  offerTtlMinutes: number;
  dispatchIntervalMs: number;
};

/** Variables that only ever configured the deleted in-memory demo stack. */
export const legacyDemoVariables = [
  "FIXHUB24_LOCAL_DEMO_SEED",
  "JWT_SECRET",
  "SMS_DLT_KEY",
  "WEBHOOK_VERIFY_TOKEN",
] as const;

const weakSecretValues = new Set([
  "secret",
  "changeme",
  "change-me",
  "password",
  "default",
  "development",
  "test",
  "fixhub24",
  "your-secret-here",
  "replace-me",
  "placeholder",
]);

const originSchema = z
  .string()
  .url()
  .refine((value) => {
    const parsed = new URL(value);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.origin === value;
  }, "Expected an origin without a path, query, or fragment");

export function parseWebOrigins(raw: string | undefined): string[] {
  const values = raw
    ? raw
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    : ["http://localhost:5173", "http://127.0.0.1:5173"];
  if (values.some((value) => value === "*"))
    throw new Error("FIXHUB24_WEB_ORIGINS must list exact origins; wildcard CORS is not allowed");
  const checked = z.array(originSchema).min(1).safeParse(values);
  if (!checked.success)
    throw new Error("FIXHUB24_WEB_ORIGINS must be a comma-separated list of exact origins");
  return checked.data;
}

function parseBoolean(name: string, raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw === "") return fallback;
  if (raw === "true") return true;
  if (raw === "false") return false;
  throw new Error(`${name} must be "true" or "false"`);
}

function parseTrustProxy(raw: string | undefined, production: boolean): boolean | number | string {
  if (raw === undefined || raw === "" || raw === "false") return false;
  if (raw === "true") {
    // Trusting every X-Forwarded-For hop lets clients spoof their IP and
    // defeat rate limiting; require an explicit hop count or subnet list.
    if (production)
      throw new Error(
        "FIXHUB24_TRUST_PROXY=true is not allowed in production; set a hop count (1-5) or a subnet list",
      );
    return true;
  }
  if (/^\d+$/.test(raw)) {
    const hops = Number(raw);
    if (hops < 1 || hops > 5) throw new Error("FIXHUB24_TRUST_PROXY hop count must be 1-5");
    return hops;
  }
  // Comma-separated IP/subnet list, passed through to Express/proxy-addr.
  const parts = raw.split(",").map((part) => part.trim());
  if (parts.some((part) => !/^[0-9a-fA-F:./]+$/.test(part)))
    throw new Error("FIXHUB24_TRUST_PROXY must be false, a hop count 1-5, or a subnet list");
  return raw;
}

function assertStrongSecret(name: string, value: string | undefined): void {
  if (!value || !value.trim()) throw new Error(`${name} is required in production`);
  if (Buffer.byteLength(value, "utf8") < 32)
    throw new Error(`${name} must contain at least 32 bytes in production`);
  const normalized = value.trim().toLowerCase();
  if (
    weakSecretValues.has(normalized) ||
    [...weakSecretValues].some(
      (weak) => normalized.startsWith(`${weak}-`) || normalized.startsWith(`${weak}_`),
    )
  )
    throw new Error(`${name} is a known weak/placeholder value; generate a unique random secret`);
}

/**
 * Validate the process environment and return the derived runtime config.
 * Throws (refusing boot) on any unsafe production configuration.
 */
export function runtimeConfigFromEnvironment(
  environment: NodeJS.ProcessEnv = process.env,
): RuntimeConfig {
  const nodeEnv = environment.NODE_ENV;
  if (nodeEnv !== undefined && !["development", "test", "production"].includes(nodeEnv))
    throw new Error('NODE_ENV must be "development", "test", or "production"');

  // FIXHUB24_ENVIRONMENT declares deployment intent independently of NODE_ENV
  // so a production deploy accidentally started with NODE_ENV=test (which
  // disables Secure cookies and relaxes other guards) refuses to boot.
  const declared = environment.FIXHUB24_ENVIRONMENT;
  if (declared !== undefined && !["development", "test", "production"].includes(declared))
    throw new Error('FIXHUB24_ENVIRONMENT must be "development", "test", or "production"');
  if (declared === "production" && nodeEnv !== "production")
    throw new Error(
      "FIXHUB24_ENVIRONMENT=production requires NODE_ENV=production; refusing to boot a production deployment with relaxed settings",
    );

  const resolved: ApiEnvironment =
    nodeEnv === "production" ? "production" : nodeEnv === "test" ? "test" : "development";
  const production = resolved === "production";

  const webOrigins = parseWebOrigins(environment.FIXHUB24_WEB_ORIGINS);
  if (production) {
    if (!environment.FIXHUB24_WEB_ORIGINS)
      throw new Error("FIXHUB24_WEB_ORIGINS must be set explicitly in production");
    for (const origin of webOrigins) {
      const parsed = new URL(origin);
      if (parsed.protocol !== "https:")
        throw new Error(`FIXHUB24_WEB_ORIGINS must use HTTPS in production: ${origin}`);
      if (["localhost", "127.0.0.1", "::1"].includes(parsed.hostname))
        throw new Error(
          `FIXHUB24_WEB_ORIGINS must not contain loopback origins in production: ${origin}`,
        );
    }

    for (const name of legacyDemoVariables) {
      const value = environment[name];
      if (value !== undefined && value !== "" && value !== "false")
        throw new Error(
          `${name} configured the deleted in-memory demo stack and must not be set in production`,
        );
    }

    if (!environment.DATABASE_URL) throw new Error("DATABASE_URL is required in production");
    assertStrongSecret("AUTH_HMAC_SECRET", environment.AUTH_HMAC_SECRET);
    if (!environment.RESEND_API_KEY || !environment.RESEND_FROM_EMAIL)
      throw new Error("RESEND_API_KEY and RESEND_FROM_EMAIL are required in production");

    // Secret separation: no credential may double as another purpose's secret.
    const secrets: Array<[string, string | undefined]> = [
      ["AUTH_HMAC_SECRET", environment.AUTH_HMAC_SECRET],
      ["WHATSAPP_CONTACT_HMAC_SECRET", environment.WHATSAPP_CONTACT_HMAC_SECRET],
      ["WHATSAPP_CONTACT_ENCRYPTION_KEY", environment.WHATSAPP_CONTACT_ENCRYPTION_KEY],
      ["RESEND_API_KEY", environment.RESEND_API_KEY],
      ["TWILIO_API_KEY_SECRET", environment.TWILIO_API_KEY_SECRET],
    ];
    const seen = new Map<string, string>();
    for (const [name, value] of secrets) {
      if (!value) continue;
      const previous = seen.get(value);
      if (previous)
        throw new Error(
          `${name} must not reuse the same value as ${previous}; use distinct secrets`,
        );
      seen.set(value, name);
    }
    if (environment.WHATSAPP_CONTACT_HMAC_SECRET)
      assertStrongSecret("WHATSAPP_CONTACT_HMAC_SECRET", environment.WHATSAPP_CONTACT_HMAC_SECRET);
  }

  const offerTtl = z.coerce
    .number()
    .int()
    .min(1)
    .max(1440)
    .safeParse(environment.FIXHUB24_OFFER_TTL_MINUTES ?? "15");
  if (!offerTtl.success)
    throw new Error("FIXHUB24_OFFER_TTL_MINUTES must be an integer between 1 and 1440");

  const dispatchInterval = z.coerce
    .number()
    .int()
    .min(0)
    .max(3_600_000)
    .safeParse(environment.FIXHUB24_DISPATCH_INTERVAL_MS ?? "60000");
  if (!dispatchInterval.success)
    throw new Error("FIXHUB24_DISPATCH_INTERVAL_MS must be an integer between 0 and 3600000");

  return {
    environment: resolved,
    production,
    webOrigins,
    // API docs are opt-in in production, on by default elsewhere.
    docsEnabled: parseBoolean(
      "FIXHUB24_ENABLE_API_DOCS",
      environment.FIXHUB24_ENABLE_API_DOCS,
      !production,
    ),
    trustProxy: parseTrustProxy(environment.FIXHUB24_TRUST_PROXY, production),
    offerTtlMinutes: offerTtl.data,
    dispatchIntervalMs: dispatchInterval.data,
  };
}
