import "dotenv/config";

import pino from "pino";
import { z } from "zod";

import { createApiApp } from "./app.js";
import { authConfigFromEnvironment } from "./auth.js";
import { runtimeConfigFromEnvironment } from "./config.js";
import { createDatabasePool } from "./database.js";
import { expireOffersAndRedispatch } from "./dispatch.js";
import { createResendEmailSender, resendConfigFromEnvironment } from "./email.js";
import { applyMigrations } from "./migrations.js";
import {
  createTwilioBookingNotificationSender,
  createTwilioWhatsAppSender,
  twilioConfigFromEnvironment,
} from "./twilio.js";
import { whatsappContactEncryptionKeyFromEnvironment } from "./whatsapp-contact.js";
import { createNotificationOutboxDispatcher } from "./notification-outbox.js";

// Fail closed before opening any socket: unsafe production configuration
// (demo variables, weak/reused secrets, non-HTTPS origins, NODE_ENV mismatch)
// refuses boot. See api/config.ts.
const runtime = runtimeConfigFromEnvironment(process.env);

const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .safeParse(process.env.API_PORT ?? "4000");
if (!port.success) throw new Error("API_PORT must be an integer between 1 and 65535");

const host = process.env.API_HOST ?? "127.0.0.1";
const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });
const databasePool = createDatabasePool(process.env, (code) =>
  logger.error({ code }, "Database pool error"),
);
const authConfig = authConfigFromEnvironment(process.env);
const resendConfig = resendConfigFromEnvironment(process.env);
const verificationEnabled = process.env.FIXHUB24_WHATSAPP_VERIFICATION_ENABLED === "true";
const notificationsEnabled = process.env.FIXHUB24_WHATSAPP_NOTIFICATIONS_ENABLED === "true";
const whatsappEnabled = verificationEnabled || notificationsEnabled;
const twilioConfig = whatsappEnabled ? twilioConfigFromEnvironment(process.env) : null;
const whatsappEncryptionKey = whatsappEnabled
  ? whatsappContactEncryptionKeyFromEnvironment(process.env)
  : null;
const whatsappHmacSecret = whatsappEnabled ? process.env.WHATSAPP_CONTACT_HMAC_SECRET : undefined;
const verificationContentSid = process.env.TWILIO_WHATSAPP_VERIFICATION_CONTENT_SID;
const serviceContentSid = process.env.TWILIO_WHATSAPP_SERVICE_CONTENT_SID;
const statusContentSid = process.env.TWILIO_WHATSAPP_STATUS_CONTENT_SID;
if (
  whatsappEnabled &&
  (!twilioConfig ||
    !whatsappEncryptionKey ||
    !whatsappHmacSecret ||
    !whatsappHmacSecret.trim() ||
    Buffer.byteLength(whatsappHmacSecret, "utf8") < 32 ||
    (verificationEnabled &&
      (!verificationContentSid || !/^HX[0-9a-fA-F]{32}$/.test(verificationContentSid))) ||
    (notificationsEnabled &&
      (!serviceContentSid ||
        !/^HX[0-9a-fA-F]{32}$/.test(serviceContentSid) ||
        !statusContentSid ||
        !/^HX[0-9a-fA-F]{32}$/.test(statusContentSid) ||
        serviceContentSid === statusContentSid)))
) {
  throw new Error(
    "WhatsApp enablement requires complete credentials, the enabled feature's approved templates, and contact-protection keys",
  );
}
if (runtime.production && (!databasePool || !authConfig || !resendConfig)) {
  throw new Error(
    "Production startup requires PostgreSQL, AUTH_HMAC_SECRET, and Resend credentials",
  );
}

const runMigrationsOnBoot = process.env.FIXHUB24_RUN_MIGRATIONS_ON_BOOT !== "false";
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
  runtimeDependenciesReady: async () => {
    // Local development may run without dependencies; production may not
    // (boot already refused that combination above).
    if (!databasePool || !authConfig || !sendAuthEmail) return !runtime.production;
    await databasePool.query("SELECT 1");
    return true;
  },
});
const server = app.listen(port.data, host, () =>
  logger.info(
    { host, port: port.data, environment: runtime.environment, docsEnabled: runtime.docsEnabled },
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
  ? setInterval(() => {
      void dispatcher.dispatchBatch().catch((error: unknown) => {
        logger.error(
          { errorType: error instanceof Error ? error.name : "UnknownError" },
          "WhatsApp notification dispatch failed",
        );
      });
    }, 5_000)
  : undefined;
dispatcherTimer?.unref();

// Offer expiry / re-dispatch maintenance. Runs regardless of WhatsApp
// enablement; set FIXHUB24_DISPATCH_INTERVAL_MS=0 only when an external
// scheduler invokes the same job.
const dispatchTimer =
  databasePool && runtime.dispatchIntervalMs > 0
    ? setInterval(() => {
        void expireOffersAndRedispatch(databasePool, {
          offerTtlMinutes: runtime.offerTtlMinutes,
        })
          .then((summary) => {
            if (summary.expiredOffers || summary.redispatchedBookings || summary.exhaustedBookings)
              logger.info(summary, "Dispatch maintenance pass");
          })
          .catch((error: unknown) => {
            logger.error(
              { errorType: error instanceof Error ? error.name : "UnknownError" },
              "Dispatch maintenance failed",
            );
          });
      }, runtime.dispatchIntervalMs)
    : undefined;
dispatchTimer?.unref();

function shutdown(signal: string) {
  logger.info({ signal }, "Closing API server");
  if (dispatcherTimer) clearInterval(dispatcherTimer);
  if (dispatchTimer) clearInterval(dispatchTimer);
  server.close((error) => {
    if (error) {
      logger.error({ errorType: error.name }, "API server shutdown failed");
      process.exitCode = 1;
    }
    if (databasePool) {
      void databasePool.end().then(
        () => {
          logger.info("Database pool closed");
        },
        (poolError: unknown) => {
          logger.error(
            { errorType: poolError instanceof Error ? poolError.name : "UnknownError" },
            "Database pool shutdown failed",
          );
          process.exitCode = 1;
        },
      );
    }
  });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
