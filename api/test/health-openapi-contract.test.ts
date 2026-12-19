// @vitest-environment node
import { once } from "node:events";
import pino from "pino";
import request from "supertest";
import { expect, it } from "vitest";
import { createApiApp } from "../app";

it.each(["development", "production"] as const)(
  "documents live and ready responses served over local HTTP in %s mode",
  async (environment) => {
    const app = createApiApp({
      environment,
      allowedOrigins: [
        environment === "production" ? "https://example.test" : "http://127.0.0.1:5173",
      ],
      logger: pino({ level: "silent" }),
      runtimeDependenciesReady: async () => true,
      // Healthy synthetic dependencies, intentionally no production approval.
    });
    const server = app.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const http = request(server);
      if (environment === "production") await http.get("/openapi.json").expect(404);
      const spec = await request(createApiApp({ environment: "test" }))
        .get("/openapi.json")
        .expect(200);
      for (const [path, status] of [
        ["/health/live", 200],
        ["/health/ready", environment === "production" ? 503 : 200],
      ] as const) {
        const result = await http.get(path).expect(status);
        const contract = spec.body.paths[path].get.responses[String(status)];
        const schema = contract.content["application/json"].schema;
        expect(schema).toMatchObject({ type: "object", additionalProperties: false });
        expect([...schema.required].sort()).toEqual(Object.keys(result.body).sort());
        expect(Object.keys(schema.properties).sort()).toEqual(Object.keys(result.body).sort());
        for (const [key, value] of Object.entries(result.body)) {
          if (key === "mode") {
            expect(schema.properties[key].enum).toContain(value);
            expect(value).toBe(environment);
          } else if (key === "dependencies") {
            expect(Object.keys(schema.properties[key].properties).sort()).toEqual(
              Object.keys(value as object).sort(),
            );
          } else expect(schema.properties[key]).toMatchObject({ const: value });
        }
        expect(contract.headers["X-Request-Id"].schema).toEqual({
          type: "string",
          format: "uuid",
        });
        expect(result.headers["x-request-id"]).toMatch(
          /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i,
        );
        if (status === 503) {
          expect(contract.description).toMatch(/not configured/i);
          expect(result.body.status).toBe("not_ready");
        }
      }
    } finally {
      if (server.listening) {
        const closed = once(server, "close");
        server.close();
        server.closeAllConnections();
        await closed;
      }
    }
  },
);
