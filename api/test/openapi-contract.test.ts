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
    // The single bodiless exception: POST /api/v1/auth/logout returns
    // 204 with no body (response.status(204).end() in api/auth.ts), so it
    // must not declare content. Every other 2xx response carries a schema:
    // a components/schemas $ref, a fully typed inline object (the two
    // health checks, verified live in health-openapi-contract.test.ts), or
    // the binary image body of the booking-photo download (api/photos.ts
    // sends stored bytes, never JSON).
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
        if (key === "GET /api/v1/bookings/{bookingId}/photos/{photoId}") {
          expect(status, key).toBe("200");
          const content = response.content as Record<string, JsonObject>;
          expect(Object.keys(content).sort(), key).toEqual([
            "image/jpeg",
            "image/png",
            "image/webp",
          ]);
          for (const media of Object.values(content)) {
            expect(media.schema, key).toEqual({ type: "string", format: "binary" });
          }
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
    // checks, the bodiless 204 logout and the binary photo download carries
    // a $ref-typed success body,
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
    expect(typedSuccess).toBe(documented.size - 4);
    expect(typedRequests).toBeGreaterThanOrEqual(25);
    expect(Object.keys(components.schemas).length).toBeGreaterThanOrEqual(110);
  });

  it("leaves no generic additionalProperties:true object schema except the document itself", () => {
    // The only free-form object schema allowed is OpenApiDocument (the
    // /openapi.json document describing itself, whose info/paths/components
    // members are document content). Every other object schema, component
    // or inline, must name its properties or type its additional values
    // (for example the audit-log metadata scalars).
    const generic: string[] = [];
    const walk = (value: unknown, trail: string): void => {
      if (Array.isArray(value)) {
        value.forEach((entry, index) => walk(entry, `${trail}[${index}]`));
        return;
      }
      if (value && typeof value === "object") {
        const node = value as JsonObject;
        if (node.additionalProperties === true) generic.push(trail);
        for (const [key, entry] of Object.entries(node)) walk(entry, `${trail}.${key}`);
      }
    };
    walk(document, "$");
    expect(generic.length).toBeGreaterThan(0);
    for (const trail of generic) {
      expect(trail.startsWith("$.components.schemas.OpenApiDocument"), trail).toBe(true);
    }
    // No component schema is a bare stub: each one types something.
    for (const [name, schema] of Object.entries(components.schemas)) {
      const typed =
        schema.properties !== undefined ||
        schema.anyOf !== undefined ||
        schema.enum !== undefined ||
        schema.const !== undefined ||
        schema.type === "string";
      expect(typed, name).toBe(true);
    }
  });

  it("schema-types every request body, including the chat/photo/push/capacity/rebook inputs", () => {
    // Every documented request body carries a typed object schema with named
    // properties (never a stub): either a components/schemas $ref or a fully
    // typed inline object (the WhatsApp inputs in the base paths).
    let requestBodies = 0;
    for (const [key, operation] of documentedOperations()) {
      const requestBody = operation.requestBody as JsonObject | undefined;
      if (!requestBody) continue;
      requestBodies += 1;
      const content = requestBody.content as Record<string, JsonObject>;
      const schema = content?.["application/json"]?.schema as JsonObject | undefined;
      expect(schema, `${key} request`).toBeDefined();
      const target =
        typeof schema?.$ref === "string"
          ? components.schemas[String(schema.$ref).replace("#/components/schemas/", "")]
          : schema;
      expect(target, `${key} request`).toBeDefined();
      expect(target?.type, `${key} request`).toBe("object");
      expect(
        Object.keys((target?.properties as JsonObject | undefined) ?? {}).length,
        `${key} request`,
      ).toBeGreaterThan(0);
      expect(target?.additionalProperties, `${key} request`).not.toBe(true);
    }
    expect(requestBodies).toBeGreaterThanOrEqual(25);

    const documented = documentedOperations();
    const requestRef = (key: string): string | undefined => {
      const operation = documented.get(key) as JsonObject;
      const requestBody = operation.requestBody as JsonObject | undefined;
      const content = requestBody?.content as Record<string, JsonObject> | undefined;
      const schema = content?.["application/json"]?.schema as JsonObject | undefined;
      return schema?.$ref as string | undefined;
    };
    const expectedRequests: Record<string, string> = {
      "POST /api/v1/customer/bookings/{id}/rebook": "RebookInput",
      "POST /api/v1/bookings/{bookingId}/chat/messages": "BookingChatMessageInput",
      "POST /api/v1/bookings/{bookingId}/photos": "BookingPhotoUploadInput",
      "POST /api/v1/push/subscriptions": "PushSubscriptionInput",
      "DELETE /api/v1/push/subscriptions": "PushUnsubscribeInput",
      "PATCH /api/v1/merchant/capacity": "MerchantCapacityInput",
    };
    for (const [key, schemaName] of Object.entries(expectedRequests)) {
      expect(requestRef(key), key).toBe(`#/components/schemas/${schemaName}`);
    }
    // Operations whose handlers read no body must not document one.
    for (const key of [
      "POST /api/v1/bookings/{bookingId}/chat/read",
      "PUT /api/v1/customer/favourites/merchants/{merchantId}",
      "DELETE /api/v1/customer/favourites/merchants/{merchantId}",
      "PUT /api/v1/customer/favourites/services/{serviceId}",
      "DELETE /api/v1/customer/favourites/services/{serviceId}",
      "DELETE /api/v1/bookings/{bookingId}/photos/{photoId}",
    ]) {
      expect(documented.get(key)?.requestBody, key).toBeUndefined();
    }

    // Field-level guards read from the handler input schemas, so a request
    // schema cannot quietly drop or invent fields.
    const schemas = components.schemas;
    expect(Object.keys(schemas.RebookInput.properties as JsonObject).sort()).toEqual([
      "addressId",
      "note",
      "scheduledAt",
      "scheduledFor",
    ]);
    expect(schemas.RebookInput.required).toBeUndefined();
    expect(schemas.BookingChatMessageInput.required).toEqual(["body"]);
    expect(schemas.BookingPhotoUploadInput.required).toEqual(["contentBase64"]);
    expect(
      (schemas.BookingPhotoUploadInput.properties as Record<string, JsonObject>).contentType.enum,
    ).toEqual(["image/jpeg", "image/png", "image/webp"]);
    expect(schemas.PushSubscriptionInput.required).toEqual(["endpoint", "keys"]);
    expect(schemas.PushUnsubscribeInput.anyOf).toHaveLength(2);
    expect(schemas.MerchantCapacityInput.minProperties).toBe(1);
    expect(
      (schemas.MerchantCapacityInput.properties as Record<string, JsonObject>)
        .maxConcurrentBookings,
    ).toMatchObject({ type: "integer", minimum: 1, maximum: 50 });
    expect(
      (schemas.MerchantCapacityInput.properties as Record<string, JsonObject>).maxDailyBookings,
    ).toMatchObject({ type: "integer", minimum: 1, maximum: 200 });
  });

  it("types the export/rebook/favourites/chat/photo/push/capacity/profile/earnings bodies", () => {
    const documented = documentedOperations();
    const expected: Record<string, Record<string, string>> = {
      "GET /api/v1/customer/data-export": { "200": "CustomerDataExport" },
      "POST /api/v1/customer/bookings/{id}/rebook": {
        "201": "RebookResponse",
        "200": "RebookResponse",
      },
      "GET /api/v1/customer/favourites": { "200": "FavouritePage" },
      "PUT /api/v1/customer/favourites/merchants/{merchantId}": {
        "201": "FavouriteMutationResponse",
        "200": "FavouriteMutationResponse",
      },
      "DELETE /api/v1/customer/favourites/merchants/{merchantId}": {
        "200": "FavouriteRemovalResponse",
      },
      "PUT /api/v1/customer/favourites/services/{serviceId}": {
        "201": "FavouriteMutationResponse",
        "200": "FavouriteMutationResponse",
      },
      "DELETE /api/v1/customer/favourites/services/{serviceId}": {
        "200": "FavouriteRemovalResponse",
      },
      "GET /api/v1/bookings/{bookingId}/chat/messages": { "200": "BookingChatPage" },
      "POST /api/v1/bookings/{bookingId}/chat/messages": {
        "201": "BookingChatMessageResponse",
      },
      "POST /api/v1/bookings/{bookingId}/chat/read": { "200": "ChatReadResponse" },
      "GET /api/v1/bookings/{bookingId}/chat/unread-count": {
        "200": "BookingChatUnreadResponse",
      },
      "GET /api/v1/chat/unread-count": { "200": "ChatUnreadResponse" },
      "GET /api/v1/bookings/{bookingId}/photos": { "200": "BookingPhotoPage" },
      "POST /api/v1/bookings/{bookingId}/photos": { "201": "BookingPhotoResponse" },
      "DELETE /api/v1/bookings/{bookingId}/photos/{photoId}": {
        "200": "BookingPhotoDeletedResponse",
      },
      "GET /api/v1/push/status": { "200": "PushStatusResponse" },
      "GET /api/v1/push/subscriptions": { "200": "PushSubscriptionPage" },
      "POST /api/v1/push/subscriptions": {
        "201": "PushSubscriptionResponse",
        "200": "PushSubscriptionResponse",
      },
      "DELETE /api/v1/push/subscriptions": { "200": "PushUnsubscribeResponse" },
      "GET /api/v1/merchant/capacity": { "200": "MerchantCapacityResponse" },
      "PATCH /api/v1/merchant/capacity": { "200": "MerchantCapacityResponse" },
      "GET /api/v1/providers": { "200": "ProviderProfilePage" },
      "GET /api/v1/providers/{merchantId}": { "200": "ProviderProfileResponse" },
      "GET /api/v1/merchant/earnings": { "200": "MerchantEarningsResponse" },
    };
    for (const [key, responses] of Object.entries(expected)) {
      const operation = documented.get(key) as JsonObject;
      expect(operation, key).toBeDefined();
      const documentedResponses = operation.responses as Record<string, JsonObject>;
      // No spurious success statuses: the documented 2xx set is exactly the
      // statuses the handler returns (for example no 201 on a GET list).
      const successes = Object.keys(documentedResponses)
        .filter((status) => Number(status) >= 200 && Number(status) < 300)
        .sort();
      expect(successes, key).toEqual(Object.keys(responses).sort());
      for (const [status, schemaName] of Object.entries(responses)) {
        expect(responseSchemaRef(documentedResponses[status]), `${key} ${status}`).toBe(
          `#/components/schemas/${schemaName}`,
        );
      }
    }

    // Field-level guards read from the handlers: required sets are exact, so
    // a schema cannot quietly drop or invent fields.
    const schemas = components.schemas;
    const requiredOf = (name: string): string[] =>
      [...((schemas[name].required as string[] | undefined) ?? [])].sort();
    expect(requiredOf("CustomerDataExport")).toEqual([
      "addresses",
      "bookingPhotos",
      "bookings",
      "chatMessages",
      "disputes",
      "exportedAt",
      "favouriteMerchants",
      "favouriteServices",
      "formatVersion",
      "notifications",
      "profile",
      "reviews",
      "supportTickets",
      "whatsappContact",
    ]);
    expect(requiredOf("RebookResponse")).toEqual(["booking"]);
    expect(requiredOf("FavouritePage")).toEqual(["items", "pagination"]);
    expect(requiredOf("FavouriteMerchant")).toEqual([
      "acceptingJobs",
      "businessName",
      "favouritedAt",
      "kind",
      "merchantId",
      "rating",
      "serviceRadiusKm",
      "verificationStatus",
    ]);
    expect(requiredOf("FavouriteService")).toEqual([
      "active",
      "category",
      "description",
      "favouritedAt",
      "kind",
      "name",
      "serviceId",
      "slug",
    ]);
    expect(requiredOf("FavouriteMutationResponse")).toEqual(["created", "item"]);
    expect(requiredOf("FavouriteRemovalResponse")).toEqual(["item"]);
    expect(requiredOf("BookingChatPage")).toEqual([
      "bookingStatus",
      "canSend",
      "items",
      "pagination",
    ]);
    expect(requiredOf("BookingChatMessage")).toEqual([
      "body",
      "bookingId",
      "createdAt",
      "id",
      "mine",
      "senderRole",
    ]);
    expect(requiredOf("BookingChatMessageResponse")).toEqual(["item"]);
    expect(requiredOf("ChatReadResponse")).toEqual(["bookingId", "readAt", "unreadCount"]);
    expect(requiredOf("BookingChatUnreadResponse")).toEqual(["bookingId", "unreadCount"]);
    expect(requiredOf("ChatUnreadResponse")).toEqual(["unreadCount"]);
    expect(requiredOf("BookingPhotoPage")).toEqual([
      "items",
      "maxPhotoBytes",
      "maxPhotosPerBooking",
    ]);
    expect(requiredOf("BookingPhoto")).toEqual([
      "bookingId",
      "byteSize",
      "contentType",
      "createdAt",
      "downloadPath",
      "fileName",
      "id",
      "uploadedBy",
    ]);
    expect(requiredOf("BookingPhotoResponse")).toEqual(["item"]);
    expect(requiredOf("BookingPhotoDeletedResponse")).toEqual(["item"]);
    expect(requiredOf("PushStatusResponse")).toEqual(["enabled", "publicKey"]);
    expect(requiredOf("PushSubscriptionPage")).toEqual(["enabled", "items"]);
    expect(requiredOf("PushSubscriptionSummary")).toEqual([
      "createdAt",
      "endpointHost",
      "expirationTime",
      "id",
      "lastSuccessAt",
      "updatedAt",
      "userAgent",
    ]);
    expect(requiredOf("PushSubscriptionResponse")).toEqual(["created", "item"]);
    expect(requiredOf("PushUnsubscribeResponse")).toEqual(["deleted"]);
    expect(requiredOf("MerchantCapacityResponse")).toEqual(["capacity"]);
    expect(requiredOf("ProviderProfilePage")).toEqual(["items", "pagination"]);
    expect(requiredOf("ProviderProfile")).toEqual([
      "acceptingJobs",
      "businessName",
      "coverage",
      "currency",
      "id",
      "rating",
      "services",
    ]);
    expect(requiredOf("ProviderProfileResponse")).toEqual(["item"]);
    expect(requiredOf("MerchantEarningsResponse")).toEqual([
      "items",
      "pagination",
      "range",
      "totals",
    ]);
    expect(requiredOf("MerchantEarningEntry")).toEqual([
      "bookingId",
      "cashConfirmedAt",
      "commissionPaise",
      "commissionRateBps",
      "completedAt",
      "currency",
      "customerConfirmedAt",
      "grossPaise",
      "invoiceNumber",
      "invoiceTotalPaise",
      "netPaise",
      "paymentId",
      "paymentMethod",
      "paymentStatus",
      "serviceCategory",
      "serviceName",
    ]);

    // Privacy guards: sender identity, push endpoints/keys and provider
    // contact details must never appear in these schemas.
    const chatProperties = schemas.BookingChatMessage.properties as Record<string, JsonObject>;
    expect(chatProperties.senderId).toBeUndefined();
    const pushProperties = schemas.PushSubscriptionSummary.properties as Record<string, JsonObject>;
    expect(pushProperties.endpoint).toBeUndefined();
    expect(pushProperties.p256dh).toBeUndefined();
    expect(pushProperties.authSecret).toBeUndefined();
    for (const name of ["ProviderProfile", "ProviderProfileDetail"]) {
      const properties = schemas[name].properties as Record<string, JsonObject>;
      expect(properties.publicPhone, name).toBeUndefined();
      expect(properties.email, name).toBeUndefined();
      expect(properties.latitude, name).toBeUndefined();
      expect(properties.longitude, name).toBeUndefined();
    }
    // Detail-only star distribution; the list rating has no distribution.
    const detailRating = (schemas.ProviderProfileDetail.properties as Record<string, JsonObject>)
      .rating;
    expect(detailRating.required).toEqual(["average", "count", "distribution"]);
    expect(schemas.RatingSummary.required).toEqual(["average", "count"]);
    // Pilot commission is honestly zero, never an invented rate.
    const totals = (schemas.MerchantEarningsResponse.properties as Record<string, JsonObject>)
      .totals;
    expect(totals.properties).toMatchObject({
      commissionPaise: { const: 0 },
      commissionRateBps: { const: 0 },
      currency: { const: "INR" },
    });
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
