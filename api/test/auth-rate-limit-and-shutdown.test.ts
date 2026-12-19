// @vitest-environment node
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createShutdownHandler } from "../boot";
import { mockApp } from "./helpers";

/**
 * The auth code limiter (5 requests / 15 min per IP+email) and the shutdown
 * handler's default exit-code setter were the last uncovered behaviour lines
 * in api/app.ts and api/boot.ts. The limiter must key on the normalised
 * email so one mailbox cannot lock out another, and malformed bodies must
 * share the single "invalid" bucket rather than bypassing the limit.
 */
describe("auth code rate limiter", () => {
  it("returns the RATE_LIMITED envelope on the 6th code request for one email", async () => {
    const { app } = mockApp("customer");
    const send = () =>
      request(app).post("/api/v1/auth/code").send({ email: "person@example.test" });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const allowed = await send();
      expect(allowed.status).not.toBe(429);
    }
    const limited = await send();
    expect(limited.status).toBe(429);
    expect(limited.body.error).toEqual({
      code: "RATE_LIMITED",
      message: "Too many sign-in attempts. Please try again later.",
    });
    expect(limited.body.requestId).toEqual(expect.any(String));
  });

  it("keys the limit per normalised email, not per IP alone", async () => {
    const { app } = mockApp("customer");
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app).post("/api/v1/auth/code").send({ email: "  First@Example.Test " });
    }
    const sameMailbox = await request(app)
      .post("/api/v1/auth/code")
      .send({ email: "first@example.test" });
    expect(sameMailbox.status).toBe(429);

    const otherMailbox = await request(app)
      .post("/api/v1/auth/code")
      .send({ email: "second@example.test" });
    expect(otherMailbox.status).not.toBe(429);
  });

  it("buckets malformed bodies together instead of letting them bypass the limit", async () => {
    const { app } = mockApp("customer");
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app).post("/api/v1/auth/code").send({ email: 42 });
    }
    const limited = await request(app).post("/api/v1/auth/code").send({});
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
  });
});

describe("shutdown handler default exit code", () => {
  afterEach(() => {
    process.exitCode = undefined;
  });

  it("sets process.exitCode = 1 when server close fails and no setter is injected", async () => {
    const logger = { info: vi.fn(), error: vi.fn(), warn: vi.fn() };
    const pool = { end: vi.fn(async () => undefined) };
    const shutdown = createShutdownHandler({
      logger: logger as never,
      server: {
        close: (callback: (error?: Error) => void) => callback(new Error("close failed")),
      } as never,
      databasePool: pool as never,
      timers: [],
    });

    shutdown("SIGTERM");

    expect(process.exitCode).toBe(1);
    expect(logger.error).toHaveBeenCalledWith({ errorType: "Error" }, "API server shutdown failed");
    // Pool still ends after a failed close.
    await vi.waitFor(() => expect(pool.end).toHaveBeenCalledTimes(1));
  });
});
