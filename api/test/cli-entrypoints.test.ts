// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Behaviour of the thin CLI entrypoints (api/bootstrap-admin.ts,
 * api/run-retention.ts, api/server.ts), previously 0% covered: each must
 * wire argv/environment through to its tested core module, print only the
 * documented JSON/status output, set a non-zero exit code on refusal or
 * failure, redact coded database errors, and always close the pool.
 * Core logic itself is covered in admin-bootstrap/retention/boot tests.
 */
const state = vi.hoisted(() => ({
  pool: null as { end: () => Promise<void> } | null,
  onPoolError: null as ((code: string) => void) | null,
  bootstrapConfig: { email: "operator@example.test" } as unknown,
  bootstrapConfigError: null as Error | null,
  bootstrapArgsError: null as Error | null,
  bootstrapResult: { status: "granted", subjectId: "subject-1" } as unknown,
  bootstrapError: null as (Error & { code?: string }) | null,
  bootstrapCalls: [] as unknown[],
  retentionArgs: { mode: "dry-run", confirmPolicyVersion: undefined, limit: 100 } as unknown,
  retentionArgsError: null as Error | null,
  retentionGate: { approved: false } as unknown,
  retentionPeriods: { marker: "periods" } as unknown,
  retentionReport: { mode: "dry-run", counts: {} } as unknown,
  retentionError: null as (Error & { code?: string }) | null,
  retentionCalls: [] as unknown[],
  serverCalls: [] as unknown[],
}));

vi.mock("dotenv/config", () => ({}));
vi.mock("../database.js", () => ({
  createDatabasePool: (_environment: unknown, onPoolError: (code: string) => void) => {
    state.onPoolError = onPoolError;
    return state.pool;
  },
}));
vi.mock("../admin-bootstrap.js", () => ({
  bootstrapAdminConfigFromEnvironment: () => {
    if (state.bootstrapConfigError) throw state.bootstrapConfigError;
    return state.bootstrapConfig;
  },
  assertBootstrapAdminArgs: (argv: string[], email: string) => {
    state.bootstrapCalls.push(["args", argv, email]);
    if (state.bootstrapArgsError) throw state.bootstrapArgsError;
  },
  bootstrapFirstAdmin: async (pool: unknown, config: unknown) => {
    state.bootstrapCalls.push(["run", pool, config]);
    if (state.bootstrapError) throw state.bootstrapError;
    return state.bootstrapResult;
  },
}));
vi.mock("../config.js", () => ({
  retentionPolicyGateFromEnvironment: () => state.retentionGate,
}));
vi.mock("../retention.js", () => ({
  parseRetentionArgs: (argv: string[]) => {
    state.retentionCalls.push(["args", argv]);
    if (state.retentionArgsError) throw state.retentionArgsError;
    return state.retentionArgs;
  },
  retentionPeriodsFromEnvironment: () => state.retentionPeriods,
  runRetention: async (pool: unknown, options: unknown) => {
    state.retentionCalls.push(["run", pool, options]);
    if (state.retentionError) throw state.retentionError;
    return state.retentionReport;
  },
}));
vi.mock("../boot.js", () => ({
  startApiServer: async (environment: unknown) => {
    state.serverCalls.push(environment);
  },
}));

const originalArgv = process.argv;

describe("CLI entrypoints", () => {
  beforeEach(() => {
    vi.resetModules();
    state.pool = null;
    state.onPoolError = null;
    state.bootstrapConfigError = null;
    state.bootstrapArgsError = null;
    state.bootstrapResult = { status: "granted", subjectId: "subject-1" };
    state.bootstrapError = null;
    state.bootstrapCalls = [];
    state.retentionArgsError = null;
    state.retentionError = null;
    state.retentionCalls = [];
    state.serverCalls = [];
    process.exitCode = undefined;
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.argv = originalArgv;
    process.exitCode = undefined;
    vi.restoreAllMocks();
  });

  it("server entrypoint delegates process.env to startApiServer", async () => {
    await import("../server");
    expect(state.serverCalls).toEqual([process.env]);
  });

  it("bootstrap-admin grants: wires argv, prints JSON result, closes pool, exit code untouched", async () => {
    const end = vi.fn(async () => undefined);
    state.pool = { end };
    process.argv = ["node", "bootstrap-admin.js", "--confirm-email", "operator@example.test"];

    await import("../bootstrap-admin");

    expect(state.bootstrapCalls).toEqual([
      ["args", ["--confirm-email", "operator@example.test"], "operator@example.test"],
      ["run", state.pool, state.bootstrapConfig],
    ]);
    expect(console.log).toHaveBeenCalledWith(
      JSON.stringify({ status: "granted", subjectId: "subject-1" }),
    );
    expect(end).toHaveBeenCalledTimes(1);
    expect(process.exitCode).toBeUndefined();

    state.onPoolError?.("ECONNRESET");
    expect(console.error).toHaveBeenCalledWith("Database pool error: ECONNRESET");
  });

  it("bootstrap-admin refusal sets exit code 1 but still closes the pool", async () => {
    const end = vi.fn(async () => undefined);
    state.pool = { end };
    state.bootstrapResult = { status: "refused", reason: "admin-exists" };

    await import("../bootstrap-admin");

    expect(console.log).toHaveBeenCalledWith(
      JSON.stringify({ status: "refused", reason: "admin-exists" }),
    );
    expect(process.exitCode).toBe(1);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("bootstrap-admin fails closed without a database pool", async () => {
    await import("../bootstrap-admin");

    expect(console.error).toHaveBeenCalledWith(
      "DATABASE_URL is required to run the first-admin bootstrap",
    );
    expect(process.exitCode).toBe(1);
    expect(state.bootstrapCalls.filter((call) => (call as unknown[])[0] === "run")).toEqual([]);
  });

  it("bootstrap-admin surfaces validator messages (names, never values) with exit code 1", async () => {
    state.bootstrapConfigError = new Error("FIXHUB24_BOOTSTRAP_ADMIN_ENABLED must be true");

    await import("../bootstrap-admin");

    expect(console.error).toHaveBeenCalledWith("FIXHUB24_BOOTSTRAP_ADMIN_ENABLED must be true");
    expect(process.exitCode).toBe(1);
  });

  it("bootstrap-admin redacts coded database errors to the code only and closes the pool", async () => {
    const end = vi.fn(async () => undefined);
    state.pool = { end };
    const failure = new Error("connect failed for postgres://user:secret@host/db") as Error & {
      code: string;
    };
    failure.code = "ECONNREFUSED";
    state.bootstrapError = failure;

    await import("../bootstrap-admin");

    expect(console.error).toHaveBeenCalledWith("First-admin bootstrap failed (ECONNREFUSED)");
    expect(process.exitCode).toBe(1);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it("run-retention dry-run wires gate/periods/args, prints the JSON report, closes pool", async () => {
    const end = vi.fn(async () => undefined);
    state.pool = { end };
    process.argv = ["node", "run-retention.js", "--dry-run", "--limit", "25"];

    await import("../run-retention");

    expect(state.retentionCalls).toEqual([
      ["args", ["--dry-run", "--limit", "25"]],
      [
        "run",
        state.pool,
        {
          gate: state.retentionGate,
          periods: state.retentionPeriods,
          mode: "dry-run",
          confirmPolicyVersion: undefined,
          limit: 100,
          photoStorage: null,
        },
      ],
    ]);
    expect(console.log).toHaveBeenCalledWith(
      JSON.stringify({ mode: "dry-run", counts: {} }, null, 2),
    );
    expect(end).toHaveBeenCalledTimes(1);
    expect(process.exitCode).toBeUndefined();

    state.onPoolError?.("57P01");
    expect(console.error).toHaveBeenCalledWith("Database pool error: 57P01");
  });

  it("run-retention fails closed without a database pool", async () => {
    await import("../run-retention");

    expect(console.error).toHaveBeenCalledWith(
      "DATABASE_URL is required to run the retention executor",
    );
    expect(process.exitCode).toBe(1);
    expect(state.retentionCalls.filter((call) => (call as unknown[])[0] === "run")).toEqual([]);
  });

  it("run-retention surfaces argument validator messages with exit code 1", async () => {
    state.retentionArgsError = new Error("Pass only one of --dry-run or --execute");

    await import("../run-retention");

    expect(console.error).toHaveBeenCalledWith("Pass only one of --dry-run or --execute");
    expect(process.exitCode).toBe(1);
  });

  it("run-retention redacts coded database errors and still closes the pool", async () => {
    const end = vi.fn(async () => undefined);
    state.pool = { end };
    const failure = new Error("relation detail with personal text") as Error & { code: string };
    failure.code = "42P01";
    state.retentionError = failure;

    await import("../run-retention");

    expect(console.error).toHaveBeenCalledWith("Retention executor failed (42P01)");
    expect(process.exitCode).toBe(1);
    expect(end).toHaveBeenCalledTimes(1);
  });
});
