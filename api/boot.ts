import pino, { type Logger } from "pino";
import type { Pool } from "pg";
import { z } from "zod";

import { createApiApp as defaultCreateApiApp } from "./app.js";
import {
  authConfigFromEnvironment as defaultAuthConfigFromEnvironment,
  type AuthConfig,
  type EmailSender,
} from "./auth.js";
import {
  optionalEnvironmentValue,
  runtimeConfigFromEnvironment as defaultRuntimeConfigFromEnvironment,
  type RuntimeConfig,
} from "./config.js";
import { createDatabasePool as defaultCreateDatabasePool } from "./database.js";
import { expireOffersAndRedispatch as defaultExpireOffersAndRedispatch } from "./dispatch.js";
import {
  createResendEmailSender as defaultCreateResendEmailSender,
  resendConfigFromEnvironment as defaultResendConfigFromEnvironment,
  type ResendConfig,
} from "./email.js";
import { applyMigrations as defaultApplyMigrations } from "./migrations.js";
import { createNotificationOutboxDispatcher as defaultCreateNotificationOutboxDispatcher } from "./notification-outbox.js";
import {
  createTwilioBookingNotificationSender as defaultCreateTwilioBookingNotificationSender,
  createTwilioWhatsAppSender as defaultCreateTwilioWhatsAppSender,
  twilioConfigFromEnvironment as defaultTwilioConfigFromEnvironment,
  type TwilioWhatsAppConfig,
} from "./twilio.js";
import { whatsappContactEncryptionKeyFromEnvironment as defaultWhatsappContactEncryptionKeyFromEnvironment } from "./whatsapp-contact.js";

/**
 * API process boot logic, extracted from api/server.ts so every boot guard
 * and lifecycle helper can be exercised without opening a real socket.
 * api/server.ts stays a thin entrypoint: load dotenv, then startApiServer().
 *
 * Boot order is behaviour, not style: runtime config validation and port
 * parsing fail closed before any dependency is constructed, WhatsApp and
 * production dependency guards run before migrations, and migrations run
 * before the HTTP listener opens. Preserve that order when editing.
 */

const contentSidPattern = /^HX[0-9a-fA-F]{32}$/;

/** Parse API_PORT exactly as boot always has: default 4000, integer 1-65535. */
export function parseApiPort(raw: string | undefined): number {
  const port = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .safeParse(optionalEnvironmentValue(raw) ?? "4000");
  if (!port.success) throw new Error("API_PORT must be an integer between 1 and 65535");
  return port.data;
}

export function apiHostFromEnvironment(environment: NodeJS.ProcessEnv): string {
  return optionalEnvironmentValue(environment.API_HOST) ?? "127.0.0.1";
}

export type WhatsAppEnablement = {
  verificationEnabled: boolean;
  notificationsEnabled: boolean;
  whatsappEnabled: boolean;
  /** Only read when WhatsApp is enabled, mirroring the original boot code. */
  whatsappHmacSecret: string | undefined;
  verificationContentSid: string | undefined;
  serviceContentSid: string | undefined;
  statusContentSid: string | undefined;
};

export function whatsappEnablementFromEnvironment(
  environment: NodeJS.ProcessEnv,
): WhatsAppEnablement {
  const verificationEnabled =
    optionalEnvironmentValue(environment.FIXHUB24_WHATSAPP_VERIFICATION_ENABLED) === "true";
  const notificationsEnabled =
    optionalEnvironmentValue(environment.FIXHUB24_WHATSAPP_NOTIFICATIONS_ENABLED) === "true";
  const whatsappEnabled = verificationEnabled || notificationsEnabled;
  return {
    verificationEnabled,
    notificationsEnabled,
    whatsappEnabled,
    whatsappHmacSecret: whatsappEnabled
      ? optionalEnvironmentValue(environment.WHATSAPP_CONTACT_HMAC_SECRET)
      : undefined,
    verificationContentSid: optionalEnvironmentValue(
      environment.TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID,
    ),
    serviceContentSid: optionalEnvironmentValue(environment.TWILIO_WHATSAPP_SERVICE_CONTENT_SID),
    statusContentSid: optionalEnvironmentValue(environment.TWILIO_WHATSAPP_STATUS_CONTENT_SID),
  };
}

/**
 * Refuse boot when a WhatsApp feature is switched on without the complete
 * credentials, contact-protection keys, and that feature's approved
 * templates. A disabled feature imposes no template requirement.
 */
export function assertWhatsAppEnablement(
  enablement: WhatsAppEnablement,
  dependencies: {
    twilioConfig: TwilioWhatsAppConfig | null;
    whatsappEncryptionKey: Buffer | null;
  },
): void {
  const {
    verificationEnabled,
    notificationsEnabled,
    whatsappEnabled,
    whatsappHmacSecret,
    verificationContentSid,
    serviceContentSid,
    statusContentSid,
  } = enablement;
  if (
    whatsappEnabled &&
    (!dependencies.twilioConfig ||
      !dependencies.whatsappEncryptionKey ||
      !whatsappHmacSecret ||
      !whatsappHmacSecret.trim() ||
      Buffer.byteLength(whatsappHmacSecret, "utf8") < 32 ||
      (verificationEnabled &&
        (!verificationContentSid || !contentSidPattern.test(verificationContentSid))) ||
      (notificationsEnabled &&
        (!serviceContentSid ||
          !contentSidPattern.test(serviceContentSid) ||
          !statusContentSid ||
          !contentSidPattern.test(statusContentSid) ||
          serviceContentSid === statusContentSid)))
  ) {
    throw new Error(
      "WhatsApp enablement requires complete credentials, the enabled feature's approved templates, and contact-protection keys",
    );
  }
}

/** Production may not boot on a partially configured dependency set. */
export function assertProductionDependencies(dependencies: {
  production: boolean;
  databasePool: Pool | null;
  authConfig: AuthConfig | null;
  resendConfig: ResendConfig | null;
}): void {
  if (
    dependencies.production &&
    (!dependencies.databasePool || !dependencies.authConfig || !dependencies.resendConfig)
  ) {
    throw new Error(
      "Production startup requires PostgreSQL, AUTH_HMAC_SECRET, and Resend credentials",
    );
  }
}

export function runMigrationsOnBootFromEnvironment(environment: NodeJS.ProcessEnv): boolean {
  return optionalEnvironmentValue(environment.FIXHUB24_RUN_MIGRATIONS_ON_BOOT) !== "false";
}

/**
 * Readiness probe handed to the app: local development may run without
 * dependencies; production may not (boot already refused that combination).
 */
export function createRuntimeDependenciesReady(dependencies: {
  production: boolean;
  databasePool: Pick<Pool, "query"> | null;
  authConfig: AuthConfig | null;
  sendAuthEmail: EmailSender | undefined;
}): () => Promise<boolean> {
  return async () => {
    if (!dependencies.databasePool || !dependencies.authConfig || !dependencies.sendAuthEmail)
      return !dependencies.production;
    await dependencies.databasePool.query("SELECT 1");
    return true;
  };
}

/**
 * Start a maintenance interval that never keeps the process alive on its
 * own. The tick's own error handling stays with the caller, exactly as the
 * inline timers in server.ts handled it.
 */
export function startUnrefInterval(
  intervalMs: number,
  run: () => Promise<unknown>,
): NodeJS.Timeout {
  const timer = setInterval(() => {
    void run();
  }, intervalMs);
  timer.unref();
  return timer;
}

export type ShutdownServer = {
  close: (callback: (error?: Error) => void) => unknown;
};

export type ShutdownDependencies = {
  logger: Pick<Logger, "info" | "error">;
  server: ShutdownServer;
  databasePool: Pick<Pool, "end"> | null;
  timers: ReadonlyArray<NodeJS.Timeout | undefined>;
  /** Injectable for tests; production sets process.exitCode. */
  setExitCode?: (code: number) => void;
};

/**
 * Graceful shutdown: stop maintenance timers, close the HTTP server, then
 * end the database pool. Failures are logged and reflected in the exit
 * code; the pool is ended even when server close reports an error.
 */
export function createShutdownHandler(
  dependencies: ShutdownDependencies,
): (signal: string) => void {
  const setExitCode =
    dependencies.setExitCode ??
    ((code: number) => {
      process.exitCode = code;
    });
  return (signal: string) => {
    dependencies.logger.info({ signal }, "Closing API server");
    for (const timer of dependencies.timers) {
      if (timer) clearInterval(timer);
    }
    dependencies.server.close((error) => {
      if (error) {
        dependencies.logger.error({ errorType: error.name }, "API server shutdown failed");
        setExitCode(1);
      }
      if (dependencies.databasePool) {
        void dependencies.databasePool.end().then(
          () => {
            dependencies.logger.info("Database pool closed");
          },
          (poolError: unknown) => {
            dependencies.logger.error(
              { errorType: poolError instanceof Error ? poolError.name : "UnknownError" },
              "Database pool shutdown failed",
            );
            setExitCode(1);
          },
        );
      }
    });
  };
}

export type ShutdownSignalTarget = {
  once: (event: "SIGINT" | "SIGTERM", listener: () => void) => unknown;
};

export function registerShutdownSignals(
  shutdown: (signal: string) => void,
  target: ShutdownSignalTarget = process,
): void {
  target.once("SIGINT", () => shutdown("SIGINT"));
  target.once("SIGTERM", () => shutdown("SIGTERM"));
}

/**
 * Injectable seams for tests. Every default is the real implementation, so
 * production boot through api/server.ts is unchanged.
 */
export type BootDependencies = {
  runtimeConfigFromEnvironment?: typeof defaultRuntimeConfigFromEnvironment;
  createLogger?: (level: string) => Logger;
  createDatabasePool?: typeof defaultCreateDatabasePool;
  authConfigFromEnvironment?: typeof defaultAuthConfigFromEnvironment;
  resendConfigFromEnvironment?: typeof defaultResendConfigFromEnvironment;
  twilioConfigFromEnvironment?: typeof defaultTwilioConfigFromEnvironment;
  whatsappContactEncryptionKeyFromEnvironment?: typeof defaultWhatsappContactEncryptionKeyFromEnvironment;
  applyMigrations?: typeof defaultApplyMigrations;
  createResendEmailSender?: typeof defaultCreateResendEmailSender;
  createApiApp?: typeof defaultCreateApiApp;
  createTwilioWhatsAppSender?: typeof defaultCreateTwilioWhatsAppSender;
  createTwilioBookingNotificationSender?: typeof defaultCreateTwilioBookingNotificationSender;
  createNotificationOutboxDispatcher?: typeof defaultCreateNotificationOutboxDispatcher;
  expireOffersAndRedispatch?: typeof defaultExpireOffersAndRedispatch;
  signalTarget?: ShutdownSignalTarget;
  setExitCode?: (code: number) => void;
};

export type StartedApiServer = {
  runtime: RuntimeConfig;
  port: number;
  host: string;
  logger: Logger;
  server: ReturnType<ReturnType<typeof defaultCreateApiApp>["listen"]>;
  shutdown: (signal: string) => void;
  dispatcherTimer: NodeJS.Timeout | undefined;
  dispatchTimer: NodeJS.Timeout | undefined;
};

export async function startApiServer(
  environment: NodeJS.ProcessEnv = process.env,
  dependencies: BootDependencies = {},
): Promise<StartedApiServer> {
  const runtimeConfigFromEnvironment =
    dependencies.runtimeConfigFromEnvironment ?? defaultRuntimeConfigFromEnvironment;
  const createLogger = dependencies.createLogger ?? ((level: string) => pino({ level }));
  const createDatabasePool = dependencies.createDatabasePool ?? defaultCreateDatabasePool;
  const authConfigFromEnvironment =
    dependencies.authConfigFromEnvironment ?? defaultAuthConfigFromEnvironment;
  const resendConfigFromEnvironment =
    dependencies.resendConfigFromEnvironment ?? defaultResendConfigFromEnvironment;
  const twilioConfigFromEnvironment =
    dependencies.twilioConfigFromEnvironment ?? defaultTwilioConfigFromEnvironment;
  const whatsappContactEncryptionKeyFromEnvironment =
    dependencies.whatsappContactEncryptionKeyFromEnvironment ??
    defaultWhatsappContactEncryptionKeyFromEnvironment;
  const applyMigrations = dependencies.applyMigrations ?? defaultApplyMigrations;
  const createResendEmailSender =
    dependencies.createResendEmailSender ?? defaultCreateResendEmailSender;
  const createApiApp = dependencies.createApiApp ?? defaultCreateApiApp;
  const createTwilioWhatsAppSender =
    dependencies.createTwilioWhatsAppSender ?? defaultCreateTwilioWhatsAppSender;
  const createTwilioBookingNotificationSender =
    dependencies.createTwilioBookingNotificationSender ??
    defaultCreateTwilioBookingNotificationSender;
  const createNotificationOutboxDispatcher =
    dependencies.createNotificationOutboxDispatcher ?? defaultCreateNotificationOutboxDispatcher;
  const expireOffersAndRedispatch =
    dependencies.expireOffersAndRedispatch ?? defaultExpireOffersAndRedispatch;

  // Fail closed before opening any socket: unsafe production configuration
  // (demo variables, weak/reused secrets, non-HTTPS origins, NODE_ENV mismatch)
  // refuses boot. See api/config.ts.
  const runtime = runtimeConfigFromEnvironment(environment);

  const port = parseApiPort(environment.API_PORT);
  const host = apiHostFromEnvironment(environment);
  const logger = createLogger(optionalEnvironmentValue(environment.LOG_LEVEL) ?? "info");
  const databasePool = createDatabasePool(environment, (code) =>
    logger.error({ code }, "Database pool error"),
  );
  const authConfig = authConfigFromEnvironment(environment);
  const resendConfig = resendConfigFromEnvironment(environment);
  const enablement = whatsappEnablementFromEnvironment(environment);
  const { verificationEnabled, notificationsEnabled, whatsappEnabled } = enablement;
  const { whatsappHmacSecret, verificationContentSid, serviceContentSid, statusContentSid } =
    enablement;
  const twilioConfig = whatsappEnabled ? twilioConfigFromEnvironment(environment) : null;
  const whatsappEncryptionKey = whatsappEnabled
    ? whatsappContactEncryptionKeyFromEnvironment(environment)
    : null;
  assertWhatsAppEnablement(enablement, { twilioConfig, whatsappEncryptionKey });
  assertProductionDependencies({
    production: runtime.production,
    databasePool,
    authConfig,
    resendConfig,
  });

  const runMigrationsOnBoot = runMigrationsOnBootFromEnvironment(environment);
  if (databasePool && runMigrationsOnBoot) {
    const applied = await applyMigrations(databasePool);
    if (applied.length) logger.info({ applied }, "Database migrations applied");
  } else if (databasePool) {
    logger.warn(
      "FIXHUB24_RUN_MIGRATIONS_ON_BOOT=false; migrations must be applied separately (npm run migrate:api)",
    );
  }
  const sendAuthEmail = resendConfig ? createResendEmailSender(resendConfig) : undefined;
  const app = createApiApp({
    environment: runtime.environment,
    allowedOrigins: runtime.webOrigins,
    docsEnabled: runtime.docsEnabled,
    trustProxy: runtime.trustProxy,
    offerTtlMinutes: runtime.offerTtlMinutes,
    metricsToken: runtime.metricsToken,
    logger,
    databasePool: databasePool ?? undefined,
    marketplacePool: databasePool ?? undefined,
    authConfig: authConfig ?? undefined,
    sendAuthEmail,
    whatsappContact:
      verificationEnabled &&
      twilioConfig &&
      whatsappEncryptionKey &&
      whatsappHmacSecret &&
      verificationContentSid
        ? {
            config: { hmacSecret: whatsappHmacSecret, encryptionKey: whatsappEncryptionKey },
            sendVerification: async (recipientE164, code) => {
              await createTwilioWhatsAppSender(
                twilioConfig,
                fetch,
                verificationContentSid,
              )({ toE164: recipientE164, variables: { "1": code } });
            },
          }
        : undefined,
    runtimeDependenciesReady: createRuntimeDependenciesReady({
      production: runtime.production,
      databasePool,
      authConfig,
      sendAuthEmail,
    }),
  });
  const server = app.listen(port, host, () =>
    logger.info(
      { host, port, environment: runtime.environment, docsEnabled: runtime.docsEnabled },
      "FixHub24 API listening",
    ),
  );
  const dispatcher =
    notificationsEnabled &&
    databasePool &&
    twilioConfig &&
    whatsappEncryptionKey &&
    serviceContentSid &&
    statusContentSid
      ? createNotificationOutboxDispatcher(
          databasePool,
          whatsappEncryptionKey,
          createTwilioBookingNotificationSender(twilioConfig, {
            contextContentSid: serviceContentSid,
            statusContentSid,
          }),
        )
      : undefined;
  const dispatcherTimer = dispatcher
    ? startUnrefInterval(5_000, () =>
        dispatcher.dispatchBatch().catch((error: unknown) => {
          logger.error(
            { errorType: error instanceof Error ? error.name : "UnknownError" },
            "WhatsApp notification dispatch failed",
          );
        }),
      )
    : undefined;

  // Offer expiry / re-dispatch maintenance. Runs regardless of WhatsApp
  // enablement; set FIXHUB24_DISPATCH_INTERVAL_MS=0 only when an external
  // scheduler invokes the same job.
  const dispatchTimer =
    databasePool && runtime.dispatchIntervalMs > 0
      ? startUnrefInterval(runtime.dispatchIntervalMs, () =>
          expireOffersAndRedispatch(databasePool, {
            offerTtlMinutes: runtime.offerTtlMinutes,
          })
            .then((summary) => {
              if (
                summary.expiredOffers ||
                summary.redispatchedBookings ||
                summary.retriedBookings ||
                summary.exhaustedBookings
              )
                logger.info(summary, "Dispatch maintenance pass");
            })
            .catch((error: unknown) => {
              logger.error(
                { errorType: error instanceof Error ? error.name : "UnknownError" },
                "Dispatch maintenance failed",
              );
            }),
        )
      : undefined;

  const shutdown = createShutdownHandler({
    logger,
    server,
    databasePool,
    timers: [dispatcherTimer, dispatchTimer],
    setExitCode: dependencies.setExitCode,
  });
  registerShutdownSignals(shutdown, dependencies.signalTarget ?? process);

  return { runtime, port, host, logger, server, shutdown, dispatcherTimer, dispatchTimer };
}
