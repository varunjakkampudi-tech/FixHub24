// @vitest-environment node
import { describe, expect, it } from "vitest";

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
});
