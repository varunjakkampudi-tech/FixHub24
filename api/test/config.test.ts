// @vitest-environment node
import { describe, expect, it } from "vitest";

import { authConfigFromEnvironment } from "../auth";
import { runtimeConfigFromEnvironment } from "../config";
import { databaseConfigFromEnvironment } from "../database";
import { resendConfigFromEnvironment } from "../email";

const productionEnv = {
  NODE_ENV: "production",
  FIXHUB24_ENVIRONMENT: "production",
  FIXHUB24_WEB_ORIGINS: "https://app.example.org",
  DATABASE_URL: "postgres://user:pass@db.example.org:5432/fixhub24",
  AUTH_HMAC_SECRET: "a-unique-random-production-secret-value-0123456789",
  RESEND_API_KEY: "re_a-unique-resend-key-value-0123456789",
  RESEND_FROM_EMAIL: "FixHub24 <noreply@mail.example.org>",
} satisfies NodeJS.ProcessEnv;

describe("production boot refusal (api/config)", () => {
  it("accepts a complete, safe production environment", () => {
    const config = runtimeConfigFromEnvironment(productionEnv);
    expect(config).toMatchObject({
      environment: "production",
      production: true,
      webOrigins: ["https://app.example.org"],
      docsEnabled: false,
      trustProxy: false,
      offerTtlMinutes: 15,
    });
  });

  it("refuses NODE_ENV=test or development in a declared production deployment", () => {
    expect(() => runtimeConfigFromEnvironment({ ...productionEnv, NODE_ENV: "test" })).toThrow(
      /NODE_ENV=production/,
    );
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, NODE_ENV: "development" }),
    ).toThrow(/NODE_ENV=production/);
    expect(() => runtimeConfigFromEnvironment({ NODE_ENV: "staging" })).toThrow(/NODE_ENV/);
    // Missing NODE_ENV must refuse boot, not silently default to development.
    expect(() => runtimeConfigFromEnvironment({})).toThrow(/NODE_ENV is required/);
    expect(() => runtimeConfigFromEnvironment({ NODE_ENV: "" })).toThrow(/NODE_ENV is required/);
  });

  it("refuses demo-stack variables in production", () => {
    for (const name of [
      "FIXHUB24_LOCAL_DEMO_SEED",
      "JWT_SECRET",
      "SMS_DLT_KEY",
      "WEBHOOK_VERIFY_TOKEN",
    ]) {
      expect(
        () => runtimeConfigFromEnvironment({ ...productionEnv, [name]: "true" }),
        name,
      ).toThrow(new RegExp(name));
    }
    // Explicitly disabled is harmless leftover config.
    expect(
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_LOCAL_DEMO_SEED: "false" })
        .production,
    ).toBe(true);
  });

  it("refuses missing, weak, placeholder, and reused secrets in production", () => {
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, AUTH_HMAC_SECRET: undefined }),
    ).toThrow(/AUTH_HMAC_SECRET/);
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, AUTH_HMAC_SECRET: "short" }),
    ).toThrow(/32 bytes/);
    expect(() =>
      runtimeConfigFromEnvironment({
        ...productionEnv,
        AUTH_HMAC_SECRET: "changeme-changeme-changeme-changeme-32",
      }),
    ).toThrow();
    expect(() =>
      runtimeConfigFromEnvironment({
        ...productionEnv,
        WHATSAPP_CONTACT_HMAC_SECRET: productionEnv.AUTH_HMAC_SECRET,
      }),
    ).toThrow(/must not reuse/);
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, RESEND_API_KEY: undefined }),
    ).toThrow(/RESEND/);
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, DATABASE_URL: undefined }),
    ).toThrow(/DATABASE_URL/);
  });

  it("refuses wildcard, non-HTTPS, loopback, and implicit web origins in production", () => {
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_WEB_ORIGINS: "*" }),
    ).toThrow(/wildcard/i);
    expect(() =>
      runtimeConfigFromEnvironment({
        ...productionEnv,
        FIXHUB24_WEB_ORIGINS: "http://app.example.org",
      }),
    ).toThrow(/HTTPS/);
    expect(() =>
      runtimeConfigFromEnvironment({
        ...productionEnv,
        FIXHUB24_WEB_ORIGINS: "https://localhost:5173",
      }),
    ).toThrow(/loopback/);
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_WEB_ORIGINS: undefined }),
    ).toThrow(/explicitly/);
  });

  it("refuses trust-proxy=true in production but accepts hop counts and subnets", () => {
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_TRUST_PROXY: "true" }),
    ).toThrow(/TRUST_PROXY/);
    expect(
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_TRUST_PROXY: "1" }).trustProxy,
    ).toBe(1);
    expect(
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_TRUST_PROXY: "127.0.0.1" })
        .trustProxy,
    ).toBe("127.0.0.1");
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_TRUST_PROXY: "9" }),
    ).toThrow(/hop count/);
  });

  it("defaults docs on outside production and validates numeric knobs", () => {
    expect(runtimeConfigFromEnvironment({ NODE_ENV: "development" }).docsEnabled).toBe(true);
    expect(
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_ENABLE_API_DOCS: "true" })
        .docsEnabled,
    ).toBe(true);
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_OFFER_TTL_MINUTES: "0" }),
    ).toThrow(/OFFER_TTL/);
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_ENABLE_API_DOCS: "yes" }),
    ).toThrow(/true.*false/);
  });

  it("database SSL: required in production, plaintext only on loopback", () => {
    const remote = databaseConfigFromEnvironment({
      DATABASE_URL: "postgres://user:pass@db.example.org:5432/fixhub24",
      NODE_ENV: "production",
    });
    expect(remote?.ssl).toEqual({ rejectUnauthorized: true });
    expect(() =>
      databaseConfigFromEnvironment({
        DATABASE_URL: "postgres://user:pass@db.example.org:5432/fixhub24",
        NODE_ENV: "production",
        DATABASE_SSL_MODE: "disable",
      }),
    ).toThrow(/loopback/);
    const loopback = databaseConfigFromEnvironment({
      DATABASE_URL: "postgres://user:pass@127.0.0.1:5432/fixhub24",
      NODE_ENV: "production",
      DATABASE_SSL_MODE: "disable",
    });
    expect(loopback?.ssl).toBeUndefined();
  });

  it("Resend sender validation fails closed in production", () => {
    expect(() =>
      resendConfigFromEnvironment({
        NODE_ENV: "production",
        RESEND_API_KEY: "re_a-unique-resend-key-value-0123456789",
        RESEND_FROM_EMAIL: "FixHub24 <noreply@example.com>",
      }),
    ).toThrow(/verified sending domain/);
    expect(() =>
      resendConfigFromEnvironment({
        NODE_ENV: "production",
        RESEND_API_KEY: "short",
        RESEND_FROM_EMAIL: "FixHub24 <noreply@mail.example.org>",
      }),
    ).toThrow(/placeholder/);
    expect(() =>
      resendConfigFromEnvironment({
        NODE_ENV: "production",
        RESEND_API_KEY: "re_a-unique-resend-key-value-0123456789",
        RESEND_FROM_EMAIL: "FixHub24 <noreply@mail.example.org>",
        RESEND_API_BASE_URL: "http://localhost:9999",
      }),
    ).toThrow(/HTTPS/);
    expect(
      resendConfigFromEnvironment({
        NODE_ENV: "production",
        RESEND_API_KEY: "re_a-unique-resend-key-value-0123456789",
        RESEND_FROM_EMAIL: "FixHub24 <noreply@mail.example.org>",
      })?.from,
    ).toContain("mail.example.org");
  });

  it("treats blank optional values as unset in production (Compose pass-throughs)", () => {
    // docker-compose.yml passes unset optional keys as "" — that must take
    // the documented defaults, not crash boot.
    for (const blank of ["", "   "]) {
      const config = runtimeConfigFromEnvironment({
        ...productionEnv,
        FIXHUB24_ENVIRONMENT: blank,
        FIXHUB24_OFFER_TTL_MINUTES: blank,
        FIXHUB24_DISPATCH_INTERVAL_MS: blank,
        FIXHUB24_TRUST_PROXY: blank,
        FIXHUB24_ENABLE_API_DOCS: blank,
        FIXHUB24_METRICS_TOKEN: blank,
        FIXHUB24_LOCAL_DEMO_SEED: blank,
        WHATSAPP_CONTACT_HMAC_SECRET: blank,
        FIXHUB24_BOOTSTRAP_ADMIN_SECRET: blank,
      });
      expect(config).toMatchObject({
        production: true,
        docsEnabled: false,
        trustProxy: false,
        offerTtlMinutes: 15,
        dispatchIntervalMs: 60_000,
      });
      expect(config.metricsToken).toBeUndefined();
    }
    // Non-blank invalid values still refuse boot.
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_OFFER_TTL_MINUTES: "soon" }),
    ).toThrow(/OFFER_TTL/);
    expect(() =>
      runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_DISPATCH_INTERVAL_MS: "-1" }),
    ).toThrow(/DISPATCH_INTERVAL/);
  });

  it("still refuses blank required values in production", () => {
    for (const blank of ["", "   "]) {
      expect(
        () => runtimeConfigFromEnvironment({ ...productionEnv, DATABASE_URL: blank }),
        "DATABASE_URL",
      ).toThrow(/DATABASE_URL is required/);
      expect(
        () => runtimeConfigFromEnvironment({ ...productionEnv, RESEND_API_KEY: blank }),
        "RESEND_API_KEY",
      ).toThrow(/RESEND_API_KEY and RESEND_FROM_EMAIL are required/);
      expect(
        () => runtimeConfigFromEnvironment({ ...productionEnv, RESEND_FROM_EMAIL: blank }),
        "RESEND_FROM_EMAIL",
      ).toThrow(/RESEND_API_KEY and RESEND_FROM_EMAIL are required/);
      expect(
        () => runtimeConfigFromEnvironment({ ...productionEnv, FIXHUB24_WEB_ORIGINS: blank }),
        "FIXHUB24_WEB_ORIGINS",
      ).toThrow(/explicitly/);
      expect(
        () => runtimeConfigFromEnvironment({ ...productionEnv, AUTH_HMAC_SECRET: blank }),
        "AUTH_HMAC_SECRET",
      ).toThrow(/AUTH_HMAC_SECRET is required/);
    }
    expect(() => runtimeConfigFromEnvironment({ NODE_ENV: "   " })).toThrow(/NODE_ENV is required/);
  });

  it("blank DATABASE_SSL_MODE / DATABASE_POOL_MAX take defaults; blank URL means no pool", () => {
    for (const blank of ["", "   "]) {
      const production = databaseConfigFromEnvironment({
        DATABASE_URL: "postgres://user:pass@db.example.org:5432/fixhub24",
        NODE_ENV: "production",
        DATABASE_SSL_MODE: blank,
        DATABASE_POOL_MAX: blank,
      });
      expect(production?.ssl).toEqual({ rejectUnauthorized: true });
      expect(production?.max).toBe(10);
      const development = databaseConfigFromEnvironment({
        DATABASE_URL: "postgres://user:pass@db.example.org:5432/fixhub24",
        DATABASE_SSL_MODE: blank,
      });
      expect(development?.ssl).toBeUndefined();
      expect(databaseConfigFromEnvironment({ DATABASE_URL: blank })).toBeNull();
    }
    expect(
      databaseConfigFromEnvironment({
        DATABASE_URL: "postgres://user:pass@db.example.org:5432/fixhub24",
        DATABASE_SSL_MODE: " require ",
      })?.ssl,
    ).toEqual({ rejectUnauthorized: true });
  });

  it("blank RESEND_API_BASE_URL means the default endpoint; blank sender stays fail-closed", () => {
    for (const blank of ["", "   "]) {
      expect(
        resendConfigFromEnvironment({
          NODE_ENV: "production",
          RESEND_API_KEY: "re_a-unique-resend-key-value-0123456789",
          RESEND_FROM_EMAIL: "  FixHub24 <noreply@mail.example.org>  ",
          RESEND_API_BASE_URL: blank,
        }),
      ).toEqual({
        apiKey: "re_a-unique-resend-key-value-0123456789",
        from: "FixHub24 <noreply@mail.example.org>",
        apiBaseUrl: undefined,
      });
      // Both blank = email disabled outside production, not a format crash.
      expect(
        resendConfigFromEnvironment({ RESEND_API_KEY: blank, RESEND_FROM_EMAIL: blank }),
      ).toBeNull();
      // One side blank is still a partial configuration.
      expect(() =>
        resendConfigFromEnvironment({
          RESEND_API_KEY: "re_a-unique-resend-key-value-0123456789",
          RESEND_FROM_EMAIL: blank,
        }),
      ).toThrow(/configured together/);
    }
    expect(() =>
      resendConfigFromEnvironment({
        RESEND_API_KEY: "re_a-unique-resend-key-value-0123456789",
        RESEND_FROM_EMAIL: "FixHub24 <noreply@mail.example.org>",
        RESEND_API_BASE_URL: "not a url",
      }),
    ).toThrow(/RESEND_API_BASE_URL must be a valid URL/);
  });

  it("blank auth secret disables auth config and blank origins take defaults", () => {
    expect(authConfigFromEnvironment({ AUTH_HMAC_SECRET: "   " })).toBeNull();
    expect(
      authConfigFromEnvironment({
        AUTH_HMAC_SECRET: "a-unique-random-production-secret-value-0123456789",
        FIXHUB24_WEB_ORIGINS: "",
      })?.webOrigins,
    ).toEqual(["http://localhost:5173", "http://127.0.0.1:5173"]);
  });
});
