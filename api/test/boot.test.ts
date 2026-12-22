// @vitest-environment node
import type { Logger } from "pino";
import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  apiHostFromEnvironment,
  assertProductionDependencies,
  assertWhatsAppEnablement,
  createRuntimeDependenciesReady,
  createShutdownHandler,
  parseApiPort,
  registerShutdownSignals,
  runMigrationsOnBootFromEnvironment,
  startApiServer,
  startUnrefInterval,
  whatsappEnablementFromEnvironment,
  type BootDependencies,
  type WhatsAppEnablement,
} from "../boot";

const verificationSid = `HX${"a".repeat(32)}`;
const serviceSid = `HX${"b".repeat(32)}`;
const statusSid = `HX${"c".repeat(32)}`;
const hmacSecret = "h".repeat(32);
const encryptionKey = Buffer.alloc(32, 7);
const twilioConfig = {
  accountSid: `AC${"1".repeat(32)}`,
  apiKey: `SK${"2".repeat(32)}`,
  apiSecret: "s".repeat(32),
  from: "whatsapp:+919999999999",
  contentSid: verificationSid,
};

function enablement(overrides: Partial<WhatsAppEnablement> = {}): WhatsAppEnablement {
  return {
    verificationEnabled: false,
    notificationsEnabled: false,
    whatsappEnabled: false,
    whatsappHmacSecret: undefined,
    verificationContentSid: undefined,
    serviceContentSid: undefined,
    statusContentSid: undefined,
    ...overrides,
  };
}

function fakeLogger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("parseApiPort / apiHostFromEnvironment", () => {
  it("defaults to 4000 and accepts the full valid range", () => {
    expect(parseApiPort(undefined)).toBe(4000);
    expect(parseApiPort("")).toBe(4000);
    expect(parseApiPort("   ")).toBe(4000);
    expect(parseApiPort("1")).toBe(1);
    expect(parseApiPort("65535")).toBe(65535);
    expect(parseApiPort(" 8080 ")).toBe(8080);
  });

  it("refuses out-of-range, fractional, and non-numeric ports", () => {
    for (const raw of ["0", "65536", "-1", "4000.5", "abc"]) {
      expect(() => parseApiPort(raw), raw).toThrow(
        "API_PORT must be an integer between 1 and 65535",
      );
    }
  });

  it("defaults the host to loopback and preserves an explicit value verbatim", () => {
    expect(apiHostFromEnvironment({})).toBe("127.0.0.1");
    expect(apiHostFromEnvironment({ API_HOST: "0.0.0.0" })).toBe("0.0.0.0");
    expect(apiHostFromEnvironment({ API_HOST: "" })).toBe("127.0.0.1");
    expect(apiHostFromEnvironment({ API_HOST: "   " })).toBe("127.0.0.1");
  });
});

describe("WhatsApp enablement", () => {
  it('only the exact string "true" enables a feature', () => {
    const parsed = whatsappEnablementFromEnvironment({
      FIXHUB24_WHATSAPP_VERIFICATION_ENABLED: "TRUE",
      FIXHUB24_WHATSAPP_NOTIFICATIONS_ENABLED: "1",
      WHATSAPP_CONTACT_HMAC_SECRET: hmacSecret,
    });
    expect(parsed).toMatchObject({
      verificationEnabled: false,
      notificationsEnabled: false,
      whatsappEnabled: false,
      // The HMAC secret is not even read while WhatsApp is disabled.
      whatsappHmacSecret: undefined,
    });
  });

  it("reads flags, secret, and template SIDs when a feature is enabled", () => {
    const parsed = whatsappEnablementFromEnvironment({
      FIXHUB24_WHATSAPP_VERIFICATION_ENABLED: "true",
      WHATSAPP_CONTACT_HMAC_SECRET: hmacSecret,
      TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID: verificationSid,
      TWILIO_WHATSAPP_SERVICE_CONTENT_SID: serviceSid,
      TWILIO_WHATSAPP_STATUS_CONTENT_SID: statusSid,
    });
    expect(parsed).toEqual({
      verificationEnabled: true,
      notificationsEnabled: false,
      whatsappEnabled: true,
      whatsappHmacSecret: hmacSecret,
      verificationContentSid: verificationSid,
      serviceContentSid: serviceSid,
      statusContentSid: statusSid,
    });
  });

  it("imposes no requirements while WhatsApp is disabled", () => {
    expect(() =>
      assertWhatsAppEnablement(enablement(), { twilioConfig: null, whatsappEncryptionKey: null }),
    ).not.toThrow();
  });

  it("accepts complete verification-only and notifications-only setups", () => {
    expect(() =>
      assertWhatsAppEnablement(
        enablement({
          verificationEnabled: true,
          whatsappEnabled: true,
          whatsappHmacSecret: hmacSecret,
          verificationContentSid: verificationSid,
        }),
        { twilioConfig, whatsappEncryptionKey: encryptionKey },
      ),
    ).not.toThrow();
    expect(() =>
      assertWhatsAppEnablement(
        enablement({
          notificationsEnabled: true,
          whatsappEnabled: true,
          whatsappHmacSecret: hmacSecret,
          serviceContentSid: serviceSid,
          statusContentSid: statusSid,
        }),
        { twilioConfig, whatsappEncryptionKey: encryptionKey },
      ),
    ).not.toThrow();
  });

  it("refuses missing credentials, keys, and short or blank HMAC secrets", () => {
    const base = enablement({
      verificationEnabled: true,
      whatsappEnabled: true,
      whatsappHmacSecret: hmacSecret,
      verificationContentSid: verificationSid,
    });
    const message = /WhatsApp enablement requires complete credentials/;
    expect(() =>
      assertWhatsAppEnablement(base, { twilioConfig: null, whatsappEncryptionKey: encryptionKey }),
    ).toThrow(message);
    expect(() =>
      assertWhatsAppEnablement(base, { twilioConfig, whatsappEncryptionKey: null }),
    ).toThrow(message);
    for (const secret of [undefined, "", " ".repeat(40), "h".repeat(31)]) {
      expect(
        () =>
          assertWhatsAppEnablement(
            { ...base, whatsappHmacSecret: secret },
            { twilioConfig, whatsappEncryptionKey: encryptionKey },
          ),
        String(secret),
      ).toThrow(message);
    }
    // Byte length, not character count: 16 two-byte characters satisfy 32 bytes.
    expect(() =>
      assertWhatsAppEnablement(
        { ...base, whatsappHmacSecret: "é".repeat(16) },
        { twilioConfig, whatsappEncryptionKey: encryptionKey },
      ),
    ).not.toThrow();
  });

  it("refuses missing/malformed templates and identical notification templates", () => {
    const message = /WhatsApp enablement requires complete credentials/;
    const deps = { twilioConfig, whatsappEncryptionKey: encryptionKey };
    expect(() =>
      assertWhatsAppEnablement(
        enablement({
          verificationEnabled: true,
          whatsappEnabled: true,
          whatsappHmacSecret: hmacSecret,
          verificationContentSid: "HX123",
        }),
        deps,
      ),
    ).toThrow(message);
    expect(() =>
      assertWhatsAppEnablement(
        enablement({
          notificationsEnabled: true,
          whatsappEnabled: true,
          whatsappHmacSecret: hmacSecret,
          serviceContentSid: serviceSid,
        }),
        deps,
      ),
    ).toThrow(message);
    expect(() =>
      assertWhatsAppEnablement(
        enablement({
          notificationsEnabled: true,
          whatsappEnabled: true,
          whatsappHmacSecret: hmacSecret,
          serviceContentSid: serviceSid,
          statusContentSid: serviceSid,
        }),
        deps,
      ),
    ).toThrow(message);
  });
});

describe("production dependency guard and migration flag", () => {
  const pool = {} as Pool;
  const authConfig = { hmacSecret, production: true, webOrigins: [] };
  const resendConfig = { apiKey: "re_test", from: "FixHub24 <noreply@mail.example.org>" };

  it("allows incomplete dependencies outside production", () => {
    expect(() =>
      assertProductionDependencies({
        production: false,
        databasePool: null,
        authConfig: null,
        resendConfig: null,
      }),
    ).not.toThrow();
  });

  it("refuses production boot when any dependency is missing", () => {
    const message =
      "Production startup requires PostgreSQL, AUTH_HMAC_SECRET, and Resend credentials";
    for (const missing of ["databasePool", "authConfig", "resendConfig"] as const) {
      const dependencies = { production: true, databasePool: pool, authConfig, resendConfig };
      dependencies[missing] = null as never;
      expect(() => assertProductionDependencies(dependencies), missing).toThrow(message);
    }
    expect(() =>
      assertProductionDependencies({
        production: true,
        databasePool: pool,
        authConfig,
        resendConfig,
      }),
    ).not.toThrow();
  });

  it('runs migrations on boot unless explicitly disabled with "false"', () => {
    expect(runMigrationsOnBootFromEnvironment({})).toBe(true);
    expect(runMigrationsOnBootFromEnvironment({ FIXHUB24_RUN_MIGRATIONS_ON_BOOT: "true" })).toBe(
      true,
    );
    expect(runMigrationsOnBootFromEnvironment({ FIXHUB24_RUN_MIGRATIONS_ON_BOOT: "FALSE" })).toBe(
      true,
    );
    expect(runMigrationsOnBootFromEnvironment({ FIXHUB24_RUN_MIGRATIONS_ON_BOOT: "false" })).toBe(
      false,
    );
  });
});

describe("createRuntimeDependenciesReady", () => {
  it("reports ready in development and not-ready in production without dependencies", async () => {
    const query = vi.fn();
    const pool = { query } as unknown as Pool;
    await expect(
      createRuntimeDependenciesReady({
        production: false,
        databasePool: null,
        authConfig: null,
        sendAuthEmail: undefined,
      })(),
    ).resolves.toBe(true);
    await expect(
      createRuntimeDependenciesReady({
        production: true,
        databasePool: pool,
        authConfig: null,
        sendAuthEmail: async () => undefined,
      })(),
    ).resolves.toBe(false);
    expect(query).not.toHaveBeenCalled();
  });

  it("probes the database when every dependency is present and propagates failures", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const ready = createRuntimeDependenciesReady({
      production: true,
      databasePool: { query } as unknown as Pool,
      authConfig: { hmacSecret, production: true, webOrigins: [] },
      sendAuthEmail: async () => undefined,
    });
    await expect(ready()).resolves.toBe(true);
    expect(query).toHaveBeenCalledWith("SELECT 1");

    query.mockRejectedValueOnce(new Error("connection refused"));
    await expect(ready()).rejects.toThrow("connection refused");
  });
});

describe("startUnrefInterval", () => {
  it("ticks repeatedly without keeping the process alive", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const timer = startUnrefInterval(5, run);
    try {
      expect(timer.hasRef()).toBe(false);
      await vi.waitFor(() => expect(run.mock.calls.length).toBeGreaterThanOrEqual(2));
    } finally {
      clearInterval(timer);
    }
  });
});

describe("createShutdownHandler / registerShutdownSignals", () => {
  it("clears timers, closes the server, then ends the pool", async () => {
    const logger = fakeLogger();
    const order: string[] = [];
    let closeCallback: ((error?: Error) => void) | undefined;
    const server = {
      close: vi.fn((callback: (error?: Error) => void) => {
        order.push("close");
        closeCallback = callback;
      }),
    };
    const pool = {
      end: vi.fn(async () => {
        order.push("pool-end");
      }),
    };
    const timer = setInterval(() => undefined, 60_000);
    const setExitCode = vi.fn();
    const shutdown = createShutdownHandler({
      logger,
      server,
      databasePool: pool as unknown as Pool,
      timers: [timer, undefined],
      setExitCode,
    });

    shutdown("SIGTERM");
    expect(logger.info).toHaveBeenCalledWith({ signal: "SIGTERM" }, "Closing API server");
    expect(order).toEqual(["close"]);
    // Pool ends only after the server close callback fires.
    expect(pool.end).not.toHaveBeenCalled();

    closeCallback?.();
    await vi.waitFor(() => expect(order).toEqual(["close", "pool-end"]));
    expect(logger.info).toHaveBeenCalledWith("Database pool closed");
    expect(setExitCode).not.toHaveBeenCalled();
  });

  it("still ends the pool and sets exit code 1 when server close fails", async () => {
    const logger = fakeLogger();
    const server = {
      close: vi.fn((callback: (error?: Error) => void) => callback(new Error("not running"))),
    };
    const pool = { end: vi.fn(async () => undefined) };
    const setExitCode = vi.fn();
    createShutdownHandler({
      logger,
      server,
      databasePool: pool as unknown as Pool,
      timers: [],
      setExitCode,
    })("SIGINT");

    await vi.waitFor(() => expect(pool.end).toHaveBeenCalled());
    expect(logger.error).toHaveBeenCalledWith({ errorType: "Error" }, "API server shutdown failed");
    expect(setExitCode).toHaveBeenCalledWith(1);
  });

  it("logs pool shutdown failures, including non-Error rejections, with exit code 1", async () => {
    const logger = fakeLogger();
    const server = { close: vi.fn((callback: (error?: Error) => void) => callback()) };
    const pool = { end: vi.fn().mockRejectedValue("boom") };
    const setExitCode = vi.fn();
    createShutdownHandler({
      logger,
      server,
      databasePool: pool as unknown as Pool,
      timers: [],
      setExitCode,
    })("SIGTERM");

    await vi.waitFor(() =>
      expect(logger.error).toHaveBeenCalledWith(
        { errorType: "UnknownError" },
        "Database pool shutdown failed",
      ),
    );
    expect(setExitCode).toHaveBeenCalledWith(1);
  });

  it("works without a database pool", () => {
    const logger = fakeLogger();
    const server = { close: vi.fn((callback: (error?: Error) => void) => callback()) };
    const setExitCode = vi.fn();
    createShutdownHandler({ logger, server, databasePool: null, timers: [], setExitCode })(
      "SIGINT",
    );
    expect(server.close).toHaveBeenCalled();
    expect(setExitCode).not.toHaveBeenCalled();
  });

  it("registers one-shot SIGINT and SIGTERM handlers", () => {
    const listeners = new Map<string, () => void>();
    const target = {
      once: vi.fn((event: "SIGINT" | "SIGTERM", listener: () => void) => {
        listeners.set(event, listener);
      }),
    };
    const shutdown = vi.fn();
    registerShutdownSignals(shutdown, target);
    expect(target.once.mock.calls.map(([event]) => event)).toEqual(["SIGINT", "SIGTERM"]);
    listeners.get("SIGINT")?.();
    listeners.get("SIGTERM")?.();
    expect(shutdown.mock.calls).toEqual([["SIGINT"], ["SIGTERM"]]);
  });
});

/** Boot harness: real runtime-config parsing, faked side-effecting seams. */
function bootHarness(overrides: Partial<BootDependencies> = {}) {
  const logger = fakeLogger();
  const order: string[] = [];
  const pool = {
    query: vi.fn().mockResolvedValue({ rows: [] }),
    end: vi.fn(async () => undefined),
  };
  const server = { close: vi.fn((callback: (error?: Error) => void) => callback()) };
  let appOptions: Record<string, unknown> | undefined;
  let poolErrorHandler: ((code: string) => void) | undefined;
  const signalListeners = new Map<string, () => void>();

  const dependencies: BootDependencies = {
    createLogger: vi.fn(() => logger as unknown as Logger),
    createDatabasePool: vi.fn((_env, onError) => {
      order.push("pool");
      poolErrorHandler = onError;
      return pool as unknown as Pool;
    }),
    authConfigFromEnvironment: vi.fn(() => ({
      hmacSecret,
      production: false,
      webOrigins: ["http://localhost:5173"],
    })),
    resendConfigFromEnvironment: vi.fn(() => ({
      apiKey: "re_test",
      from: "FixHub24 <noreply@mail.example.org>",
    })),
    createResendEmailSender: vi.fn(() => async () => undefined),
    applyMigrations: vi.fn(async () => {
      order.push("migrations");
      return ["001_identity.sql"];
    }),
    createApiApp: vi.fn((options) => {
      order.push("app");
      appOptions = options as Record<string, unknown>;
      return {
        listen: vi.fn((_port: number, _host: string, callback: () => void) => {
          order.push("listen");
          callback();
          return server;
        }),
      } as never;
    }),
    expireOffersAndRedispatch: vi.fn(async () => ({
      expiredOffers: 0,
      redispatchedBookings: 0,
      retriedBookings: 0,
      newOffers: 0,
      exhaustedBookings: 0,
    })),
    signalTarget: {
      once: (event, listener) => {
        signalListeners.set(event, listener);
      },
    },
    setExitCode: vi.fn(),
    ...overrides,
  };
  return {
    dependencies,
    logger,
    order,
    pool,
    server,
    signalListeners,
    appOptions: () => appOptions,
    poolErrorHandler: () => poolErrorHandler,
  };
}

describe("startApiServer", () => {
  it("boots in order: pool, migrations, app, listen, signal handlers", async () => {
    const harness = bootHarness();
    const started = await startApiServer(
      { NODE_ENV: "development", API_PORT: "4567", API_HOST: "127.0.0.1" },
      harness.dependencies,
    );
    try {
      expect(harness.order).toEqual(["pool", "migrations", "app", "listen"]);
      expect(started.port).toBe(4567);
      expect(started.host).toBe("127.0.0.1");
      expect(harness.dependencies.createLogger).toHaveBeenCalledWith("info");
      expect(harness.logger.info).toHaveBeenCalledWith(
        { applied: ["001_identity.sql"] },
        "Database migrations applied",
      );
      expect(harness.logger.info).toHaveBeenCalledWith(
        { host: "127.0.0.1", port: 4567, environment: "development", docsEnabled: true },
        "FixHub24 API listening",
      );
      const options = harness.appOptions();
      expect(options?.databasePool).toBe(harness.pool);
      expect(options?.marketplacePool).toBe(harness.pool);
      expect(options?.whatsappContact).toBeUndefined();
      await expect((options?.runtimeDependenciesReady as () => Promise<boolean>)()).resolves.toBe(
        true,
      );
      expect(harness.pool.query).toHaveBeenCalledWith("SELECT 1");
      expect([...harness.signalListeners.keys()]).toEqual(["SIGINT", "SIGTERM"]);
      // Dispatch maintenance timer runs (default interval), dispatcher does not.
      expect(started.dispatchTimer?.hasRef()).toBe(false);
      expect(started.dispatcherTimer).toBeUndefined();
      // Pool errors are logged by code only.
      harness.poolErrorHandler()?.("57P01");
      expect(harness.logger.error).toHaveBeenCalledWith({ code: "57P01" }, "Database pool error");
    } finally {
      started.shutdown("SIGTERM");
    }
    expect(harness.server.close).toHaveBeenCalled();
    await vi.waitFor(() => expect(harness.pool.end).toHaveBeenCalled());
  });

  it("refuses an invalid port before constructing any dependency", async () => {
    const harness = bootHarness();
    await expect(
      startApiServer({ NODE_ENV: "development", API_PORT: "nope" }, harness.dependencies),
    ).rejects.toThrow("API_PORT must be an integer between 1 and 65535");
    expect(harness.dependencies.createDatabasePool).not.toHaveBeenCalled();
    expect(harness.dependencies.createApiApp).not.toHaveBeenCalled();
  });

  it("refuses incomplete WhatsApp enablement before migrations or listen", async () => {
    const harness = bootHarness({
      twilioConfigFromEnvironment: vi.fn(() => null),
      whatsappContactEncryptionKeyFromEnvironment: vi.fn(() => null),
    });
    await expect(
      startApiServer(
        { NODE_ENV: "development", FIXHUB24_WHATSAPP_VERIFICATION_ENABLED: "true" },
        harness.dependencies,
      ),
    ).rejects.toThrow(/WhatsApp enablement requires complete credentials/);
    expect(harness.dependencies.applyMigrations).not.toHaveBeenCalled();
    expect(harness.dependencies.createApiApp).not.toHaveBeenCalled();
  });

  it("refuses production boot when an injected dependency is missing", async () => {
    const harness = bootHarness({ createDatabasePool: vi.fn(() => null) });
    await expect(
      startApiServer(
        {
          NODE_ENV: "production",
          FIXHUB24_ENVIRONMENT: "production",
          FIXHUB24_WEB_ORIGINS: "https://app.example.org",
          DATABASE_URL: "postgres://user:pass@db.example.org:5432/fixhub24",
          AUTH_HMAC_SECRET: "a-unique-random-production-secret-value-0123456789",
          RESEND_API_KEY: "re_a-unique-resend-key-value-0123456789",
          RESEND_FROM_EMAIL: "FixHub24 <noreply@mail.example.org>",
        },
        harness.dependencies,
      ),
    ).rejects.toThrow(
      "Production startup requires PostgreSQL, AUTH_HMAC_SECRET, and Resend credentials",
    );
    expect(harness.dependencies.createApiApp).not.toHaveBeenCalled();
  });

  it("warns instead of migrating when migrations on boot are disabled", async () => {
    const harness = bootHarness();
    const started = await startApiServer(
      { NODE_ENV: "development", FIXHUB24_RUN_MIGRATIONS_ON_BOOT: "false" },
      harness.dependencies,
    );
    try {
      expect(harness.dependencies.applyMigrations).not.toHaveBeenCalled();
      expect(harness.logger.warn).toHaveBeenCalledWith(
        "FIXHUB24_RUN_MIGRATIONS_ON_BOOT=false; migrations must be applied separately (npm run migrate:api)",
      );
    } finally {
      started.shutdown("SIGTERM");
    }
  });

  it("does not start the dispatch timer when the interval is 0", async () => {
    const harness = bootHarness();
    const started = await startApiServer(
      { NODE_ENV: "development", FIXHUB24_DISPATCH_INTERVAL_MS: "0", LOG_LEVEL: "debug" },
      harness.dependencies,
    );
    try {
      expect(started.dispatchTimer).toBeUndefined();
      expect(harness.dependencies.createLogger).toHaveBeenCalledWith("debug");
    } finally {
      started.shutdown("SIGTERM");
    }
  });

  it("wires WhatsApp verification sending through the Twilio sender factory", async () => {
    const send = vi.fn(async () => ({ messageSid: "SM1", status: "queued" }));
    const createTwilioWhatsAppSender = vi.fn(() => send);
    const harness = bootHarness({
      twilioConfigFromEnvironment: vi.fn(() => twilioConfig),
      whatsappContactEncryptionKeyFromEnvironment: vi.fn(() => encryptionKey),
      createTwilioWhatsAppSender: createTwilioWhatsAppSender as never,
    });
    const started = await startApiServer(
      {
        NODE_ENV: "development",
        FIXHUB24_WHATSAPP_VERIFICATION_ENABLED: "true",
        WHATSAPP_CONTACT_HMAC_SECRET: hmacSecret,
        TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID: verificationSid,
      },
      harness.dependencies,
    );
    try {
      const whatsappContact = harness.appOptions()?.whatsappContact as {
        config: { hmacSecret: string; encryptionKey: Buffer };
        sendVerification: (recipient: string, code: string) => Promise<void>;
      };
      expect(whatsappContact.config).toEqual({ hmacSecret, encryptionKey });
      await whatsappContact.sendVerification("+919999999999", "123456");
      expect(createTwilioWhatsAppSender).toHaveBeenCalledWith(twilioConfig, fetch, verificationSid);
      expect(send).toHaveBeenCalledWith({
        toE164: "+919999999999",
        variables: { "1": "123456" },
      });
      expect(started.dispatcherTimer).toBeUndefined();
    } finally {
      started.shutdown("SIGTERM");
    }
  });

  it("starts the notification dispatcher timer when notifications are enabled", async () => {
    vi.useFakeTimers();
    const dispatchBatch = vi.fn(async () => ({ sent: 1, suppressed: 0, failed: 0, retry: 0 }));
    const bookingSender = vi.fn(async () => ({ messageSid: "SM1", status: "queued" }));
    const createTwilioBookingNotificationSender = vi.fn(() => bookingSender);
    const createNotificationOutboxDispatcher = vi.fn(() => ({ dispatchBatch }));
    const harness = bootHarness({
      twilioConfigFromEnvironment: vi.fn(() => twilioConfig),
      whatsappContactEncryptionKeyFromEnvironment: vi.fn(() => encryptionKey),
      createTwilioBookingNotificationSender: createTwilioBookingNotificationSender as never,
      createNotificationOutboxDispatcher: createNotificationOutboxDispatcher as never,
    });
    const started = await startApiServer(
      {
        NODE_ENV: "development",
        FIXHUB24_WHATSAPP_NOTIFICATIONS_ENABLED: "true",
        WHATSAPP_CONTACT_HMAC_SECRET: hmacSecret,
        TWILIO_WHATSAPP_SERVICE_CONTENT_SID: serviceSid,
        TWILIO_WHATSAPP_STATUS_CONTENT_SID: statusSid,
      },
      harness.dependencies,
    );
    try {
      expect(createTwilioBookingNotificationSender).toHaveBeenCalledWith(twilioConfig, {
        contextContentSid: serviceSid,
        statusContentSid: statusSid,
      });
      expect(createNotificationOutboxDispatcher).toHaveBeenCalledWith(
        harness.pool,
        encryptionKey,
        bookingSender,
      );
      expect(started.dispatcherTimer).toBeDefined();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(dispatchBatch).toHaveBeenCalledTimes(1);

      dispatchBatch.mockRejectedValueOnce(new Error("provider down"));
      await vi.advanceTimersByTimeAsync(5_000);
      expect(harness.logger.error).toHaveBeenCalledWith(
        { errorType: "Error" },
        "WhatsApp notification dispatch failed",
      );
    } finally {
      started.shutdown("SIGTERM");
    }
  });

  it("logs dispatch maintenance summaries and failures from the timer", async () => {
    const expire = vi
      .fn()
      .mockResolvedValueOnce({
        expiredOffers: 2,
        redispatchedBookings: 1,
        retriedBookings: 0,
        newOffers: 1,
        exhaustedBookings: 0,
      })
      .mockRejectedValue(new Error("db down"));
    const harness = bootHarness({
      expireOffersAndRedispatch: expire as never,
    });
    const started = await startApiServer(
      { NODE_ENV: "development", FIXHUB24_DISPATCH_INTERVAL_MS: "5" },
      harness.dependencies,
    );
    try {
      await vi.waitFor(() =>
        expect(harness.logger.info).toHaveBeenCalledWith(
          expect.objectContaining({ expiredOffers: 2 }),
          "Dispatch maintenance pass",
        ),
      );
      expect(expire).toHaveBeenCalledWith(harness.pool, { offerTtlMinutes: 15 });
      await vi.waitFor(() =>
        expect(harness.logger.error).toHaveBeenCalledWith(
          { errorType: "Error" },
          "Dispatch maintenance failed",
        ),
      );
    } finally {
      started.shutdown("SIGTERM");
    }
  });
});
