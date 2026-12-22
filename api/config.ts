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
  /** Bearer token for GET /metrics; undefined disables the endpoint. */
  metricsToken?: string;
  /** Approved-policy gate for the retention/erasure executor; default off. */
  retentionPolicyApproved: boolean;
  /** Version identifier of the approved retention policy, when approved. */
  retentionPolicyVersion?: string;
};

/**
 * Gate for destructive retention/erasure execution. The executor
 * (api/retention.ts) refuses to delete or anonymise anything unless an
 * approved policy is declared here with its version; dry-run counting is
 * the only mode available before approval. Approval itself is an external
 * legal/owner decision — this flag records it, it does not create it.
 */
export type RetentionPolicyGate = {
  policyApproved: boolean;
  policyVersion?: string;
};

export function retentionPolicyGateFromEnvironment(
  environment: NodeJS.ProcessEnv,
): RetentionPolicyGate {
  const approved = parseBoolean(
    "FIXHUB24_RETENTION_POLICY_APPROVED",
    environment.FIXHUB24_RETENTION_POLICY_APPROVED,
    false,
  );
  const version = environment.FIXHUB24_RETENTION_POLICY_VERSION?.trim() || undefined;
  if (
    version !== undefined &&
    (version.length > 64 || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(version))
  )
    throw new Error(
      "FIXHUB24_RETENTION_POLICY_VERSION must be 1-64 characters of letters, digits, dot, underscore, or hyphen",
    );
  if (approved && !version)
    throw new Error(
      "FIXHUB24_RETENTION_POLICY_VERSION is required when FIXHUB24_RETENTION_POLICY_APPROVED=true; name the approved policy version",
    );
  return { policyApproved: approved, policyVersion: version };
}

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
    try {
      const parsed = new URL(value);
      return (
        (parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.origin === value
      );
    } catch {
      return false;
    }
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
  // Required, never defaulted: a deploy that forgets NODE_ENV must refuse
  // to boot rather than silently run with development-relaxed guards
  // (insecure cookies, docs on, plaintext DB allowed).
  if (nodeEnv === undefined || nodeEnv === "")
    throw new Error(
      'NODE_ENV is required; set it explicitly to "development", "test", or "production"',
    );
  if (!["development", "test", "production"].includes(nodeEnv))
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
      ["FIXHUB24_METRICS_TOKEN", environment.FIXHUB24_METRICS_TOKEN],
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

    // The first-admin bootstrap gate is a one-off CLI concern
    // (api/bootstrap-admin.ts, docs/runbooks/first-admin-bootstrap.md). It
    // must never ride along in the API's own production environment: if it
    // is still enabled here, the operator forgot to remove it after use.
    if (environment.FIXHUB24_BOOTSTRAP_ADMIN_ENABLED === "true")
      throw new Error(
        "FIXHUB24_BOOTSTRAP_ADMIN_ENABLED must not be set in the production API environment; run the bootstrap CLI with one-off environment values and remove them afterwards",
      );
    if (
      environment.FIXHUB24_BOOTSTRAP_ADMIN_SECRET !== undefined &&
      environment.FIXHUB24_BOOTSTRAP_ADMIN_SECRET !== ""
    )
      throw new Error(
        "FIXHUB24_BOOTSTRAP_ADMIN_SECRET must not be set in the production API environment; it belongs only to the one-off bootstrap CLI invocation",
      );
  }

  const offerTtl = z.coerce
    .number()
    .int()
    .min(1)
    .max(1440)
    .safeParse(environment.FIXHUB24_OFFER_TTL_MINUTES ?? "15");
  if (!offerTtl.success)
    throw new Error("FIXHUB24_OFFER_TTL_MINUTES must be an integer between 1 and 1440");

  // Metrics are opt-in and token-gated in every environment; a short token
  // is a configuration error, not a silently weak gate.
  const metricsToken = environment.FIXHUB24_METRICS_TOKEN?.trim() || undefined;
  if (metricsToken !== undefined && Buffer.byteLength(metricsToken, "utf8") < 32)
    throw new Error("FIXHUB24_METRICS_TOKEN must contain at least 32 bytes when set");

  const dispatchInterval = z.coerce
    .number()
    .int()
    .min(0)
    .max(3_600_000)
    .safeParse(environment.FIXHUB24_DISPATCH_INTERVAL_MS ?? "60000");
  if (!dispatchInterval.success)
    throw new Error("FIXHUB24_DISPATCH_INTERVAL_MS must be an integer between 0 and 3600000");

  const retentionGate = retentionPolicyGateFromEnvironment(environment);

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
    metricsToken,
    retentionPolicyApproved: retentionGate.policyApproved,
    retentionPolicyVersion: retentionGate.policyVersion,
  };
}
