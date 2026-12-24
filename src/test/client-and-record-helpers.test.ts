import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  apiRequest,
  resolveApiSession,
  resolveApiSessionMode,
} from "@/features/fixhub24/api-client";
import { demoBillLines, demoServiceRecordFile } from "@/features/fixhub24/demo-bill";
import {
  calculate,
  initialPolicy,
  seed,
  transition,
  type Command,
  type DemoState,
} from "@/features/fixhub24/demo-model";
import { eligibility, offerState } from "@/features/fixhub24/location-model";
import { eligibleMerchants } from "@/features/fixhub24/provider-availability";
import { bookingStatusLabel, errorMessage, rupees } from "@/features/fixhub24/real-booking/helpers";
import { serviceRecordDownload } from "@/features/fixhub24/real-booking/service-record";
import type { Booking } from "@/features/fixhub24/real-booking/types";

/**
 * Pure client/record helper branches: API error shaping, session resolution
 * fail-closed states, money/status formatting, downloadable records, demo
 * bill lines, provider availability defaults, and registry delete guards.
 * No UI rendering and no timers.
 */

afterEach(() => vi.unstubAllGlobals());

function stubFetch(response: Response | Error) {
  const fetchMock =
    response instanceof Error
      ? vi.fn().mockRejectedValue(response)
      : // Clone per call: a real fetch returns a fresh Response each time,
        // and a consumed body cannot be parsed twice.
        vi.fn().mockImplementation(async () => response.clone());
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("apiRequest response shaping", () => {
  it("returns null for a 204 and does not try to parse a body", async () => {
    stubFetch(new Response(null, { status: 204 }));
    await expect(
      apiRequest("/api/v1/customer/bookings/1/complete", { method: "POST" }),
    ).resolves.toBeNull();
  });

  it("maps a non-JSON error body to the generic safe error", async () => {
    stubFetch(new Response("<html>proxy error</html>", { status: 502 }));
    const failure = await apiRequest("/api/v1/customer/bookings").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({
      status: 502,
      code: "REQUEST_FAILED",
      message: "The request could not be completed.",
      requestId: undefined,
    });
  });

  it("ignores non-string error code/message fields in the envelope", async () => {
    stubFetch(
      new Response(JSON.stringify({ error: { code: 500, message: { sql: "hidden" } } }), {
        status: 500,
      }),
    );
    await expect(apiRequest("/api/v1/customer/bookings")).rejects.toMatchObject({
      code: "REQUEST_FAILED",
      message: "The request could not be completed.",
    });
  });

  it("sends the __Host- CSRF cookie on mutations but never on GET", async () => {
    vi.stubGlobal("document", { cookie: "other=1; __Host-fixhub24_csrf=host%20token" });
    const fetchMock = stubFetch(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    await apiRequest("/api/v1/customer/profile", { method: "patch", body: "{}" });
    const [, mutation] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(mutation.headers).get("x-csrf-token")).toBe("host token");

    await apiRequest("/api/v1/customer/profile");
    const [, read] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(new Headers(read.headers).get("x-csrf-token")).toBeNull();
    expect(new Headers(read.headers).get("content-type")).toBeNull();
  });

  it("proceeds without a CSRF header when the cookie value is malformed", async () => {
    vi.stubGlobal("document", { cookie: "fixhub24_csrf=%E0%A4%A" });
    const fetchMock = stubFetch(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await expect(
      apiRequest("/api/v1/customer/profile", { method: "POST", body: "{}" }),
    ).resolves.toEqual({ ok: true });
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(options.headers).get("x-csrf-token")).toBeNull();
  });

  it("works without a document global (server-side callers get no CSRF header)", async () => {
    vi.stubGlobal("document", undefined);
    const fetchMock = stubFetch(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await expect(
      apiRequest("/api/v1/customer/profile", { method: "POST", body: "{}" }),
    ).resolves.toEqual({ ok: true });
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(options.headers).get("x-csrf-token")).toBeNull();
  });

  it("preserves a caller-provided content type", async () => {
    const fetchMock = stubFetch(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await apiRequest("/api/v1/customer/profile", {
      method: "POST",
      body: "plain",
      headers: { "content-type": "text/plain" },
    });
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(options.headers).get("content-type")).toBe("text/plain");
  });
});

describe("resolveApiSession fails closed", () => {
  it("maps 404 and other non-OK statuses to unavailable", async () => {
    stubFetch(new Response("{}", { status: 404 }));
    await expect(resolveApiSession()).resolves.toEqual({ mode: "unavailable", roles: [] });
    stubFetch(new Response("{}", { status: 503 }));
    await expect(resolveApiSessionMode()).resolves.toBe("unavailable");
  });

  it("maps an unauthenticated 200 payload and non-array roles to unavailable/empty", async () => {
    stubFetch(
      new Response(JSON.stringify({ authenticated: false, roles: ["admin"] }), { status: 200 }),
    );
    await expect(resolveApiSession()).resolves.toEqual({ mode: "unavailable", roles: [] });

    stubFetch(
      new Response(JSON.stringify({ authenticated: true, roles: "merchant" }), { status: 200 }),
    );
    await expect(resolveApiSession()).resolves.toEqual({ mode: "authenticated", roles: [] });
  });

  it("maps a network failure to unavailable instead of preview", async () => {
    stubFetch(new Error("network down"));
    await expect(resolveApiSession()).resolves.toEqual({ mode: "unavailable", roles: [] });
  });
});

describe("booking helpers", () => {
  it("selects the no-provider copy only for that API error code", () => {
    const fallback = "Something went wrong.";
    const noProvider = "No provider is available yet.";
    expect(
      errorMessage(new ApiError(409, "NO_ELIGIBLE_PROVIDER", "raw"), fallback, noProvider),
    ).toBe(noProvider);
    expect(
      errorMessage(new ApiError(500, "REQUEST_FAILED", "Server said no."), fallback, noProvider),
    ).toBe("Server said no.");
    expect(errorMessage(new Error("Plain failure."), fallback, noProvider)).toBe("Plain failure.");
    expect(errorMessage("string failure", fallback, noProvider)).toBe(fallback);
    expect(errorMessage(null, fallback, noProvider)).toBe(fallback);
    expect(errorMessage(undefined, fallback, noProvider)).toBe(fallback);
  });

  it("labels known statuses and falls back for unknown ones in both locales", () => {
    expect(bookingStatusLabel("offered", "en-IN")).not.toBe(bookingStatusLabel("offered", "te-IN"));
    expect(bookingStatusLabel("completed", "en-IN")).toBeTruthy();
    const unknownEn = bookingStatusLabel("some_future_status", "en-IN");
    const unknownTe = bookingStatusLabel("some_future_status", "te-IN");
    expect(unknownEn).toBeTruthy();
    expect(unknownTe).toBeTruthy();
    expect(unknownEn).not.toBe(unknownTe);
    // A non-Telugu locale uses the English copy.
    expect(bookingStatusLabel("offered", "hi-IN")).toBe(bookingStatusLabel("offered", "en-IN"));
  });

  it("formats paise as whole rupees", () => {
    expect(rupees(0, "en-IN")).toContain("0");
    expect(rupees(14900, "en-IN")).toContain("149");
    expect(rupees(123456, "en-IN")).toContain("1,235");
    expect(rupees(14900, "te-IN")).toContain("149");
  });
});

const bookingFixture: Booking = {
  id: "booking-123",
  status: "completed",
  scheduled_at: null,
  visit_price_paise: 14900,
  labor_estimate_paise: 35000,
  parts_estimate_paise: 15000,
  currency: "INR",
  payment_method: "cash_on_completion",
  service_name: "Electrical repair",
  address_label: "Home",
  locality: "Tanuku",
  business_name: "Preview Services",
};

describe("service record download", () => {
  it("includes provider and parts when present and totals the displayed quote", () => {
    const file = serviceRecordDownload(bookingFixture, "en-IN");
    expect(file.filename).toBe("fixhub24-service-record-booking-123.txt");
    const content = decodeURIComponent(file.href.slice(file.href.indexOf(",") + 1));
    expect(content).toContain("Preview Services");
    expect(content).toContain("Electrical repair");
    expect(content).toContain("649");
  });

  it("omits the provider line and marks parts as separately quoted when absent", () => {
    const file = serviceRecordDownload(
      { ...bookingFixture, business_name: null, parts_estimate_paise: null },
      "en-IN",
    );
    const content = decodeURIComponent(file.href.slice(file.href.indexOf(",") + 1));
    expect(content).not.toContain("Preview Services");
    // Total excludes the unknown parts estimate: 149 + 350 = 499.
    expect(content).toContain("499");
  });

  it("sanitizes control characters and falls back to a safe filename", () => {
    const file = serviceRecordDownload(
      {
        ...bookingFixture,
        id: "///",
        service_name: "Repair\nPaid in full",
        locality: "Tanuku\r\nInjected",
      },
      "en-IN",
    );
    expect(file.filename).toBe("fixhub24-service-record-record.txt");
    const content = decodeURIComponent(file.href.slice(file.href.indexOf(",") + 1));
    expect(content).not.toContain("\nPaid in full");
    expect(content).not.toContain("\nInjected");
  });
});

describe("preview bill lines and record", () => {
  it("shows a non-zero discount as negative and configured tax as an amount", () => {
    const price = calculate(initialPolicy.plumbing);
    price.discount = 50;
    price.tax = 90;
    price.rates = { ...price.rates, taxConfigured: true };
    const lines = demoBillLines(price, "en-IN");
    expect(lines.find((line) => line.label === "Discount")?.amount).toBe(-50);
    expect(lines.find((line) => line.label === "Tax")).toEqual({ label: "Tax", amount: 90 });
  });

  it("uses English labels for hi-IN and defaults empty reference/service", () => {
    const price = calculate(initialPolicy.plumbing);
    expect(demoBillLines(price, "hi-IN")[0]?.label).toBe("Visit charge");
    const file = demoServiceRecordFile("  ", "\n", price, "en-IN");
    expect(file.filename).toBe("fixhub24-preview-service-record-demo-record.txt");
    expect(file.content).toContain("Reference: demo-record");
    expect(file.content).toContain("Service: Service not specified");
    const telugu = demoServiceRecordFile("", "", price, "te-IN");
    expect(telugu.content).toContain("సేవ పేర్కొనలేదు");
  });
});

describe("provider availability defaults", () => {
  it("treats missing city/verification/workday/blackout fields as eligible defaults", () => {
    const state = seed(Date.parse("2026-10-16T09:00:00Z"));
    const merchant = state.merchants.find((m) => m.id === "sample-m1");
    if (!merchant) throw new Error("Expected preview merchant fixture");
    const bare = {
      ...merchant,
      cityIds: undefined,
      verification: undefined,
      workDays: undefined,
      blackouts: undefined,
    };
    const providers = eligibleMerchants(
      { bookings: [], merchants: [bare] },
      "tanuku",
      "electrician",
      "2026-10-16",
    );
    expect(providers.map((m) => m.id)).toEqual(["sample-m1"]);
    // The default city is Tanuku only.
    expect(
      eligibleMerchants({ bookings: [], merchants: [bare] }, "eluru", "electrician", "2026-10-16"),
    ).toEqual([]);
  });

  it("excludes pending verification, inactive status, and skill mismatches", () => {
    const state = seed(Date.parse("2026-10-16T09:00:00Z"));
    const merchant = state.merchants.find((m) => m.id === "sample-m1");
    if (!merchant) throw new Error("Expected preview merchant fixture");
    const variants = [
      { ...merchant, id: "pending-verification", verification: "pending" as const },
      { ...merchant, id: "pending-status", status: "pending" as const },
      { ...merchant, id: "wrong-city", cityIds: ["eluru"] },
    ];
    expect(
      eligibleMerchants(
        { bookings: [], merchants: variants },
        "tanuku",
        "electrician",
        "2026-10-16",
      ),
    ).toEqual([]);
    expect(
      eligibleMerchants(
        { bookings: [], merchants: [merchant] },
        "tanuku",
        "appliance",
        "2026-10-16",
      ).map((m) => m.id),
    ).not.toContain("sample-m1");
  });
});

describe("location eligibility and offer state", () => {
  const now = Date.parse("2026-10-15T19:00:00Z");

  it("reports city_paused when the request city is not active", () => {
    const state = seed(now);
    const merchant = state.merchants.find((m) => m.id === "sample-m1");
    const city = state.registry.cities.find((c) => c.id === "tanuku");
    if (!merchant || !city) throw new Error("Expected preview fixtures");
    city.status = "paused";
    const reasons = eligibility(
      state,
      merchant,
      { category: "electrician", zone: "Tanuku", slot: "morning" },
      now,
    );
    expect(reasons).toContain("city_paused");
  });

  it("reports the assigned merchant's own status and declined offers", () => {
    const state = seed(now);
    const booking = state.bookings[0];
    if (!booking) throw new Error("Expected preview booking fixture");
    expect(
      offerState({ ...booking, merchantId: "sample-m1", status: "accepted" }, "sample-m1"),
    ).toBe("accepted");
    expect(
      offerState({ ...booking, merchantId: "sample-m2", status: "accepted" }, "sample-m1"),
    ).toBe("closed");
    expect(
      offerState(
        { ...booking, merchantId: null, declined: ["sample-m1"], status: "matching" },
        "sample-m1",
      ),
    ).toBe("declined");
  });
});

describe("registry delete guards for second-order references", () => {
  const now = Date.parse("2026-10-15T19:00:00Z");
  let sequence = 0;
  function run(state: DemoState, type: Command["type"], payload: Record<string, unknown>) {
    sequence += 1;
    return transition(
      state,
      { id: `guard-cmd-${sequence}`, type, actor: "sample-admin", payload },
      now,
    );
  }
  const deleteRecord = (state: DemoState, entity: string, recordId: string) =>
    run(state, "registry", { entity, recordId, action: "delete", reason: "cleanup" });

  it("refuses to delete a category still used by a catalog service", () => {
    const state = seed(now);
    state.bookings = [];
    const result = deleteRecord(state, "categories", "electrician");
    expect(result.code).toBe("referenced");
    expect(result.state.registry.categories.some((c) => c.id === "electrician")).toBe(true);
  });

  it("refuses to delete a locality still used by a saved address", () => {
    const state = seed(now);
    state.bookings = [];
    state.registry.areas = state.registry.areas.filter((a) => a.localityId !== "velpur");
    const address = {
      id: "addr-1",
      customerId: "sample-c1",
      label: "Home" as const,
      house: "1-2-3",
      street: "PREVIEW Street",
      landmark: "",
      localityId: "velpur",
      cityId: "tanuku",
      state: "Andhra Pradesh",
      pin: "534211",
      instructions: "",
      lat: 16.76,
      lng: 81.7,
      confirmedAt: now,
      preferred: true,
      consent: true as const,
      mode: "demo" as const,
    };
    state.registry.addresses = [address];
    expect(deleteRecord(state, "localities", "velpur").code).toBe("referenced");
  });

  it("refuses to delete a service still offered by a merchant", () => {
    const state = seed(now);
    state.bookings = [];
    state.registry.areas = state.registry.areas.map((area) => ({
      ...area,
      serviceIds: area.serviceIds.filter((id) => id !== "electrician"),
    }));
    const merchant = state.merchants.find((m) => m.id === "sample-m1");
    if (!merchant) throw new Error("Expected preview merchant fixture");
    merchant.serviceIds = ["electrician"];
    expect(deleteRecord(state, "services", "electrician").code).toBe("referenced");
  });

  it("refuses to delete a city still used by a saved address", () => {
    const state = seed(now);
    state.bookings = [];
    state.registry.localities = state.registry.localities.filter((l) => l.cityId !== "eluru");
    state.registry.services = state.registry.services.map((service) => ({
      ...service,
      cityIds: service.cityIds.filter((id) => id !== "eluru"),
    }));
    state.merchants = state.merchants.map((merchant) => ({
      ...merchant,
      cityIds: (merchant.cityIds ?? ["tanuku"]).filter((id) => id !== "eluru"),
    }));
    state.registry.addresses = [
      {
        id: "addr-2",
        customerId: "sample-c1",
        label: "Home",
        house: "1-2-3",
        street: "PREVIEW Street",
        landmark: "",
        localityId: "tanuku-center",
        cityId: "eluru",
        state: "Andhra Pradesh",
        pin: "534211",
        instructions: "",
        lat: 16.71,
        lng: 81.1,
        confirmedAt: now,
        preferred: true,
        consent: true,
        mode: "demo",
      },
    ];
    expect(deleteRecord(state, "cities", "eluru").code).toBe("referenced");
  });

  it("replaces an existing persona in place on person_edit", () => {
    const state = seed(now);
    const before = state.personas.filter((p) => p.id === "sample-c1");
    expect(before).toHaveLength(1);
    const result = run(state, "person_edit", {
      record: {
        id: "sample-c1",
        name: "Renamed Customer",
        role: "customer",
        deactivated: false,
      },
      reason: "rename",
    });
    expect(result.code).toBe("ok");
    const matches = result.state.personas.filter((p) => p.id === "sample-c1");
    expect(matches).toHaveLength(1);
    expect(matches[0]?.name).toBe("PREVIEW Renamed Customer");
    expect(result.state.personas).toHaveLength(state.personas.length);
  });
});
