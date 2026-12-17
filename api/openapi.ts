export const openApiDocument = {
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
        summary: "List the customer's or merchant's own private support requests",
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
          "403": { description: "Support/admin role required." },
          "409": {
            description: "Version changed or request unavailable; refresh before replying.",
          },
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
          "Ready only when PostgreSQL, auth, and email delivery are configured and the database probe succeeds. Production without those dependencies is never ready.",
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
                properties: { email: { type: "string", format: "email" } },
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
          "429": { description: "Rate limit reached." },
        },
      },
    },
    "/api/v1/auth/me": {
      get: {
        summary: "Read the authenticated session",
        description: "Requires session and matching X-CSRF-Token cookie/header values.",
        responses: {
          "200": { description: "Session subject and roles." },
          "401": { description: "Authentication required." },
        },
      },
    },
    "/api/v1/auth/logout": {
      post: {
        summary: "Revoke the authenticated session",
        description: "Requires session and matching X-CSRF-Token cookie/header values.",
        responses: {
          "204": { description: "Session revoked." },
          "401": { description: "Authentication required." },
        },
      },
    },
    "/api/v1/services": {
      get: {
        summary: "List active services",
        responses: { "200": { description: "Public service catalog." } },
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
          "400": { description: "Invalid input or missing idempotency key." },
          "401": { description: "Authentication required." },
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
          "401": { description: "Authentication/CSRF required." },
          "403": { description: "Role or eligibility required." },
          "409": { description: "State conflict." },
          "429": { description: "Rate limited." },
        },
      },
      get: {
        summary: "Read the caller's latest merchant application",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication/CSRF required." },
          "403": { description: "Role or eligibility required." },
        },
      },
    },
    "/api/v1/merchant-application/withdraw": {
      post: {
        summary: "Withdraw a pending merchant application",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
          "403": { description: "Role or eligibility required." },
        },
      },
    },
    "/api/v1/merchant/profile": {
      get: {
        summary: "Read own merchant profile and priced services",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication/CSRF required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
      patch: {
        summary: "Update own merchant profile / accepting-jobs toggle",
        responses: {
          "200": { description: "OK." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
          "403": { description: "Role or eligibility required." },
        },
      },
      post: {
        summary: "Add a technician, optionally inviting by email",
        responses: {
          "201": { description: "Created." },
          "400": { description: "Invalid input." },
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
          "404": { description: "Not found or not owned by the caller." },
        },
      },
    },
    "/api/v1/notification-preferences": {
      get: {
        summary: "Read own email/WhatsApp notification preferences and WhatsApp consent state",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
          "409": { description: "State conflict." },
        },
      },
    },
    "/api/v1/merchant/analytics": {
      get: {
        summary: "Own merchant analytics: offers, jobs by status, COD totals, rating, last 30 days",
        responses: {
          "200": { description: "OK." },
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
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
          "401": { description: "Authentication/CSRF required." },
          "403": { description: "Role or eligibility required." },
          "404": { description: "Not found or not owned by the caller." },
          "409": { description: "State conflict." },
        },
      },
    },
  },
  components: {
    schemas: {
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
        required: ["error", "requestId"],
        properties: {
          error: { type: "object", required: ["code", "message"] },
          requestId: { type: "string", format: "uuid" },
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
            items: {
              type: "string",
              enum: ["customer", "merchant", "technician", "support", "admin"],
            },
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
        },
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
    },
  },
} as const;
