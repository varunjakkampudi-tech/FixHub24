// @vitest-environment node
import { once } from "node:events";
import type { ServerResponse } from "node:http";
import pino from "pino";
import { expect, it, vi } from "vitest";
import { createApiApp } from "../app";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

it("serves liveness during a pending readiness probe, but never opens readiness without configured dependencies", async () => {
  const probeEntered = deferred<void>();
  const firstProbe = deferred<boolean>();
  const dependenciesReady = vi
    .fn<() => Promise<boolean>>()
    .mockImplementationOnce(() => {
      setImmediate(() => probeEntered.resolve(undefined));
      return firstProbe.promise;
    })
    .mockResolvedValue(true);

  const app = createApiApp({
    // Exercise the handler's production-mode contract only on an ephemeral loopback listener.
    environment: "production",
    allowedOrigins: ["https://example.test"],
    logger: pino({ level: "silent" }),
    runtimeDependenciesReady: dependenciesReady,
    // No productionApproval or real database/provider configuration is supplied.
  });
  const server = app.listen(0, "127.0.0.1");
  let firstReadyRequest: Promise<Response> | undefined;
  let firstReadyResponse: ServerResponse | undefined;
  server.on("request", (incoming, outgoing) => {
    if (!firstReadyResponse && incoming.url === "/health/ready") firstReadyResponse = outgoing;
  });
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected loopback TCP listener");
    expect(address.address).toBe("127.0.0.1");
    const http = (path: string) =>
      fetch(`http://127.0.0.1:${address.port}${path}`, {
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });

    firstReadyRequest = http("/health/ready");
    // Mark failures handled even if a preceding expectation aborts the test.
    void firstReadyRequest.catch(() => {});
    await Promise.race([
      probeEntered.promise,
      firstReadyRequest.then(() => {
        throw new Error("Readiness responded before its dependency probe began");
      }),
    ]);

    const live = await http("/health/live");
    expect(live.status).toBe(200);
    expect(await live.json()).toEqual({ status: "alive", mode: "production" });
    expect(dependenciesReady).toHaveBeenCalledTimes(1);
    expect(firstReadyResponse).toBeDefined();
    expect(firstReadyResponse?.headersSent).toBe(false);
    expect(firstReadyResponse?.writableEnded).toBe(false);

    firstProbe.reject(new Error("synthetic dependency probe failure"));
    const failed = await firstReadyRequest;
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({
      status: "not_ready",
      mode: "production",
      dependencies: { database: "not_configured", auth: "not_configured", email: "not_configured" },
    });

    // Within the short readiness cache TTL the failed result is reused
    // instead of re-probing dependencies on every request.
    const recovered = await http("/health/ready");
    expect(dependenciesReady).toHaveBeenCalledTimes(1);
    expect(recovered.status).toBe(503);
    expect(await recovered.json()).toEqual({
      status: "not_ready",
      mode: "production",
      dependencies: { database: "not_configured", auth: "not_configured", email: "not_configured" },
    });
  } finally {
    firstProbe.resolve(false);
    await firstReadyRequest?.catch(() => {});
    if (server.listening) {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      await closed;
    }
  }
}, 10000);
