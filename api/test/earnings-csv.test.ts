// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";

import { createCsvExportHandlers, csvCell, toCsv } from "../csv-exports";
import { createEarningsHandlers } from "../earnings";

type Call = { sql: string; values: unknown[] };
type Responder = (sql: string, values: unknown[]) => { rows: unknown[] } | undefined;

/** Fake pool: records every statement, answers from the test's responder. */
function fakePool(respond: Responder = () => undefined) {
  const calls: Call[] = [];
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
    return respond(sql, values) ?? { rows: [] };
  });
  const client = { query, release: vi.fn() } as unknown as PoolClient;
  const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as Pick<Pool, "connect">;
  return { pool, calls };
}

function mockResponse(auth?: { subjectId: string; roles: string[] }) {
  const captured = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    jsonBody: undefined as unknown,
    sentBody: undefined as string | undefined,
  };
  const response = {
    locals: auth ? { auth } : {},
    status(code: number) {
      captured.statusCode = code;
      return response;
    },
    set(headers: Record<string, string>) {
      Object.assign(captured.headers, headers);
      return response;
    },
    json(body: unknown) {
      captured.jsonBody = body;
      return response;
    },
    send(body: string) {
      captured.sentBody = body;
      return response;
    },
  };
  return { response: response as unknown as Response, captured };
}

function mockRequest(query: Record<string, string> = {}): Request {
  return { query, params: {} } as unknown as Request;
}

const merchantId = randomUUID();
const adminId = randomUUID();
const bookingId = randomUUID();
const paymentId = randomUUID();

const earningRow = {
  booking_id: bookingId,
  payment_id: paymentId,
  service_name: "AC repair",
  service_category: "ac",
  completed_at: new Date("2026-12-01T10:00:00.000Z"),
  customer_confirmed_at: new Date("2026-12-01T10:05:00.000Z"),
  cash_confirmed_at: new Date("2026-12-01T10:10:00.000Z"),
  payment_method: "cash",
  payment_status: "confirmed",
  currency: "INR",
  gross_paise: 85000,
  invoice_number: "INV-2026-000001",
  invoice_total_paise: 85000,
};

function earningsResponder(sql: string) {
  if (sql.includes("FROM merchant_profile WHERE subject_id"))
    return { rows: [{ subject_id: merchantId }] };
  if (sql.includes("count(*)::int AS entries"))
    return { rows: [{ entries: 2, gross_paise: "135000" }] };
  if (sql.includes("FROM booking_payment p")) return { rows: [earningRow] };
  return undefined;
}

describe("merchant earnings ledger", () => {
  it("returns own completed, cash-confirmed entries with 0% pilot commission and range totals", async () => {
    const { pool, calls } = fakePool(earningsResponder);
    const handlers = createEarningsHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: merchantId, roles: ["merchant"] });
    await handlers.listMerchantEarnings(
      mockRequest({ from: "2026-12-01", to: "2026-12-31", limit: "10", offset: "0" }),
      response,
    );
    expect(captured.statusCode).toBe(200);
    const body = captured.jsonBody as {
      items: Array<Record<string, unknown>>;
      totals: Record<string, unknown>;
      pagination: Record<string, unknown>;
      range: Record<string, unknown>;
    };
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      bookingId,
      paymentId,
      grossPaise: 85000,
      commissionRateBps: 0,
      commissionPaise: 0,
      netPaise: 85000,
      currency: "INR",
      invoiceTotalPaise: 85000,
    });
    expect(body.totals).toMatchObject({
      entries: 2,
      grossPaise: 135000,
      commissionPaise: 0,
      netPaise: 135000,
      currency: "INR",
    });
    expect(body.pagination).toEqual({ limit: 10, offset: 0, total: 2 });
    // Date-only `to` covers the whole named UTC day (exclusive next day).
    expect(body.range).toEqual({
      from: "2026-12-01T00:00:00.000Z",
      to: "2027-01-01T00:00:00.000Z",
    });
    const ledgerQuery = calls.find((call) => call.sql.includes("FROM booking_payment p"));
    expect(ledgerQuery?.sql).toContain("b.status = 'completed'");
    expect(ledgerQuery?.sql).toContain("p.status = 'confirmed'");
    expect(ledgerQuery?.sql).toContain("p.amount_paise AS gross_paise");
    expect(ledgerQuery?.values).toEqual([
      merchantId,
      "2026-12-01T00:00:00.000Z",
      "2027-01-01T00:00:00.000Z",
      10,
      0,
    ]);
  });

  it("rejects unauthenticated and non-merchant callers before touching the pool", async () => {
    const { pool } = fakePool(earningsResponder);
    const handlers = createEarningsHandlers(pool);
    const anonymous = mockResponse();
    await handlers.listMerchantEarnings(mockRequest(), anonymous.response);
    expect(anonymous.captured.statusCode).toBe(401);

    const customer = mockResponse({ subjectId: randomUUID(), roles: ["customer"] });
    await handlers.listMerchantEarnings(mockRequest(), customer.response);
    expect(customer.captured.statusCode).toBe(403);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("rejects invalid dates, inverted ranges and bad pagination", async () => {
    const { pool } = fakePool(earningsResponder);
    const handlers = createEarningsHandlers(pool);
    const queries: Array<Record<string, string>> = [
      { from: "2026-02-30" },
      { from: "2026-12-31", to: "2026-12-01" },
      { from: "not-a-date" },
      { limit: "0" },
      { limit: "101" },
    ];
    for (const query of queries) {
      const { response, captured } = mockResponse({ subjectId: merchantId, roles: ["merchant"] });
      await handlers.listMerchantEarnings(mockRequest(query), response);
      expect(captured.statusCode).toBe(400);
    }
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("returns 404 when the merchant role has no merchant profile", async () => {
    const { pool } = fakePool(() => ({ rows: [] }));
    const handlers = createEarningsHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: merchantId, roles: ["merchant"] });
    await handlers.listMerchantEarnings(mockRequest(), response);
    expect(captured.statusCode).toBe(404);
    expect(captured.jsonBody).toMatchObject({ error: { code: "MERCHANT_NOT_FOUND" } });
  });
});

describe("csv serialisation", () => {
  it("escapes quotes, commas and newlines and guards formula injection", () => {
    expect(csvCell('Say "hi", then go')).toBe('"Say ""hi"", then go"');
    expect(csvCell("line one\nline two")).toBe('"line one\nline two"');
    expect(csvCell("=2+5+cmd|' /C calc'!A0")).toBe("'=2+5+cmd|' /C calc'!A0");
    expect(csvCell("+SUM(A1:A9)")).toBe("'+SUM(A1:A9)");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@SUM(1+1)")).toBe("'@SUM(1+1)");
    expect(csvCell('  =HYPERLINK("http://example.test")')).toBe(
      '"\'  =HYPERLINK(""http://example.test"")"',
    );
    expect(csvCell("\t=1+1")).toBe("'\t=1+1");
    // Genuine numbers and ordinary text are untouched.
    expect(csvCell(-250)).toBe("-250");
    expect(csvCell(85000)).toBe("85000");
    expect(csvCell("Tanuku")).toBe("Tanuku");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(true)).toBe("true");
    expect(csvCell({ status: "open" })).toBe('"{""status"":""open""}"');
    expect(csvCell(new Date("2026-12-01T00:00:00.000Z"))).toBe("2026-12-01T00:00:00.000Z");
  });

  it("builds CRLF-terminated CSV with a header row", () => {
    expect(
      toCsv(
        ["a", "b"],
        [
          [1, "=x"],
          [2, null],
        ],
      ),
    ).toBe("a,b\r\n1,'=x\r\n2,\r\n");
    expect(toCsv(["a"], [])).toBe("a\r\n");
  });
});

const bookingExportRow = {
  booking_id: bookingId,
  status: "completed",
  customer_id: randomUUID(),
  merchant_id: merchantId,
  technician_id: null,
  service_name: "=cmd service",
  service_category: "ac",
  locality: 'Tanuku, "old town"',
  scheduled_at: new Date("2026-12-01T09:00:00.000Z"),
  visit_price_paise: 40000,
  labor_estimate_paise: 45000,
  parts_estimate_paise: null,
  currency: "INR",
  payment_method: "cash_on_completion",
  completed_at: new Date("2026-12-01T10:00:00.000Z"),
  cancelled_at: null,
  created_at: new Date("2026-11-30T09:00:00.000Z"),
  updated_at: new Date("2026-12-01T10:10:00.000Z"),
  payment_status: "confirmed",
  amount_paid_paise: 85000,
  cash_confirmed_at: new Date("2026-12-01T10:10:00.000Z"),
  invoice_number: "INV-2026-000001",
  invoice_total_paise: 85000,
};

function auditCalls(calls: Call[]) {
  return calls.filter((call) => call.sql.includes("INSERT INTO audit_log"));
}

describe("csv exports", () => {
  it("exports admin bookings as an audited CSV download with escaped cells", async () => {
    const { pool, calls } = fakePool((sql) =>
      sql.includes("FROM service_booking b") ? { rows: [bookingExportRow] } : undefined,
    );
    const handlers = createCsvExportHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: adminId, roles: ["admin"] });
    await handlers.exportAdminBookingsCsv(
      mockRequest({ status: "completed", from: "2026-11-01", to: "2026-12-31", limit: "50" }),
      response,
    );
    expect(captured.statusCode).toBe(200);
    expect(captured.headers["Content-Type"]).toBe("text/csv; charset=utf-8");
    expect(captured.headers["Content-Disposition"]).toMatch(
      /^attachment; filename="fixhub24-bookings-\d{8}-\d{6}Z\.csv"$/,
    );
    expect(captured.headers["Cache-Control"]).toBe("no-store");
    expect(captured.headers["X-Export-Row-Count"]).toBe("1");
    expect(captured.headers["X-Export-Truncated"]).toBe("false");
    expect(captured.sentBody?.startsWith("\uFEFFbooking_id,status,customer_id,")).toBe(true);
    expect(captured.sentBody).toContain("'=cmd service");
    expect(captured.sentBody).toContain('"Tanuku, ""old town"""');
    expect(captured.sentBody).not.toContain("address_text");
    // Bounded fetch: limit + 1 rows to detect truncation.
    const select = calls.find((call) => call.sql.includes("FROM service_booking b"));
    expect(select?.values).toEqual([
      "completed",
      null,
      "2026-11-01T00:00:00.000Z",
      "2027-01-01T00:00:00.000Z",
      51,
    ]);
    const audits = auditCalls(calls);
    expect(audits).toHaveLength(1);
    expect(audits[0].values[1]).toBe(adminId);
    expect(audits[0].values[2]).toBe("admin");
    expect(audits[0].values[3]).toBe("admin.export.bookings");
    expect(JSON.parse(String(audits[0].values[6]))).toMatchObject({
      rowCount: 1,
      truncated: false,
      limit: 50,
      status: "completed",
    });
    expect(calls.map((call) => call.sql)).toContain("COMMIT");
  });

  it("reports truncation instead of silently dropping rows beyond the limit", async () => {
    const second = { ...bookingExportRow, booking_id: randomUUID() };
    const { pool, calls } = fakePool((sql) =>
      sql.includes("FROM service_booking b") ? { rows: [bookingExportRow, second] } : undefined,
    );
    const handlers = createCsvExportHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: adminId, roles: ["admin"] });
    await handlers.exportAdminBookingsCsv(mockRequest({ limit: "1" }), response);
    expect(captured.headers["X-Export-Row-Count"]).toBe("1");
    expect(captured.headers["X-Export-Truncated"]).toBe("true");
    expect(captured.sentBody).not.toContain(second.booking_id);
    expect(JSON.parse(String(auditCalls(calls)[0].values[6]))).toMatchObject({
      rowCount: 1,
      truncated: true,
    });
  });

  it("exports admin merchants, disputes and audit log, each audited", async () => {
    const { pool, calls } = fakePool((sql) => {
      if (sql.includes("FROM merchant_profile m"))
        return {
          rows: [
            {
              merchant_id: merchantId,
              business_name: "@Formula Traders",
              public_phone: null,
              verification_status: "verified",
              accepting_jobs: true,
              service_radius_km: "5.00",
              active_services: 2,
              active_technicians: 1,
              completed_jobs: 3,
              created_at: new Date("2026-11-01T00:00:00.000Z"),
              updated_at: new Date("2026-11-02T00:00:00.000Z"),
            },
          ],
        };
      if (sql.includes("FROM booking_dispute d"))
        return {
          rows: [
            {
              dispute_id: randomUUID(),
              booking_id: bookingId,
              raised_by: randomUUID(),
              raised_by_role: "customer",
              category: "price",
              description: "=HYPERLINK(evil) charged more than quoted",
              status: "open",
              previous_booking_status: "completed",
              resolution: "",
              resolved_by: null,
              resolved_at: null,
              created_at: new Date("2026-12-02T00:00:00.000Z"),
              updated_at: new Date("2026-12-02T00:00:00.000Z"),
            },
          ],
        };
      if (sql.includes("FROM audit_log"))
        return {
          rows: [
            {
              audit_id: randomUUID(),
              actor_id: adminId,
              actor_role: "admin",
              action: "admin.bookings_listed",
              entity_type: "service_booking",
              entity_id: adminId,
              metadata: { limit: 50 },
              created_at: new Date("2026-12-02T00:00:00.000Z"),
            },
          ],
        };
      return undefined;
    });
    const handlers = createCsvExportHandlers(pool);
    const admin = () => mockResponse({ subjectId: adminId, roles: ["admin"] });

    const merchants = admin();
    await handlers.exportAdminMerchantsCsv(
      mockRequest({ verificationStatus: "verified" }),
      merchants.response,
    );
    expect(merchants.captured.sentBody).toContain("'@Formula Traders");
    expect(merchants.captured.headers["Content-Disposition"]).toContain("fixhub24-merchants-");

    const disputes = admin();
    await handlers.exportAdminDisputesCsv(mockRequest({ status: "open" }), disputes.response);
    expect(disputes.captured.sentBody).toContain("'=HYPERLINK(evil) charged more than quoted");

    const audit = admin();
    await handlers.exportAdminAuditLogCsv(
      mockRequest({ entityType: "service_booking", actorRole: "admin" }),
      audit.response,
    );
    expect(audit.captured.sentBody).toContain('"{""limit"":50}"');
    expect(audit.captured.headers["Content-Disposition"]).toContain("fixhub24-audit-log-");

    expect(auditCalls(calls).map((call) => call.values[3])).toEqual([
      "admin.export.merchants",
      "admin.export.disputes",
      "admin.export.audit-log",
    ]);
  });

  it("exports only the merchant's own bookings and earnings, without customer ids", async () => {
    const { pool, calls } = fakePool((sql) => {
      if (sql.includes("FROM merchant_profile WHERE subject_id"))
        return { rows: [{ subject_id: merchantId }] };
      if (sql.includes("FROM service_booking b")) return { rows: [bookingExportRow] };
      if (sql.includes("FROM booking_payment p")) return { rows: [earningRow] };
      return undefined;
    });
    const handlers = createCsvExportHandlers(pool);
    const merchant = () => mockResponse({ subjectId: merchantId, roles: ["merchant"] });

    const bookings = merchant();
    await handlers.exportMerchantBookingsCsv(mockRequest(), bookings.response);
    expect(bookings.captured.statusCode).toBe(200);
    expect(bookings.captured.sentBody).not.toContain("customer_id");
    expect(bookings.captured.sentBody).not.toContain(bookingExportRow.customer_id);
    const bookingSelect = calls.find((call) => call.sql.includes("FROM service_booking b"));
    expect(bookingSelect?.sql).toContain("b.merchant_id = $1");
    expect(bookingSelect?.values[0]).toBe(merchantId);

    const earnings = merchant();
    await handlers.exportMerchantEarningsCsv(mockRequest(), earnings.response);
    expect(earnings.captured.statusCode).toBe(200);
    expect(earnings.captured.sentBody).toContain(
      "gross_paise,commission_rate_bps,commission_paise,net_paise",
    );
    expect(earnings.captured.sentBody).toContain(",85000,0,0,85000,");
    expect(auditCalls(calls).map((call) => call.values[3])).toEqual([
      "merchant.export.merchant-bookings",
      "merchant.export.merchant-earnings",
    ]);
  });

  it("enforces roles in the handlers and validates filters and bounds", async () => {
    const { pool } = fakePool(earningsResponder);
    const handlers = createCsvExportHandlers(pool);

    const merchantOnAdmin = mockResponse({ subjectId: merchantId, roles: ["merchant"] });
    await handlers.exportAdminBookingsCsv(mockRequest(), merchantOnAdmin.response);
    expect(merchantOnAdmin.captured.statusCode).toBe(403);

    const adminOnMerchant = mockResponse({ subjectId: adminId, roles: ["admin"] });
    await handlers.exportMerchantEarningsCsv(mockRequest(), adminOnMerchant.response);
    expect(adminOnMerchant.captured.statusCode).toBe(403);

    const anonymous = mockResponse();
    await handlers.exportAdminAuditLogCsv(mockRequest(), anonymous.response);
    expect(anonymous.captured.statusCode).toBe(401);
    expect(pool.connect).not.toHaveBeenCalled();

    for (const [handler, query] of [
      [handlers.exportAdminBookingsCsv, { status: "bogus" }],
      [handlers.exportAdminBookingsCsv, { limit: "5001" }],
      [handlers.exportAdminMerchantsCsv, { verificationStatus: "bogus" }],
      [handlers.exportAdminDisputesCsv, { from: "2026-13-01" }],
      [handlers.exportAdminAuditLogCsv, { entityId: "not-a-uuid" }],
      [handlers.exportMerchantBookingsCsv, { limit: "0" }],
    ] as const) {
      const roles = handler.name.startsWith("exportMerchant") ? ["merchant"] : ["admin"];
      const { response, captured } = mockResponse({
        subjectId: roles[0] === "merchant" ? merchantId : adminId,
        roles,
      });
      await handler(mockRequest(query), response);
      expect(captured.statusCode).toBe(400);
    }
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("returns 404 for merchant exports when no merchant profile exists", async () => {
    const { pool, calls } = fakePool(() => ({ rows: [] }));
    const handlers = createCsvExportHandlers(pool);
    const { response, captured } = mockResponse({ subjectId: merchantId, roles: ["merchant"] });
    await handlers.exportMerchantEarningsCsv(mockRequest(), response);
    expect(captured.statusCode).toBe(404);
    expect(auditCalls(calls)).toHaveLength(0);
  });
});
