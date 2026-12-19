// @vitest-environment node
import { once } from "node:events";
import { PassThrough } from "node:stream";
import pino from "pino";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { createApiApp } from "../app";

it.each(["development", "production"] as const)(
  "in %s correlates each concurrent local health or validation response with exactly one structured log",
  async (environment) => {
    const captured = new PassThrough();
    let output = "";
    captured.setEncoding("utf8");
    captured.on("data", (chunk: string) => {
      output += chunk;
    });

    const app = createApiApp({
      environment,
      allowedOrigins: [
        environment === "production" ? "https://example.test" : "http://127.0.0.1:5173",
      ],
      logger: pino({ level: "info", base: null, timestamp: false }, captured),
      runtimeDependenciesReady: async () => true,
      // Never configure production approval or any real database or provider.
    });
    const server = app.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const http = request(server);
      const prod = environment === "production";
      const checks = [
        { url: "/health/live", template: "/health/live", status: 200, level: "info" },
        {
          url: "/api/v1/demo/prices/not-a-category",
          template: "unmatched",
          status: 404,
          level: "warn",
        },
        {
          url: "/health/ready",
          template: "/health/ready",
          status: prod ? 503 : 200,
          level: prod ? "error" : "info",
        },
      ] as const;

      const responses = await Promise.all(
        checks.map(({ url, status }, index) =>
          http
            .get(url)
            .query({ diagnosticFixture: `synthetic-query-not-for-logs-${index}` })
            .set("X-Proof-Fixture", `synthetic-header-not-for-logs-${index}`)
            .timeout({ response: 3000, deadline: 5000 })
            .expect(status),
        ),
      );
      const ids = responses.map((response) => response.headers["x-request-id"]);
      expect(new Set(ids).size).toBe(checks.length);
      ids.forEach((id) => expect(id).toMatch(/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i));
      expect(responses[1]?.body.requestId).toBe(ids[1]);

      const getEntries = () =>
        output
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line));
      await vi.waitFor(() => expect(getEntries()).toHaveLength(checks.length));
      const entries = getEntries();
      for (const [index, check] of checks.entries()) {
        const matching = entries.filter((entry) => entry.req?.requestId === ids[index]);
        expect(matching).toHaveLength(1);
        expect(matching[0]).toMatchObject({
          level: pino.levels.values[check.level],
          req: { method: "GET", requestId: ids[index] },
          res: { statusCode: check.status },
          msg: `GET ${check.template} ${check.status}`,
        });
      }
      expect(output).not.toContain("synthetic-query-not-for-logs");
      expect(output).not.toContain("synthetic-header-not-for-logs");
      expect(output).not.toContain("not-a-category");
    } finally {
      if (server.listening) {
        const closed = once(server, "close");
        server.close();
        server.closeAllConnections();
        await closed;
      }
      captured.destroy();
    }
  },
);
