// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { createDatabasePool, databaseConfigFromEnvironment } from "../database";

describe("database pool configuration guards", () => {
  it("rejects unknown SSL modes and non-loopback plaintext in production", () => {
    expect(() =>
      databaseConfigFromEnvironment({
        DATABASE_URL: "postgres://user:pass@localhost/fixhub24",
        DATABASE_SSL_MODE: "prefer",
      }),
    ).toThrow(/DATABASE_SSL_MODE/);
    expect(() =>
      databaseConfigFromEnvironment({
        DATABASE_URL: "postgres://user:pass@db.example.test/fixhub24",
        NODE_ENV: "production",
        DATABASE_SSL_MODE: "disable",
      }),
    ).toThrow(/loopback/);
  });

  it("allows plaintext only on loopback hosts in production", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      const config = databaseConfigFromEnvironment({
        DATABASE_URL: `postgres://user:pass@${host}/fixhub24`,
        NODE_ENV: "production",
        DATABASE_SSL_MODE: "disable",
      });
      expect(config?.ssl).toBeUndefined();
    }
  });

  it("defaults SSL off outside production and on in production", () => {
    expect(
      databaseConfigFromEnvironment({ DATABASE_URL: "postgresql://user:pass@localhost/db" })?.ssl,
    ).toBeUndefined();
    expect(
      databaseConfigFromEnvironment({
        DATABASE_URL: "postgres://user:pass@db.example.test/db",
        NODE_ENV: "production",
      })?.ssl,
    ).toEqual({ rejectUnauthorized: true });
    expect(
      databaseConfigFromEnvironment({
        DATABASE_URL: "postgres://user:pass@localhost/db",
        DATABASE_SSL_MODE: "require",
      })?.ssl,
    ).toEqual({ rejectUnauthorized: true });
  });

  it("bounds pool size and applies statement timeouts", () => {
    expect(() =>
      databaseConfigFromEnvironment({
        DATABASE_URL: "postgres://user:pass@localhost/db",
        DATABASE_POOL_MAX: "0",
      }),
    ).toThrow();
    expect(() =>
      databaseConfigFromEnvironment({
        DATABASE_URL: "postgres://user:pass@localhost/db",
        DATABASE_POOL_MAX: "many",
      }),
    ).toThrow();
    const config = databaseConfigFromEnvironment({
      DATABASE_URL: "postgres://user:pass@localhost/db",
    });
    expect(config).toMatchObject({
      application_name: "fixhub24-api",
      max: 10,
      connectionTimeoutMillis: 3000,
      idleTimeoutMillis: 30000,
      statement_timeout: 5000,
      query_timeout: 7000,
      idle_in_transaction_session_timeout: 10000,
    });
  });

  it("returns no pool without a URL and reports only error codes from pool errors", async () => {
    expect(createDatabasePool({})).toBeNull();
    const onError = vi.fn();
    const pool = createDatabasePool(
      { DATABASE_URL: "postgres://user:pass@localhost/fixhub24" },
      onError,
    );
    expect(pool).not.toBeNull();
    const coded = Object.assign(new Error("connection reset with secret detail"), {
      code: "ECONNRESET",
    });
    pool?.emit("error", coded);
    expect(onError).toHaveBeenCalledWith("ECONNRESET");
    pool?.emit("error", new Error("uncoded failure"));
    expect(onError).toHaveBeenCalledWith("DATABASE_POOL_ERROR");
    expect(JSON.stringify(onError.mock.calls)).not.toContain("secret detail");
    await pool?.end();
  });
});
