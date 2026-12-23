// Generatable OpenAPI 3.1 contract for the Express API in api/app.ts.
//
// The literal below carries paths, summaries and component schemas. Four
// mechanical rules are applied by buildOpenApiDocument() at the bottom so
// they cannot drift per-operation: (1) a unique camelCase operationId from
// the operationIds table, (2) security requirements derived from the
// session/CSRF behaviour in api/auth.ts, (3) every error response
// referencing components/schemas/ApiError, and (4) typed request/response
// schemas from the typedOperations table. Every operation's success body is
// schema-typed except POST /api/v1/auth/logout, whose 204 response has no
// body by design (api/auth.ts). The contract tests in
// api/test/openapi-contract.test.ts verify the exported document against
// the route registrations in api/app.ts.
const baseDocument = {
  openapi: "3.1.0",
  info: {
    title: "FixHub24 API",
    version: "0.1.0",
    description:
      "PostgreSQL-backed marketplace API: email-code auth, merchant onboarding with admin verification, first-valid-acceptance dispatch, quote consent, cash-on-completion confirmation and invoices, disputes, technician assignment, and audit logging. Online payments are post-launch. WhatsApp verification/notifications are disabled unless explicitly enabled by the operator. API docs are disabled in production unless FIXHUB24_ENABLE_API_DOCS=true.",
  },
  servers: [{ url: "http://127.0.0.1:4000", description: "Local development API" }],
  paths: {
    "/api/v1/support/requests": {
      get: {
        summary: "List the customer's, merchant's or technician's own private support requests",
        description:
          "Newest first; up to 25 per page. Pass nextCursor as cursor to continue. Responses are not cached.",
        parameters: [{ name: "cursor", in: "query", schema: { type: "string", maxLength: 180 } }],
        responses: {
          "200": {
            description: "Private request page",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/SupportPage" } },
            },
          },
          "400": { description: "Invalid cursor." },
          "401": { description: "Authentication required." },
          "403": { description: "Customer or merchant role required." },
        },
      },
      post: {
        summary: "Record a private support request",
        description:
          "Requires a session, CSRF header and Idempotency-Key. An optional booking must belong to the customer or assigned merchant. Records a request; does not guarantee a response time or send an email.",
        parameters: [
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: {
              type: "string",
              minLength: 16,
              maxLength: 128,
              pattern: "^[A-Za-z0-9._:-]+$",
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/SupportRequestInput" } },
          },
        },
        responses: {
          "201": { description: "Request recorded." },
          "200": { description: "Identical retry; same request returned." },
          "400": { description: "Invalid fields or retry key." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or account unavailable." },
          "404": { description: "Booking not available to this account." },
          "409": { description: "Retry key belongs to different input." },
          "429": { description: "Submission limit reached." },
        },
      },
    },
    "/api/v1/support/inbox": {
      get: {
        summary: "Read the authorized support/admin inbox",
        description:
          "Active requests by default; view=all includes resolved requests. Private content; no browser caching.",
        parameters: [
          { name: "view", in: "query", schema: { type: "string", enum: ["active", "all"] } },
          { name: "cursor", in: "query", schema: { type: "string", maxLength: 180 } },
        ],
        responses: {
          "200": {
            description: "Support inbox page",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/SupportPage" } },
            },
          },
          "400": { description: "Invalid query." },
          "401": { description: "Authentication required." },
          "403": { description: "Support/admin role required." },
        },
      },
    },
    "/api/v1/support/requests/{id}/response": {
      post: {
        summary: "Save a requester-visible staff reply and status",
        description:
          "Support/admin only, with CSRF. expectedVersion prevents lost updates. Previous replies are retained transactionally; requester pages show the latest reply.",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/SupportReplyInput" } },
          },
        },
        responses: {
          "200": { description: "Reply and status saved." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Support/admin role required." },
          "409": {
            description: "Version changed or request unavailable; refresh before replying.",
          },
        },
      },
    },
    "/openapi.json": {
      get: {
        summary: "This OpenAPI document",
        description:
          "Served only when API docs are enabled (non-production by default, or FIXHUB24_ENABLE_API_DOCS=true); otherwise 404. The Swagger UI HTML mount at /docs is not a JSON API operation and is not documented here.",
        responses: {
          "200": {
            description: "OpenAPI 3.1 document.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/OpenApiDocument" },
              },
            },
          },
          "404": { description: "API docs are disabled." },
        },
      },
    },
    "/health/live": {
      get: {
        summary: "Process liveness",
        responses: {
          "200": {
            description: "The API process is responding.",
            headers: {
              "X-Request-Id": { schema: { type: "string", format: "uuid" } },
            },
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["status", "mode"],
                  properties: {
                    status: { const: "alive" },
                    mode: { type: "string", enum: ["development", "test", "production"] },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/health/ready": {
      get: {
        summary: "Dependency readiness",
        description:
          "Ready only when PostgreSQL, auth, and email delivery are configured and the database probe succeeds. Production without those dependencies is never ready. Probe results are cached for ~2 seconds and concurrent probes are coalesced; a generous per-IP rate limit bounds floods without throttling orchestrator probes.",
        responses: {
          "200": {
            description: "Ready to serve requests.",
            headers: {
              "X-Request-Id": { schema: { type: "string", format: "uuid" } },
            },
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["status", "mode", "dependencies"],
                  properties: {
                    status: { const: "ready" },
                    mode: { type: "string", enum: ["development", "test", "production"] },
                    dependencies: {
                      type: "object",
                      additionalProperties: false,
                      required: ["database", "auth", "email"],
                      properties: {
                        database: { type: "string", enum: ["configured", "not_configured"] },
                        auth: { type: "string", enum: ["configured", "not_configured"] },
                        email: { type: "string", enum: ["configured", "not_configured"] },
                      },
                    },
                  },
                },
              },
            },
          },
          "429": { description: "Readiness probe rate limit reached." },
          "503": {
            description: "Dependencies are not configured or not reachable.",
            headers: {
              "X-Request-Id": { schema: { type: "string", format: "uuid" } },
            },
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["status", "mode", "dependencies"],
                  properties: {
                    status: { const: "not_ready" },
                    mode: { type: "string", enum: ["development", "test", "production"] },
                    dependencies: {
                      type: "object",
                      additionalProperties: false,
                      required: ["database", "auth", "email"],
                      properties: {
                        database: { type: "string", enum: ["configured", "not_configured"] },
                        auth: { type: "string", enum: ["configured", "not_configured"] },
                        email: { type: "string", enum: ["configured", "not_configured"] },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/metrics": {
      get: {
        summary: "Process-local request counters (token-gated, opt-in)",
        description:
          "404 unless FIXHUB24_METRICS_TOKEN is configured; then requires that token as a Bearer credential. Counters cover this process only and reset on restart; /metrics requests are excluded.",
        responses: {
          "200": { description: "Uptime and request counts by status class." },
          "401": { description: "Missing or wrong metrics token." },
          "404": { description: "Metrics endpoint not enabled." },
        },
      },
    },
    "/api/v1/auth/code": {
      post: {
        summary: "Request an email sign-in code",
        description:
          "Requires PostgreSQL and Resend configuration. Responses avoid confirming whether an account exists. Codes expire after ten minutes and are single-use.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email"],
                properties: {
                  email: { type: "string", format: "email" },
                  locale: { type: "string", enum: ["en-IN", "te-IN"] },
                },
                additionalProperties: false,
              },
            },
          },
        },
        responses: {
          "202": { description: "A code was sent when delivery is available." },
          "400": { description: "Invalid input." },
          "429": { description: "Rate limit reached." },
          "503": { description: "Email delivery is unavailable." },
        },
      },
    },
    "/api/v1/auth/verify": {
      post: {
        summary: "Verify an email sign-in code",
        description:
          "Creates a session using HttpOnly cookies and a CSRF token cookie. New identities receive only the customer role; pre-provisioned identities retain their previously granted roles. This endpoint cannot self-assign merchant, technician, support, or administrator roles.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "code"],
                properties: {
                  email: { type: "string", format: "email" },
                  code: { type: "string", pattern: "^[0-9]{6}$" },
                },
                additionalProperties: false,
              },
            },
          },
        },
        responses: {
          "200": {
            description:
              "Authenticated session with the identity's existing roles, or customer role for a new identity.",
          },
          "400": { description: "Invalid input." },
          "401": { description: "Invalid or expired code." },
          "403": { description: "This account cannot sign in." },
          "429": { description: "Rate limit reached." },
        },
      },
    },
    "/api/v1/auth/me": {
      get: {
        summary: "Read the authenticated session",
        description:
          "Requires the session and CSRF cookies. Safe methods do not need the X-CSRF-Token header; unsafe methods must echo the CSRF cookie value in that header.",
        responses: {
          "200": { description: "Session subject and roles." },
          "401": { description: "Authentication required." },
        },
      },
    },
    "/api/v1/auth/logout": {
      post: {
        summary: "Revoke the authenticated session",
        description:
          "Requires the session and CSRF cookies plus the X-CSRF-Token header echoing the CSRF cookie (unsafe method).",
        responses: {
          "204": { description: "Session revoked. No response body." },
          "401": { description: "Authentication required." },
        },
      },
    },
    "/api/v1/services": {
      get: {
        summary: "List active services",
        parameters: [
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
          },
          {
            name: "offset",
            in: "query",
            schema: { type: "integer", minimum: 0, maximum: 100000, default: 0 },
          },
        ],
        responses: {
          "200": { description: "Public service catalog page." },
          "400": { description: "Invalid pagination parameters." },
        },
      },
    },
    "/api/v1/customer/addresses": {
      get: {
        summary: "List the signed-in customer's saved addresses",
        responses: {
          "200": {
            description:
              "Addresses owned by the authenticated customer; coordinates are JSON numbers or null.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["items"],
                  properties: {
                    items: {
                      type: "array",
                      items: { $ref: "#/components/schemas/CustomerAddress" },
                    },
                  },
                },
              },
            },
          },
          "401": { description: "Authentication required." },
        },
      },
      post: {
        summary: "Save a service address",
        description:
          "Coordinates are optional and should be supplied only after the customer explicitly shares their location.",
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/CustomerAddressInput" } },
          },
        },
        responses: {
          "201": {
            description: "Address saved; coordinates are JSON numbers or null.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["item"],
                  properties: { item: { $ref: "#/components/schemas/CustomerAddress" } },
                },
              },
            },
          },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
        },
      },
    },
    "/api/v1/customer/pricing-preview": {
      get: {
        summary: "Preview an indicative service price range for the customer's saved address",
        description:
          "Returns only the minimum/maximum displayed total among currently verified, accepting providers whose service area covers the customer's own saved coordinates. Does not identify providers, reserve availability or create a booking. Prices may change before a request is accepted; parts requiring a separate quote are not included. Payment is cash on service completion only; no online payment is collected.",
        parameters: [
          {
            name: "serviceId",
            in: "query",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "addressId",
            in: "query",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "scheduledAt",
            in: "query",
            required: false,
            description:
              "Preferred service time; provider slot capacity is reckoned on that day, as in booking creation.",
            schema: { type: "string", format: "date-time" },
          },
        ],
        responses: {
          "200": {
            description:
              "Price range, or available=false when no in-area verified provider price is available.",
          },
          "400": { description: "Invalid service or address identifier." },
          "401": { description: "Authentication required." },
          "404": { description: "Service is inactive or address is not owned by the customer." },
        },
      },
    },
    "/api/v1/customer/account-deletion": {
      post: {
        summary: "Request customer account deletion",
        description:
          "Records an authenticated customer's deletion request, disables sign-in and revokes sessions. It does not immediately delete transaction records, case records, backups or data subject to retention/legal holds.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["confirm"],
                properties: { confirm: { const: true } },
                additionalProperties: false,
              },
            },
          },
        },
        responses: {
          "202": { description: "Deletion request recorded; account access disabled." },
          "400": { description: "Explicit confirmation is required." },
          "401": { description: "Authentication required." },
          "403": { description: "This account must use the appropriate privacy-support process." },
        },
      },
    },
    "/api/v1/account/whatsapp": {
      get: {
        summary: "Read the authenticated account's masked WhatsApp contact and consent state",
        responses: {
          "200": { description: "Masked contact only; full contact details are never returned." },
          "401": { description: "Authentication required." },
          "403": { description: "Customer or merchant role required." },
        },
      },
    },
    "/api/v1/account/whatsapp/verification": {
      post: {
        summary: "Record explicit WhatsApp consent and request contact verification",
        description:
          "Requires the caller to explicitly submit consent=true and an E.164 number. This route is absent unless WhatsApp verification is explicitly enabled with a dedicated approved verification template and contact-protection keys. Booking notifications are not dispatched by this endpoint.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["phoneE164", "consent"],
                additionalProperties: false,
                properties: {
                  phoneE164: { type: "string", pattern: "^\\+[1-9][0-9]{7,14}$" },
                  consent: { const: true },
                },
              },
            },
          },
        },
        responses: {
          "202": { description: "Verification was requested." },
          "200": {
            description:
              "The same number is already verified with active consent; no code was sent.",
          },
          "400": { description: "Invalid contact or missing explicit consent." },
          "401": { description: "Authentication required." },
          "403": { description: "Active customer or merchant account required." },
          "429": { description: "Verification rate limit reached." },
          "503": { description: "Verification delivery is unavailable." },
        },
      },
    },
    "/api/v1/account/whatsapp/verify": {
      post: {
        summary: "Verify the consented WhatsApp contact",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["code"],
                additionalProperties: false,
                properties: { code: { type: "string", pattern: "^[0-9]{6}$" } },
              },
            },
          },
        },
        responses: {
          "200": { description: "Contact verified." },
          "400": { description: "Invalid verification code format." },
          "401": { description: "Code is invalid, expired or no longer applicable." },
          "429": { description: "Verification rate limit reached." },
        },
      },
    },
    "/api/v1/account/whatsapp/consent/revoke": {
      post: {
        summary: "Revoke WhatsApp messaging consent",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["confirm"],
                additionalProperties: false,
                properties: { confirm: { const: true } },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Consent revoked; any pending verification challenge invalidated.",
          },
          "401": { description: "Authentication required." },
          "403": { description: "Active customer or merchant account required." },
        },
      },
    },
    "/api/v1/customer/bookings": {
      get: {
        summary: "List the signed-in customer's bookings",
        responses: {
          "200": { description: "Bookings owned by the authenticated customer." },
          "401": { description: "Authentication required." },
        },
      },
      post: {
        summary: "Request an in-area service booking",
        description:
          "Requires a verified, accepting merchant with an active matching service within its configured radius. A customer request, intended-offer records and outbox events are written atomically. An optional best-effort WhatsApp dispatcher runs only when FIXHUB24_WHATSAPP_NOTIFICATIONS_ENABLED=true and required credentials/templates are configured; delivery never assigns a provider. Payment metadata is cash on completion only; this endpoint does not collect money.",
        parameters: [
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: {
              type: "string",
              pattern: "^[A-Za-z0-9._:-]{16,128}$",
              minLength: 16,
              maxLength: 128,
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": { schema: { $ref: "#/components/schemas/CustomerBookingInput" } },
          },
        },
        responses: {
          "201": { description: "Booking and eligible offers created." },
          "200": { description: "Identical idempotent retry; original booking returned." },
          "400": { description: "Invalid input or missing idempotency key." },
          "401": { description: "Authentication required." },
          "403": { description: "Customer role required." },
          "404": { description: "Address or service not available to this customer." },
          "409": { description: "No eligible provider or idempotency conflict." },
        },
      },
    },
    "/api/v1/customer/bookings/{id}": {
      get: {
        summary: "Read a booking owned by the signed-in customer",
        description:
          "Returns the current quote_version for the displayed price terms and a derived customer_quote_accepted flag. The internal stored quote digest is not returned.",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "Booking details." },
          "401": { description: "Authentication required." },
          "404": { description: "Booking not found." },
        },
      },
    },
    "/api/v1/customer/bookings/{id}/complete": {
      post: {
        summary: "Confirm completion of an in-progress booking",
        description:
          "Only the owning customer may confirm a booking already marked in progress by its assigned verified merchant. This records service completion only; it does not verify or collect payment.",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: {
              type: "string",
              pattern: "^[A-Za-z0-9._:-]{16,128}$",
              minLength: 16,
              maxLength: 128,
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["confirm"],
                additionalProperties: false,
                properties: { confirm: { const: true } },
              },
            },
          },
        },
        responses: {
          "200": { description: "Customer-confirmed completion." },
          "400": { description: "Invalid booking id, confirmation or idempotency key." },
          "401": { description: "Authentication required." },
          "403": { description: "Customer role required." },
          "404": { description: "Booking not found." },
          "409": { description: "Booking is not in progress or the idempotency key conflicts." },
        },
      },
    },
    "/api/v1/customer/bookings/{id}/quote-approval": {
      post: {
        summary: "Approve the exact current cash quote before work starts",
        description:
          "Only the owning customer may approve a quote after a verified merchant accepts the request. Consent is bound to the current itemized price, currency and cash-on-completion method; merchant start is denied if those terms differ. Parts shown as separate or unknown are not included in this approval and require separate approval before parts work. This endpoint does not collect or verify payment.",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: {
              type: "string",
              pattern: "^[A-Za-z0-9._:-]{16,128}$",
              minLength: 16,
              maxLength: 128,
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["confirm", "quoteVersion"],
                additionalProperties: false,
                properties: {
                  confirm: { const: true },
                  quoteVersion: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "The current quote was approved or the prior approval replayed." },
          "400": {
            description: "Invalid booking id, quote version, confirmation or idempotency key.",
          },
          "401": { description: "Authentication required." },
          "403": { description: "Customer role required." },
          "404": { description: "Booking not found." },
          "409": { description: "No accepted merchant, stale quote or idempotency conflict." },
        },
      },
    },
    "/api/v1/customer/bookings/{id}/review": {
      post: {
        summary: "Submit one rating for a completed booking",
        description:
          "Only the owning customer may review a booking after customer-confirmed completion. Reviews are private in this increment and are not yet publicly displayed or moderated.",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: {
              type: "string",
              pattern: "^[A-Za-z0-9._:-]{16,128}$",
              minLength: 16,
              maxLength: 128,
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["rating"],
                additionalProperties: false,
                properties: {
                  rating: { type: "integer", minimum: 1, maximum: 5 },
                  comment: { type: "string", maxLength: 1000 },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Review created." },
          "400": { description: "Invalid booking id, rating, comment or idempotency key." },
          "401": { description: "Authentication required." },
          "403": { description: "Customer role required." },
          "404": { description: "Booking not found." },
          "409": {
            description:
              "Review is not available, already submitted or the idempotency key conflicts.",
          },
        },
      },
    },
    "/api/v1/merchant/offers": {
      get: {
        summary: "List pending offers for the authenticated merchant",
        description:
          "Requires a provisioned merchant role and a verified merchant profile accepting work. Only locality and service details are shown before assignment; the customer address is not exposed on this list.",
        responses: {
          "200": { description: "The merchant's eligible pending offers." },
          "401": { description: "Authentication required." },
          "403": { description: "Merchant role required." },
        },
      },
    },
    "/api/v1/merchant/offers/{id}/response": {
      post: {
        summary: "Accept or decline a merchant offer",
        description:
          "Requires an authenticated merchant role and verified accepting profile. Accept uses a conditional booking update; only one merchant can claim an unassigned offered booking. The customer must approve the exact assigned cash quote before the merchant may start work. Identical retries replay their result.",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: {
              type: "string",
              pattern: "^[A-Za-z0-9._:-]{16,128}$",
              minLength: 16,
              maxLength: 128,
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["decision"],
                additionalProperties: false,
                properties: { decision: { type: "string", enum: ["accept", "decline"] } },
              },
            },
          },
        },
        responses: {
          "200": { description: "Offer accepted or declined." },
          "400": { description: "Invalid response or idempotency key." },
          "401": { description: "Authentication required." },
          "403": { description: "Verified accepting merchant required." },
          "404": { description: "Offer not available to this merchant." },
          "409": { description: "Offer expired, already assigned or idempotency conflict." },
        },
      },
    },
    "/api/v1/merchant/jobs": {
      get: {
        summary: "List jobs assigned to the authenticated merchant",
        description:
          "Returns full service-address details only for bookings assigned to the signed-in verified merchant.",
        responses: {
          "200": { description: "The merchant's assigned jobs." },
          "401": { description: "Authentication required." },
          "403": { description: "Merchant role required." },
        },
      },
    },
    "/api/v1/merchant/jobs/{id}/start": {
      post: {
        summary: "Mark an accepted job as in progress",
        description:
          "Only the assigned verified merchant can start its accepted booking after the customer has approved the exact current quote. Quote integrity is checked again at start. The update is idempotent and emits an outbox event. If the optional consent-aware WhatsApp dispatcher is enabled, it attempts a best-effort customer update; account state remains authoritative.",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: {
              type: "string",
              pattern: "^[A-Za-z0-9._:-]{16,128}$",
              minLength: 16,
              maxLength: 128,
            },
          },
        ],
        responses: {
          "200": { description: "Job marked in progress." },
          "400": { description: "Invalid job id or idempotency key." },
          "401": { description: "Authentication required." },
          "403": { description: "Merchant role and verified merchant required." },
          "404": { description: "Assigned job not found." },
          "409": { description: "Job is not accepted or the idempotency key conflicts." },
        },
      },
    },
    "/api/v1/merchant-application": {
      post: {
        summary: "Submit a merchant onboarding application for admin review",
        responses: {
          "201": { description: "Created." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "409": { description: "State conflict." },
          "429": { description: "Rate limited." },
        },
      },
      get: {
        summary: "Read the caller's latest merchant application",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
        },
      },
    },
    "/api/v1/merchant-application/withdraw": {
      post: {
        summary: "Withdraw a pending merchant application",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/admin/merchant-applications": {
      get: {
        summary: "List merchant applications (admin, paginated)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
        },
      },
    },
    "/api/v1/admin/merchant-applications/{id}/decision": {
      post: {
        summary: "Approve or reject a merchant application (admin)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/admin/merchants/{id}/verification": {
      post: {
        summary: "Set merchant verification status; suspension cancels pending offers (admin)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
    },
    "/api/v1/admin/roles/grant": {
      post: {
        summary: "Grant an identity role (admin)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/admin/roles/revoke": {
      post: {
        summary: "Revoke an identity role and end sessions (admin)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/admin/audit-log": {
      get: {
        summary: "List audit log entries (admin, paginated)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
        },
      },
    },
    "/api/v1/merchant/profile": {
      get: {
        summary: "Read own merchant profile and priced services",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
      patch: {
        summary: "Update own merchant profile / accepting-jobs toggle",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/merchant/services": {
      put: {
        summary: "Upsert own service pricing (merchant-set prices)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
    },
    "/api/v1/merchant/technicians": {
      get: {
        summary: "List own technicians (paginated)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
        },
      },
      post: {
        summary: "Add a technician, optionally inviting by email",
        responses: {
          "201": { description: "Created." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/merchant/technicians/{id}": {
      patch: {
        summary: "Update own technician",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
    },
    "/api/v1/customer/bookings/{id}/cancel": {
      post: {
        summary: "Cancel own booking before work starts",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/customer/bookings/{id}/reschedule": {
      post: {
        summary: "Reschedule own booking",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/customer/bookings/{id}/no-show": {
      post: {
        summary: "Report merchant no-show after the scheduled time",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/customer/bookings/{id}/cod-confirmation": {
      post: {
        summary: "Confirm cash paid on completion; issues the invoice record",
        responses: {
          "200": { description: "OK." },
          "201": { description: "Created." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/customer/bookings/{id}/invoice": {
      get: {
        summary: "Read own booking invoice (tax not configured until legal/GST decision)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
    },
    "/api/v1/customer/bookings/{id}/disputes": {
      post: {
        summary: "Raise a dispute on own booking",
        responses: {
          "201": { description: "Created." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
          "429": { description: "Rate limited." },
        },
      },
    },
    "/api/v1/customer/disputes": {
      get: {
        summary: "List disputes on own bookings (paginated)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
        },
      },
    },
    "/api/v1/merchant/jobs/{id}/cancel": {
      post: {
        summary: "Merchant cancels an accepted job; booking re-dispatches to other merchants",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/merchant/jobs/{id}/no-show": {
      post: {
        summary: "Report customer no-show after the scheduled time",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/merchant/jobs/{id}/quote": {
      post: {
        summary: "Submit a revised quote; invalidates prior customer consent",
        responses: {
          "201": { description: "Created." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/merchant/jobs/{id}/cod-confirmation": {
      post: {
        summary: "Confirm cash received for a completed job",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/merchant/jobs/{id}/invoice": {
      get: {
        summary: "Read the invoice for an assigned job",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
    },
    "/api/v1/merchant/jobs/{id}/assign-technician": {
      post: {
        summary: "Assign one of the merchant's active technicians to a job",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/merchant/jobs/{id}/disputes": {
      post: {
        summary: "Raise a dispute on an assigned job",
        responses: {
          "201": { description: "Created." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
          "429": { description: "Rate limited." },
        },
      },
    },
    "/api/v1/merchant/disputes": {
      get: {
        summary: "List disputes on assigned jobs (paginated)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
        },
      },
    },
    "/api/v1/technician/jobs": {
      get: {
        summary: "List jobs assigned to the signed-in technician (paginated)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
        },
      },
    },
    "/api/v1/technician/jobs/{id}/start": {
      post: {
        summary: "Start an assigned job after customer quote approval",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/admin/disputes": {
      get: {
        summary: "List disputes (support/admin, paginated)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
        },
      },
    },
    "/api/v1/admin/disputes/{id}/resolution": {
      post: {
        summary: "Resolve, reject, or mark a dispute in review (support/admin)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/admin/bookings/{id}/invoice": {
      get: {
        summary: "Read any booking invoice (support/admin)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
    },
    "/api/v1/customer/profile": {
      get: {
        summary: "Read own customer profile (display name, locale)",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
      patch: {
        summary: "Update own display name and/or locale (en-IN|te-IN); displayName null clears it",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                additionalProperties: false,
                minProperties: 1,
                properties: {
                  displayName: { type: ["string", "null"], minLength: 1, maxLength: 80 },
                  locale: { type: "string", enum: ["en-IN", "te-IN"] },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
    },
    "/api/v1/profile": {
      get: {
        summary: "Read own profile for any authenticated role (display name, locale)",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication required." },
          "404": { description: "Profile not found." },
        },
      },
      patch: {
        summary: "Update own display name and/or locale (en-IN|te-IN) for any authenticated role",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                additionalProperties: false,
                minProperties: 1,
                properties: {
                  displayName: { type: ["string", "null"], minLength: 1, maxLength: 80 },
                  locale: { type: "string", enum: ["en-IN", "te-IN"] },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "404": { description: "Profile not found." },
        },
      },
    },
    "/api/v1/customer/addresses/{id}": {
      patch: {
        summary:
          "Update own saved address (partial; latitude/longitude together, both null clears)",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                additionalProperties: false,
                minProperties: 1,
                properties: {
                  label: { type: "string", minLength: 1, maxLength: 40 },
                  address: { type: "string", minLength: 5, maxLength: 500 },
                  locality: { type: "string", minLength: 2, maxLength: 120 },
                  latitude: { type: ["number", "null"], minimum: -90, maximum: 90 },
                  longitude: { type: ["number", "null"], minimum: -180, maximum: 180 },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
      delete: {
        summary: "Soft-delete own saved address; bookings referencing it keep working",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
    },
    "/api/v1/notifications": {
      get: {
        summary: "List own notifications (paginated, newest first, with unreadCount)",
        parameters: [
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
          },
          { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
          { name: "unreadOnly", in: "query", schema: { type: "string", enum: ["true", "false"] } },
        ],
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
        },
      },
    },
    "/api/v1/notifications/{id}/read": {
      post: {
        summary: "Mark own notification read (idempotent)",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
    },
    "/api/v1/notification-preferences": {
      get: {
        summary: "Read own email/WhatsApp notification preferences and WhatsApp consent state",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
      put: {
        summary: "Replace own notification preferences; WhatsApp requires verified consent",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                additionalProperties: false,
                required: ["emailEnabled", "whatsappEnabled"],
                properties: {
                  emailEnabled: { type: "boolean" },
                  whatsappEnabled: { type: "boolean" },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/merchant/analytics": {
      get: {
        summary: "Own merchant analytics: offers, jobs by status, COD totals, rating, last 30 days",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
    },
    "/api/v1/merchant/availability": {
      patch: {
        summary: "Toggle accepting jobs (same readiness rules as merchant profile acceptingJobs)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                additionalProperties: false,
                required: ["accepting"],
                properties: { accepting: { type: "boolean" } },
              },
            },
          },
        },
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/admin/bookings": {
      get: {
        summary:
          "List all bookings (admin only, paginated, optional status filter; no address text)",
        parameters: [
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
          },
          { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
          {
            name: "status",
            in: "query",
            schema: {
              type: "string",
              enum: [
                "requested",
                "offered",
                "accepted",
                "scheduled",
                "in_progress",
                "completed",
                "cancelled",
                "disputed",
              ],
            },
          },
        ],
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
        },
      },
    },
    "/api/v1/admin/merchants": {
      get: {
        summary: "List merchants (admin only, paginated, optional verificationStatus filter)",
        parameters: [
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
          },
          { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
          {
            name: "verificationStatus",
            in: "query",
            schema: { type: "string", enum: ["pending", "verified", "rejected", "suspended"] },
          },
        ],
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
        },
      },
    },
    "/api/v1/technician/jobs/{id}/accept": {
      post: {
        summary: "Confirm an assigned accepted/scheduled job (idempotent)",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/technician/jobs/{id}/quote": {
      post: {
        summary:
          "Submit a quote for an assigned accepted job; clears customer consent for re-approval",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                additionalProperties: false,
                required: ["visitPricePaise", "laborEstimatePaise"],
                properties: {
                  visitPricePaise: { type: "integer", minimum: 0, maximum: 100000000 },
                  laborEstimatePaise: { type: "integer", minimum: 0, maximum: 100000000 },
                  partsEstimatePaise: { type: ["integer", "null"], minimum: 0, maximum: 100000000 },
                  note: { type: "string", maxLength: 1000 },
                },
              },
            },
          },
        },
        responses: {
          "201": { description: "Created." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/technician/jobs/{id}/complete": {
      post: {
        summary: "Mark an assigned in-progress job completed (idempotent)",
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/customer/data-export": {
      get: {
        summary: "Download own data export (profile, addresses, bookings, reviews, support)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
    },
    "/api/v1/customer/bookings/{id}/rebook": {
      post: {
        summary: "Rebook a completed or cancelled booking",
        parameters: [
          {
            name: "Idempotency-Key",
            in: "header",
            required: true,
            schema: {
              type: "string",
              pattern: "^[A-Za-z0-9._:-]{16,128}$",
              minLength: 16,
              maxLength: 128,
            },
          },
        ],
        responses: {
          "201": { description: "OK." },
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
        },
      },
    },
    "/api/v1/customer/favourites": {
      get: {
        summary: "List own favourite merchants or services",
        parameters: [
          {
            name: "kind",
            in: "query",
            schema: { type: "string", enum: ["merchant", "service"], default: "merchant" },
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
          },
          {
            name: "offset",
            in: "query",
            schema: { type: "integer", minimum: 0, maximum: 100000, default: 0 },
          },
        ],
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
    },
    "/api/v1/customer/favourites/merchants/{merchantId}": {
      put: {
        summary: "Add favourite merchant",
        responses: {
          "200": { description: "OK." },
          "201": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
      delete: {
        summary: "Remove favourite merchant",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
        },
      },
    },
    "/api/v1/customer/favourites/services/{serviceId}": {
      put: {
        summary: "Add favourite service",
        responses: {
          "200": { description: "OK." },
          "201": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
      delete: {
        summary: "Remove favourite service",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
        },
      },
    },
    "/api/v1/bookings/{bookingId}/chat/messages": {
      get: {
        summary: "List booking chat messages (participants only)",
        parameters: [
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
          },
          {
            name: "offset",
            in: "query",
            schema: { type: "integer", minimum: 0, maximum: 100000, default: 0 },
          },
        ],
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
      post: {
        summary: "Send booking chat message",
        responses: {
          "201": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
    },
    "/api/v1/bookings/{bookingId}/chat/read": {
      post: {
        summary: "Mark booking chat read",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
    },
    "/api/v1/bookings/{bookingId}/chat/unread-count": {
      get: {
        summary: "Booking chat unread count",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
    },
    "/api/v1/chat/unread-count": {
      get: {
        summary: "Total chat unread count",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
    },
    "/api/v1/bookings/{bookingId}/photos": {
      get: {
        summary: "List booking photos",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
      post: {
        summary: "Upload booking photo (base64, jpeg/png/webp, max 5MiB)",
        responses: {
          "201": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
    },
    "/api/v1/bookings/{bookingId}/photos/{photoId}": {
      get: {
        summary: "Download booking photo",
        responses: {
          "200": {
            description: "The stored image bytes (metadata stripped at upload).",
            content: {
              "image/jpeg": { schema: { type: "string", format: "binary" } },
              "image/png": { schema: { type: "string", format: "binary" } },
              "image/webp": { schema: { type: "string", format: "binary" } },
            },
          },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
      delete: {
        summary: "Delete own booking photo",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
    },
    "/api/v1/push/status": {
      get: {
        summary: "Web push status and VAPID public key",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": {
            description:
              "Push is not configured: enabled false, publicKey null, plus the standard error envelope.",
          },
        },
      },
    },
    "/api/v1/push/subscriptions": {
      get: {
        summary: "List own push subscriptions",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
      post: {
        summary: "Subscribe device to web push",
        responses: {
          "200": { description: "OK." },
          "201": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
      delete: {
        summary: "Unsubscribe device from web push",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
    },
    "/api/v1/merchant/capacity": {
      get: {
        summary: "Get own slot capacity and usage",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
      patch: {
        summary: "Update own slot capacity",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
          "409": { description: "Error." },
          "413": { description: "Error." },
          "415": { description: "Error." },
          "503": { description: "Error." },
        },
      },
    },
    "/api/v1/providers": {
      get: {
        summary: "List verified public provider profiles with aggregated ratings",
        parameters: [
          {
            name: "category",
            in: "query",
            schema: {
              type: "string",
              enum: ["electrician", "plumbing", "ac", "appliance"],
            },
          },
          { name: "serviceId", in: "query", schema: { type: "string", format: "uuid" } },
          {
            name: "acceptingJobs",
            in: "query",
            schema: { type: "string", enum: ["true", "false"] },
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
          },
          {
            name: "offset",
            in: "query",
            schema: { type: "integer", minimum: 0, maximum: 100000, default: 0 },
          },
        ],
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
    },
    "/api/v1/providers/{merchantId}": {
      get: {
        summary: "Get a verified public provider profile",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
    },
    "/api/v1/merchant/earnings": {
      get: {
        summary: "Merchant earnings ledger (cash-confirmed, 0% pilot commission)",
        parameters: [
          {
            name: "from",
            in: "query",
            description:
              "Inclusive lower bound on cash confirmation: a YYYY-MM-DD date (UTC day) or an ISO date-time with offset.",
            schema: { type: "string" },
          },
          {
            name: "to",
            in: "query",
            description:
              "Upper bound on cash confirmation: a YYYY-MM-DD date covers that whole UTC day; an ISO date-time with offset is exclusive.",
            schema: { type: "string" },
          },
          {
            name: "limit",
            in: "query",
            schema: { type: "integer", minimum: 1, maximum: 100, default: 50 },
          },
          {
            name: "offset",
            in: "query",
            schema: { type: "integer", minimum: 0, maximum: 100000, default: 0 },
          },
        ],
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
    },
    "/api/v1/admin/exports/bookings.csv": {
      get: {
        summary: "Export bookings CSV (admin)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
    },
    "/api/v1/admin/exports/merchants.csv": {
      get: {
        summary: "Export merchants CSV (admin)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
    },
    "/api/v1/admin/exports/disputes.csv": {
      get: {
        summary: "Export disputes CSV (admin)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
    },
    "/api/v1/admin/exports/audit-log.csv": {
      get: {
        summary: "Export audit log CSV (admin)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
    },
    "/api/v1/merchant/exports/bookings.csv": {
      get: {
        summary: "Export own bookings CSV (merchant)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
    },
    "/api/v1/merchant/exports/earnings.csv": {
      get: {
        summary: "Export own earnings CSV (merchant)",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Error." },
          "401": { description: "Error." },
          "403": { description: "Error." },
          "404": { description: "Error." },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      sessionCookie: {
        type: "apiKey",
        in: "cookie",
        name: "__Host-fixhub24_session",
        description:
          "HttpOnly session cookie set by POST /api/v1/auth/verify (SameSite=Lax, Path=/, 14-day Max-Age; Secure in production). Production uses the __Host- prefixed name shown here; non-production uses fixhub24_session. Both this cookie and csrfCookie must be presented on every authenticated request.",
      },
      csrfCookie: {
        type: "apiKey",
        in: "cookie",
        name: "__Host-fixhub24_csrf",
        description:
          "CSRF cookie set alongside the session cookie (not HttpOnly, SameSite=Lax, Path=/, 14-day Max-Age; Secure in production). Production uses the __Host- prefixed name shown here; non-production uses fixhub24_csrf. Required on every authenticated request, including safe methods.",
      },
      csrfHeader: {
        type: "apiKey",
        in: "header",
        name: "X-CSRF-Token",
        description:
          "Must echo the csrfCookie value on unsafe methods (anything other than GET/HEAD). Missing or mismatched values return 403 CSRF_FAILED without clearing the session. Not required on GET/HEAD.",
      },
      metricsBearer: {
        type: "http",
        scheme: "bearer",
        description:
          "Operator metrics token (FIXHUB24_METRICS_TOKEN) for GET /metrics only. When the token is not configured the endpoint returns 404.",
      },
    },
    schemas: {
      CustomerDataExport: {
        type: "object",
        additionalProperties: false,
        description:
          "Own-data export from exportData in api/customer-data.ts. Section rows keep their database column names; profile keys are camelCase. Secrets, other users' identifiers and quote hashes are never selected.",
        properties: {
          exportedAt: { type: "string", format: "date-time" },
          formatVersion: { const: 2 },
          profile: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              email: { type: "string", format: "email", maxLength: 254 },
              displayName: { type: ["string", "null"], maxLength: 80 },
              locale: { type: "string", enum: ["en-IN", "te-IN"] },
              status: {
                type: "string",
                enum: ["active", "suspended", "deletion_pending", "deleted"],
              },
              emailVerifiedAt: { type: ["string", "null"], format: "date-time" },
              createdAt: { type: "string", format: "date-time" },
              updatedAt: { type: "string", format: "date-time" },
              roles: { type: "array", items: { $ref: "#/components/schemas/Role" } },
            },
            required: [
              "id",
              "email",
              "displayName",
              "locale",
              "status",
              "emailVerifiedAt",
              "createdAt",
              "updatedAt",
              "roles",
            ],
          },
          addresses: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              description: "Own addresses, including soft-deleted ones (deleted_at set).",
              properties: {
                id: { type: "string", format: "uuid" },
                label: { type: "string" },
                address: { type: "string" },
                locality: { type: "string" },
                latitude: { type: ["number", "null"], minimum: -90, maximum: 90 },
                longitude: { type: ["number", "null"], minimum: -180, maximum: 180 },
                created_at: { type: "string", format: "date-time" },
                updated_at: { type: "string", format: "date-time" },
                deleted_at: { type: ["string", "null"], format: "date-time" },
              },
              required: [
                "id",
                "label",
                "address",
                "locality",
                "latitude",
                "longitude",
                "created_at",
                "updated_at",
                "deleted_at",
              ],
            },
          },
          bookings: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                id: { type: "string", format: "uuid" },
                service_id: { type: "string", format: "uuid" },
                service_slug: { type: "string" },
                service_name: { type: "string" },
                service_category: { $ref: "#/components/schemas/ServiceCategory" },
                address_id: { type: "string", format: "uuid" },
                business_name: { type: ["string", "null"] },
                status: { $ref: "#/components/schemas/BookingStatus" },
                scheduled_at: { type: ["string", "null"], format: "date-time" },
                customer_note: { type: "string", maxLength: 2000 },
                visit_price_paise: { type: "integer", minimum: 0, maximum: 100000000 },
                labor_estimate_paise: { type: "integer", minimum: 0, maximum: 100000000 },
                parts_estimate_paise: {
                  type: ["integer", "null"],
                  minimum: 0,
                  maximum: 100000000,
                },
                currency: { const: "INR" },
                payment_method: { const: "cash_on_completion" },
                customer_quote_accepted_at: { type: ["string", "null"], format: "date-time" },
                cancelled_at: { type: ["string", "null"], format: "date-time" },
                cancellation_reason: { type: "string", maxLength: 500 },
                reschedule_count: { type: "integer", minimum: 0, maximum: 20 },
                no_show_reported_at: { type: ["string", "null"], format: "date-time" },
                completed_at: { type: ["string", "null"], format: "date-time" },
                created_at: { type: "string", format: "date-time" },
                updated_at: { type: "string", format: "date-time" },
              },
              required: [
                "id",
                "service_id",
                "service_slug",
                "service_name",
                "service_category",
                "address_id",
                "business_name",
                "status",
                "scheduled_at",
                "customer_note",
                "visit_price_paise",
                "labor_estimate_paise",
                "parts_estimate_paise",
                "currency",
                "payment_method",
                "customer_quote_accepted_at",
                "cancelled_at",
                "cancellation_reason",
                "reschedule_count",
                "no_show_reported_at",
                "completed_at",
                "created_at",
                "updated_at",
              ],
            },
          },
          reviews: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                id: { type: "string", format: "uuid" },
                booking_id: { type: "string", format: "uuid" },
                service_name: { type: "string" },
                business_name: { type: ["string", "null"] },
                rating: { type: "integer", minimum: 1, maximum: 5 },
                comment: { type: "string", maxLength: 2000 },
                created_at: { type: "string", format: "date-time" },
              },
              required: [
                "id",
                "booking_id",
                "service_name",
                "business_name",
                "rating",
                "comment",
                "created_at",
              ],
            },
          },
          supportTickets: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                id: { type: "string", format: "uuid" },
                booking_id: { type: ["string", "null"], format: "uuid" },
                subject: { type: "string" },
                description: { type: "string" },
                status: { type: "string", enum: ["open", "in_review", "resolved"] },
                response_text: { type: ["string", "null"] },
                version: { type: "integer", minimum: 0 },
                created_at: { type: "string", format: "date-time" },
                updated_at: { type: "string", format: "date-time" },
                responses: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      id: { type: "string", format: "uuid" },
                      response_text: { type: "string" },
                      status: { type: "string", enum: ["open", "in_review", "resolved"] },
                      version: { type: "integer", minimum: 1 },
                      created_at: { type: "string", format: "date-time" },
                    },
                    required: ["id", "response_text", "status", "version", "created_at"],
                  },
                },
              },
              required: [
                "id",
                "booking_id",
                "subject",
                "description",
                "status",
                "response_text",
                "version",
                "created_at",
                "updated_at",
                "responses",
              ],
            },
          },
          chatMessages: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              description: "Chat messages sent by the exporting customer.",
              properties: {
                id: { type: "string", format: "uuid" },
                booking_id: { type: "string", format: "uuid" },
                sender_role: { type: "string", enum: ["customer", "merchant", "technician"] },
                body: { type: "string" },
                created_at: { type: "string", format: "date-time" },
              },
              required: ["id", "booking_id", "sender_role", "body", "created_at"],
            },
          },
          bookingPhotos: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              description:
                "Photo metadata for the customer's bookings; storage keys are never exported.",
              properties: {
                id: { type: "string", format: "uuid" },
                booking_id: { type: "string", format: "uuid" },
                content_type: {
                  type: "string",
                  enum: ["image/jpeg", "image/png", "image/webp"],
                },
                byte_size: { type: "integer", minimum: 1 },
                original_filename: { type: ["string", "null"] },
                created_at: { type: "string", format: "date-time" },
                uploaded_by_you: { type: "boolean" },
              },
              required: [
                "id",
                "booking_id",
                "content_type",
                "byte_size",
                "original_filename",
                "created_at",
                "uploaded_by_you",
              ],
            },
          },
          favouriteMerchants: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                merchant_id: { type: "string", format: "uuid" },
                business_name: { type: "string" },
                created_at: { type: "string", format: "date-time" },
              },
              required: ["merchant_id", "business_name", "created_at"],
            },
          },
          favouriteServices: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                service_id: { type: "string", format: "uuid" },
                service_slug: { type: "string" },
                service_name: { type: "string" },
                created_at: { type: "string", format: "date-time" },
              },
              required: ["service_id", "service_slug", "service_name", "created_at"],
            },
          },
          notifications: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                id: { type: "string", format: "uuid" },
                event_type: { type: "string" },
                title: { type: "string" },
                body: { type: "string" },
                booking_id: { type: ["string", "null"], format: "uuid" },
                read_at: { type: ["string", "null"], format: "date-time" },
                created_at: { type: "string", format: "date-time" },
              },
              required: [
                "id",
                "event_type",
                "title",
                "body",
                "booking_id",
                "read_at",
                "created_at",
              ],
            },
          },
          disputes: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              description: "Disputes raised by the exporting customer.",
              properties: {
                id: { type: "string", format: "uuid" },
                booking_id: { type: "string", format: "uuid" },
                category: { type: "string" },
                description: { type: "string" },
                status: {
                  type: "string",
                  enum: ["open", "in_review", "resolved", "rejected"],
                },
                resolution: { type: "string" },
                resolved_at: { type: ["string", "null"], format: "date-time" },
                created_at: { type: "string", format: "date-time" },
                updated_at: { type: "string", format: "date-time" },
              },
              required: [
                "id",
                "booking_id",
                "category",
                "description",
                "status",
                "resolution",
                "resolved_at",
                "created_at",
                "updated_at",
              ],
            },
          },
          whatsappContact: {
            type: ["object", "null"],
            additionalProperties: false,
            description:
              "Masked WhatsApp contact state; the number itself and encrypted material are never exported.",
            properties: {
              phone_last_four: { type: "string", pattern: "^[0-9]{4}$" },
              phone_verified_at: { type: ["string", "null"], format: "date-time" },
              consent_granted_at: { type: "string", format: "date-time" },
              consent_policy_version: { type: "string" },
              consent_revoked_at: { type: ["string", "null"], format: "date-time" },
              updated_at: { type: "string", format: "date-time" },
            },
            required: [
              "phone_last_four",
              "phone_verified_at",
              "consent_granted_at",
              "consent_policy_version",
              "consent_revoked_at",
              "updated_at",
            ],
          },
        },
        required: [
          "exportedAt",
          "formatVersion",
          "profile",
          "addresses",
          "bookings",
          "reviews",
          "supportTickets",
          "chatMessages",
          "bookingPhotos",
          "favouriteMerchants",
          "favouriteServices",
          "notifications",
          "disputes",
          "whatsappContact",
        ],
      },
      RebookInput: {
        type: "object",
        additionalProperties: false,
        description:
          "All fields optional (send {} to clone the source booking as-is). scheduledAt is an alias for scheduledFor; if both are sent they must be the same instant. The scheduled time must be at least ten minutes ahead and within ninety days (refinements in api/customer-data.ts). Requires an Idempotency-Key header.",
        properties: {
          scheduledFor: { type: "string", format: "date-time" },
          scheduledAt: { type: "string", format: "date-time" },
          note: { type: "string", maxLength: 2000 },
          addressId: { type: "string", format: "uuid" },
        },
      },
      RebookResponse: {
        type: "object",
        additionalProperties: false,
        description:
          "New booking created by rebook in api/customer-data.ts; an identical idempotent retry returns the same body with 200 instead of 201.",
        properties: {
          booking: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              sourceBookingId: { type: "string", format: "uuid" },
              serviceId: { type: "string", format: "uuid" },
              serviceName: { type: "string" },
              addressId: { type: "string", format: "uuid" },
              scheduledAt: { type: ["string", "null"], format: "date-time" },
              status: { const: "offered" },
              paymentMethod: { const: "cash_on_completion" },
              currency: { const: "INR" },
              estimate: {
                type: "object",
                additionalProperties: false,
                properties: {
                  visitPaise: { type: "integer", minimum: 0, maximum: 100000000 },
                  laborFromPaise: { type: "integer", minimum: 0, maximum: 100000000 },
                  totalFromPaise: { type: "integer", minimum: 0 },
                },
                required: ["visitPaise", "laborFromPaise", "totalFromPaise"],
              },
              eligibleProviderCandidates: { type: "integer", minimum: 1 },
              notificationStatus: { const: "not_dispatched" },
              notice: { type: "string" },
              createdAt: { type: "string", format: "date-time" },
            },
            required: [
              "id",
              "sourceBookingId",
              "serviceId",
              "serviceName",
              "addressId",
              "scheduledAt",
              "status",
              "paymentMethod",
              "currency",
              "estimate",
              "eligibleProviderCandidates",
              "notificationStatus",
              "notice",
              "createdAt",
            ],
          },
        },
        required: ["booking"],
      },
      RatingSummary: {
        type: "object",
        additionalProperties: false,
        description:
          "Aggregate of reviews on completed bookings. average is null (never 0) until a real review exists.",
        properties: {
          average: { type: ["number", "null"], minimum: 1, maximum: 5 },
          count: { type: "integer", minimum: 0 },
        },
        required: ["average", "count"],
      },
      FavouriteMerchant: {
        type: "object",
        additionalProperties: false,
        properties: {
          kind: { const: "merchant" },
          merchantId: { type: "string", format: "uuid" },
          businessName: { type: "string" },
          verificationStatus: {
            type: "string",
            enum: ["pending", "verified", "rejected", "suspended"],
          },
          acceptingJobs: { type: "boolean" },
          serviceRadiusKm: { type: "number", minimum: 0.5, maximum: 100 },
          rating: { $ref: "#/components/schemas/RatingSummary" },
          favouritedAt: { type: "string", format: "date-time" },
        },
        required: [
          "kind",
          "merchantId",
          "businessName",
          "verificationStatus",
          "acceptingJobs",
          "serviceRadiusKm",
          "rating",
          "favouritedAt",
        ],
      },
      FavouriteService: {
        type: "object",
        additionalProperties: false,
        properties: {
          kind: { const: "service" },
          serviceId: { type: "string", format: "uuid" },
          slug: { type: "string" },
          name: { type: "string" },
          category: { $ref: "#/components/schemas/ServiceCategory" },
          description: { type: "string" },
          active: { type: "boolean" },
          favouritedAt: { type: "string", format: "date-time" },
        },
        required: [
          "kind",
          "serviceId",
          "slug",
          "name",
          "category",
          "description",
          "active",
          "favouritedAt",
        ],
      },
      FavouritePage: {
        type: "object",
        additionalProperties: false,
        description:
          "One kind per page, selected by the kind query parameter (merchant by default) in api/favourites.ts.",
        properties: {
          items: {
            type: "array",
            items: {
              anyOf: [
                { $ref: "#/components/schemas/FavouriteMerchant" },
                { $ref: "#/components/schemas/FavouriteService" },
              ],
            },
          },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      FavouriteMutationResponse: {
        type: "object",
        additionalProperties: false,
        description:
          "Add-favourite result from api/favourites.ts: 201 with created true for a new bookmark, 200 with created false for an existing one.",
        properties: {
          item: {
            anyOf: [
              {
                type: "object",
                additionalProperties: false,
                properties: {
                  kind: { const: "merchant" },
                  merchantId: { type: "string", format: "uuid" },
                  favouritedAt: { type: "string", format: "date-time" },
                },
                required: ["kind", "merchantId", "favouritedAt"],
              },
              {
                type: "object",
                additionalProperties: false,
                properties: {
                  kind: { const: "service" },
                  serviceId: { type: "string", format: "uuid" },
                  favouritedAt: { type: "string", format: "date-time" },
                },
                required: ["kind", "serviceId", "favouritedAt"],
              },
            ],
          },
          created: { type: "boolean" },
        },
        required: ["item", "created"],
      },
      FavouriteRemovalResponse: {
        type: "object",
        additionalProperties: false,
        description:
          "Remove-favourite result from api/favourites.ts. Idempotent: deleted is false when no bookmark existed.",
        properties: {
          item: {
            anyOf: [
              {
                type: "object",
                additionalProperties: false,
                properties: {
                  kind: { const: "merchant" },
                  merchantId: { type: "string", format: "uuid" },
                  deleted: { type: "boolean" },
                },
                required: ["kind", "merchantId", "deleted"],
              },
              {
                type: "object",
                additionalProperties: false,
                properties: {
                  kind: { const: "service" },
                  serviceId: { type: "string", format: "uuid" },
                  deleted: { type: "boolean" },
                },
                required: ["kind", "serviceId", "deleted"],
              },
            ],
          },
        },
        required: ["item"],
      },
      BookingChatMessage: {
        type: "object",
        additionalProperties: false,
        description:
          "Chat message view from api/chat.ts. Sender identity stays private: only senderRole and mine are exposed.",
        properties: {
          id: { type: "string", format: "uuid" },
          bookingId: { type: "string", format: "uuid" },
          senderRole: { type: "string", enum: ["customer", "merchant", "technician"] },
          mine: { type: "boolean" },
          body: { type: "string", minLength: 1, maxLength: 2000 },
          createdAt: { type: "string", format: "date-time" },
        },
        required: ["id", "bookingId", "senderRole", "mine", "body", "createdAt"],
      },
      BookingChatPage: {
        type: "object",
        additionalProperties: false,
        description: "Oldest-first message page from api/chat.ts.",
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/BookingChatMessage" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
          bookingStatus: { $ref: "#/components/schemas/BookingStatus" },
          canSend: { type: "boolean" },
        },
        required: ["items", "pagination", "bookingStatus", "canSend"],
      },
      BookingChatMessageInput: {
        type: "object",
        additionalProperties: false,
        properties: {
          body: { type: "string", minLength: 1, maxLength: 2000 },
        },
        required: ["body"],
      },
      BookingChatMessageResponse: {
        type: "object",
        additionalProperties: false,
        properties: { item: { $ref: "#/components/schemas/BookingChatMessage" } },
        required: ["item"],
      },
      ChatReadResponse: {
        type: "object",
        additionalProperties: false,
        description:
          "Mark-read result from api/chat.ts; unreadCount is counted after the read upsert, so it is not hard-coded to zero.",
        properties: {
          bookingId: { type: "string", format: "uuid" },
          readAt: { type: "string", format: "date-time" },
          unreadCount: { type: "integer", minimum: 0 },
        },
        required: ["bookingId", "readAt", "unreadCount"],
      },
      BookingChatUnreadResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          bookingId: { type: "string", format: "uuid" },
          unreadCount: { type: "integer", minimum: 0 },
        },
        required: ["bookingId", "unreadCount"],
      },
      ChatUnreadResponse: {
        type: "object",
        additionalProperties: false,
        description: "Total unread count across every booking the actor participates in.",
        properties: {
          unreadCount: { type: "integer", minimum: 0 },
        },
        required: ["unreadCount"],
      },
      BookingPhoto: {
        type: "object",
        additionalProperties: false,
        description: "Photo metadata view from api/photos.ts; image bytes are never inlined.",
        properties: {
          id: { type: "string", format: "uuid" },
          bookingId: { type: "string", format: "uuid" },
          uploadedBy: { type: "string", format: "uuid" },
          contentType: { type: "string", enum: ["image/jpeg", "image/png", "image/webp"] },
          byteSize: { type: "integer", minimum: 1, maximum: 5242880 },
          fileName: { type: ["string", "null"], maxLength: 120 },
          createdAt: { type: "string", format: "date-time" },
          downloadPath: {
            type: "string",
            pattern: "^/api/v1/bookings/[0-9a-f-]{36}/photos/[0-9a-f-]{36}$",
          },
        },
        required: [
          "id",
          "bookingId",
          "uploadedBy",
          "contentType",
          "byteSize",
          "fileName",
          "createdAt",
          "downloadPath",
        ],
      },
      BookingPhotoPage: {
        type: "object",
        additionalProperties: false,
        description: "All photo metadata for the booking (not paginated), oldest first.",
        properties: {
          items: {
            type: "array",
            maxItems: 10,
            items: { $ref: "#/components/schemas/BookingPhoto" },
          },
          maxPhotosPerBooking: { const: 10 },
          maxPhotoBytes: { const: 5242880 },
        },
        required: ["items", "maxPhotosPerBooking", "maxPhotoBytes"],
      },
      BookingPhotoUploadInput: {
        type: "object",
        additionalProperties: false,
        description:
          "Base64 photo upload from api/photos.ts. contentBase64 may carry a data: URL prefix; the decoded photo must be at most 5 MiB and its real type (from magic bytes) must match any declared contentType. Embedded image metadata is stripped before storage.",
        properties: {
          contentBase64: { type: "string", minLength: 4, maxLength: 7200000 },
          contentType: { type: "string", enum: ["image/jpeg", "image/png", "image/webp"] },
          fileName: { type: "string", maxLength: 255 },
        },
        required: ["contentBase64"],
      },
      BookingPhotoResponse: {
        type: "object",
        additionalProperties: false,
        properties: { item: { $ref: "#/components/schemas/BookingPhoto" } },
        required: ["item"],
      },
      BookingPhotoDeletedResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          item: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              bookingId: { type: "string", format: "uuid" },
              deleted: { const: true },
            },
            required: ["id", "bookingId", "deleted"],
          },
        },
        required: ["item"],
      },
      PushStatusResponse: {
        type: "object",
        additionalProperties: false,
        description:
          "Web push status from api/push.ts when VAPID keys are configured. When push is not configured the handler answers 503 with enabled false, publicKey null and the standard error envelope.",
        properties: {
          enabled: { const: true },
          publicKey: { type: "string", pattern: "^[A-Za-z0-9_-]{87}$" },
        },
        required: ["enabled", "publicKey"],
      },
      PushSubscriptionSummary: {
        type: "object",
        additionalProperties: false,
        description:
          "Own-device summary from api/push.ts. The endpoint itself is a capability and is never returned; only its host is.",
        properties: {
          id: { type: "string", format: "uuid" },
          endpointHost: { type: ["string", "null"] },
          expirationTime: { type: ["string", "null"], format: "date-time" },
          userAgent: { type: ["string", "null"], maxLength: 256 },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
          lastSuccessAt: { type: ["string", "null"], format: "date-time" },
        },
        required: [
          "id",
          "endpointHost",
          "expirationTime",
          "userAgent",
          "createdAt",
          "updatedAt",
          "lastSuccessAt",
        ],
      },
      PushSubscriptionPage: {
        type: "object",
        additionalProperties: false,
        description: "Own push subscriptions, newest first (not paginated).",
        properties: {
          enabled: { type: "boolean" },
          items: {
            type: "array",
            maxItems: 10,
            items: { $ref: "#/components/schemas/PushSubscriptionSummary" },
          },
        },
        required: ["enabled", "items"],
      },
      PushSubscriptionInput: {
        type: "object",
        description:
          "PushSubscription.toJSON() body validated in api/push.ts. endpoint must be an https URL on an allowlisted push service (FCM, Apple, Mozilla or Windows) with no credentials or non-default port; keys.p256dh must be a base64url uncompressed P-256 point and keys.auth a base64url secret of 16-64 bytes. Unknown fields are ignored by the handler.",
        properties: {
          endpoint: { type: "string", format: "uri", minLength: 12, maxLength: 2048 },
          expirationTime: { type: ["integer", "null"], minimum: 0 },
          keys: {
            type: "object",
            properties: {
              p256dh: { type: "string", pattern: "^[A-Za-z0-9_-]{87}$" },
              auth: { type: "string", minLength: 22, maxLength: 86 },
            },
            required: ["p256dh", "auth"],
          },
        },
        required: ["endpoint", "keys"],
      },
      PushSubscriptionResponse: {
        type: "object",
        additionalProperties: false,
        description:
          "Subscribe result from api/push.ts: 201 with created true for a new device, 200 with created false when an existing subscription was refreshed.",
        properties: {
          item: {
            type: "object",
            additionalProperties: false,
            properties: { id: { type: "string", format: "uuid" } },
            required: ["id"],
          },
          created: { type: "boolean" },
        },
        required: ["item", "created"],
      },
      PushUnsubscribeInput: {
        type: "object",
        description:
          "Exactly one of endpoint or id (handler refinement in api/push.ts). Unknown fields are ignored by the handler.",
        properties: {
          endpoint: { type: "string", format: "uri", minLength: 12, maxLength: 2048 },
          id: { type: "string", format: "uuid" },
        },
        anyOf: [
          { required: ["endpoint"], not: { required: ["id"] } },
          { required: ["id"], not: { required: ["endpoint"] } },
        ],
      },
      PushUnsubscribeResponse: {
        type: "object",
        additionalProperties: false,
        description:
          "Unsubscribe result from api/push.ts. Idempotent: deleted is false when no own subscription matched.",
        properties: {
          deleted: { type: "boolean" },
        },
        required: ["deleted"],
      },
      MerchantCapacityInput: {
        type: "object",
        additionalProperties: false,
        minProperties: 1,
        description:
          "At least one limit must be sent, and the merged daily limit must not be below the concurrent limit (handler checks in api/capacity.ts).",
        properties: {
          maxConcurrentBookings: { type: "integer", minimum: 1, maximum: 50 },
          maxDailyBookings: { type: "integer", minimum: 1, maximum: 200 },
        },
      },
      MerchantCapacityResponse: {
        type: "object",
        additionalProperties: false,
        description:
          "Own slot capacity and current usage from api/capacity.ts; the daily count is for the current Asia/Kolkata service day.",
        properties: {
          capacity: {
            type: "object",
            additionalProperties: false,
            properties: {
              maxConcurrentBookings: { type: "integer", minimum: 1, maximum: 50 },
              maxDailyBookings: { type: "integer", minimum: 1, maximum: 200 },
              activeBookings: { type: "integer", minimum: 0 },
              dayBookings: { type: "integer", minimum: 0 },
              remainingConcurrent: { type: "integer", minimum: 0 },
              remainingDaily: { type: "integer", minimum: 0 },
              hasCapacity: { type: "boolean" },
            },
            required: [
              "maxConcurrentBookings",
              "maxDailyBookings",
              "activeBookings",
              "dayBookings",
              "remainingConcurrent",
              "remainingDaily",
              "hasCapacity",
            ],
          },
        },
        required: ["capacity"],
      },
      ProviderService: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          slug: { type: "string" },
          name: { type: "string" },
          category: { $ref: "#/components/schemas/ServiceCategory" },
          description: { type: "string" },
          visitPricePaise: { type: "integer", minimum: 0, maximum: 100000000 },
          laborFromPaise: { type: "integer", minimum: 0, maximum: 100000000 },
        },
        required: [
          "id",
          "slug",
          "name",
          "category",
          "description",
          "visitPricePaise",
          "laborFromPaise",
        ],
      },
      ProviderProfile: {
        type: "object",
        additionalProperties: false,
        description:
          "Public profile of a verified merchant from api/provider-profiles.ts. Contact details and precise coordinates are never selected.",
        properties: {
          id: { type: "string", format: "uuid" },
          businessName: { type: "string" },
          acceptingJobs: { type: "boolean" },
          coverage: {
            type: "object",
            additionalProperties: false,
            properties: {
              serviceRadiusKm: { type: "number", minimum: 0.5, maximum: 100 },
            },
            required: ["serviceRadiusKm"],
          },
          services: { type: "array", items: { $ref: "#/components/schemas/ProviderService" } },
          rating: { $ref: "#/components/schemas/RatingSummary" },
          currency: { const: "INR" },
        },
        required: [
          "id",
          "businessName",
          "acceptingJobs",
          "coverage",
          "services",
          "rating",
          "currency",
        ],
      },
      ProviderProfileDetail: {
        type: "object",
        additionalProperties: false,
        description:
          "Single public provider profile from api/provider-profiles.ts; rating additionally carries the star distribution.",
        properties: {
          id: { type: "string", format: "uuid" },
          businessName: { type: "string" },
          acceptingJobs: { type: "boolean" },
          coverage: {
            type: "object",
            additionalProperties: false,
            properties: {
              serviceRadiusKm: { type: "number", minimum: 0.5, maximum: 100 },
            },
            required: ["serviceRadiusKm"],
          },
          services: { type: "array", items: { $ref: "#/components/schemas/ProviderService" } },
          rating: {
            type: "object",
            additionalProperties: false,
            properties: {
              average: { type: ["number", "null"], minimum: 1, maximum: 5 },
              count: { type: "integer", minimum: 0 },
              distribution: {
                type: "object",
                additionalProperties: false,
                properties: {
                  "1": { type: "integer", minimum: 0 },
                  "2": { type: "integer", minimum: 0 },
                  "3": { type: "integer", minimum: 0 },
                  "4": { type: "integer", minimum: 0 },
                  "5": { type: "integer", minimum: 0 },
                },
                required: ["1", "2", "3", "4", "5"],
              },
            },
            required: ["average", "count", "distribution"],
          },
          currency: { const: "INR" },
        },
        required: [
          "id",
          "businessName",
          "acceptingJobs",
          "coverage",
          "services",
          "rating",
          "currency",
        ],
      },
      ProviderProfilePage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/ProviderProfile" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      ProviderProfileResponse: {
        type: "object",
        additionalProperties: false,
        properties: { item: { $ref: "#/components/schemas/ProviderProfileDetail" } },
        required: ["item"],
      },
      MerchantEarningEntry: {
        type: "object",
        additionalProperties: false,
        description:
          "One cash-confirmed earning from api/earnings.ts. Gross is the recorded cash amount; pilot commission is 0%, so net equals gross.",
        properties: {
          bookingId: { type: "string", format: "uuid" },
          paymentId: { type: "string", format: "uuid" },
          serviceName: { type: "string" },
          serviceCategory: { $ref: "#/components/schemas/ServiceCategory" },
          completedAt: { type: ["string", "null"], format: "date-time" },
          customerConfirmedAt: { type: "string", format: "date-time" },
          cashConfirmedAt: { type: "string", format: "date-time" },
          paymentMethod: { const: "cash" },
          paymentStatus: { const: "confirmed" },
          currency: { const: "INR" },
          grossPaise: { type: "integer", minimum: 0, maximum: 200000000 },
          commissionRateBps: { const: 0 },
          commissionPaise: { const: 0 },
          netPaise: { type: "integer", minimum: 0 },
          invoiceNumber: { type: ["string", "null"], pattern: "^INV-[0-9]{4}-[0-9]{6,}$" },
          invoiceTotalPaise: { type: ["integer", "null"], minimum: 0, maximum: 200000000 },
        },
        required: [
          "bookingId",
          "paymentId",
          "serviceName",
          "serviceCategory",
          "completedAt",
          "customerConfirmedAt",
          "cashConfirmedAt",
          "paymentMethod",
          "paymentStatus",
          "currency",
          "grossPaise",
          "commissionRateBps",
          "commissionPaise",
          "netPaise",
          "invoiceNumber",
          "invoiceTotalPaise",
        ],
      },
      MerchantEarningsResponse: {
        type: "object",
        additionalProperties: false,
        description:
          "Merchant earnings page from api/earnings.ts, newest cash confirmation first. Totals cover the whole filtered range, not just the page; range echoes the applied bounds (a date-only to bound is echoed as the exclusive next UTC day).",
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/MerchantEarningEntry" } },
          totals: {
            type: "object",
            additionalProperties: false,
            properties: {
              entries: { type: "integer", minimum: 0 },
              grossPaise: { type: "integer", minimum: 0 },
              commissionPaise: { const: 0 },
              netPaise: { type: "integer", minimum: 0 },
              currency: { const: "INR" },
              commissionRateBps: { const: 0 },
            },
            required: [
              "entries",
              "grossPaise",
              "commissionPaise",
              "netPaise",
              "currency",
              "commissionRateBps",
            ],
          },
          range: {
            type: "object",
            additionalProperties: false,
            properties: {
              from: { type: ["string", "null"], format: "date-time" },
              to: { type: ["string", "null"], format: "date-time" },
            },
            required: ["from", "to"],
          },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "totals", "range", "pagination"],
      },
      CsvExport: { type: "string" },
      SupportRequestInput: {
        type: "object",
        additionalProperties: false,
        required: ["subject", "message"],
        properties: {
          subject: { type: "string", minLength: 3, maxLength: 120 },
          message: { type: "string", minLength: 10, maxLength: 2000 },
          bookingId: { type: "string", format: "uuid" },
        },
      },
      SupportReplyInput: {
        type: "object",
        additionalProperties: false,
        required: ["response", "status", "expectedVersion"],
        properties: {
          response: { type: "string", minLength: 5, maxLength: 2000 },
          status: { type: "string", enum: ["open", "in_review", "resolved"] },
          expectedVersion: { type: "integer", minimum: 0, maximum: 2147483646 },
        },
      },
      SupportTicket: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "booking_id",
          "subject",
          "description",
          "status",
          "response_text",
          "version",
          "created_at",
          "updated_at",
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          booking_id: { type: ["string", "null"], format: "uuid" },
          subject: { type: "string" },
          description: { type: "string" },
          status: { type: "string", enum: ["open", "in_review", "resolved"] },
          response_text: { type: ["string", "null"] },
          version: { type: "integer", minimum: 0 },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
        },
      },
      SupportPage: {
        type: "object",
        required: ["items", "nextCursor"],
        properties: {
          items: {
            type: "array",
            maxItems: 25,
            items: { $ref: "#/components/schemas/SupportTicket" },
          },
          nextCursor: { type: ["string", "null"] },
        },
      },
      ApiError: {
        type: "object",
        additionalProperties: false,
        required: ["error", "requestId"],
        description:
          "Every JSON error body. The requestId is added by the error-envelope middleware in api/app.ts when a handler did not set it. issues is present only on some validation failures (marketplace handlers).",
        properties: {
          error: {
            type: "object",
            additionalProperties: false,
            required: ["code", "message"],
            properties: {
              code: { type: "string", minLength: 1 },
              message: { type: "string", minLength: 1 },
            },
          },
          requestId: { type: "string", format: "uuid" },
          issues: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["path", "code"],
              properties: {
                path: {
                  type: "array",
                  items: { type: ["string", "integer"] },
                },
                code: { type: "string" },
              },
            },
          },
        },
      },
      AuthenticatedSession: {
        type: "object",
        required: ["authenticated", "subjectId", "roles"],
        properties: {
          authenticated: { const: true },
          subjectId: { type: "string", format: "uuid" },
          roles: {
            type: "array",
            items: { $ref: "#/components/schemas/Role" },
          },
        },
      },
      CustomerAddressInput: {
        type: "object",
        required: ["label", "address", "locality"],
        additionalProperties: false,
        dependentRequired: { latitude: ["longitude"], longitude: ["latitude"] },
        properties: {
          label: { type: "string", minLength: 1, maxLength: 40 },
          address: { type: "string", minLength: 5, maxLength: 500 },
          locality: { type: "string", minLength: 2, maxLength: 120 },
          latitude: { type: "number", minimum: -90, maximum: 90 },
          longitude: { type: "number", minimum: -180, maximum: 180 },
        },
      },
      CustomerAddress: {
        type: "object",
        required: ["id", "label", "address", "locality", "latitude", "longitude"],
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          label: { type: "string" },
          address: { type: "string" },
          locality: { type: "string" },
          latitude: { type: ["number", "null"], minimum: -90, maximum: 90 },
          longitude: { type: ["number", "null"], minimum: -180, maximum: 180 },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
        },
      },
      CustomerAddressItemResponse: {
        type: "object",
        additionalProperties: false,
        required: ["item"],
        properties: { item: { $ref: "#/components/schemas/CustomerAddress" } },
      },
      CustomerBookingInput: {
        type: "object",
        required: ["serviceId", "addressId"],
        additionalProperties: false,
        properties: {
          serviceId: { type: "string", format: "uuid" },
          addressId: { type: "string", format: "uuid" },
          scheduledAt: { type: "string", format: "date-time" },
          note: { type: "string", maxLength: 2000 },
        },
      },
      Role: { type: "string", enum: ["customer", "merchant", "technician", "support", "admin"] },
      ServiceCategory: { type: "string", enum: ["electrician", "plumbing", "ac", "appliance"] },
      BookingStatus: {
        type: "string",
        enum: [
          "requested",
          "offered",
          "accepted",
          "scheduled",
          "in_progress",
          "completed",
          "cancelled",
          "disputed",
        ],
      },
      Pagination: {
        type: "object",
        additionalProperties: false,
        properties: {
          limit: { type: "integer", minimum: 1, maximum: 100 },
          offset: { type: "integer", minimum: 0, maximum: 100000 },
          total: { type: "integer", minimum: 0 },
        },
        required: ["limit", "offset", "total"],
      },
      AuthCodeRequest: {
        type: "object",
        additionalProperties: false,
        properties: { email: { type: "string", format: "email", maxLength: 254 } },
        required: ["email"],
      },
      AuthVerifyRequest: {
        type: "object",
        additionalProperties: false,
        properties: {
          email: { type: "string", format: "email", maxLength: 254 },
          code: { type: "string", pattern: "^[0-9]{6}$" },
        },
        required: ["email", "code"],
      },
      AuthCodeAccepted: {
        type: "object",
        additionalProperties: false,
        properties: { message: { type: "string" } },
        required: ["message"],
      },
      AuthSessionCreated: {
        type: "object",
        additionalProperties: false,
        properties: {
          authenticated: { const: true },
          roles: { type: "array", items: { $ref: "#/components/schemas/Role" } },
        },
        required: ["authenticated", "roles"],
      },
      AccountDeletionAccepted: {
        type: "object",
        additionalProperties: false,
        properties: {
          requestId: { type: "string", format: "uuid" },
          status: { type: "string", enum: ["requested", "under_review"] },
          message: { type: "string" },
        },
        required: ["requestId", "status", "message"],
      },
      ProfileInput: {
        type: "object",
        additionalProperties: false,
        minProperties: 1,
        properties: {
          displayName: { type: ["string", "null"], minLength: 1, maxLength: 80 },
          locale: { type: "string", enum: ["en-IN", "te-IN"] },
        },
      },
      CustomerProfile: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          email: { type: "string", format: "email" },
          displayName: { type: ["string", "null"] },
          locale: { type: "string", enum: ["en-IN", "te-IN"] },
          status: { type: "string", enum: ["active", "suspended", "deletion_pending", "deleted"] },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
        required: ["id", "email", "displayName", "locale", "status", "createdAt", "updatedAt"],
      },
      ProfileResponse: {
        type: "object",
        additionalProperties: false,
        properties: { profile: { $ref: "#/components/schemas/CustomerProfile" } },
        required: ["profile"],
      },
      Service: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          slug: { type: "string" },
          name: { type: "string" },
          category: { $ref: "#/components/schemas/ServiceCategory" },
          description: { type: "string" },
        },
        required: ["id", "slug", "name", "category", "description"],
      },
      ServicePage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/Service" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      PricingPreview: {
        type: "object",
        additionalProperties: false,
        properties: {
          available: { type: "boolean" },
          currency: { const: "INR" },
          paymentMethod: { const: "cash_on_completion" },
          minTotalPaise: { type: ["integer", "null"] },
          maxTotalPaise: { type: ["integer", "null"] },
          partsIncluded: { const: false },
        },
        required: [
          "available",
          "currency",
          "paymentMethod",
          "minTotalPaise",
          "maxTotalPaise",
          "partsIncluded",
        ],
      },
      CustomerAddressPage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/CustomerAddress" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      AddressPatchInput: {
        type: "object",
        additionalProperties: false,
        minProperties: 1,
        description:
          "latitude/longitude must be sent together and both null clears them (handler refinement; not expressible as plain JSON Schema).",
        properties: {
          label: { type: "string", minLength: 1, maxLength: 40 },
          address: { type: "string", minLength: 5, maxLength: 500 },
          locality: { type: "string", minLength: 2, maxLength: 120 },
          latitude: { type: ["number", "null"], minimum: -90, maximum: 90 },
          longitude: { type: ["number", "null"], minimum: -180, maximum: 180 },
        },
      },
      AddressDeletedResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          item: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              deleted: { const: true },
              referencedByBooking: { type: "boolean" },
            },
            required: ["id", "deleted", "referencedByBooking"],
          },
        },
        required: ["item"],
      },
      BookingCreatedResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          booking: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              serviceId: { type: "string", format: "uuid" },
              serviceName: { type: "string" },
              status: { const: "offered" },
              paymentMethod: { const: "cash_on_completion" },
              currency: { const: "INR" },
              estimate: {
                type: "object",
                additionalProperties: false,
                properties: {
                  visitPaise: { type: "integer", minimum: 0, maximum: 100000000 },
                  laborFromPaise: { type: "integer", minimum: 0, maximum: 100000000 },
                  totalFromPaise: { type: "integer" },
                },
                required: ["visitPaise", "laborFromPaise", "totalFromPaise"],
              },
              eligibleProviderCandidates: { type: "integer", minimum: 1 },
              notificationStatus: { const: "not_dispatched" },
              notice: { type: "string" },
              createdAt: { type: "string", format: "date-time" },
            },
            required: [
              "id",
              "serviceId",
              "serviceName",
              "status",
              "paymentMethod",
              "currency",
              "estimate",
              "eligibleProviderCandidates",
              "notificationStatus",
              "notice",
              "createdAt",
            ],
          },
        },
        required: ["booking"],
      },
      CustomerBookingSummary: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          status: { $ref: "#/components/schemas/BookingStatus" },
          scheduled_at: { type: ["string", "null"], format: "date-time" },
          visit_price_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          labor_estimate_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          parts_estimate_paise: { type: ["integer", "null"], minimum: 0, maximum: 100000000 },
          currency: { const: "INR" },
          payment_method: { const: "cash_on_completion" },
          created_at: { type: "string", format: "date-time" },
          service_name: { type: "string" },
          address_label: { type: "string" },
          locality: { type: "string" },
          business_name: { type: ["string", "null"] },
          customer_rating: { type: ["integer", "null"], minimum: 1, maximum: 5 },
          customer_review: { type: ["string", "null"] },
          technician_id: { type: ["string", "null"], format: "uuid" },
          cancelled_at: { type: ["string", "null"], format: "date-time" },
          cancellation_reason: { type: "string" },
          completed_at: { type: ["string", "null"], format: "date-time" },
        },
        required: [
          "id",
          "status",
          "scheduled_at",
          "visit_price_paise",
          "labor_estimate_paise",
          "parts_estimate_paise",
          "currency",
          "payment_method",
          "created_at",
          "service_name",
          "address_label",
          "locality",
          "business_name",
          "customer_rating",
          "customer_review",
          "technician_id",
          "cancelled_at",
          "cancellation_reason",
          "completed_at",
        ],
      },
      CustomerBookingPage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/CustomerBookingSummary" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      CustomerBookingDetail: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          status: { $ref: "#/components/schemas/BookingStatus" },
          scheduled_at: { type: ["string", "null"], format: "date-time" },
          visit_price_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          labor_estimate_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          parts_estimate_paise: { type: ["integer", "null"], minimum: 0, maximum: 100000000 },
          currency: { const: "INR" },
          payment_method: { const: "cash_on_completion" },
          created_at: { type: "string", format: "date-time" },
          service_name: { type: "string" },
          address_label: { type: "string" },
          locality: { type: "string" },
          business_name: { type: ["string", "null"] },
          customer_rating: { type: ["integer", "null"], minimum: 1, maximum: 5 },
          customer_review: { type: ["string", "null"] },
          technician_id: { type: ["string", "null"], format: "uuid" },
          cancelled_at: { type: ["string", "null"], format: "date-time" },
          cancellation_reason: { type: "string" },
          completed_at: { type: ["string", "null"], format: "date-time" },
          customer_note: { type: "string" },
          address_text: { type: "string" },
          latitude: {
            type: ["string", "null"],
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          longitude: {
            type: ["string", "null"],
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          customer_quote_accepted_at: { type: ["string", "null"], format: "date-time" },
          reschedule_count: { type: "integer", minimum: 0, maximum: 20 },
          no_show_reported_at: { type: ["string", "null"], format: "date-time" },
          quote_version: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" },
          customer_quote_accepted: { type: "boolean" },
        },
        required: [
          "id",
          "status",
          "scheduled_at",
          "visit_price_paise",
          "labor_estimate_paise",
          "parts_estimate_paise",
          "currency",
          "payment_method",
          "created_at",
          "service_name",
          "address_label",
          "locality",
          "business_name",
          "customer_rating",
          "customer_review",
          "technician_id",
          "cancelled_at",
          "cancellation_reason",
          "completed_at",
          "customer_note",
          "address_text",
          "latitude",
          "longitude",
          "customer_quote_accepted_at",
          "reschedule_count",
          "no_show_reported_at",
          "quote_version",
          "customer_quote_accepted",
        ],
      },
      CustomerBookingDetailResponse: {
        type: "object",
        additionalProperties: false,
        properties: { booking: { $ref: "#/components/schemas/CustomerBookingDetail" } },
        required: ["booking"],
      },
      QuoteApprovalResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          quote: {
            type: "object",
            additionalProperties: false,
            properties: {
              bookingId: { type: "string", format: "uuid" },
              visitPricePaise: { type: "integer", minimum: 0, maximum: 100000000 },
              laborEstimatePaise: { type: "integer", minimum: 0, maximum: 100000000 },
              partsEstimatePaise: { type: ["integer", "null"], minimum: 0, maximum: 100000000 },
              currency: { const: "INR" },
              paymentMethod: { const: "cash_on_completion" },
              accepted: { const: true },
            },
            required: [
              "bookingId",
              "visitPricePaise",
              "laborEstimatePaise",
              "partsEstimatePaise",
              "currency",
              "paymentMethod",
              "accepted",
            ],
          },
        },
        required: ["quote"],
      },
      BookingCompletedResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          booking: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              status: { const: "completed" },
              reviewAllowed: { const: true },
            },
            required: ["id", "status", "reviewAllowed"],
          },
        },
        required: ["booking"],
      },
      ReviewCreatedResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          review: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              rating: { type: "integer", minimum: 1, maximum: 5 },
              comment: { type: "string" },
            },
            required: ["id", "rating", "comment"],
          },
        },
        required: ["review"],
      },
      BookingCancelInput: {
        type: "object",
        additionalProperties: false,
        properties: { reason: { type: "string", maxLength: 500, default: "" } },
        required: [],
      },
      BookingCancelledResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          booking: {
            type: "object",
            additionalProperties: false,
            properties: { id: { type: "string", format: "uuid" }, status: { const: "cancelled" } },
            required: ["id", "status"],
          },
        },
        required: ["booking"],
      },
      MerchantBookingCancelledResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          booking: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              status: { type: "string", enum: ["offered", "cancelled"] },
              redispatchedOffers: { type: "integer", minimum: 0 },
            },
            required: ["id", "status", "redispatchedOffers"],
          },
        },
        required: ["booking"],
      },
      RescheduleInput: {
        type: "object",
        additionalProperties: false,
        properties: {
          scheduledAt: {
            type: "string",
            format: "date-time",
            description:
              "At least ten minutes from now and within ninety days (handler refinement).",
          },
        },
        required: ["scheduledAt"],
      },
      BookingRescheduledResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          booking: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              scheduledAt: { type: "string", format: "date-time" },
            },
            required: ["id", "scheduledAt"],
          },
        },
        required: ["booking"],
      },
      NoShowResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          booking: {
            type: "object",
            additionalProperties: false,
            properties: { id: { type: "string", format: "uuid" }, noShowReported: { const: true } },
            required: ["id", "noShowReported"],
          },
        },
        required: ["booking"],
      },
      QuoteInput: {
        type: "object",
        additionalProperties: false,
        description: "visit + labor + parts must not exceed 200000000 paise (handler refinement).",
        required: ["visitPricePaise", "laborEstimatePaise"],
        properties: {
          visitPricePaise: { type: "integer", minimum: 0, maximum: 100000000 },
          laborEstimatePaise: { type: "integer", minimum: 0, maximum: 100000000 },
          partsEstimatePaise: { type: ["integer", "null"], minimum: 0, maximum: 100000000 },
          note: { type: "string", maxLength: 1000, default: "" },
        },
      },
      QuoteCreatedResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          quote: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              bookingId: { type: "string", format: "uuid" },
              visitPricePaise: { type: "integer", minimum: 0, maximum: 100000000 },
              laborEstimatePaise: { type: "integer", minimum: 0, maximum: 100000000 },
              partsEstimatePaise: { type: ["integer", "null"], minimum: 0, maximum: 100000000 },
              currency: { const: "INR" },
              paymentMethod: { const: "cash_on_completion" },
              customerApprovalRequired: { const: true },
            },
            required: [
              "id",
              "bookingId",
              "visitPricePaise",
              "laborEstimatePaise",
              "partsEstimatePaise",
              "currency",
              "paymentMethod",
              "customerApprovalRequired",
            ],
          },
        },
        required: ["quote"],
      },
      CodConfirmationInput: {
        type: "object",
        additionalProperties: false,
        properties: { amountPaidPaise: { type: "integer", minimum: 0, maximum: 200000000 } },
        required: ["amountPaidPaise"],
      },
      CustomerCodResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          payment: {
            type: "object",
            additionalProperties: false,
            properties: {
              bookingId: { type: "string", format: "uuid" },
              method: { const: "cash" },
              amountPaidPaise: { type: "integer", minimum: 0, maximum: 200000000 },
              quotedTotalPaise: { type: "integer" },
              status: { type: "string", enum: ["customer_confirmed", "confirmed", "disputed"] },
            },
            required: ["bookingId", "method", "amountPaidPaise", "quotedTotalPaise", "status"],
          },
        },
        required: ["payment"],
      },
      MerchantCodResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          payment: {
            type: "object",
            additionalProperties: false,
            properties: {
              bookingId: { type: "string", format: "uuid" },
              method: { const: "cash" },
              status: { const: "confirmed" },
            },
            required: ["bookingId", "method", "status"],
          },
        },
        required: ["payment"],
      },
      Invoice: {
        type: "object",
        additionalProperties: false,
        properties: {
          invoice_number: { type: "string", pattern: "^INV-[0-9]{4}-[0-9]{6,}$" },
          visit_price_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          labor_estimate_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          parts_estimate_paise: { type: ["integer", "null"], minimum: 0, maximum: 100000000 },
          total_paise: { type: "integer", minimum: 0, maximum: 200000000 },
          currency: { const: "INR" },
          tax_status: { const: "not_configured" },
          issued_at: { type: "string", format: "date-time" },
          booking_id: { type: "string", format: "uuid" },
          service_name: { type: "string" },
          business_name: { type: ["string", "null"] },
          amount_paid_paise: { type: ["integer", "null"] },
          payment_status: {
            type: ["string", "null"],
            enum: ["customer_confirmed", "confirmed", "disputed", null],
          },
        },
        required: [
          "invoice_number",
          "visit_price_paise",
          "labor_estimate_paise",
          "parts_estimate_paise",
          "total_paise",
          "currency",
          "tax_status",
          "issued_at",
          "booking_id",
          "service_name",
          "business_name",
          "amount_paid_paise",
          "payment_status",
        ],
      },
      InvoiceResponse: {
        type: "object",
        additionalProperties: false,
        properties: { invoice: { $ref: "#/components/schemas/Invoice" } },
        required: ["invoice"],
      },
      AssignTechnicianInput: {
        type: "object",
        additionalProperties: false,
        properties: { technicianId: { type: "string", format: "uuid" } },
        required: ["technicianId"],
      },
      AssignTechnicianResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          booking: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              technician: {
                type: "object",
                additionalProperties: false,
                properties: {
                  id: { type: "string", format: "uuid" },
                  display_name: { type: "string" },
                },
                required: ["id", "display_name"],
              },
            },
            required: ["id", "technician"],
          },
        },
        required: ["booking"],
      },
      MerchantOffer: {
        type: "object",
        additionalProperties: false,
        properties: {
          offer_id: { type: "string", format: "uuid" },
          booking_id: { type: "string", format: "uuid" },
          service_name: { type: "string" },
          category: { $ref: "#/components/schemas/ServiceCategory" },
          scheduled_at: { type: ["string", "null"], format: "date-time" },
          locality: { type: "string" },
          visit_estimate_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          labor_estimate_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          expires_at: { type: ["string", "null"], format: "date-time" },
        },
        required: [
          "offer_id",
          "booking_id",
          "service_name",
          "category",
          "scheduled_at",
          "locality",
          "visit_estimate_paise",
          "labor_estimate_paise",
          "expires_at",
        ],
      },
      MerchantOfferPage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/MerchantOffer" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      OfferResponseResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          offer: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              bookingId: { type: "string", format: "uuid" },
              status: { type: "string", enum: ["accepted", "declined"] },
            },
            required: ["id", "status"],
          },
        },
        required: ["offer"],
      },
      MerchantJob: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          status: { $ref: "#/components/schemas/BookingStatus" },
          scheduled_at: { type: ["string", "null"], format: "date-time" },
          visit_price_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          labor_estimate_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          parts_estimate_paise: { type: ["integer", "null"], minimum: 0, maximum: 100000000 },
          currency: { const: "INR" },
          payment_method: { const: "cash_on_completion" },
          created_at: { type: "string", format: "date-time" },
          customer_quote_accepted_at: { type: ["string", "null"], format: "date-time" },
          technician_id: { type: ["string", "null"], format: "uuid" },
          service_name: { type: "string" },
          address_label: { type: "string" },
          address_text: { type: "string" },
          locality: { type: "string" },
          latitude: {
            type: ["string", "null"],
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          longitude: {
            type: ["string", "null"],
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          customer_quote_accepted: { type: "boolean" },
        },
        required: [
          "id",
          "status",
          "scheduled_at",
          "visit_price_paise",
          "labor_estimate_paise",
          "parts_estimate_paise",
          "currency",
          "payment_method",
          "created_at",
          "customer_quote_accepted_at",
          "technician_id",
          "service_name",
          "address_label",
          "address_text",
          "locality",
          "latitude",
          "longitude",
          "customer_quote_accepted",
        ],
      },
      MerchantJobPage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/MerchantJob" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      JobStartedResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          job: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              status: { const: "in_progress" },
            },
            required: ["id", "status"],
          },
        },
        required: ["job"],
      },
      TechnicianJobAcceptedResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          job: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              technicianAccepted: { const: true },
              status: { const: "accepted" },
            },
            required: ["id", "technicianAccepted", "status"],
          },
        },
        required: ["job"],
      },
      JobCompletedResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          job: {
            type: "object",
            additionalProperties: false,
            properties: { id: { type: "string", format: "uuid" }, status: { const: "completed" } },
            required: ["id", "status"],
          },
        },
        required: ["job"],
      },
      MerchantApplicationInput: {
        type: "object",
        additionalProperties: false,
        description: "latitude/longitude must be provided together (handler refinement).",
        required: ["businessName", "serviceCategories", "locality"],
        properties: {
          businessName: { type: "string", minLength: 2, maxLength: 120 },
          contactPhone: { type: "string", pattern: "^\\+[1-9][0-9]{7,14}$" },
          serviceCategories: {
            type: "array",
            minItems: 1,
            maxItems: 4,
            items: { $ref: "#/components/schemas/ServiceCategory" },
          },
          locality: { type: "string", minLength: 2, maxLength: 120 },
          latitude: { type: "number", minimum: -90, maximum: 90 },
          longitude: { type: "number", minimum: -180, maximum: 180 },
          serviceRadiusKm: { type: "number", minimum: 0.5, maximum: 100, default: 5 },
        },
      },
      MerchantApplication: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          subject_id: { type: "string", format: "uuid" },
          business_name: { type: "string" },
          contact_phone: { type: ["string", "null"], pattern: "^\\+[1-9][0-9]{7,14}$" },
          service_categories: {
            type: "array",
            items: { $ref: "#/components/schemas/ServiceCategory" },
          },
          locality: { type: "string" },
          latitude: {
            type: ["string", "null"],
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          longitude: {
            type: ["string", "null"],
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          service_radius_km: {
            type: "string",
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          status: { type: "string", enum: ["pending", "approved", "rejected", "withdrawn"] },
          review_note: { type: "string" },
          reviewed_by: { type: ["string", "null"], format: "uuid" },
          reviewed_at: { type: ["string", "null"], format: "date-time" },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "subject_id",
          "business_name",
          "contact_phone",
          "service_categories",
          "locality",
          "latitude",
          "longitude",
          "service_radius_km",
          "status",
          "review_note",
          "reviewed_by",
          "reviewed_at",
          "created_at",
          "updated_at",
        ],
      },
      MerchantApplicationResponse: {
        type: "object",
        additionalProperties: false,
        properties: { application: { $ref: "#/components/schemas/MerchantApplication" } },
        required: ["application"],
      },
      MerchantApplicationNullableResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          application: {
            anyOf: [{ $ref: "#/components/schemas/MerchantApplication" }, { type: "null" }],
          },
        },
        required: ["application"],
      },
      MerchantApplicationPage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/MerchantApplication" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      MerchantApplicationStatusResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          application: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              status: { type: "string", enum: ["pending", "approved", "rejected", "withdrawn"] },
            },
            required: ["id", "status"],
          },
        },
        required: ["application"],
      },
      ApplicationDecisionInput: {
        type: "object",
        additionalProperties: false,
        required: ["decision"],
        description:
          "note is required (min 5 chars after trim) when decision is reject (handler refinement).",
        properties: {
          decision: { type: "string", enum: ["approve", "reject"] },
          note: { type: "string", maxLength: 2000, default: "" },
        },
      },
      MerchantProfile: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          business_name: { type: "string" },
          public_phone: { type: ["string", "null"] },
          verification_status: {
            type: "string",
            enum: ["pending", "verified", "rejected", "suspended"],
          },
          accepting_jobs: { type: "boolean" },
          service_radius_km: {
            type: "string",
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          latitude: {
            type: ["string", "null"],
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          longitude: {
            type: ["string", "null"],
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "business_name",
          "public_phone",
          "verification_status",
          "accepting_jobs",
          "service_radius_km",
          "latitude",
          "longitude",
          "updated_at",
        ],
      },
      MerchantPricedService: {
        type: "object",
        additionalProperties: false,
        properties: {
          service_id: { type: "string", format: "uuid" },
          slug: { type: "string" },
          name: { type: "string" },
          category: { $ref: "#/components/schemas/ServiceCategory" },
          visit_price_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          labor_from_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          active: { type: "boolean" },
        },
        required: [
          "service_id",
          "slug",
          "name",
          "category",
          "visit_price_paise",
          "labor_from_paise",
          "active",
        ],
      },
      MerchantProfileResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          profile: { $ref: "#/components/schemas/MerchantProfile" },
          services: {
            type: "array",
            items: { $ref: "#/components/schemas/MerchantPricedService" },
          },
        },
        required: ["profile", "services"],
      },
      MerchantProfileUpdatedResponse: {
        type: "object",
        additionalProperties: false,
        properties: { profile: { $ref: "#/components/schemas/MerchantProfile" } },
        required: ["profile"],
      },
      MerchantProfileUpdateInput: {
        type: "object",
        additionalProperties: false,
        minProperties: 1,
        description: "latitude/longitude must be updated together (handler refinement).",
        properties: {
          businessName: { type: "string", minLength: 2, maxLength: 120 },
          publicPhone: { type: ["string", "null"], pattern: "^\\+[1-9][0-9]{7,14}$" },
          acceptingJobs: { type: "boolean" },
          serviceRadiusKm: { type: "number", minimum: 0.5, maximum: 100 },
          latitude: { type: ["number", "null"], minimum: -90, maximum: 90 },
          longitude: { type: ["number", "null"], minimum: -180, maximum: 180 },
        },
      },
      MerchantServiceInput: {
        type: "object",
        additionalProperties: false,
        required: ["serviceId", "visitPricePaise", "laborFromPaise"],
        description: "laborFromPaise must be at least visitPricePaise (handler refinement).",
        properties: {
          serviceId: { type: "string", format: "uuid" },
          visitPricePaise: { type: "integer", minimum: 0, maximum: 100000000 },
          laborFromPaise: { type: "integer", minimum: 0, maximum: 100000000 },
          active: { type: "boolean", default: true },
        },
      },
      MerchantServicePricing: {
        type: "object",
        additionalProperties: false,
        properties: {
          merchant_id: { type: "string", format: "uuid" },
          service_id: { type: "string", format: "uuid" },
          visit_price_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          labor_from_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          active: { type: "boolean" },
        },
        required: ["merchant_id", "service_id", "visit_price_paise", "labor_from_paise", "active"],
      },
      MerchantServiceResponse: {
        type: "object",
        additionalProperties: false,
        properties: { service: { $ref: "#/components/schemas/MerchantServicePricing" } },
        required: ["service"],
      },
      DisputeCategory: {
        type: "string",
        enum: ["service_quality", "price", "no_show", "damage", "behaviour", "other"],
      },
      DisputeStatus: { type: "string", enum: ["open", "in_review", "resolved", "rejected"] },
      DisputeInput: {
        type: "object",
        additionalProperties: false,
        properties: {
          category: { $ref: "#/components/schemas/DisputeCategory" },
          description: { type: "string", minLength: 10, maxLength: 2000 },
        },
        required: ["category", "description"],
      },
      DisputeCreatedResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          dispute: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              status: { const: "open" },
              created_at: { type: "string", format: "date-time" },
            },
            required: ["id", "status", "created_at"],
          },
        },
        required: ["dispute"],
      },
      DisputeListItem: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          booking_id: { type: "string", format: "uuid" },
          raised_by_role: { type: "string", enum: ["customer", "merchant"] },
          category: { $ref: "#/components/schemas/DisputeCategory" },
          description: { type: "string" },
          status: { $ref: "#/components/schemas/DisputeStatus" },
          resolution: { type: "string" },
          resolved_at: { type: ["string", "null"], format: "date-time" },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "booking_id",
          "raised_by_role",
          "category",
          "description",
          "status",
          "resolution",
          "resolved_at",
          "created_at",
          "updated_at",
        ],
      },
      DisputePage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/DisputeListItem" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      AdminDisputeListItem: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string", format: "uuid" },
          booking_id: { type: "string", format: "uuid" },
          raised_by_role: { type: "string", enum: ["customer", "merchant"] },
          category: { $ref: "#/components/schemas/DisputeCategory" },
          description: { type: "string" },
          status: { $ref: "#/components/schemas/DisputeStatus" },
          resolution: { type: "string" },
          resolved_at: { type: ["string", "null"], format: "date-time" },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
          raised_by: { type: "string", format: "uuid" },
          previous_booking_status: { $ref: "#/components/schemas/BookingStatus" },
          resolved_by: { type: ["string", "null"], format: "uuid" },
        },
        required: [
          "id",
          "booking_id",
          "raised_by_role",
          "category",
          "description",
          "status",
          "resolution",
          "resolved_at",
          "created_at",
          "updated_at",
          "raised_by",
          "previous_booking_status",
          "resolved_by",
        ],
      },
      AdminDisputePage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/AdminDisputeListItem" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      DisputeResolutionInput: {
        type: "object",
        additionalProperties: false,
        required: ["decision"],
        description:
          "resolution (min 5 chars after trim) is required unless decision is in_review (handler refinement). On close, bookingStatus defaults to restoring the pre-dispute status; completed/cancelled may be chosen explicitly. bookingStatus is rejected with in_review.",
        properties: {
          decision: { type: "string", enum: ["resolved", "rejected", "in_review"] },
          resolution: { type: "string", maxLength: 2000, default: "" },
          bookingStatus: { type: "string", enum: ["completed", "cancelled"] },
        },
      },
      DisputeResolutionResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          dispute: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              status: { type: "string", enum: ["resolved", "rejected", "in_review"] },
            },
            required: ["id", "status"],
          },
        },
        required: ["dispute"],
      },
      SupportTicketResponse: {
        type: "object",
        additionalProperties: false,
        properties: { ticket: { $ref: "#/components/schemas/SupportTicket" } },
        required: ["ticket"],
      },
      ConfirmInput: {
        type: "object",
        additionalProperties: false,
        required: ["confirm"],
        properties: { confirm: { const: true } },
      },
      QuoteApprovalInput: {
        type: "object",
        additionalProperties: false,
        required: ["confirm", "quoteVersion"],
        properties: {
          confirm: { const: true },
          quoteVersion: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" },
        },
      },
      ReviewInput: {
        type: "object",
        additionalProperties: false,
        required: ["rating"],
        properties: {
          rating: { type: "integer", minimum: 1, maximum: 5 },
          comment: { type: "string", maxLength: 1000 },
        },
      },
      OfferDecisionInput: {
        type: "object",
        additionalProperties: false,
        required: ["decision"],
        properties: { decision: { type: "string", enum: ["accept", "decline"] } },
      },
      OpenApiDocument: {
        type: "object",
        additionalProperties: true,
        description:
          "This OpenAPI 3.1 document itself; only the top-level members are typed, the rest is the document content.",
        properties: {
          openapi: { const: "3.1.0" },
          info: { type: "object", additionalProperties: true },
          paths: { type: "object", additionalProperties: true },
          components: { type: "object", additionalProperties: true },
        },
        required: ["openapi", "info", "paths", "components"],
      },
      WhatsAppContactState: {
        type: "object",
        additionalProperties: false,
        description:
          "Masked contact state from api/whatsapp-contact.ts getContact; the full number is never returned.",
        properties: {
          phone: { type: "string", pattern: "^•••• [0-9]{4}$" },
          verified: { type: "boolean" },
          consented: { type: "boolean" },
          verificationPending: { type: "boolean" },
          consentedAt: { type: "string", format: "date-time" },
          consentPolicyVersion: { type: "string", minLength: 1, maxLength: 64 },
        },
        required: [
          "phone",
          "verified",
          "consented",
          "verificationPending",
          "consentedAt",
          "consentPolicyVersion",
        ],
      },
      WhatsAppContactResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          contact: {
            anyOf: [{ $ref: "#/components/schemas/WhatsAppContactState" }, { type: "null" }],
          },
        },
        required: ["contact"],
      },
      WhatsAppVerifiedContactResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          contact: {
            type: "object",
            additionalProperties: false,
            properties: {
              phone: { type: "string", pattern: "^•••• [0-9]{4}$" },
              verified: { const: true },
              consented: { const: true },
            },
            required: ["phone", "verified", "consented"],
          },
        },
        required: ["contact"],
      },
      WhatsAppVerificationAcceptedResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          contact: {
            type: "object",
            additionalProperties: false,
            properties: {
              phone: { type: "string", pattern: "^•••• [0-9]{4}$" },
              verified: { const: false },
              consented: { const: true },
            },
            required: ["phone", "verified", "consented"],
          },
          message: { type: "string" },
        },
        required: ["contact", "message"],
      },
      WhatsAppConsentRevokedResponse: {
        type: "object",
        additionalProperties: false,
        properties: { consented: { const: false } },
        required: ["consented"],
      },
      MerchantVerificationResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          merchant: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              verificationStatus: {
                type: "string",
                enum: ["verified", "suspended", "rejected"],
              },
            },
            required: ["id", "verificationStatus"],
          },
        },
        required: ["merchant"],
      },
      RoleGrantResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          subjectId: { type: "string", format: "uuid" },
          role: { $ref: "#/components/schemas/Role" },
          granted: { const: true },
        },
        required: ["subjectId", "role", "granted"],
      },
      RoleRevokeResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          subjectId: { type: "string", format: "uuid" },
          role: { $ref: "#/components/schemas/Role" },
          granted: { const: false },
        },
        required: ["subjectId", "role", "granted"],
      },
      AuditLogEntry: {
        type: "object",
        additionalProperties: false,
        description: "audit_log row as selected by adminListAuditLog in api/onboarding.ts.",
        properties: {
          id: { type: "string", format: "uuid" },
          actor_id: { type: ["string", "null"], format: "uuid" },
          actor_role: {
            type: "string",
            enum: ["customer", "merchant", "technician", "support", "admin", "system"],
          },
          action: { type: "string", minLength: 3, maxLength: 80 },
          entity_type: { type: "string", minLength: 3, maxLength: 60 },
          entity_id: { type: "string", format: "uuid" },
          metadata: {
            type: "object",
            additionalProperties: { type: ["string", "number", "boolean", "null"] },
          },
          created_at: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "actor_id",
          "actor_role",
          "action",
          "entity_type",
          "entity_id",
          "metadata",
          "created_at",
        ],
      },
      AuditLogPage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/AuditLogEntry" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      TechnicianProfile: {
        type: "object",
        additionalProperties: false,
        description:
          "technicianFields selection in api/onboarding.ts (invited_email_normalized and phone_e164 are aliased).",
        properties: {
          id: { type: "string", format: "uuid" },
          merchant_id: { type: "string", format: "uuid" },
          subject_id: { type: ["string", "null"], format: "uuid" },
          invited_email: { type: ["string", "null"], format: "email", maxLength: 254 },
          display_name: { type: "string", minLength: 2, maxLength: 80 },
          phone: { type: ["string", "null"], pattern: "^\\+[1-9][0-9]{7,14}$" },
          service_categories: {
            type: "array",
            items: { $ref: "#/components/schemas/ServiceCategory" },
          },
          active: { type: "boolean" },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "merchant_id",
          "subject_id",
          "invited_email",
          "display_name",
          "phone",
          "service_categories",
          "active",
          "created_at",
          "updated_at",
        ],
      },
      TechnicianPage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/TechnicianProfile" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      TechnicianResponse: {
        type: "object",
        additionalProperties: false,
        properties: { technician: { $ref: "#/components/schemas/TechnicianProfile" } },
        required: ["technician"],
      },
      TechnicianJob: {
        type: "object",
        additionalProperties: false,
        description:
          "Row selected by technicianListJobs in api/lifecycle.ts; only accepted, scheduled, in-progress, completed or disputed assignments are listed.",
        properties: {
          id: { type: "string", format: "uuid" },
          status: {
            type: "string",
            enum: ["accepted", "scheduled", "in_progress", "completed", "disputed"],
          },
          scheduled_at: { type: ["string", "null"], format: "date-time" },
          visit_price_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          labor_estimate_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          parts_estimate_paise: { type: ["integer", "null"], minimum: 0, maximum: 100000000 },
          currency: { const: "INR" },
          payment_method: { const: "cash_on_completion" },
          created_at: { type: "string", format: "date-time" },
          service_name: { type: "string" },
          address_label: { type: "string" },
          address_text: { type: "string" },
          locality: { type: "string" },
          latitude: {
            type: ["string", "null"],
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          longitude: {
            type: ["string", "null"],
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          business_name: { type: "string" },
        },
        required: [
          "id",
          "status",
          "scheduled_at",
          "visit_price_paise",
          "labor_estimate_paise",
          "parts_estimate_paise",
          "currency",
          "payment_method",
          "created_at",
          "service_name",
          "address_label",
          "address_text",
          "locality",
          "latitude",
          "longitude",
          "business_name",
        ],
      },
      TechnicianJobPage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/TechnicianJob" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      UserNotification: {
        type: "object",
        additionalProperties: false,
        description:
          "user_notification row as selected by listNotifications in api/notifications.ts.",
        properties: {
          id: { type: "string", format: "uuid" },
          event_type: { type: "string", minLength: 3, maxLength: 80 },
          title: { type: "string", minLength: 1, maxLength: 160 },
          body: { type: "string", maxLength: 1000 },
          booking_id: { type: ["string", "null"], format: "uuid" },
          read_at: { type: ["string", "null"], format: "date-time" },
          created_at: { type: "string", format: "date-time" },
        },
        required: ["id", "event_type", "title", "body", "booking_id", "read_at", "created_at"],
      },
      NotificationPage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/UserNotification" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
          unreadCount: { type: "integer", minimum: 0 },
        },
        required: ["items", "pagination", "unreadCount"],
      },
      NotificationReadResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          notification: {
            type: "object",
            additionalProperties: false,
            properties: {
              id: { type: "string", format: "uuid" },
              read_at: { type: "string", format: "date-time" },
            },
            required: ["id", "read_at"],
          },
        },
        required: ["notification"],
      },
      NotificationPreferences: {
        type: "object",
        additionalProperties: false,
        description:
          "preferenceResponse in api/notifications.ts; whatsappEnabled is the stored toggle gated by active verified consent.",
        properties: {
          emailEnabled: { type: "boolean" },
          whatsappEnabled: { type: "boolean" },
          whatsappVerified: { type: "boolean" },
          whatsappConsentActive: { type: "boolean" },
        },
        required: ["emailEnabled", "whatsappEnabled", "whatsappVerified", "whatsappConsentActive"],
      },
      NotificationPreferencesResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          preferences: { $ref: "#/components/schemas/NotificationPreferences" },
        },
        required: ["preferences"],
      },
      MerchantAnalyticsResponse: {
        type: "object",
        additionalProperties: false,
        description: "Aggregate counts and COD totals from getAnalytics in api/merchant.ts.",
        properties: {
          analytics: {
            type: "object",
            additionalProperties: false,
            properties: {
              offers: {
                type: "object",
                additionalProperties: false,
                properties: {
                  total: { type: "integer", minimum: 0 },
                  pending: { type: "integer", minimum: 0 },
                  accepted: { type: "integer", minimum: 0 },
                  declined: { type: "integer", minimum: 0 },
                  expired: { type: "integer", minimum: 0 },
                },
                required: ["total", "pending", "accepted", "declined", "expired"],
              },
              jobs: {
                type: "object",
                additionalProperties: false,
                properties: {
                  accepted: { type: "integer", minimum: 0 },
                  scheduled: { type: "integer", minimum: 0 },
                  inProgress: { type: "integer", minimum: 0 },
                  completed: { type: "integer", minimum: 0 },
                  cancelled: { type: "integer", minimum: 0 },
                  disputed: { type: "integer", minimum: 0 },
                },
                required: [
                  "accepted",
                  "scheduled",
                  "inProgress",
                  "completed",
                  "cancelled",
                  "disputed",
                ],
              },
              cod: {
                type: "object",
                additionalProperties: false,
                properties: {
                  confirmedPaise: { type: "integer", minimum: 0 },
                  awaitingConfirmationPaise: { type: "integer", minimum: 0 },
                  currency: { const: "INR" },
                },
                required: ["confirmedPaise", "awaitingConfirmationPaise", "currency"],
              },
              rating: {
                type: "object",
                additionalProperties: false,
                properties: {
                  average: { type: ["number", "null"], minimum: 1, maximum: 5 },
                  count: { type: "integer", minimum: 0 },
                },
                required: ["average", "count"],
              },
              last30Days: {
                type: "object",
                additionalProperties: false,
                properties: {
                  bookings: { type: "integer", minimum: 0 },
                  completed: { type: "integer", minimum: 0 },
                  codConfirmedPaise: { type: "integer", minimum: 0 },
                },
                required: ["bookings", "completed", "codConfirmedPaise"],
              },
            },
            required: ["offers", "jobs", "cod", "rating", "last30Days"],
          },
        },
        required: ["analytics"],
      },
      MerchantAvailabilityResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          availability: {
            type: "object",
            additionalProperties: false,
            description:
              "accepting and acceptingJobs always carry the same value (setAvailability in api/merchant.ts).",
            properties: {
              accepting: { type: "boolean" },
              acceptingJobs: { type: "boolean" },
            },
            required: ["accepting", "acceptingJobs"],
          },
        },
        required: ["availability"],
      },
      AdminBooking: {
        type: "object",
        additionalProperties: false,
        description:
          "Row selected by listBookings in api/admin.ts; address text and customer notes are deliberately excluded.",
        properties: {
          id: { type: "string", format: "uuid" },
          status: { $ref: "#/components/schemas/BookingStatus" },
          customer_id: { type: "string", format: "uuid" },
          merchant_id: { type: ["string", "null"], format: "uuid" },
          technician_id: { type: ["string", "null"], format: "uuid" },
          service_name: { type: "string" },
          service_category: { $ref: "#/components/schemas/ServiceCategory" },
          locality: { type: "string" },
          scheduled_at: { type: ["string", "null"], format: "date-time" },
          visit_price_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          labor_estimate_paise: { type: "integer", minimum: 0, maximum: 100000000 },
          parts_estimate_paise: { type: ["integer", "null"], minimum: 0, maximum: 100000000 },
          currency: { const: "INR" },
          payment_method: { const: "cash_on_completion" },
          completed_at: { type: ["string", "null"], format: "date-time" },
          cancelled_at: { type: ["string", "null"], format: "date-time" },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
        },
        required: [
          "id",
          "status",
          "customer_id",
          "merchant_id",
          "technician_id",
          "service_name",
          "service_category",
          "locality",
          "scheduled_at",
          "visit_price_paise",
          "labor_estimate_paise",
          "parts_estimate_paise",
          "currency",
          "payment_method",
          "completed_at",
          "cancelled_at",
          "created_at",
          "updated_at",
        ],
      },
      AdminBookingPage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/AdminBooking" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      AdminMerchant: {
        type: "object",
        additionalProperties: false,
        description: "Row selected by listMerchants in api/admin.ts (subject_id aliased as id).",
        properties: {
          id: { type: "string", format: "uuid" },
          business_name: { type: "string" },
          public_phone: { type: ["string", "null"] },
          verification_status: {
            type: "string",
            enum: ["pending", "verified", "rejected", "suspended"],
          },
          accepting_jobs: { type: "boolean" },
          service_radius_km: {
            type: "string",
            description: "PostgreSQL numeric column, returned by the pg driver as a string.",
          },
          created_at: { type: "string", format: "date-time" },
          updated_at: { type: "string", format: "date-time" },
          active_services: { type: "integer", minimum: 0 },
          active_technicians: { type: "integer", minimum: 0 },
          completed_jobs: { type: "integer", minimum: 0 },
        },
        required: [
          "id",
          "business_name",
          "public_phone",
          "verification_status",
          "accepting_jobs",
          "service_radius_km",
          "created_at",
          "updated_at",
          "active_services",
          "active_technicians",
          "completed_jobs",
        ],
      },
      AdminMerchantPage: {
        type: "object",
        additionalProperties: false,
        properties: {
          items: { type: "array", items: { $ref: "#/components/schemas/AdminMerchant" } },
          pagination: { $ref: "#/components/schemas/Pagination" },
        },
        required: ["items", "pagination"],
      },
      MetricsResponse: {
        type: "object",
        additionalProperties: false,
        properties: {
          mode: { type: "string", enum: ["development", "test", "production"] },
          uptimeSeconds: { type: "integer", minimum: 0 },
          requests: {
            type: "object",
            additionalProperties: false,
            properties: {
              total: { type: "integer" },
              "2xx": { type: "integer" },
              "3xx": { type: "integer" },
              "4xx": { type: "integer" },
              "5xx": { type: "integer" },
            },
            required: ["total", "2xx", "3xx", "4xx", "5xx"],
          },
          scope: { const: "process-local counters; reset on restart" },
        },
        required: ["mode", "uptimeSeconds", "requests", "scope"],
      },
    },
  },
} as const;

type JsonObject = { [key: string]: unknown };

/**
 * Typed request/response schemas, keyed by "METHOD /path" with component
 * schema names. Every field was read from the handler code (zod inputs and
 * response bodies in api/auth.ts, customer.ts, marketplace.ts, merchant.ts,
 * onboarding.ts, lifecycle.ts, support.ts, whatsapp-contact.ts,
 * notifications.ts, admin.ts) and the column definitions in
 * api/migrations/. Together with the inline schemas in the literal (health
 * checks, support pages) this types every success body except the 204
 * logout response, which has no body. `request` replaces/adds a required
 * JSON request body; `responses` adds JSON content to the listed documented
 * statuses. buildOpenApiDocument() throws if a key or status here does not
 * match a documented operation, so the table cannot silently drift.
 */
const typedOperations: Record<string, { request?: string; responses?: Record<string, string> }> = {
  "POST /api/v1/auth/code": {
    request: "AuthCodeRequest",
    responses: { "202": "AuthCodeAccepted" },
  },
  "POST /api/v1/auth/verify": {
    request: "AuthVerifyRequest",
    responses: { "200": "AuthSessionCreated" },
  },
  "GET /api/v1/auth/me": { responses: { "200": "AuthenticatedSession" } },
  "POST /api/v1/customer/account-deletion": {
    request: "ConfirmInput",
    responses: { "202": "AccountDeletionAccepted" },
  },
  "GET /api/v1/profile": { responses: { "200": "ProfileResponse" } },
  "PATCH /api/v1/profile": {
    request: "ProfileInput",
    responses: { "200": "ProfileResponse" },
  },
  "GET /api/v1/customer/profile": { responses: { "200": "ProfileResponse" } },
  "PATCH /api/v1/customer/profile": {
    request: "ProfileInput",
    responses: { "200": "ProfileResponse" },
  },
  "GET /api/v1/services": { responses: { "200": "ServicePage" } },
  "GET /api/v1/customer/pricing-preview": {
    responses: { "200": "PricingPreview" },
  },
  "GET /api/v1/customer/addresses": {
    responses: { "200": "CustomerAddressPage" },
  },
  "POST /api/v1/customer/addresses": {
    responses: { "201": "CustomerAddressItemResponse" },
  },
  "PATCH /api/v1/customer/addresses/{id}": {
    request: "AddressPatchInput",
    responses: { "200": "CustomerAddressItemResponse" },
  },
  "DELETE /api/v1/customer/addresses/{id}": {
    responses: { "200": "AddressDeletedResponse" },
  },
  "GET /api/v1/customer/bookings": {
    responses: { "200": "CustomerBookingPage" },
  },
  "POST /api/v1/customer/bookings": {
    responses: { "201": "BookingCreatedResponse", "200": "BookingCreatedResponse" },
  },
  "GET /api/v1/customer/bookings/{id}": {
    responses: { "200": "CustomerBookingDetailResponse" },
  },
  "POST /api/v1/customer/bookings/{id}/quote-approval": {
    request: "QuoteApprovalInput",
    responses: { "200": "QuoteApprovalResponse" },
  },
  "POST /api/v1/customer/bookings/{id}/complete": {
    request: "ConfirmInput",
    responses: { "200": "BookingCompletedResponse" },
  },
  "POST /api/v1/customer/bookings/{id}/review": {
    request: "ReviewInput",
    responses: { "201": "ReviewCreatedResponse" },
  },
  "POST /api/v1/customer/bookings/{id}/cancel": {
    request: "BookingCancelInput",
    responses: { "200": "BookingCancelledResponse" },
  },
  "POST /api/v1/customer/bookings/{id}/reschedule": {
    request: "RescheduleInput",
    responses: { "200": "BookingRescheduledResponse" },
  },
  "POST /api/v1/customer/bookings/{id}/no-show": {
    responses: { "200": "NoShowResponse" },
  },
  "POST /api/v1/customer/bookings/{id}/cod-confirmation": {
    request: "CodConfirmationInput",
    responses: { "200": "CustomerCodResponse", "201": "CustomerCodResponse" },
  },
  "GET /api/v1/customer/bookings/{id}/invoice": {
    responses: { "200": "InvoiceResponse" },
  },
  "POST /api/v1/customer/bookings/{id}/disputes": {
    request: "DisputeInput",
    responses: { "201": "DisputeCreatedResponse" },
  },
  "GET /api/v1/customer/disputes": { responses: { "200": "DisputePage" } },
  "GET /api/v1/merchant/offers": { responses: { "200": "MerchantOfferPage" } },
  "POST /api/v1/merchant/offers/{id}/response": {
    request: "OfferDecisionInput",
    responses: { "200": "OfferResponseResponse" },
  },
  "GET /api/v1/merchant/jobs": { responses: { "200": "MerchantJobPage" } },
  "POST /api/v1/merchant/jobs/{id}/start": {
    responses: { "200": "JobStartedResponse" },
  },
  "POST /api/v1/merchant/jobs/{id}/cancel": {
    request: "BookingCancelInput",
    responses: { "200": "MerchantBookingCancelledResponse" },
  },
  "POST /api/v1/merchant/jobs/{id}/no-show": {
    responses: { "200": "NoShowResponse" },
  },
  "POST /api/v1/merchant/jobs/{id}/quote": {
    request: "QuoteInput",
    responses: { "201": "QuoteCreatedResponse" },
  },
  "POST /api/v1/merchant/jobs/{id}/cod-confirmation": {
    request: "CodConfirmationInput",
    responses: { "200": "MerchantCodResponse" },
  },
  "GET /api/v1/merchant/jobs/{id}/invoice": {
    responses: { "200": "InvoiceResponse" },
  },
  "POST /api/v1/merchant/jobs/{id}/assign-technician": {
    request: "AssignTechnicianInput",
    responses: { "200": "AssignTechnicianResponse" },
  },
  "POST /api/v1/merchant/jobs/{id}/disputes": {
    request: "DisputeInput",
    responses: { "201": "DisputeCreatedResponse" },
  },
  "GET /api/v1/merchant/disputes": { responses: { "200": "DisputePage" } },
  "POST /api/v1/merchant-application": {
    request: "MerchantApplicationInput",
    responses: { "201": "MerchantApplicationResponse" },
  },
  "GET /api/v1/merchant-application": {
    responses: { "200": "MerchantApplicationNullableResponse" },
  },
  "POST /api/v1/merchant-application/withdraw": {
    responses: { "200": "MerchantApplicationStatusResponse" },
  },
  "GET /api/v1/admin/merchant-applications": {
    responses: { "200": "MerchantApplicationPage" },
  },
  "POST /api/v1/admin/merchant-applications/{id}/decision": {
    request: "ApplicationDecisionInput",
    responses: { "200": "MerchantApplicationStatusResponse" },
  },
  "GET /api/v1/merchant/profile": {
    responses: { "200": "MerchantProfileResponse" },
  },
  "PATCH /api/v1/merchant/profile": {
    request: "MerchantProfileUpdateInput",
    responses: { "200": "MerchantProfileUpdatedResponse" },
  },
  "PUT /api/v1/merchant/services": {
    request: "MerchantServiceInput",
    responses: { "200": "MerchantServiceResponse" },
  },
  "GET /api/v1/admin/disputes": { responses: { "200": "AdminDisputePage" } },
  "POST /api/v1/admin/disputes/{id}/resolution": {
    request: "DisputeResolutionInput",
    responses: { "200": "DisputeResolutionResponse" },
  },
  "GET /api/v1/admin/bookings/{id}/invoice": {
    responses: { "200": "InvoiceResponse" },
  },
  "POST /api/v1/technician/jobs/{id}/start": {
    responses: { "200": "JobStartedResponse" },
  },
  "POST /api/v1/technician/jobs/{id}/accept": {
    responses: { "200": "TechnicianJobAcceptedResponse" },
  },
  "POST /api/v1/technician/jobs/{id}/quote": {
    request: "QuoteInput",
    responses: { "201": "QuoteCreatedResponse" },
  },
  "POST /api/v1/technician/jobs/{id}/complete": {
    responses: { "200": "JobCompletedResponse" },
  },
  "POST /api/v1/support/requests": {
    responses: { "201": "SupportTicketResponse", "200": "SupportTicketResponse" },
  },
  "POST /api/v1/support/requests/{id}/response": {
    responses: { "200": "SupportTicketResponse" },
  },
  "GET /metrics": { responses: { "200": "MetricsResponse" } },
  "GET /openapi.json": { responses: { "200": "OpenApiDocument" } },
  "GET /api/v1/account/whatsapp": { responses: { "200": "WhatsAppContactResponse" } },
  "POST /api/v1/account/whatsapp/verification": {
    responses: {
      "202": "WhatsAppVerificationAcceptedResponse",
      "200": "WhatsAppVerifiedContactResponse",
    },
  },
  "POST /api/v1/account/whatsapp/verify": {
    responses: { "200": "WhatsAppVerifiedContactResponse" },
  },
  "POST /api/v1/account/whatsapp/consent/revoke": {
    responses: { "200": "WhatsAppConsentRevokedResponse" },
  },
  "POST /api/v1/admin/merchants/{id}/verification": {
    responses: { "200": "MerchantVerificationResponse" },
  },
  "POST /api/v1/admin/roles/grant": { responses: { "200": "RoleGrantResponse" } },
  "POST /api/v1/admin/roles/revoke": { responses: { "200": "RoleRevokeResponse" } },
  "GET /api/v1/admin/audit-log": { responses: { "200": "AuditLogPage" } },
  "GET /api/v1/merchant/technicians": { responses: { "200": "TechnicianPage" } },
  "POST /api/v1/merchant/technicians": { responses: { "201": "TechnicianResponse" } },
  "PATCH /api/v1/merchant/technicians/{id}": { responses: { "200": "TechnicianResponse" } },
  "GET /api/v1/technician/jobs": { responses: { "200": "TechnicianJobPage" } },
  "GET /api/v1/notifications": { responses: { "200": "NotificationPage" } },
  "POST /api/v1/notifications/{id}/read": {
    responses: { "200": "NotificationReadResponse" },
  },
  "GET /api/v1/notification-preferences": {
    responses: { "200": "NotificationPreferencesResponse" },
  },
  "PUT /api/v1/notification-preferences": {
    responses: { "200": "NotificationPreferencesResponse" },
  },
  "GET /api/v1/merchant/analytics": { responses: { "200": "MerchantAnalyticsResponse" } },
  "PATCH /api/v1/merchant/availability": {
    responses: { "200": "MerchantAvailabilityResponse" },
  },
  "GET /api/v1/admin/bookings": { responses: { "200": "AdminBookingPage" } },
  "GET /api/v1/admin/merchants": { responses: { "200": "AdminMerchantPage" } },
  "GET /api/v1/customer/data-export": { responses: { "200": "CustomerDataExport" } },
  "POST /api/v1/customer/bookings/{id}/rebook": {
    request: "RebookInput",
    responses: { "201": "RebookResponse", "200": "RebookResponse" },
  },
  "GET /api/v1/bookings/{bookingId}/chat/messages": {
    responses: { "200": "BookingChatPage" },
  },
  "POST /api/v1/bookings/{bookingId}/chat/messages": {
    request: "BookingChatMessageInput",
    responses: { "201": "BookingChatMessageResponse" },
  },
  "POST /api/v1/bookings/{bookingId}/chat/read": {
    responses: { "200": "ChatReadResponse" },
  },
  "GET /api/v1/bookings/{bookingId}/chat/unread-count": {
    responses: { "200": "BookingChatUnreadResponse" },
  },
  "GET /api/v1/chat/unread-count": {
    responses: { "200": "ChatUnreadResponse" },
  },
  "GET /api/v1/bookings/{bookingId}/photos": {
    responses: { "200": "BookingPhotoPage" },
  },
  "POST /api/v1/bookings/{bookingId}/photos": {
    request: "BookingPhotoUploadInput",
    responses: { "201": "BookingPhotoResponse" },
  },
  // GET photo download returns image bytes, documented inline in the base
  // path above; it has no JSON schema in this table.
  "DELETE /api/v1/bookings/{bookingId}/photos/{photoId}": {
    responses: { "200": "BookingPhotoDeletedResponse" },
  },
  "GET /api/v1/push/status": {
    responses: { "200": "PushStatusResponse" },
  },
  "GET /api/v1/push/subscriptions": {
    responses: { "200": "PushSubscriptionPage" },
  },
  "POST /api/v1/push/subscriptions": {
    request: "PushSubscriptionInput",
    responses: { "200": "PushSubscriptionResponse", "201": "PushSubscriptionResponse" },
  },
  "DELETE /api/v1/push/subscriptions": {
    request: "PushUnsubscribeInput",
    responses: { "200": "PushUnsubscribeResponse" },
  },
  "GET /api/v1/merchant/capacity": {
    responses: { "200": "MerchantCapacityResponse" },
  },
  "PATCH /api/v1/merchant/capacity": {
    request: "MerchantCapacityInput",
    responses: { "200": "MerchantCapacityResponse" },
  },
  "GET /api/v1/customer/favourites": { responses: { "200": "FavouritePage" } },
  "PUT /api/v1/customer/favourites/merchants/{merchantId}": {
    responses: { "200": "FavouriteMutationResponse", "201": "FavouriteMutationResponse" },
  },
  "DELETE /api/v1/customer/favourites/merchants/{merchantId}": {
    responses: { "200": "FavouriteRemovalResponse" },
  },
  "PUT /api/v1/customer/favourites/services/{serviceId}": {
    responses: { "200": "FavouriteMutationResponse", "201": "FavouriteMutationResponse" },
  },
  "DELETE /api/v1/customer/favourites/services/{serviceId}": {
    responses: { "200": "FavouriteRemovalResponse" },
  },
  "GET /api/v1/providers": { responses: { "200": "ProviderProfilePage" } },
  "GET /api/v1/providers/{merchantId}": { responses: { "200": "ProviderProfileResponse" } },
  "GET /api/v1/merchant/earnings": { responses: { "200": "MerchantEarningsResponse" } },
  "GET /api/v1/admin/exports/bookings.csv": { responses: { "200": "CsvExport" } },
  "GET /api/v1/admin/exports/merchants.csv": { responses: { "200": "CsvExport" } },
  "GET /api/v1/admin/exports/disputes.csv": { responses: { "200": "CsvExport" } },
  "GET /api/v1/admin/exports/audit-log.csv": { responses: { "200": "CsvExport" } },
  "GET /api/v1/merchant/exports/bookings.csv": { responses: { "200": "CsvExport" } },
  "GET /api/v1/merchant/exports/earnings.csv": { responses: { "200": "CsvExport" } },
};

/**
 * Unique camelCase operationId for every documented operation, keyed by
 * "METHOD /path". Names follow the handler's action and resource so client
 * generators produce stable, readable method names. The contract tests
 * require an id on every operation, camelCase shape, and uniqueness;
 * buildOpenApiDocument() throws on a key that matches no operation.
 */
const operationIds: Record<string, string> = {
  "GET /api/v1/bookings/{bookingId}/chat/messages": "listBookingChatMessages",
  "POST /api/v1/bookings/{bookingId}/chat/messages": "postBookingChatMessage",
  "POST /api/v1/bookings/{bookingId}/chat/read": "markBookingChatRead",
  "GET /api/v1/bookings/{bookingId}/chat/unread-count": "getBookingChatUnreadCount",
  "GET /api/v1/chat/unread-count": "getChatUnreadCount",
  "GET /api/v1/bookings/{bookingId}/photos": "listBookingPhotos",
  "POST /api/v1/bookings/{bookingId}/photos": "uploadBookingPhoto",
  "GET /api/v1/bookings/{bookingId}/photos/{photoId}": "downloadBookingPhoto",
  "DELETE /api/v1/bookings/{bookingId}/photos/{photoId}": "deleteBookingPhoto",
  "GET /api/v1/push/status": "getPushStatus",
  "GET /api/v1/push/subscriptions": "listPushSubscriptions",
  "POST /api/v1/push/subscriptions": "subscribePush",
  "DELETE /api/v1/push/subscriptions": "unsubscribePush",
  "GET /api/v1/merchant/capacity": "getMerchantCapacity",
  "PATCH /api/v1/merchant/capacity": "updateMerchantCapacity",
  "GET /api/v1/support/requests": "listSupportRequests",
  "POST /api/v1/support/requests": "createSupportRequest",
  "GET /api/v1/support/inbox": "listSupportInbox",
  "POST /api/v1/support/requests/{id}/response": "respondToSupportRequest",
  "GET /openapi.json": "getOpenApiDocument",
  "GET /health/live": "getHealthLive",
  "GET /health/ready": "getHealthReady",
  "GET /metrics": "getMetrics",
  "POST /api/v1/auth/code": "requestAuthCode",
  "POST /api/v1/auth/verify": "verifyAuthCode",
  "GET /api/v1/auth/me": "getCurrentSession",
  "POST /api/v1/auth/logout": "logout",
  "GET /api/v1/services": "listServices",
  "GET /api/v1/customer/addresses": "listCustomerAddresses",
  "POST /api/v1/customer/addresses": "createCustomerAddress",
  "GET /api/v1/customer/pricing-preview": "getPricingPreview",
  "POST /api/v1/customer/account-deletion": "requestAccountDeletion",
  "GET /api/v1/account/whatsapp": "getWhatsAppContact",
  "POST /api/v1/account/whatsapp/verification": "requestWhatsAppVerification",
  "POST /api/v1/account/whatsapp/verify": "verifyWhatsAppContact",
  "POST /api/v1/account/whatsapp/consent/revoke": "revokeWhatsAppConsent",
  "GET /api/v1/customer/bookings": "listCustomerBookings",
  "POST /api/v1/customer/bookings": "createCustomerBooking",
  "GET /api/v1/customer/bookings/{id}": "getCustomerBooking",
  "POST /api/v1/customer/bookings/{id}/complete": "completeCustomerBooking",
  "POST /api/v1/customer/bookings/{id}/quote-approval": "approveBookingQuote",
  "POST /api/v1/customer/bookings/{id}/review": "createBookingReview",
  "GET /api/v1/merchant/offers": "listMerchantOffers",
  "POST /api/v1/merchant/offers/{id}/response": "respondToMerchantOffer",
  "GET /api/v1/merchant/jobs": "listMerchantJobs",
  "POST /api/v1/merchant/jobs/{id}/start": "startMerchantJob",
  "GET /api/v1/merchant-application": "getMerchantApplication",
  "POST /api/v1/merchant-application": "submitMerchantApplication",
  "POST /api/v1/merchant-application/withdraw": "withdrawMerchantApplication",
  "GET /api/v1/admin/merchant-applications": "listAdminMerchantApplications",
  "POST /api/v1/admin/merchant-applications/{id}/decision": "decideMerchantApplication",
  "POST /api/v1/admin/merchants/{id}/verification": "setMerchantVerification",
  "POST /api/v1/admin/roles/grant": "grantRole",
  "POST /api/v1/admin/roles/revoke": "revokeRole",
  "GET /api/v1/admin/audit-log": "listAuditLog",
  "GET /api/v1/merchant/profile": "getMerchantProfile",
  "PATCH /api/v1/merchant/profile": "updateMerchantProfile",
  "PUT /api/v1/merchant/services": "upsertMerchantService",
  "GET /api/v1/merchant/technicians": "listMerchantTechnicians",
  "POST /api/v1/merchant/technicians": "createMerchantTechnician",
  "PATCH /api/v1/merchant/technicians/{id}": "updateMerchantTechnician",
  "POST /api/v1/customer/bookings/{id}/cancel": "cancelCustomerBooking",
  "POST /api/v1/customer/bookings/{id}/reschedule": "rescheduleCustomerBooking",
  "POST /api/v1/customer/bookings/{id}/no-show": "reportCustomerBookingNoShow",
  "POST /api/v1/customer/bookings/{id}/cod-confirmation": "confirmCustomerCod",
  "GET /api/v1/customer/bookings/{id}/invoice": "getCustomerBookingInvoice",
  "POST /api/v1/customer/bookings/{id}/disputes": "createCustomerDispute",
  "GET /api/v1/customer/disputes": "listCustomerDisputes",
  "POST /api/v1/merchant/jobs/{id}/cancel": "cancelMerchantJob",
  "POST /api/v1/merchant/jobs/{id}/no-show": "reportMerchantJobNoShow",
  "POST /api/v1/merchant/jobs/{id}/quote": "submitMerchantQuote",
  "POST /api/v1/merchant/jobs/{id}/cod-confirmation": "confirmMerchantCod",
  "GET /api/v1/merchant/jobs/{id}/invoice": "getMerchantJobInvoice",
  "POST /api/v1/merchant/jobs/{id}/assign-technician": "assignTechnicianToJob",
  "POST /api/v1/merchant/jobs/{id}/disputes": "createMerchantDispute",
  "GET /api/v1/merchant/disputes": "listMerchantDisputes",
  "GET /api/v1/technician/jobs": "listTechnicianJobs",
  "POST /api/v1/technician/jobs/{id}/start": "startTechnicianJob",
  "GET /api/v1/admin/disputes": "listAdminDisputes",
  "POST /api/v1/admin/disputes/{id}/resolution": "resolveAdminDispute",
  "GET /api/v1/admin/bookings/{id}/invoice": "getAdminBookingInvoice",
  "GET /api/v1/customer/profile": "getCustomerProfile",
  "PATCH /api/v1/customer/profile": "updateCustomerProfile",
  "GET /api/v1/profile": "getProfile",
  "PATCH /api/v1/profile": "updateProfile",
  "PATCH /api/v1/customer/addresses/{id}": "updateCustomerAddress",
  "DELETE /api/v1/customer/addresses/{id}": "deleteCustomerAddress",
  "GET /api/v1/notifications": "listNotifications",
  "POST /api/v1/notifications/{id}/read": "markNotificationRead",
  "GET /api/v1/notification-preferences": "getNotificationPreferences",
  "PUT /api/v1/notification-preferences": "updateNotificationPreferences",
  "GET /api/v1/merchant/analytics": "getMerchantAnalytics",
  "PATCH /api/v1/merchant/availability": "updateMerchantAvailability",
  "GET /api/v1/admin/bookings": "listAdminBookings",
  "GET /api/v1/admin/merchants": "listAdminMerchants",
  "POST /api/v1/technician/jobs/{id}/accept": "acceptTechnicianJob",
  "POST /api/v1/technician/jobs/{id}/quote": "submitTechnicianQuote",
  "POST /api/v1/technician/jobs/{id}/complete": "completeTechnicianJob",
  "GET /api/v1/customer/data-export": "exportCustomerData",
  "POST /api/v1/customer/bookings/{id}/rebook": "rebookCustomerBooking",
  "GET /api/v1/customer/favourites": "listCustomerFavourites",
  "PUT /api/v1/customer/favourites/merchants/{merchantId}": "addFavouriteMerchant",
  "DELETE /api/v1/customer/favourites/merchants/{merchantId}": "removeFavouriteMerchant",
  "PUT /api/v1/customer/favourites/services/{serviceId}": "addFavouriteService",
  "DELETE /api/v1/customer/favourites/services/{serviceId}": "removeFavouriteService",
  "GET /api/v1/providers": "listProviderProfiles",
  "GET /api/v1/providers/{merchantId}": "getProviderProfile",
  "GET /api/v1/merchant/earnings": "listMerchantEarnings",
  "GET /api/v1/admin/exports/bookings.csv": "exportAdminBookingsCsv",
  "GET /api/v1/admin/exports/merchants.csv": "exportAdminMerchantsCsv",
  "GET /api/v1/admin/exports/disputes.csv": "exportAdminDisputesCsv",
  "GET /api/v1/admin/exports/audit-log.csv": "exportAdminAuditLogCsv",
  "GET /api/v1/merchant/exports/bookings.csv": "exportMerchantBookingsCsv",
  "GET /api/v1/merchant/exports/earnings.csv": "exportMerchantEarningsCsv",
};

/**
 * Operations registered in api/app.ts without auth.requireSession.
 * Everything else requires the session + CSRF cookies, and unsafe methods
 * additionally require the X-CSRF-Token header (api/auth.ts requireSession).
 * GET /metrics is gated by its own bearer token instead.
 */
const publicOperations = new Set([
  "GET /openapi.json",
  "GET /health/live",
  "GET /health/ready",
  "POST /api/v1/auth/code",
  "POST /api/v1/auth/verify",
  "GET /api/v1/services",
  "GET /api/v1/providers",
  "GET /api/v1/providers/{merchantId}",
]);

const httpMethods = ["get", "post", "put", "patch", "delete"] as const;
const safeMethods = new Set(["get", "head"]);

function schemaRef(name: string): JsonObject {
  return { $ref: `#/components/schemas/${name}` };
}

function jsonContent(schema: JsonObject): JsonObject {
  return { "application/json": { schema } };
}

function buildOpenApiDocument(): JsonObject {
  // Deep-clone the readonly literal so normalization never mutates it.
  const document = JSON.parse(JSON.stringify(baseDocument)) as JsonObject;
  const paths = document.paths as Record<string, Record<string, JsonObject>>;
  const seenOperations = new Set<string>();

  for (const [path, pathItem] of Object.entries(paths)) {
    for (const method of httpMethods) {
      const operation = pathItem[method];
      if (!operation) continue;
      const key = `${method.toUpperCase()} ${path}`;
      seenOperations.add(key);

      // Unique camelCase operationId for client generators.
      const operationId = operationIds[key];
      if (!operationId) throw new Error(`Missing operationId for ${key} in api/openapi.ts`);
      operation.operationId = operationId;

      // Every {param} in the path must be declared; all :id route params in
      // api/app.ts are UUIDs validated by their handlers.
      const parameters = (operation.parameters ?? []) as JsonObject[];
      for (const match of path.matchAll(/\{([^}]+)\}/g)) {
        if (!parameters.some((parameter) => parameter.name === match[1])) {
          parameters.push({
            name: match[1],
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          });
        }
      }
      if (parameters.length) operation.parameters = parameters;

      // Security, mirroring requireSession in api/auth.ts.
      if (key === "GET /metrics") {
        operation.security = [{ metricsBearer: [] }];
      } else if (publicOperations.has(key)) {
        operation.security = [];
      } else {
        const requirement: JsonObject = { sessionCookie: [], csrfCookie: [] };
        if (!safeMethods.has(method)) requirement.csrfHeader = [];
        operation.security = [requirement];
      }

      // Typed request/response schemas.
      const typed = typedOperations[key];
      if (typed?.request) {
        operation.requestBody = {
          required: true,
          content: jsonContent(schemaRef(typed.request)),
        };
      }
      const responses = operation.responses as Record<string, JsonObject>;
      for (const [status, schemaName] of Object.entries(typed?.responses ?? {})) {
        const response = responses[status];
        if (!response)
          throw new Error(`typedOperations documents ${key} ${status}, which is not a response`);
        response.content = jsonContent(schemaRef(schemaName));
      }

      // Every error response references ApiError. The single exception is
      // GET /health/ready 503, whose body is the readiness object, not an
      // error envelope (verified in api/app.ts). A default response covers
      // the global 400/413/429/500 envelope from api/app.ts middleware.
      for (const [status, response] of Object.entries(responses)) {
        if (Number(status) >= 400 && !(key === "GET /health/ready" && status === "503")) {
          response.content = jsonContent(schemaRef("ApiError"));
        }
      }
      responses.default = {
        description:
          "Unexpected error (invalid JSON, payload too large, rate limit, or internal error) in the standard error envelope.",
        content: jsonContent(schemaRef("ApiError")),
      };
    }
  }
  // Stale table keys would silently stop applying; fail loudly instead.
  for (const key of [...Object.keys(operationIds), ...Object.keys(typedOperations)]) {
    if (!seenOperations.has(key))
      throw new Error(`api/openapi.ts tables document ${key}, which is not an operation`);
  }
  return document;
}

export const openApiDocument = buildOpenApiDocument();
