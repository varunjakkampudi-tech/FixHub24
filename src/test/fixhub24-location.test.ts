import { describe, it, expect } from "vitest";
import {
  seed,
  transition,
  calculate,
  type DemoState,
  type Command,
} from "@/features/fixhub24/demo-model";
import {
  distanceKm,
  eligibility,
  enabledServices,
  ratesFor,
  addressSchema,
  offerState,
  type SampleAddress,
} from "@/features/fixhub24/location-model";
import {
  canOpenAssignedDirections,
  googleMapsDirectionsUrl,
  googleMapsPinUrl,
} from "@/features/fixhub24/map-adapter";
it("keeps preview map distance finite for antipodal coordinates", () => {
  expect(distanceKm([-87.5, 0], [87.5, 180])).toBeCloseTo(6371 * Math.PI);
  expect(distanceKm([16.7, 81.6], [16.7, 81.6])).toBe(0);
  expect(distanceKm([0, 0], [0, 0.01])).toBeCloseTo((6371 * Math.PI) / 18000);
});

const now = Date.parse("2026-10-15T19:00:00Z");
function act(
  s: DemoState,
  type: Command["type"],
  payload: Record<string, unknown>,
  actor = "sample-admin",
  bookingId?: string,
) {
  return transition(
    s,
    { type, payload, actor, id: `test-${s.revision}-${type}`, ...(bookingId ? { bookingId } : {}) },
    now,
  );
}
function address(
  cityId = "tanuku",
  localityId = "tanuku-center",
  lat = 16.75,
  lng = 81.68,
): SampleAddress {
  return {
    id: "PREVIEW-ADDRESS",
    customerId: "sample-c1",
    label: "Home",
    house: "PREVIEW 1",
    street: "PREVIEW Street",
    landmark: "",
    cityId,
    localityId,
    state: "Andhra Pradesh",
    pin: "534211",
    instructions: "",
    lat,
    lng,
    confirmedAt: now,
    preferred: true,
    consent: true,
    mode: "demo",
  };
}
describe("three-city registry and precise preview location", () => {
  it.each(["2027-02-29", "2027-04-31", "2027-13-01"])(
    "rejects impossible calendar date %s without mutating local bookings",
    (date) => {
      const state = seed(now);
      const payload = {
        category: "electrician",
        zone: "Tanuku",
        problem: "PREVIEW request",
        date,
        slot: "morning",
        priceVersion: 1,
        priceTotal: 799,
      };
      const created = act(state, "create", payload, "sample-c1");
      const rescheduled = act(state, "reschedule", { date }, "sample-c1", "PREVIEW-003");
      for (const result of [created, rescheduled]) {
        expect(result).toMatchObject({ ok: false, code: "required" });
        expect(result.state).toEqual(state);
      }
      const merchant = state.merchants[0]!;
      expect(eligibility(state, merchant, { ...payload, category: "electrician" }, now)).toContain(
        "schedule",
      );
    },
  );

  it("accepts an actual future leap day in local booking and matching", () => {
    const state = seed(now);
    const date = "2028-02-29";
    const payload = {
      category: "electrician" as const,
      zone: "Tanuku",
      problem: "PREVIEW request",
      date,
      slot: "morning",
      priceVersion: 1,
      priceTotal: 799,
    };
    expect(act(state, "create", payload, "sample-c1")).toMatchObject({ ok: true });
    expect(act(state, "reschedule", { date }, "sample-c1", "PREVIEW-003")).toMatchObject({
      ok: true,
    });
    const merchant = state.merchants[0]!;
    expect(eligibility(state, { ...merchant, workDays: [2] }, payload, now)).not.toContain(
      "schedule",
    );
    expect(eligibility(state, { ...merchant, workDays: [1] }, payload, now)).toContain("schedule");
  });

  it("preserves the existing browser-local calendar cutoff at midnight", () => {
    const state = seed(now);
    const request = { category: "electrician" as const, zone: "Tanuku", slot: "morning" };
    const merchant = state.merchants[0]!;
    const beforeMidnight = new Date(2027, 0, 14, 23, 59).getTime();
    const afterMidnight = new Date(2027, 0, 15, 0, 1).getTime();
    expect(
      eligibility(state, merchant, { ...request, date: "2027-01-14" }, beforeMidnight),
    ).not.toContain("schedule");
    expect(
      eligibility(state, merchant, { ...request, date: "2027-01-14" }, afterMidnight),
    ).toContain("schedule");
    expect(
      eligibility(state, merchant, { ...request, date: "2027-01-15" }, afterMidnight),
    ).not.toContain("schedule");
  });

  it("builds a customer pin preview containing coordinates only and rejects invalid pins", () => {
    const url = new URL(googleMapsPinUrl({ lat: 0, lng: -180 }));
    expect(url.origin).toBe("https://www.google.com");
    expect(url.pathname).toBe("/maps/search/");
    expect([...url.searchParams]).toEqual([
      ["api", "1"],
      ["query", "0,-180"],
    ]);
    for (const pin of [
      { lat: NaN, lng: 81 },
      { lat: 16, lng: Infinity },
      { lat: 91, lng: 0 },
      { lat: 0, lng: -181 },
    ]) {
      expect(() => googleMapsPinUrl(pin)).toThrow(RangeError);
    }
  });
  it("builds a keyless Google Maps directions URL and rejects invalid coordinates", () => {
    const url = new URL(googleMapsDirectionsUrl({ lat: 16.75, lng: 81.68 }));
    expect(url.origin).toBe("https://www.google.com");
    expect(url.pathname).toBe("/maps/dir/");
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("destination")).toBe("16.75,81.68");
    expect(url.searchParams.get("travelmode")).toBe("driving");
    expect(() => googleMapsDirectionsUrl({ lat: 91, lng: 0 })).toThrow(RangeError);
    expect(() => googleMapsDirectionsUrl({ lat: 0, lng: Number.NaN })).toThrow(RangeError);
  });
  it("exposes directions only to the assigned merchant or technician during an active job", () => {
    const s = seed(now);
    const booking = s.bookings.find((item) => item.id === "PREVIEW-005");
    const merchant = s.personas.find((item) => item.id === "sample-m1");
    const technician = s.personas.find((item) => item.id === "sample-t1");
    const otherMerchant = s.personas.find((item) => item.id === "sample-m2");
    const customer = s.personas.find((item) => item.id === "sample-c1");
    if (!booking || !merchant || !technician || !otherMerchant || !customer) throw Error();
    const withLocation = { ...booking, location: address() };
    expect(canOpenAssignedDirections(withLocation, merchant)).toBe(true);
    expect(canOpenAssignedDirections(withLocation, technician)).toBe(true);
    expect(canOpenAssignedDirections(withLocation, otherMerchant)).toBe(false);
    expect(canOpenAssignedDirections(withLocation, customer)).toBe(false);
    expect(canOpenAssignedDirections(withLocation, null)).toBe(false);
    expect(canOpenAssignedDirections({ ...withLocation, status: "complete" }, merchant)).toBe(
      false,
    );
    expect(canOpenAssignedDirections({ ...booking, location: undefined }, merchant)).toBe(false);
  });
  it("limits city service visibility and explains unavailable coverage", () => {
    const s = seed(now);
    expect(enabledServices(s, "eluru").map((v) => v.id)).not.toContain("appliance");
    expect(enabledServices(s, "bhimavaram").map((v) => v.id)).not.toContain("ac");
    const m = s.merchants.find((m) => m.id === "sample-m4");
    if (!m) throw Error();
    expect(
      eligibility(
        s,
        m,
        { category: "ac", zone: "Eluru Center", slot: "morning", date: "2026-10-22" },
        now,
      ),
    ).toEqual([]);
    expect(
      eligibility(s, m, { category: "ac", zone: "Eluru Outskirts", slot: "morning" }, now),
    ).toContain("outside_area");
  });
  it("checks radius, verification, blackout, capacity, service and operating hours", () => {
    const s = seed(now);
    const m = s.merchants[0];
    if (!m) throw Error();
    const request = {
      category: "electrician" as const,
      zone: "Tanuku",
      slot: "morning",
      date: "2026-10-22",
      location: address(),
    };
    expect(eligibility(s, m, request, now)).toEqual([]);
    expect(eligibility(s, m, { ...request, location: { ...address(), lat: 17 } }, now)).toContain(
      "outside_area",
    );
    expect(eligibility(s, { ...m, verification: "pending" }, request, now)).toContain(
      "verification",
    );
    expect(eligibility(s, { ...m, capacity: 0 }, request, now)).toContain("capacity");
    expect(eligibility(s, { ...m, blackouts: [request.date] }, request, now)).toContain("blackout");
    expect(eligibility(s, { ...m, hours: "11:00–15:00" }, request, now)).toContain("hours");
  });
  it("validates India address fields and keeps snapshots after address deletion", () => {
    expect(addressSchema.safeParse({ ...address(), pin: "000000" }).success).toBe(false);
    let r = act(seed(now), "address", { address: address() }, "sample-c1");
    expect(r.ok).toBe(true);
    r = act(
      r.state,
      "create",
      {
        category: "electrician",
        serviceId: "electrician",
        zone: "Tanuku",
        location: address(),
        problem: "PREVIEW request",
        date: "2026-10-22",
        slot: "morning",
        priceVersion: 1,
        priceTotal: 799,
      },
      "sample-c1",
    );
    expect(r.ok).toBe(true);
    expect(r.state.bookings[0]?.offers).toEqual(["sample-m1", "sample-m2"]);
    r = act(r.state, "address", { action: "delete", addressId: "PREVIEW-ADDRESS" }, "sample-c1");
    expect(r.state.bookings[0]?.location?.house).toBe("PREVIEW 1");
    expect(r.state.registry.addresses).toHaveLength(0);
  });
  it("rejects stale address, wrong city/locality and another customer's location", () => {
    const s = seed(now);
    const a = address();
    s.registry.addresses = [a];
    const payload = {
      category: "electrician",
      zone: "Tanuku",
      problem: "PREVIEW",
      date: "2026-10-22",
      slot: "morning",
      priceVersion: 1,
      priceTotal: 799,
    };
    expect(
      act(s, "create", { ...payload, location: { ...a, confirmedAt: now - 90000000 } }, "sample-c1")
        .ok,
    ).toBe(false);
    expect(
      act(s, "create", { ...payload, zone: "Eluru Center", location: a }, "sample-c1").ok,
    ).toBe(false);
    expect(act(s, "address", { address: { ...a, customerId: "sample-c2" } }, "sample-c1").ok).toBe(
      false,
    );
  });
  it("audits city activation and guards referenced deletion without rewriting old leads", () => {
    const s = seed(now);
    const city = s.registry.cities[0];
    if (!city) throw Error();
    expect(
      act(s, "registry", {
        entity: "cities",
        recordId: city.id,
        action: "delete",
        reason: "PREVIEW deletion",
      }).code,
    ).toBe("referenced");
    const r = act(s, "registry", {
      entity: "cities",
      recordId: city.id,
      record: { ...city, status: "paused" },
      reason: "PREVIEW pause",
    });
    expect(r.ok).toBe(true);
    expect(enabledServices(r.state, "tanuku")).toEqual([]);
    expect(r.state.bookings).toEqual(s.bookings);
    expect(r.state.registry.history).toHaveLength(1);
  });
  it("supports validated service create/archive and enforces role isolation", () => {
    const s = seed(now);
    const source = s.registry.services[0];
    if (!source) throw Error();
    const record = {
      ...source,
      id: "sample-new-service",
      names: { "en-IN": "PREVIEW Wiring", "te-IN": "ప్రివ్యూ వైరింగ్", "hi-IN": "" },
    };
    const payload = { entity: "services", recordId: record.id, record, reason: "PREVIEW add" };
    expect(act(s, "registry", payload, "sample-c1").code).toBe("permission");
    let r = act(s, "registry", payload);
    expect(enabledServices(r.state, "tanuku").some((v) => v.id === record.id)).toBe(true);
    r = act(r.state, "registry", { ...payload, record: { ...record, archived: true } });
    expect(enabledServices(r.state, "tanuku").some((v) => v.id === record.id)).toBe(false);
  });
  it("city-specific price versions affect new quotes only", () => {
    const s = seed(now);
    const old = s.bookings.map((b) => b.estimate.total);
    const r = act(s, "policy", {
      category: "electrician",
      cityId: "eluru",
      serviceId: "electrician",
      rates: { labor: 500 },
    });
    expect(r.ok).toBe(true);
    expect(calculate(ratesFor(r.state, "eluru", "electrician", "electrician")).total).toBe(849);
    expect(calculate(ratesFor(r.state, "tanuku", "electrician", "electrician")).total).toBe(799);
    expect(r.state.bookings.map((b) => b.estimate.total)).toEqual(old);
  });
  it("tracks viewed offers and closes a competing offer after acceptance", () => {
    const s = seed(now);
    let r = act(
      s,
      "create",
      {
        category: "electrician",
        zone: "Tanuku",
        problem: "PREVIEW",
        date: "2026-10-22",
        slot: "morning",
        priceVersion: 1,
        priceTotal: 799,
      },
      "sample-c1",
    );
    const id = r.bookingId ?? "";
    r = act(r.state, "view", {}, "sample-m2", id);
    const b = r.state.bookings[0];
    if (!b) throw Error();
    expect(offerState(b, "sample-m2")).toBe("viewed");
    r = act(r.state, "accept", {}, "sample-m1", id);
    const accepted = r.state.bookings[0];
    if (!accepted) throw Error();
    expect(offerState(accepted, "sample-m2")).toBe("closed");
    expect(act(r.state, "accept", {}, "sample-m2", id).code).toBe("conflict");
  });
});
