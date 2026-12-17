import { createHash } from "node:crypto";
import cors from "cors";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import helmet from "helmet";
import pino, { type Logger } from "pino";
import pinoHttpModule from "pino-http";

// pino-http ships CommonJS types without a default export; under NodeNext the
// callable is the module itself at runtime.
const pinoHttp = pinoHttpModule as unknown as (options: Record<string, unknown>) => RequestHandler;
import swaggerUi from "swagger-ui-express";
import type { Pool } from "pg";

import { createAdminHandlers } from "./admin.js";
import { createAuthHandlers, type AuthConfig, type EmailSender } from "./auth.js";
import { createCustomerHandlers } from "./customer.js";
import { parseWebOrigins, type ApiEnvironment } from "./config.js";
import { createLifecycleHandlers } from "./lifecycle.js";
import { createMarketplaceHandlers } from "./marketplace.js";
import { createMerchantHandlers } from "./merchant.js";
import { createNotificationHandlers } from "./notifications.js";
import { createOnboardingHandlers } from "./onboarding.js";
import { openApiDocument } from "./openapi.js";
import { createSupportHandlers } from "./support.js";
import {
  createWhatsAppContactHandlers,
  type SendWhatsAppVerification,
  type WhatsAppContactConfig,
} from "./whatsapp-contact.js";

export type ApiAppOptions = {
  allowedOrigins?: string[];
  logger?: Logger;
  rateLimit?: { windowMs: number; limit: number };
  environment?: ApiEnvironment;
  databasePool?: Pick<Pool, "connect">;
  marketplacePool?: Pick<Pool, "connect">;
  authConfig?: AuthConfig;
  sendAuthEmail?: EmailSender;
  whatsappContact?: { config: WhatsAppContactConfig; sendVerification: SendWhatsAppVerification };
  runtimeDependenciesReady?: boolean | (() => Promise<boolean>);
  /** Defaults to enabled outside production and disabled in production. */
  docsEnabled?: boolean;
  /** Express trust-proxy setting; never enable blindly behind no proxy. */
  trustProxy?: boolean | number | string;
  offerTtlMinutes?: number;
};

function requestLogger(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    genReqId: () => crypto.randomUUID(),
    customAttributeKeys: { reqId: "requestId" },
    serializers: {
      req(req: { method: string; id: unknown }) {
        return { method: req.method, requestId: req.id };
      },
      res(res: { statusCode: number }) {
        return { statusCode: res.statusCode };
      },
      err(err: { name: string }) {
        return { type: err.name };
      },
    },
    customLogLevel(_req: unknown, res: { statusCode: number }, error?: unknown) {
      if (error || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
    customSuccessMessage: (
      req: { method: string; route?: { path?: string } },
      res: { statusCode: number },
    ) => `${req.method} ${req.route?.path ?? "unmatched"} ${res.statusCode}`,
    customErrorMessage: (
      req: { method: string; route?: { path?: string } },
      res: { statusCode: number },
    ) => `${req.method} ${req.route?.path ?? "unmatched"} ${res.statusCode}`,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.headers.set-cookie",
        "password",
        "token",
        "email",
        "phone",
        "address",
      ],
      censor: "[REDACTED]",
    },
  });
}

export function createApiApp(options: ApiAppOptions = {}) {
  const app = express();
  const environment: ApiEnvironment =
    options.environment ??
    (process.env.NODE_ENV === "production"
      ? "production"
      : process.env.NODE_ENV === "test"
        ? "test"
        : "development");
  const production = environment === "production";
  const origins = options.allowedOrigins ?? parseWebOrigins(process.env.FIXHUB24_WEB_ORIGINS);
  if (origins.some((origin) => origin === "*"))
    throw new Error("Wildcard CORS origins are not allowed");
  if (production) {
    for (const origin of origins) {
      const parsed = new URL(origin);
      if (
        parsed.protocol !== "https:" ||
        ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)
      )
        throw new Error(`Production web origins must be non-loopback HTTPS origins: ${origin}`);
    }
    if (options.trustProxy === true)
      throw new Error(
        "trustProxy=true is not allowed in production; set a hop count or subnet list",
      );
  }
  const logger =
    options.logger ??
    pino({ level: environment === "test" ? "silent" : (process.env.LOG_LEVEL ?? "info") });

  app.disable("x-powered-by");
  app.set("trust proxy", options.trustProxy ?? false);
  app.use(requestLogger(logger));
  app.use((req, res, next) => {
    res.setHeader("x-request-id", String(req.id));
    next();
  });
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (origin === undefined || origins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
      exposedHeaders: ["x-request-id"],
      optionsSuccessStatus: 204,
    }),
  );

  const pool = options.marketplacePool ?? options.databasePool;
  const dependencies = {
    database: pool ? "configured" : "not_configured",
    auth: options.authConfig ? "configured" : "not_configured",
    email: options.sendAuthEmail ? "configured" : "not_configured",
  } as const;
  const dependenciesConfigured = Boolean(pool && options.authConfig && options.sendAuthEmail);

  app.get("/health/live", (_req, res) =>
    res.status(200).json({ status: "alive", mode: environment }),
  );
  app.get("/health/ready", async (_req, res) => {
    let ready: boolean;
    if (options.runtimeDependenciesReady !== undefined) {
      try {
        ready =
          typeof options.runtimeDependenciesReady === "function"
            ? await options.runtimeDependenciesReady()
            : options.runtimeDependenciesReady;
      } catch {
        ready = false;
      }
      // A dependency probe can never make an unconfigured production
      // deployment ready.
      if (production && !dependenciesConfigured) ready = false;
    } else if (dependenciesConfigured && pool) {
      try {
        const client = await pool.connect();
        try {
          await client.query("SELECT 1");
          ready = true;
        } finally {
          client.release();
        }
      } catch {
        ready = false;
      }
    } else {
      // Outside production the API may run without dependencies for local
      // development; production without them is never ready.
      ready = !production;
    }
    return res
      .status(ready ? 200 : 503)
      .json({ status: ready ? "ready" : "not_ready", mode: environment, dependencies });
  });

  const docsEnabled = options.docsEnabled ?? !production;
  if (docsEnabled) {
    app.get("/openapi.json", (_req, res) => res.status(200).json(openApiDocument));
    app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));
  }

  const apiLimiter = rateLimit({
    windowMs: options.rateLimit?.windowMs ?? 60_000,
    limit: options.rateLimit?.limit ?? 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler(req, res) {
      res.status(429).json({
        error: { code: "RATE_LIMITED", message: "Too many requests. Please try again shortly." },
        requestId: req.id,
      });
    },
  });
  app.use("/api/v1", apiLimiter);
  app.use(express.json({ limit: "32kb", strict: true }));

  if (options.databasePool && options.authConfig && options.sendAuthEmail) {
    const auth = createAuthHandlers(
      options.databasePool,
      options.authConfig,
      options.sendAuthEmail,
    );
    const authLimiter = (limit: number) =>
      rateLimit({
        windowMs: 15 * 60_000,
        limit,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        keyGenerator(req) {
          const email =
            typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "invalid";
          return `${ipKeyGenerator(req.ip ?? "unknown")}:${createHash("sha256").update(email).digest("hex")}`;
        },
        handler(req, res) {
          res.status(429).json({
            error: {
              code: "RATE_LIMITED",
              message: "Too many sign-in attempts. Please try again later.",
            },
            requestId: req.id,
          });
        },
      });
    const subjectLimiter = (limit: number, message: string) =>
      rateLimit({
        windowMs: 15 * 60_000,
        limit,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        keyGenerator: (_req, res) => String(res.locals.auth?.subjectId ?? "anonymous"),
        handler: (req, res) => {
          res.status(429).json({
            error: { code: "RATE_LIMITED", message },
            requestId: req.id,
          });
        },
      });
    app.post("/api/v1/auth/code", authLimiter(5), auth.requestCode);
    app.post("/api/v1/auth/verify", authLimiter(10), auth.verifyCode);
    app.get("/api/v1/auth/me", auth.requireSession, (_req, res) =>
      res.status(200).json({ authenticated: true, ...res.locals.auth }),
    );
    app.post("/api/v1/auth/logout", auth.requireSession, auth.logout);
    const customerRole = auth.requireAnyRole("customer");
    const merchantRole = auth.requireAnyRole("merchant");
    const technicianRole = auth.requireAnyRole("technician");
    const adminRole = auth.requireAnyRole("admin");
    const supportStaff = auth.requireAnyRole("support", "admin");
    const customerOrMerchantRole = auth.requireAnyRole("customer", "merchant");
    const supportRequesterRole = auth.requireAnyRole("customer", "merchant", "technician");
    app.post(
      "/api/v1/customer/account-deletion",
      auth.requireSession,
      customerRole,
      auth.requestAccountDeletion,
    );

    if (options.marketplacePool && options.whatsappContact) {
      const contact = createWhatsAppContactHandlers(
        options.marketplacePool,
        options.whatsappContact.config,
        options.whatsappContact.sendVerification,
      );
      const verificationLimiter = rateLimit({
        windowMs: 15 * 60_000,
        limit: 5,
        standardHeaders: "draft-8",
        legacyHeaders: false,
      });
      app.get(
        "/api/v1/account/whatsapp",
        auth.requireSession,
        customerOrMerchantRole,
        contact.getContact,
      );
      app.post(
        "/api/v1/account/whatsapp/verification",
        auth.requireSession,
        customerOrMerchantRole,
        verificationLimiter,
        contact.requestVerification,
      );
      app.post(
        "/api/v1/account/whatsapp/verify",
        auth.requireSession,
        customerOrMerchantRole,
        verificationLimiter,
        contact.verifyContact,
      );
      app.post(
        "/api/v1/account/whatsapp/consent/revoke",
        auth.requireSession,
        customerOrMerchantRole,
        contact.revokeConsent,
      );
    }

    if (options.marketplacePool) {
      const support = createSupportHandlers(options.marketplacePool);
      app.use("/api/v1/support", (_req, res, next) => {
        res.setHeader("Cache-Control", "no-store");
        next();
      });
      const supportLimiter = subjectLimiter(
        5,
        "Please wait before submitting more support requests.",
      );
      app.get(
        "/api/v1/support/requests",
        auth.requireSession,
        supportRequesterRole,
        support.listMine,
      );
      app.post(
        "/api/v1/support/requests",
        auth.requireSession,
        supportRequesterRole,
        supportLimiter,
        support.create,
      );
      app.get("/api/v1/support/inbox", auth.requireSession, supportStaff, support.listInbox);
      app.post(
        "/api/v1/support/requests/:id/response",
        auth.requireSession,
        supportStaff,
        support.respond,
      );

      const marketplace = createMarketplaceHandlers(options.marketplacePool, {
        offerTtlMinutes: options.offerTtlMinutes,
      });
      app.get("/api/v1/services", marketplace.listServices);
      app.get(
        "/api/v1/customer/addresses",
        auth.requireSession,
        customerRole,
        marketplace.listAddresses,
      );
      app.get(
        "/api/v1/customer/pricing-preview",
        auth.requireSession,
        customerRole,
        marketplace.previewPrice,
      );
      app.post(
        "/api/v1/customer/addresses",
        auth.requireSession,
        customerRole,
        marketplace.createAddress,
      );
      const customer = createCustomerHandlers(options.marketplacePool);
      app.get("/api/v1/customer/profile", auth.requireSession, customerRole, customer.getProfile);
      // Generic own-profile for every authenticated role (technician/admin
      // workspaces reuse the same form; handler is subject-scoped).
      app.get("/api/v1/profile", auth.requireSession, customer.getProfile);
      app.patch("/api/v1/profile", auth.requireSession, customer.updateProfile);
      app.patch(
        "/api/v1/customer/profile",
        auth.requireSession,
        customerRole,
        customer.updateProfile,
      );
      app.patch(
        "/api/v1/customer/addresses/:id",
        auth.requireSession,
        customerRole,
        customer.updateAddress,
      );
      app.delete(
        "/api/v1/customer/addresses/:id",
        auth.requireSession,
        customerRole,
        customer.deleteAddress,
      );
      const notifications = createNotificationHandlers(options.marketplacePool);
      app.get("/api/v1/notifications", auth.requireSession, notifications.listNotifications);
      app.post(
        "/api/v1/notifications/:id/read",
        auth.requireSession,
        notifications.markNotificationRead,
      );
      app.get(
        "/api/v1/notification-preferences",
        auth.requireSession,
        notifications.getPreferences,
      );
      app.put(
        "/api/v1/notification-preferences",
        auth.requireSession,
        notifications.putPreferences,
      );
      app.get(
        "/api/v1/customer/bookings",
        auth.requireSession,
        customerRole,
        marketplace.listBookings,
      );
      app.post(
        "/api/v1/customer/bookings",
        auth.requireSession,
        customerRole,
        marketplace.createBooking,
      );
      app.get(
        "/api/v1/customer/bookings/:id",
        auth.requireSession,
        customerRole,
        marketplace.getBooking,
      );
      app.post(
        "/api/v1/customer/bookings/:id/quote-approval",
        auth.requireSession,
        customerRole,
        marketplace.approveQuote,
      );
      app.post(
        "/api/v1/customer/bookings/:id/complete",
        auth.requireSession,
        customerRole,
        marketplace.confirmCompletion,
      );
      app.post(
        "/api/v1/customer/bookings/:id/review",
        auth.requireSession,
        customerRole,
        marketplace.createReview,
      );

      const merchant = createMerchantHandlers(options.marketplacePool);
      app.get("/api/v1/merchant/offers", auth.requireSession, merchantRole, merchant.listOffers);
      app.post(
        "/api/v1/merchant/offers/:id/response",
        auth.requireSession,
        merchantRole,
        merchant.respondToOffer,
      );
      app.get("/api/v1/merchant/jobs", auth.requireSession, merchantRole, merchant.listJobs);
      app.post(
        "/api/v1/merchant/jobs/:id/start",
        auth.requireSession,
        merchantRole,
        merchant.startJob,
      );

      app.get(
        "/api/v1/merchant/analytics",
        auth.requireSession,
        merchantRole,
        merchant.getAnalytics,
      );
      app.patch(
        "/api/v1/merchant/availability",
        auth.requireSession,
        merchantRole,
        merchant.setAvailability,
      );

      const onboarding = createOnboardingHandlers(options.marketplacePool);
      const applicationLimiter = subjectLimiter(
        5,
        "Please wait before submitting another merchant application.",
      );
      app.post(
        "/api/v1/merchant-application",
        auth.requireSession,
        customerRole,
        applicationLimiter,
        onboarding.submitApplication,
      );
      app.get(
        "/api/v1/merchant-application",
        auth.requireSession,
        customerRole,
        onboarding.getMyApplication,
      );
      app.post(
        "/api/v1/merchant-application/withdraw",
        auth.requireSession,
        customerRole,
        onboarding.withdrawApplication,
      );
      app.get(
        "/api/v1/admin/merchant-applications",
        auth.requireSession,
        adminRole,
        onboarding.adminListApplications,
      );
      app.post(
        "/api/v1/admin/merchant-applications/:id/decision",
        auth.requireSession,
        adminRole,
        onboarding.adminDecideApplication,
      );
      app.post(
        "/api/v1/admin/merchants/:id/verification",
        auth.requireSession,
        adminRole,
        onboarding.adminSetMerchantVerification,
      );
      app.post(
        "/api/v1/admin/roles/grant",
        auth.requireSession,
        adminRole,
        onboarding.adminGrantRole,
      );
      app.post(
        "/api/v1/admin/roles/revoke",
        auth.requireSession,
        adminRole,
        onboarding.adminRevokeRole,
      );
      app.get(
        "/api/v1/admin/audit-log",
        auth.requireSession,
        adminRole,
        onboarding.adminListAuditLog,
      );
      app.get(
        "/api/v1/merchant/profile",
        auth.requireSession,
        merchantRole,
        onboarding.merchantGetProfile,
      );
      app.patch(
        "/api/v1/merchant/profile",
        auth.requireSession,
        merchantRole,
        onboarding.merchantUpdateProfile,
      );
      app.put(
        "/api/v1/merchant/services",
        auth.requireSession,
        merchantRole,
        onboarding.merchantUpsertService,
      );
      app.get(
        "/api/v1/merchant/technicians",
        auth.requireSession,
        merchantRole,
        onboarding.listTechnicians,
      );
      app.post(
        "/api/v1/merchant/technicians",
        auth.requireSession,
        merchantRole,
        onboarding.createTechnician,
      );
      app.patch(
        "/api/v1/merchant/technicians/:id",
        auth.requireSession,
        merchantRole,
        onboarding.updateTechnician,
      );

      const lifecycle = createLifecycleHandlers(options.marketplacePool, {
        offerTtlMinutes: options.offerTtlMinutes,
      });
      const disputeLimiter = subjectLimiter(5, "Please wait before raising more disputes.");
      app.post(
        "/api/v1/customer/bookings/:id/cancel",
        auth.requireSession,
        customerRole,
        lifecycle.cancelByCustomer,
      );
      app.post(
        "/api/v1/customer/bookings/:id/reschedule",
        auth.requireSession,
        customerRole,
        lifecycle.reschedule,
      );
      app.post(
        "/api/v1/customer/bookings/:id/no-show",
        auth.requireSession,
        customerRole,
        lifecycle.reportNoShow,
      );
      app.post(
        "/api/v1/customer/bookings/:id/cod-confirmation",
        auth.requireSession,
        customerRole,
        lifecycle.confirmCodByCustomer,
      );
      app.get(
        "/api/v1/customer/bookings/:id/invoice",
        auth.requireSession,
        customerRole,
        lifecycle.getInvoice,
      );
      app.post(
        "/api/v1/customer/bookings/:id/disputes",
        auth.requireSession,
        customerRole,
        disputeLimiter,
        lifecycle.createDispute,
      );
      app.get(
        "/api/v1/customer/disputes",
        auth.requireSession,
        customerRole,
        lifecycle.listMyDisputes,
      );
      app.post(
        "/api/v1/merchant/jobs/:id/cancel",
        auth.requireSession,
        merchantRole,
        lifecycle.cancelByMerchant,
      );
      app.post(
        "/api/v1/merchant/jobs/:id/no-show",
        auth.requireSession,
        merchantRole,
        lifecycle.reportNoShow,
      );
      app.post(
        "/api/v1/merchant/jobs/:id/quote",
        auth.requireSession,
        merchantRole,
        lifecycle.submitQuote,
      );
      app.post(
        "/api/v1/merchant/jobs/:id/cod-confirmation",
        auth.requireSession,
        merchantRole,
        lifecycle.confirmCodByMerchant,
      );
      app.get(
        "/api/v1/merchant/jobs/:id/invoice",
        auth.requireSession,
        merchantRole,
        lifecycle.getInvoice,
      );
      app.post(
        "/api/v1/merchant/jobs/:id/assign-technician",
        auth.requireSession,
        merchantRole,
        lifecycle.assignTechnician,
      );
      app.post(
        "/api/v1/merchant/jobs/:id/disputes",
        auth.requireSession,
        merchantRole,
        disputeLimiter,
        lifecycle.createDispute,
      );
      app.get(
        "/api/v1/merchant/disputes",
        auth.requireSession,
        merchantRole,
        lifecycle.listMyDisputes,
      );
      app.get(
        "/api/v1/technician/jobs",
        auth.requireSession,
        technicianRole,
        lifecycle.technicianListJobs,
      );
      app.post(
        "/api/v1/technician/jobs/:id/start",
        auth.requireSession,
        technicianRole,
        lifecycle.technicianStartJob,
      );
      app.post(
        "/api/v1/technician/jobs/:id/accept",
        auth.requireSession,
        technicianRole,
        lifecycle.technicianAcceptJob,
      );
      app.post(
        "/api/v1/technician/jobs/:id/quote",
        auth.requireSession,
        technicianRole,
        lifecycle.technicianSubmitQuote,
      );
      app.post(
        "/api/v1/technician/jobs/:id/complete",
        auth.requireSession,
        technicianRole,
        lifecycle.technicianCompleteJob,
      );
      const admin = createAdminHandlers(options.marketplacePool);
      app.get("/api/v1/admin/bookings", auth.requireSession, adminRole, admin.listBookings);
      app.get("/api/v1/admin/merchants", auth.requireSession, adminRole, admin.listMerchants);
      app.get(
        "/api/v1/admin/disputes",
        auth.requireSession,
        supportStaff,
        lifecycle.adminListDisputes,
      );
      app.post(
        "/api/v1/admin/disputes/:id/resolution",
        auth.requireSession,
        supportStaff,
        lifecycle.resolveDispute,
      );
      app.get(
        "/api/v1/admin/bookings/:id/invoice",
        auth.requireSession,
        supportStaff,
        lifecycle.getInvoice,
      );
    }
  }

  app.use((_req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "The requested API resource was not found." },
      requestId: res.getHeader("x-request-id") ?? null,
    });
  });

  const errorHandler: ErrorRequestHandler = (error: unknown, req, res, _next) => {
    const candidate = error as { status?: unknown; type?: unknown; name?: unknown };
    if (candidate.type === "entity.too.large" || candidate.status === 413) {
      return res.status(413).json({
        error: { code: "PAYLOAD_TOO_LARGE", message: "Request body exceeds the allowed size." },
        requestId: req.id,
      });
    }
    if (candidate.type === "entity.parse.failed" || candidate.status === 400) {
      return res.status(400).json({
        error: { code: "INVALID_JSON", message: "Request body must contain valid JSON." },
        requestId: req.id,
      });
    }
    req.log.error(
      { errorType: typeof candidate.name === "string" ? candidate.name : "UnknownError" },
      "Unhandled API error",
    );
    return res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "The request could not be completed." },
      requestId: req.id,
    });
  };
  app.use(errorHandler);
  return app;
}
