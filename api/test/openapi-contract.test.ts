// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApiApp } from "../app";
import { openApiDocument } from "../openapi";

/**
 * Contract tests: the exported OpenAPI document must match the route
 * registrations in api/app.ts and the session/CSRF behaviour in api/auth.ts.
 * If a route is added, removed, or its auth changes, these tests fail until
 * api/openapi.ts is updated to match.
 */

type JsonObject = { [key: string]: unknown };

const document = openApiDocument as unknown as JsonObject;
const paths = document.paths as Record<string, Record<string, JsonObject>>;
const components = document.components as Record<string, Record<string, JsonObject>>;
const methods = ["get", "post", "put", "patch", "delete"] as const;

function documentedOperations(): Map<string, JsonObject> {
  const operations = new Map<string, JsonObject>();
  for (const [path, pathItem] of Object.entries(paths)) {
    for (const method of methods) {
      if (pathItem[method]) operations.set(`${method.toUpperCase()} ${path}`, pathItem[method]);
    }
  }
  return operations;
}

type RouterOperation = { key: string; requiresSession: boolean };

function routerOperations(): RouterOperation[] {
  const source = readFileSync(fileURLToPath(new URL("../app.ts", import.meta.url)), "utf8");
  const registration = /app\.(get|post|put|patch|delete)\(\s*"([^"]+)"/g;
  const matches = [...source.matchAll(registration)];
  return matches.map((match, index) => {
    const segment = source.slice(match.index, matches[index + 1]?.index ?? source.length);
    return {
      key: `${match[1].toUpperCase()} ${match[2].replace(/:([A-Za-z]+)/g, "{$1}")}`,
      requiresSession: segment.includes("auth.requireSession"),
    };
  });
}

function securityNames(operation: JsonObject): string[] {
  const security = (operation.security ?? []) as Array<Record<string, unknown>>;
  return security.flatMap((requirement) => Object.keys(requirement)).sort();
}

function responseSchemaRef(response: JsonObject): string | undefined {
  const content = response.content as Record<string, JsonObject> | undefined;
  const schema = content?.["application/json"]?.schema as JsonObject | undefined;
  return schema?.$ref as string | undefined;
}

function responseSchema(response: JsonObject): JsonObject | undefined {
  const content = response.content as Record<string, JsonObject> | undefined;
  return content?.["application/json"]?.schema as JsonObject | undefined;
}

describe("OpenAPI contract vs router", () => {
  it("documents exactly the operations registered in api/app.ts", () => {
    const documented = [...documentedOperations().keys()].sort();
    const routed = routerOperations()
      .map((operation) => operation.key)
      .sort();
    expect(routed.length).toBeGreaterThan(60);
    expect(documented).toEqual(routed);
    // The only path mount that is not a JSON operation is the Swagger UI
    // HTML mount; it is called out in the /openapi.json description.
    const appSource = readFileSync(fileURLToPath(new URL("../app.ts", import.meta.url)), "utf8");
    expect(appSource).toContain('app.use("/docs", swaggerUi.serve');
    expect(documented).not.toContain("GET /docs");
  });

  it("applies session/CSRF security exactly where requireSession is registered", () => {
    const documented = documentedOperations();
    for (const routed of routerOperations()) {
      const operation = documented.get(routed.key);
      expect(operation, routed.key).toBeDefined();
      const names = securityNames(operation as JsonObject);
      const method = routed.key.split(" ")[0];
      if (routed.key === "GET /metrics") {
        expect(names, routed.key).toEqual(["metricsBearer"]);
      } else if (routed.requiresSession) {
        // Both cookies always; the CSRF header only on unsafe methods
        // (api/auth.ts requireSession).
        const expected =
          method === "GET"
            ? ["csrfCookie", "sessionCookie"]
            : ["csrfCookie", "csrfHeader", "sessionCookie"];
        expect(names, routed.key).toEqual(expected);
      } else {
        expect(names, routed.key).toEqual([]);
        expect((operation as JsonObject).security, routed.key).toEqual([]);
      }
    }
  });

  it("declares security schemes matching api/auth.ts cookie/header names", () => {
    const authSource = readFileSync(fileURLToPath(new URL("../auth.ts", import.meta.url)), "utf8");
    expect(authSource).toContain('const cookieName = "fixhub24_session"');
    expect(authSource).toContain('const csrfCookieName = "fixhub24_csrf"');
    expect(authSource).toContain("`__Host-${cookieName}`");
    expect(authSource).toContain('request.get("x-csrf-token")');

    const schemes = components.securitySchemes;
    expect(schemes.sessionCookie).toMatchObject({
      type: "apiKey",
      in: "cookie",
      name: "__Host-fixhub24_session",
    });
    expect(schemes.csrfCookie).toMatchObject({
      type: "apiKey",
      in: "cookie",
      name: "__Host-fixhub24_csrf",
    });
    expect(schemes.csrfHeader).toMatchObject({
      type: "apiKey",
      in: "header",
      name: "X-CSRF-Token",
    });
    expect(schemes.metricsBearer).toMatchObject({ type: "http", scheme: "bearer" });
    // Non-production cookie names (without the __Host- prefix) are documented.
    expect(String(schemes.sessionCookie.description)).toContain("fixhub24_session");
    expect(String(schemes.csrfCookie.description)).toContain("fixhub24_csrf");
  });

  it("resolves every $ref in the document", () => {
    const refs: string[] = [];
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) return value.forEach(walk);
      if (value && typeof value === "object") {
        for (const [key, entry] of Object.entries(value)) {
          if (key === "$ref") refs.push(String(entry));
          else walk(entry);
        }
      }
    };
    walk(document);
    expect(refs.length).toBeGreaterThan(100);
    for (const ref of refs) {
      expect(ref.startsWith("#/"), ref).toBe(true);
      let target: unknown = document;
      for (const part of ref.slice(2).split("/")) {
        target = (target as JsonObject)?.[part.replace(/~1/g, "/").replace(/~0/g, "~")];
      }
      expect(target, ref).toBeDefined();
    }
    // No dead component schemas: each one is referenced at least once.
    for (const name of Object.keys(components.schemas)) {
      expect(refs, name).toContain(`#/components/schemas/${name}`);
    }
  });

  it("references ApiError on every error response except readiness 503", () => {
    let errorResponses = 0;
    for (const [key, operation] of documentedOperations()) {
      const responses = operation.responses as Record<string, JsonObject>;
      expect(responses, key).toBeDefined();
      for (const [status, response] of Object.entries(responses)) {
        if (status === "default" || Number(status) >= 400) {
          if (key === "GET /health/ready" && status === "503") {
            // Readiness body, not an error envelope (api/app.ts).
            expect(responseSchemaRef(response)).toBeUndefined();
            const content = response.content as Record<string, JsonObject>;
            const schema = content["application/json"].schema as JsonObject;
            const properties = schema.properties as Record<string, JsonObject>;
            expect(properties.status).toMatchObject({ const: "not_ready" });
            continue;
          }
          errorResponses += 1;
          expect(responseSchemaRef(response), `${key} ${status}`).toBe(
            "#/components/schemas/ApiError",
          );
        }
      }
      expect(responseSchemaRef(responses.default), `${key} default`).toBe(
        "#/components/schemas/ApiError",
      );
    }
    expect(errorResponses).toBeGreaterThan(200);
  });

  it("types the ApiError envelope as implemented", () => {
    const apiError = components.schemas.ApiError;
    expect(apiError.required).toEqual(["error", "requestId"]);
    const properties = apiError.properties as Record<string, JsonObject>;
    expect(properties.error.required).toEqual(["code", "message"]);
    expect(properties.requestId).toMatchObject({ type: "string", format: "uuid" });
    // issues is optional: only some validation failures include it.
    expect(properties.issues).toMatchObject({ type: "array" });
  });

  it("declares every path parameter and gives every operation a summary", () => {
    for (const [key, operation] of documentedOperations()) {
      expect(typeof operation.summary, key).toBe("string");
      const path = key.split(" ")[1];
      const parameters = (operation.parameters ?? []) as JsonObject[];
      for (const match of path.matchAll(/\{([^}]+)\}/g)) {
        const parameter = parameters.find((entry) => entry.name === match[1]);
        expect(parameter, `${key} {${match[1]}}`).toMatchObject({
          in: "path",
          required: true,
        });
      }
    }
  });

  it("gives every operation a unique camelCase operationId", () => {
    const documented = documentedOperations();
    const operationIds: string[] = [];
    for (const [key, operation] of documented) {
      expect(typeof operation.operationId, key).toBe("string");
      expect(operation.operationId, key).toMatch(/^[a-z][A-Za-z0-9]*$/);
      operationIds.push(operation.operationId as string);
    }
    expect(operationIds.length).toBe(documented.size);
    expect(new Set(operationIds).size).toBe(documented.size);
    // Spot-check the naming convention: handler action + resource.
    expect(documented.get("GET /api/v1/customer/bookings/{id}")?.operationId).toBe(
      "getCustomerBooking",
    );
    expect(documented.get("POST /api/v1/auth/logout")?.operationId).toBe("logout");
    expect(documented.get("GET /api/v1/admin/audit-log")?.operationId).toBe("listAuditLog");
  });

  it("schema-types every success body except the bodiless 204 logout", () => {
    // The single documented exception: POST /api/v1/auth/logout returns
    // 204 with no body (response.status(204).end() in api/auth.ts), so it
    // must not declare content. Every other 2xx response carries a schema:
    // a components/schemas $ref, or a fully typed inline object (the two
    // health checks, verified live in health-openapi-contract.test.ts).
    for (const [key, operation] of documentedOperations()) {
      const responses = operation.responses as Record<string, JsonObject>;
      const successes = Object.entries(responses).filter(
        ([status]) => Number(status) >= 200 && Number(status) < 300,
      );
      expect(successes.length, key).toBeGreaterThan(0);
      for (const [status, response] of successes) {
        if (key === "POST /api/v1/auth/logout") {
          expect(status, key).toBe("204");
          expect(response.content, key).toBeUndefined();
          expect(String(response.description), key).toContain("No response body");
          continue;
        }
        const schema = responseSchema(response);
        expect(schema, `${key} ${status}`).toBeDefined();
        const typed =
          typeof schema?.$ref === "string" ||
          (schema?.type === "object" &&
            schema.properties !== undefined &&
            Object.keys(schema.properties as JsonObject).length > 0);
        expect(typed, `${key} ${status}`).toBe(true);
      }
    }
  });

  it("schema-types the WhatsApp, admin, technician, notification and analytics bodies", () => {
    const documented = documentedOperations();
    const expected: Record<string, Record<string, string>> = {
      "GET /openapi.json": { "200": "OpenApiDocument" },
      "GET /api/v1/account/whatsapp": { "200": "WhatsAppContactResponse" },
      "POST /api/v1/account/whatsapp/verification": {
        "202": "WhatsAppVerificationAcceptedResponse",
        "200": "WhatsAppVerifiedContactResponse",
      },
      "POST /api/v1/account/whatsapp/verify": { "200": "WhatsAppVerifiedContactResponse" },
      "POST /api/v1/account/whatsapp/consent/revoke": {
        "200": "WhatsAppConsentRevokedResponse",
      },
      "POST /api/v1/admin/merchants/{id}/verification": {
        "200": "MerchantVerificationResponse",
      },
      "POST /api/v1/admin/roles/grant": { "200": "RoleGrantResponse" },
      "POST /api/v1/admin/roles/revoke": { "200": "RoleRevokeResponse" },
      "GET /api/v1/admin/audit-log": { "200": "AuditLogPage" },
      "GET /api/v1/merchant/technicians": { "200": "TechnicianPage" },
      "POST /api/v1/merchant/technicians": { "201": "TechnicianResponse" },
      "PATCH /api/v1/merchant/technicians/{id}": { "200": "TechnicianResponse" },
      "GET /api/v1/technician/jobs": { "200": "TechnicianJobPage" },
      "GET /api/v1/notifications": { "200": "NotificationPage" },
      "POST /api/v1/notifications/{id}/read": { "200": "NotificationReadResponse" },
      "GET /api/v1/notification-preferences": { "200": "NotificationPreferencesResponse" },
      "PUT /api/v1/notification-preferences": { "200": "NotificationPreferencesResponse" },
      "GET /api/v1/merchant/analytics": { "200": "MerchantAnalyticsResponse" },
      "PATCH /api/v1/merchant/availability": { "200": "MerchantAvailabilityResponse" },
      "GET /api/v1/admin/bookings": { "200": "AdminBookingPage" },
      "GET /api/v1/admin/merchants": { "200": "AdminMerchantPage" },
    };
    for (const [key, responses] of Object.entries(expected)) {
      const operation = documented.get(key) as JsonObject;
      expect(operation, key).toBeDefined();
      const documentedResponses = operation.responses as Record<string, JsonObject>;
      for (const [status, schemaName] of Object.entries(responses)) {
        expect(responseSchemaRef(documentedResponses[status]), `${key} ${status}`).toBe(
          `#/components/schemas/${schemaName}`,
        );
      }
    }

    // Field-level guards read from the handlers/migrations, so a schema
    // cannot quietly drop or invent fields.
    const schemas = components.schemas;
    const contact = schemas.WhatsAppContactResponse.properties as Record<string, JsonObject>;
    expect(contact.contact.anyOf).toEqual([
      { $ref: "#/components/schemas/WhatsAppContactState" },
      { type: "null" },
    ]);
    expect(schemas.WhatsAppContactState.required).toEqual([
      "phone",
      "verified",
      "consented",
      "verificationPending",
      "consentedAt",
      "consentPolicyVersion",
    ]);
    expect(schemas.NotificationPage.required).toEqual(["items", "pagination", "unreadCount"]);
    expect(schemas.TechnicianProfile.required).toContain("invited_email");
    expect(schemas.TechnicianJob.required).toContain("business_name");
    const auditProperties = schemas.AuditLogEntry.properties as Record<string, JsonObject>;
    expect(auditProperties.actor_role.enum).toContain("system");
    expect(auditProperties.actor_id.type).toEqual(["string", "null"]);
    // Admin booking rows must never grow address text or customer notes
    // (api/admin.ts deliberately excludes both).
    const adminBookingProperties = schemas.AdminBooking.properties as Record<string, JsonObject>;
    expect(adminBookingProperties.address_text).toBeUndefined();
    expect(adminBookingProperties.customer_note).toBeUndefined();
    expect(schemas.AdminMerchant.required).toEqual(
      expect.arrayContaining(["active_services", "active_technicians", "completed_jobs"]),
    );
    const analytics = (schemas.MerchantAnalyticsResponse.properties as Record<string, JsonObject>)
      .analytics;
    expect(analytics.required).toEqual(["offers", "jobs", "cod", "rating", "last30Days"]);
    expect(schemas.RoleGrantResponse.properties).toMatchObject({ granted: { const: true } });
    expect(schemas.RoleRevokeResponse.properties).toMatchObject({ granted: { const: false } });
  });

  it("schema-types core operation requests and success responses", () => {
    const documented = documentedOperations();
    const expected: Record<string, { request?: string; responses: Record<string, string> }> = {
      "POST /api/v1/auth/code": {
        request: "AuthCodeRequest",
        responses: { "202": "AuthCodeAccepted" },
      },
      "POST /api/v1/auth/verify": {
        request: "AuthVerifyRequest",
        responses: { "200": "AuthSessionCreated" },
      },
      "GET /api/v1/auth/me": { responses: { "200": "AuthenticatedSession" } },
      "PATCH /api/v1/profile": {
        request: "ProfileInput",
        responses: { "200": "ProfileResponse" },
      },
      "POST /api/v1/customer/bookings": {
        responses: { "201": "BookingCreatedResponse", "200": "BookingCreatedResponse" },
      },
      "GET /api/v1/customer/bookings/{id}": {
        responses: { "200": "CustomerBookingDetailResponse" },
      },
      "POST /api/v1/customer/bookings/{id}/cancel": {
        request: "BookingCancelInput",
        responses: { "200": "BookingCancelledResponse" },
      },
      "POST /api/v1/customer/bookings/{id}/disputes": {
        request: "DisputeInput",
        responses: { "201": "DisputeCreatedResponse" },
      },
      "GET /api/v1/customer/disputes": { responses: { "200": "DisputePage" } },
      "POST /api/v1/merchant-application": {
        request: "MerchantApplicationInput",
        responses: { "201": "MerchantApplicationResponse" },
      },
      "POST /api/v1/admin/merchant-applications/{id}/decision": {
        request: "ApplicationDecisionInput",
        responses: { "200": "MerchantApplicationStatusResponse" },
      },
      "PATCH /api/v1/merchant/profile": {
        request: "MerchantProfileUpdateInput",
        responses: { "200": "MerchantProfileUpdatedResponse" },
      },
      "POST /api/v1/admin/disputes/{id}/resolution": {
        request: "DisputeResolutionInput",
        responses: { "200": "DisputeResolutionResponse" },
      },
    };
    for (const [key, typing] of Object.entries(expected)) {
      const operation = documented.get(key) as JsonObject;
      expect(operation, key).toBeDefined();
      if (typing.request) {
        const requestBody = operation.requestBody as JsonObject;
        const content = requestBody.content as Record<string, JsonObject>;
        const schema = content["application/json"].schema as JsonObject;
        expect(schema.$ref, `${key} request`).toBe(`#/components/schemas/${typing.request}`);
      }
      const responses = operation.responses as Record<string, JsonObject>;
      for (const [status, schemaName] of Object.entries(typing.responses)) {
        expect(responseSchemaRef(responses[status]), `${key} ${status}`).toBe(
          `#/components/schemas/${schemaName}`,
        );
      }
    }

    // Breadth guard: every operation except the two inline-typed health
    // checks and the bodiless 204 logout carries a $ref-typed success body,
    // and core mutations carry typed request bodies, via components/schemas
    // reuse.
    let typedSuccess = 0;
    let typedRequests = 0;
    for (const operation of documented.values()) {
      const responses = operation.responses as Record<string, JsonObject>;
      if (
        Object.entries(responses).some(
          ([status, response]) =>
            Number(status) >= 200 && Number(status) < 300 && responseSchemaRef(response),
        )
      ) {
        typedSuccess += 1;
      }
      const requestBody = operation.requestBody as JsonObject | undefined;
      const content = requestBody?.content as Record<string, JsonObject> | undefined;
      const schema = content?.["application/json"]?.schema as JsonObject | undefined;
      if (typeof schema?.$ref === "string") typedRequests += 1;
    }
    expect(typedSuccess).toBe(documented.size - 3);
    expect(typedRequests).toBeGreaterThanOrEqual(25);
    expect(Object.keys(components.schemas).length).toBeGreaterThanOrEqual(110);
  });

  it("serves the same document at /openapi.json with the ApiError envelope live", async () => {
    const app = createApiApp({ environment: "test" });
    const spec = await request(app).get("/openapi.json").expect(200);
    expect(spec.body.openapi).toBe("3.1.0");
    expect(Object.keys(spec.body.paths).sort()).toEqual(Object.keys(paths).sort());
    expect(spec.body.components.securitySchemes).toEqual(components.securitySchemes);

    const missing = await request(app).get("/api/v1/does-not-exist").expect(404);
    expect(Object.keys(missing.body).sort()).toEqual(["error", "requestId"]);
    expect(Object.keys(missing.body.error).sort()).toEqual(["code", "message"]);
    expect(missing.body.requestId).toMatch(/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i);
  });
});
