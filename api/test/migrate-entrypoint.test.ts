// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Behaviour of the standalone migration entrypoint (api/migrate.ts), which
 * was previously 0% covered: fail closed without DATABASE_URL, report what
 * was applied, and always close the pool — including when applying fails.
 * The database pool and migration runner are mocked; the real migration
 * SQL/order/checksum behaviour is covered in migrations.test.ts.
 */
const state = vi.hoisted(() => ({
  pool: null as { end: () => Promise<void> } | null,
  applied: [] as string[],
  failure: null as Error | null,
  onPoolError: null as ((code: string) => void) | null,
  applyCalls: 0,
}));

vi.mock("dotenv/config", () => ({}));
vi.mock("../database.js", () => ({
  createDatabasePool: (_environment: unknown, onPoolError: (code: string) => void) => {
    state.onPoolError = onPoolError;
    return state.pool;
  },
}));
vi.mock("../migrations.js", () => ({
  applyMigrations: async () => {
    state.applyCalls += 1;
    if (state.failure) throw state.failure;
    return state.applied;
  },
}));

describe("migration entrypoint (api/migrate.ts)", () => {
  beforeEach(() => {
    vi.resetModules();
    state.pool = null;
    state.applied = [];
    state.failure = null;
    state.onPoolError = null;
    state.applyCalls = 0;
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("fails closed with exit 1 and never applies migrations without a database pool", async () => {
    const exit = vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${code}`);
    }) as never);

    await expect(import("../migrate")).rejects.toThrow("process.exit:1");

    expect(exit).toHaveBeenCalledWith(1);
    expect(console.error).toHaveBeenCalledWith("DATABASE_URL is required to run migrations");
    expect(state.applyCalls).toBe(0);
  });

  it("reports applied migrations, logs pool errors by code only, and closes the pool", async () => {
    const end = vi.fn(async () => undefined);
    state.pool = { end };
    state.applied = ["001_identity.sql", "002_marketplace.sql"];

    await import("../migrate");

    expect(state.applyCalls).toBe(1);
    expect(console.log).toHaveBeenCalledWith(
      "Applied migrations: 001_identity.sql, 002_marketplace.sql",
    );
    expect(end).toHaveBeenCalledTimes(1);

    state.onPoolError?.("ECONNRESET");
    expect(console.error).toHaveBeenCalledWith("Database pool error: ECONNRESET");
  });

  it("reports a no-op run when every migration is already applied", async () => {
    const end = vi.fn(async () => undefined);
    state.pool = { end };
    state.applied = [];

    await import("../migrate");

    expect(console.log).toHaveBeenCalledWith("No pending migrations");
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("still closes the pool when applying migrations throws", async () => {
    const end = vi.fn(async () => undefined);
    const failure = new Error("synthetic migration failure");
    state.pool = { end };
    state.failure = failure;

    await expect(import("../migrate")).rejects.toBe(failure);

    expect(end).toHaveBeenCalledTimes(1);
    expect(console.log).not.toHaveBeenCalled();
  });
});
