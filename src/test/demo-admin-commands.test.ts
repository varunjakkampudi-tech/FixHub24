import { describe, expect, it } from "vitest";
import {
  calculate,
  scenarioSeed,
  seed,
  transition,
  type Command,
  type DemoState,
} from "@/features/fixhub24/demo-model";
import { formattedAddress, placeLabel } from "@/features/fixhub24/location-model";

// Fixed clock: every command below is deterministic regardless of when the
// suite runs (no Date.now / wall-clock dependence).
const now = Date.parse("2026-10-15T19:00:00Z");
let sequence = 0;
function run(
  s: DemoState,
  type: Command["type"],
  actor: string,
  payload: Record<string, unknown> = {},
  bookingId?: string,
) {
  sequence += 1;
  return transition(
    s,
    {
      id: `admin-cmd-${sequence}`,
      type,
      actor,
      ...(bookingId ? { bookingId } : {}),
      payload,
    },
    now,
  );
}
const names = (en: string) => ({ "en-IN": en, "te-IN": en, "hi-IN": en });
const cityRecord = (id: string) => ({
  id,
  names: names("PREVIEW City"),
  status: "coming-soon",
  launch: "future-demo",
  center: [16.7, 81.5],
  fixture: true,
});
const addressRecord = (id: string, customerId = "sample-c1") => ({
  id,
  customerId,
  label: "Home",
  house: "1-2-3",
  street: "PREVIEW Street",
  landmark: "",
  localityId: "tanuku-center",
  cityId: "tanuku",
  state: "Andhra Pradesh",
  pin: "534211",
  instructions: "",
  lat: 16.75,
  lng: 81.68,
  confirmedAt: now,
  preferred: true,
  consent: true,
  mode: "demo",
});

describe("preview registry administration commands", () => {
  it("requires admin, a known entity and a bounded reason", () => {
    const s = seed(now);
    const payload = {
      entity: "cities",
      recordId: "sample-city",
      record: cityRecord("sample-city"),
      reason: "add",
    };
    expect(run(s, "registry", "sample-ops", payload).code).toBe("permission");
    expect(run(s, "registry", "sample-admin", { ...payload, entity: "planets" }).code).toBe(
      "required",
    );
    expect(run(s, "registry", "sample-admin", { ...payload, reason: "  " }).code).toBe("required");
    expect(run(s, "registry", "sample-admin", { ...payload, reason: "x".repeat(301) }).code).toBe(
      "required",
    );
    // Failed commands never mutate the input state.
    expect(s.registry.cities).toHaveLength(3);
  });

  it("creates and updates registry records with history and a policy notification", () => {
    const created = run(seed(now), "registry", "sample-admin", {
      entity: "cities",
      recordId: "sample-city",
      record: cityRecord("sample-city"),
      reason: "PREVIEW expansion",
    });
    expect(created.ok).toBe(true);
    expect(created.state.registry.cities.map((c) => c.id)).toContain("sample-city");
    expect(created.state.registry.history[0]).toMatchObject({
      entity: "cities",
      id: "sample-city",
      before: null,
      reason: "PREVIEW expansion",
    });
    expect(
      created.state.notifications.some((n) => n.event === "policy" && n.to === "sample-admin"),
    ).toBe(true);

    const existing = created.state.registry.cities.find((c) => c.id === "eluru");
    const updated = run(created.state, "registry", "sample-admin", {
      entity: "cities",
      recordId: "eluru",
      record: { ...existing, status: "paused" },
      reason: "pause PREVIEW city",
    });
    expect(updated.ok).toBe(true);
    expect(updated.state.registry.cities.find((c) => c.id === "eluru")?.status).toBe("paused");
    expect(updated.state.registry.history[0]?.before).toMatchObject({ status: "active" });
  });

  it("rejects records whose references do not resolve", () => {
    const s = seed(now);
    const base = { reason: "PREVIEW edit" };
    // Locality pointing at a missing city.
    expect(
      run(s, "registry", "sample-admin", {
        ...base,
        entity: "localities",
        recordId: "nowhere",
        record: {
          id: "nowhere",
          cityId: "missing-city",
          names: names("Nowhere"),
          status: "active",
          center: [16.7, 81.5],
          fixture: true,
        },
      }).code,
    ).toBe("required");
    // Service pointing at a missing category, then at a missing city.
    const service = {
      id: "sample-service",
      categoryId: "electrician",
      pricingCategory: "electrician",
      names: names("PREVIEW service"),
      description: names("PREVIEW description"),
      cityIds: ["tanuku"],
      archived: false,
    };
    expect(
      run(s, "registry", "sample-admin", {
        ...base,
        entity: "services",
        recordId: service.id,
        record: { ...service, categoryId: "missing" },
      }).code,
    ).toBe("required");
    expect(
      run(s, "registry", "sample-admin", {
        ...base,
        entity: "services",
        recordId: service.id,
        record: { ...service, cityIds: ["missing-city"] },
      }).code,
    ).toBe("required");
    expect(
      run(s, "registry", "sample-admin", {
        ...base,
        entity: "services",
        recordId: service.id,
        record: service,
      }).ok,
    ).toBe(true);
    // Area whose locality belongs to another city, then with a missing service.
    const area = {
      id: "area-sample",
      cityId: "eluru",
      localityId: "tanuku-center",
      serviceIds: ["electrician"],
      active: true,
      radiusKm: 3,
      center: [16.75, 81.68],
      fixture: true,
    };
    expect(
      run(s, "registry", "sample-admin", {
        ...base,
        entity: "areas",
        recordId: area.id,
        record: area,
      }).code,
    ).toBe("required");
    expect(
      run(s, "registry", "sample-admin", {
        ...base,
        entity: "areas",
        recordId: area.id,
        record: { ...area, cityId: "tanuku", serviceIds: ["missing-service"] },
      }).code,
    ).toBe("required");
    // Record id must match the addressed record; schema violations are rejected.
    expect(
      run(s, "registry", "sample-admin", {
        ...base,
        entity: "cities",
        recordId: "other-id",
        record: cityRecord("sample-city"),
      }).code,
    ).toBe("required");
    expect(
      run(s, "registry", "sample-admin", {
        ...base,
        entity: "categories",
        recordId: "broken",
        record: { id: "broken" },
      }).code,
    ).toBe("required");
    const category = run(s, "registry", "sample-admin", {
      ...base,
      entity: "categories",
      recordId: "sample-category",
      record: { id: "sample-category", names: names("PREVIEW category"), archived: false },
    });
    expect(category.ok).toBe(true);
    expect(category.state.registry.categories.map((c) => c.id)).toContain("sample-category");
  });

  it("deletes only unreferenced records", () => {
    const s = seed(now);
    const del = (entity: string, recordId: string, state = s) =>
      run(state, "registry", "sample-admin", {
        entity,
        recordId,
        action: "delete",
        reason: "PREVIEW cleanup",
      });
    expect(del("cities", "missing-city").code).toBe("not_found");
    // Tanuku is referenced by bookings, localities, merchants and services.
    expect(del("cities", "tanuku").code).toBe("referenced");
    expect(del("categories", "electrician").code).toBe("referenced");
    expect(del("services", "electrician").code).toBe("referenced");
    expect(del("localities", "velpur").code).toBe("referenced");
    // An unreferenced area can be removed; history records the deletion.
    const removedArea = del("areas", "area-velpur");
    expect(removedArea.ok).toBe(true);
    expect(removedArea.state.registry.areas.some((a) => a.id === "area-velpur")).toBe(false);
    expect(removedArea.state.registry.history[0]?.after).toBeNull();
    // A newly created, unreferenced city can be deleted again.
    const created = run(s, "registry", "sample-admin", {
      entity: "cities",
      recordId: "sample-city",
      record: cityRecord("sample-city"),
      reason: "add",
    });
    const removedCity = del("cities", "sample-city", created.state);
    expect(removedCity.ok).toBe(true);
    expect(removedCity.state.registry.cities).toHaveLength(3);
    // An area with an active booking at its locality is protected.
    const withBooking = seed(now);
    const booking = withBooking.bookings.find((b) => b.status === "awaiting_response");
    if (!booking) throw new Error("fixture booking missing");
    booking.location = { ...addressRecord("addr-1"), localityId: "velpur" } as never;
    expect(del("areas", "area-velpur", withBooking).code).toBe("referenced");
  });
});

describe("preview address commands", () => {
  it("adds, prefers, replaces and deletes only the owner's addresses", () => {
    const s = seed(now);
    expect(run(s, "address", "sample-m1", { address: addressRecord("a1") }).code).toBe(
      "permission",
    );
    const first = run(s, "address", "sample-c1", { address: addressRecord("a1") });
    expect(first.ok).toBe(true);
    expect(first.state.registry.addresses[0]).toMatchObject({ id: "a1", confirmedAt: now });
    const second = run(first.state, "address", "sample-c1", {
      address: { ...addressRecord("a2"), label: "Work" },
    });
    expect(second.state.registry.addresses.find((a) => a.id === "a1")?.preferred).toBe(false);
    expect(second.state.registry.addresses.find((a) => a.id === "a2")?.preferred).toBe(true);
    // Re-saving the same id replaces rather than duplicates.
    const replaced = run(second.state, "address", "sample-c1", {
      address: { ...addressRecord("a2"), house: "9-9-9" },
    });
    expect(replaced.state.registry.addresses.filter((a) => a.id === "a2")).toHaveLength(1);
    expect(replaced.state.registry.addresses.find((a) => a.id === "a2")?.house).toBe("9-9-9");
    // Another customer cannot delete it; the owner can.
    const foreign = run(replaced.state, "address", "sample-c2", {
      action: "delete",
      addressId: "a2",
    });
    expect(foreign.state.registry.addresses.some((a) => a.id === "a2")).toBe(true);
    const own = run(replaced.state, "address", "sample-c1", {
      action: "delete",
      addressId: "a2",
    });
    expect(own.state.registry.addresses.some((a) => a.id === "a2")).toBe(false);
  });

  it("rejects invalid, foreign-owned and unresolvable addresses", () => {
    const s = seed(now);
    expect(run(s, "address", "sample-c1", { address: { id: "x" } }).code).toBe("required");
    expect(run(s, "address", "sample-c1", { address: addressRecord("a1", "sample-c2") }).code).toBe(
      "required",
    );
    expect(
      run(s, "address", "sample-c1", {
        address: { ...addressRecord("a1"), localityId: "eluru-center" },
      }).code,
    ).toBe("required");
    const owned = run(s, "address", "sample-c2", {
      address: addressRecord("shared-id", "sample-c2"),
    });
    expect(
      run(owned.state, "address", "sample-c1", { address: addressRecord("shared-id") }).code,
    ).toBe("permission");
  });
});

describe("preview merchant and person administration", () => {
  const merchantRecord = (id: string) => ({
    id,
    name: "New PREVIEW Shop",
    status: "pending",
    capacity: 4,
    hours: "09:00–18:00",
    cityIds: ["tanuku"],
    zones: ["Tanuku"],
    skills: ["electrician"],
    serviceIds: ["electrician"],
    workDays: [1, 2, 3, 4, 5],
    blackouts: [],
    travelRadiusKm: 5,
    verification: "pending",
  });

  it("creates and updates merchants with PREVIEW labelling and history", () => {
    const s = seed(now);
    const payload = { record: merchantRecord("sample-m9"), reason: "PREVIEW onboarding" };
    expect(run(s, "merchant_edit", "sample-ops", payload).code).toBe("permission");
    expect(run(s, "merchant_edit", "sample-admin", { ...payload, reason: "" }).code).toBe(
      "required",
    );
    expect(
      run(s, "merchant_edit", "sample-admin", {
        record: { ...merchantRecord("sample-m9"), hours: "9 to 6" },
        reason: "x",
      }).code,
    ).toBe("required");
    for (const patch of [
      { cityIds: ["missing-city"] },
      { zones: ["Eluru Center"] },
      { serviceIds: ["missing-service"] },
    ]) {
      expect(
        run(s, "merchant_edit", "sample-admin", {
          record: { ...merchantRecord("sample-m9"), ...patch },
          reason: "x",
        }).code,
      ).toBe("required");
    }
    const created = run(s, "merchant_edit", "sample-admin", payload);
    expect(created.ok).toBe(true);
    expect(created.state.merchants.find((m) => m.id === "sample-m9")?.name).toBe(
      "PREVIEW New PREVIEW Shop",
    );
    expect(created.state.registry.history[0]).toMatchObject({ entity: "merchants", before: null });
    const updated = run(created.state, "merchant_edit", "sample-admin", {
      record: { ...merchantRecord("sample-m9"), status: "active", capacity: 9 },
      reason: "activate",
    });
    expect(updated.state.merchants.find((m) => m.id === "sample-m9")).toMatchObject({
      status: "active",
      capacity: 9,
    });
  });

  it("creates and updates people, protecting self-edits and active bookings", () => {
    const s = seed(now);
    const person = {
      id: "sample-c9",
      name: "New Customer",
      role: "customer",
      deactivated: false,
    };
    expect(run(s, "person_edit", "sample-ops", { record: person, reason: "x" }).code).toBe(
      "permission",
    );
    expect(
      run(s, "person_edit", "sample-admin", {
        record: { ...person, id: "sample-admin" },
        reason: "x",
      }).code,
    ).toBe("required");
    expect(
      run(s, "person_edit", "sample-admin", {
        record: { ...person, role: "merchant", merchantId: "missing-merchant" },
        reason: "x",
      }).code,
    ).toBe("required");
    const created = run(s, "person_edit", "sample-admin", { record: person, reason: "add" });
    expect(created.ok).toBe(true);
    expect(created.state.personas.find((p) => p.id === "sample-c9")?.name).toBe(
      "PREVIEW New Customer",
    );
    // A technician linked to a real merchant is accepted and can be deactivated.
    const tech = run(created.state, "person_edit", "sample-admin", {
      record: {
        id: "sample-t9",
        name: "New Technician",
        role: "technician",
        merchantId: "sample-m1",
        deactivated: true,
      },
      reason: "add",
    });
    expect(tech.ok).toBe(true);
    expect(run(tech.state, "read", "sample-t9").code).toBe("session");
    // Role change for a customer with active bookings is referenced-protected.
    expect(
      run(s, "person_edit", "sample-admin", {
        record: { id: "sample-c1", name: "Customer A", role: "operations", deactivated: false },
        reason: "promote",
      }).code,
    ).toBe("referenced");
  });

  it("resolves support tickets for operations only", () => {
    const s = seed(now);
    const payload = { ticketId: "PREVIEW-TICKET-1", status: "resolved" };
    expect(run(s, "ticket_edit", "sample-c1", payload).code).toBe("permission");
    expect(run(s, "ticket_edit", "sample-ops", { ...payload, ticketId: "missing" }).code).toBe(
      "not_found",
    );
    expect(run(s, "ticket_edit", "sample-ops", { ...payload, status: "closed" }).code).toBe(
      "required",
    );
    const resolved = run(s, "ticket_edit", "sample-ops", payload);
    expect(resolved.ok).toBe(true);
    expect(resolved.state.tickets[0]?.status).toBe("resolved");
    expect(
      resolved.state.notifications.some((n) => n.event === "support" && n.to === "sample-c2"),
    ).toBe(true);
  });
});

describe("preview policy, availability and onboarding commands", () => {
  it("sets city-scoped rates with their own version sequence", () => {
    const s = seed(now);
    expect(
      run(s, "policy", "sample-admin", { category: "unknown", rates: { labor: 1 } }).code,
    ).toBe("required");
    expect(
      run(s, "policy", "sample-admin", { category: "electrician", rates: { labor: -1 } }).code,
    ).toBe("invalid_price");
    expect(
      run(s, "policy", "sample-admin", {
        category: "electrician",
        cityId: "missing-city",
        rates: { labor: 500 },
      }).code,
    ).toBe("required");
    expect(
      run(s, "policy", "sample-admin", {
        category: "electrician",
        cityId: "tanuku",
        serviceId: "missing-service",
        rates: { labor: 500 },
      }).code,
    ).toBe("required");
    const city = run(s, "policy", "sample-admin", {
      category: "electrician",
      cityId: "tanuku",
      serviceId: "electrician",
      rates: { labor: 500 },
    });
    expect(city.ok).toBe(true);
    expect(city.state.registry.cityRates["tanuku:electrician"]).toMatchObject({
      labor: 500,
      version: 2,
    });
    expect(city.state.policy.electrician.labor).toBe(450);
    const again = run(city.state, "policy", "sample-admin", {
      category: "electrician",
      cityId: "tanuku",
      serviceId: "electrician",
      rates: { labor: 550 },
    });
    expect(again.state.registry.cityRates["tanuku:electrician"]?.version).toBe(3);
  });

  it("toggles technician and merchant availability with validation", () => {
    const s = seed(now);
    expect(run(s, "availability", "sample-c1", { status: "unavailable" }).code).toBe("permission");
    const techOff = run(s, "availability", "sample-t1", { status: "unavailable" });
    expect(techOff.ok).toBe(true);
    expect(techOff.state.personas.find((p) => p.id === "sample-t1")?.unavailable).toBe(true);
    const techOn = run(techOff.state, "availability", "sample-t1", { status: "active" });
    expect(techOn.state.personas.find((p) => p.id === "sample-t1")?.unavailable).toBe(false);

    expect(
      run(s, "availability", "sample-ops", { merchantId: "missing", status: "active" }).code,
    ).toBe("not_found");
    expect(run(s, "availability", "sample-m1", { status: "busy" }).code).toBe("required");
    const badCapacity = run(s, "availability", "sample-m1", {
      status: "unavailable",
      capacity: -1,
    });
    expect(badCapacity.code).toBe("required");
    expect(s.merchants.find((m) => m.id === "sample-m1")?.status).toBe("active");
    const own = run(s, "availability", "sample-m1", { status: "unavailable", capacity: 7 });
    expect(own.state.merchants.find((m) => m.id === "sample-m1")).toMatchObject({
      status: "unavailable",
      capacity: 7,
    });
    const byOps = run(s, "availability", "sample-ops", {
      merchantId: "sample-m2",
      status: "suspended",
    });
    expect(byOps.state.merchants.find((m) => m.id === "sample-m2")?.status).toBe("suspended");
  });

  it("records merchant onboarding answers and validates hours and pricing", () => {
    const s = seed(now);
    expect(run(s, "onboard", "sample-c1", { business: "Shop" }).code).toBe("permission");
    expect(run(s, "onboard", "sample-m1", { hours: "9-6" }).code).toBe("required");
    expect(run(s, "onboard", "sample-m1", { policy: "100/200" }).code).toBe("invalid_price");
    expect(run(s, "onboard", "sample-m1", { policy: "100/-5/50" }).code).toBe("invalid_price");
    expect(run(s, "onboard", "sample-m1", { policy: "a/b/c" }).code).toBe("invalid_price");
    const done = run(s, "onboard", "sample-m1", {
      business: "Spark Shop",
      services: "plumbing",
      zone: "Velpur",
      hours: "07:00–21:00",
      policy: "199/499/150",
      submitted: "yes",
    });
    expect(done.ok).toBe(true);
    const merchant = done.state.merchants.find((m) => m.id === "sample-m1");
    expect(merchant).toMatchObject({
      name: "PREVIEW Spark Shop",
      skills: ["plumbing"],
      zones: ["Velpur"],
      hours: "07:00–21:00",
      status: "pending",
    });
    expect(merchant?.catalog?.plumbing).toMatchObject({ visit: 199, labor: 499, parts: 150 });
    expect(done.state.onboarding["sample-m1:business"]).toBe("Spark Shop");
    // Unknown service/zone answers are stored but do not corrupt the merchant.
    const ignored = run(s, "onboard", "sample-m1", { services: "unknown", zone: "Nowhere" });
    expect(ignored.state.merchants.find((m) => m.id === "sample-m1")?.skills).toContain(
      "electrician",
    );
  });
});

describe("preview booking command guards", () => {
  function createdBooking(state = seed(now)) {
    const price = calculate(state.policy.electrician);
    const result = run(state, "create", "sample-c1", {
      category: "electrician",
      zone: "Tanuku",
      problem: "PREVIEW fault",
      date: "2026-10-22",
      slot: "morning",
      priceVersion: price.rates.version,
      priceTotal: price.total,
    });
    if (!result.ok || !result.bookingId) throw new Error(`create failed: ${result.code}`);
    return { state: result.state, id: result.bookingId };
  }

  it("validates create input, price freshness and stored-address identity", () => {
    const s = seed(now);
    const price = calculate(s.policy.electrician);
    const valid = {
      category: "electrician",
      zone: "Tanuku",
      problem: "PREVIEW fault",
      date: "2026-10-22",
      slot: "morning",
      priceVersion: price.rates.version,
      priceTotal: price.total,
    };
    expect(run(s, "create", "sample-m1", valid).code).toBe("permission");
    for (const patch of [
      { category: "unknown" },
      { zone: "Nowhere" },
      { problem: "   " },
      { problem: "x".repeat(1001) },
      { date: "2026-02-30" },
      { date: "2026-10-01" },
      { slot: "midnight" },
    ]) {
      expect(run(s, "create", "sample-c1", { ...valid, ...patch }).code).toBe("required");
    }
    expect(run(s, "create", "sample-c1", { ...valid, priceTotal: price.total + 1 }).code).toBe(
      "price_changed",
    );
    expect(run(s, "create", "sample-c1", { ...valid, serviceId: "electrician" }).code).toBe(
      "required",
    );
    // A location that was never stored, is stale, or was tampered with is refused.
    expect(
      run(s, "create", "sample-c1", {
        ...valid,
        serviceId: "electrician",
        location: addressRecord("ghost"),
      }).code,
    ).toBe("required");
    const stored = run(s, "address", "sample-c1", { address: addressRecord("home-1") });
    const location = stored.state.registry.addresses[0];
    expect(
      run(stored.state, "create", "sample-c1", {
        ...valid,
        serviceId: "electrician",
        location: { ...location, confirmedAt: now - 90_000_000 },
      }).code,
    ).toBe("required");
    expect(
      run(stored.state, "create", "sample-c1", {
        ...valid,
        serviceId: "electrician",
        location: { ...location, house: "tampered" },
      }).code,
    ).toBe("required");
    const ok = run(stored.state, "create", "sample-c1", {
      ...valid,
      serviceId: "electrician",
      location,
    });
    expect(ok.ok).toBe(true);
    expect(ok.state.bookings[0]?.location?.id).toBe("home-1");
  });

  it("rejects unknown actors, deactivated actors and unknown bookings", () => {
    const s = seed(now);
    expect(run(s, "read", "nobody").code).toBe("session");
    const deactivated = seed(now);
    const persona = deactivated.personas.find((p) => p.id === "sample-c1");
    if (persona) persona.deactivated = true;
    expect(run(deactivated, "read", "sample-c1").code).toBe("session");
    expect(run(s, "cancel", "sample-c1", {}, "missing-booking").code).toBe("not_found");
    // A failed communications command surfaces its code without recording the command.
    const failed = run(s, "communications", "sample-c1", { action: "delivery", recordId: "x" });
    expect(failed.code).toBe("not_found");
    expect(failed.state.commands).toHaveLength(0);
  });

  it("enforces offer state for view, accept and decline", () => {
    const { state, id } = createdBooking();
    expect(run(state, "view", "sample-c1", {}, id).code).toBe("permission");
    expect(run(state, "accept", "sample-c1", {}, id).code).toBe("permission");
    const declined = run(state, "decline", "sample-m1", {}, id);
    expect(declined.ok).toBe(true);
    expect(run(declined.state, "accept", "sample-m1", {}, id).code).toBe("closed");
    const allDeclined = run(declined.state, "decline", "sample-m2", {}, id);
    expect(allDeclined.state.bookings.find((b) => b.id === id)?.status).toBe("no_availability");

    const expired = createdBooking();
    const booking = expired.state.bookings.find((b) => b.id === expired.id);
    if (booking) booking.expiresAt = now - 1;
    expect(run(expired.state, "accept", "sample-m1", {}, expired.id).code).toBe("expired");

    const draft = seed(now);
    expect(run(draft, "accept", "sample-m1", {}, "PREVIEW-001").code).toBe("status");

    const full = createdBooking();
    const merchant = full.state.merchants.find((m) => m.id === "sample-m1");
    if (merchant) merchant.capacity = 0;
    expect(run(full.state, "accept", "sample-m1", {}, full.id).code).toBe("capacity");
  });

  it("enforces assignment eligibility", () => {
    const { state, id } = createdBooking();
    expect(run(state, "assign", "sample-ops", { technicianId: "sample-t1" }, id).code).toBe(
      "status",
    );
    const accepted = run(state, "accept", "sample-m1", {}, id).state;
    expect(run(accepted, "assign", "sample-c1", { technicianId: "sample-t1" }, id).code).toBe(
      "permission",
    );
    // Technician from another merchant, deactivated, or unavailable.
    expect(run(accepted, "assign", "sample-m1", { technicianId: "sample-t2" }, id).code).toBe(
      "capacity",
    );
    const unavailable = structuredClone(accepted);
    const tech = unavailable.personas.find((p) => p.id === "sample-t1");
    if (tech) tech.unavailable = true;
    expect(run(unavailable, "assign", "sample-m1", { technicianId: "sample-t1" }, id).code).toBe(
      "capacity",
    );
    // Technician already booked at the same date and slot.
    const clash = structuredClone(accepted);
    const other = clash.bookings.find((b) => b.id !== id && b.status === "scheduled");
    if (other) {
      other.technicianId = "sample-t1";
      other.date = "2026-10-22";
      other.slot = "morning";
    }
    expect(run(clash, "assign", "sample-m1", { technicianId: "sample-t1" }, id).code).toBe(
      "capacity",
    );
    // Suspended merchant cannot dispatch.
    const suspended = structuredClone(accepted);
    const merchant = suspended.merchants.find((m) => m.id === "sample-m1");
    if (merchant) merchant.status = "suspended";
    expect(run(suspended, "assign", "sample-m1", { technicianId: "sample-t1" }, id).code).toBe(
      "capacity",
    );
    // Operations may assign on the merchant's behalf.
    const byOps = run(accepted, "assign", "sample-ops", { technicianId: "sample-t1" }, id);
    expect(byOps.ok).toBe(true);
    expect(byOps.state.bookings.find((b) => b.id === id)?.status).toBe("scheduled");
  });

  it("enforces technician status progression and quote approval", () => {
    const { state, id } = createdBooking();
    let s = run(state, "accept", "sample-m1", {}, id).state;
    s = run(s, "assign", "sample-m1", { technicianId: "sample-t1" }, id).state;
    expect(run(s, "status", "sample-m1", { status: "travel" }, id).code).toBe("permission");
    expect(run(s, "status", "sample-t1", { status: "arrived" }, id).code).toBe("status");
    const offline = structuredClone(s);
    offline.scenario = "offline";
    expect(run(offline, "status", "sample-t1", { status: "travel" }, id).code).toBe("offline");
    const errored = structuredClone(s);
    errored.scenario = "status-error";
    expect(run(errored, "status", "sample-t1", { status: "travel" }, id).code).toBe("status");
    const unavailable = structuredClone(s);
    const tech = unavailable.personas.find((p) => p.id === "sample-t1");
    if (tech) tech.unavailable = true;
    expect(run(unavailable, "status", "sample-t1", { status: "travel" }, id).code).toBe("capacity");
    const suspended = structuredClone(s);
    const merchant = suspended.merchants.find((m) => m.id === "sample-m1");
    if (merchant) merchant.status = "suspended";
    expect(run(suspended, "status", "sample-t1", { status: "travel" }, id).code).toBe("capacity");
    // Approved status without an approved quote cannot start work.
    const unapproved = structuredClone(s);
    const booking = unapproved.bookings.find((b) => b.id === id);
    if (booking) booking.status = "approved";
    expect(run(unapproved, "status", "sample-t1", { status: "in_progress" }, id).code).toBe(
      "approval",
    );
  });

  it("validates quotes, approval ownership, cancellation, dispute and expiry", () => {
    const { state, id } = createdBooking();
    let s = run(state, "accept", "sample-m1", {}, id).state;
    expect(run(s, "quote", "sample-c1", { labor: 1, parts: 1 }, id).code).toBe("permission");
    expect(run(s, "quote", "sample-m1", { labor: 1, parts: 1 }, id).code).toBe("status");
    s = run(s, "assign", "sample-m1", { technicianId: "sample-t1" }, id).state;
    for (const status of ["travel", "arrived", "inspection"]) {
      s = run(s, "status", "sample-t1", { status }, id).state;
    }
    expect(run(s, "quote", "sample-t1", { labor: -1, parts: 10 }, id).code).toBe("invalid_price");
    expect(run(s, "quote", "sample-t1", { labor: "abc", parts: 10 }, id).code).toBe(
      "invalid_price",
    );
    s = run(s, "quote", "sample-t1", { labor: 450, parts: 200 }, id).state;
    expect(run(s, "approve", "sample-c2", { quoteVersion: 1 }, id).code).toBe("permission");
    const rejected = run(s, "reject", "sample-c1", { quoteVersion: 1 }, id);
    expect(rejected.state.bookings.find((b) => b.id === id)?.status).toBe("quote_rejected");
    expect(run(rejected.state, "approve", "sample-c1", { quoteVersion: 1 }, id).code).toBe(
      "status",
    );

    expect(run(s, "cancel", "sample-t1", {}, id).code).toBe("permission");
    const cancelled = run(s, "cancel", "sample-m1", {}, id);
    expect(cancelled.state.bookings.find((b) => b.id === id)?.status).toBe("cancelled");
    expect(run(seed(now), "cancel", "sample-ops", {}, "PREVIEW-008").code).toBe("status");

    expect(run(s, "support", "sample-c2", { message: "help" }, id).code).toBe("permission");
    expect(run(s, "support", "sample-c1", { message: "  " }, id).code).toBe("required");
    const support = run(s, "support", "sample-c1", { message: "PREVIEW help" }, id);
    expect(support.ok).toBe(true);
    expect(support.state.tickets.at(-1)).toMatchObject({ bookingId: id, status: "open" });
    expect(support.state.bookings.find((b) => b.id === id)?.status).toBe("awaiting_quote");
    const dispute = run(s, "dispute", "sample-c1", { message: "PREVIEW dispute" }, id);
    expect(dispute.state.bookings.find((b) => b.id === id)?.status).toBe("disputed");

    const fresh = createdBooking();
    expect(run(fresh.state, "expire", "sample-c1", {}, fresh.id).code).toBe("permission");
    const expired = run(fresh.state, "expire", "sample-ops", {}, fresh.id);
    expect(expired.state.bookings.find((b) => b.id === fresh.id)).toMatchObject({
      status: "expired",
      expiresAt: now,
    });
    expect(run(s, "expire", "sample-ops", {}, id).code).toBe("status");
  });

  it("validates reschedule ownership and dates", () => {
    const { state, id } = createdBooking();
    expect(run(state, "reschedule", "sample-c2", { date: "2026-10-23" }, id).code).toBe("status");
    expect(run(state, "reschedule", "sample-c1", { date: "not-a-date" }, id).code).toBe("required");
    expect(run(state, "reschedule", "sample-c1", { date: "2026-10-01" }, id).code).toBe("required");
    const moved = run(
      state,
      "reschedule",
      "sample-c1",
      { date: "2026-10-24", slot: "evening" },
      id,
    );
    expect(moved.ok).toBe(true);
    expect(moved.state.bookings.find((b) => b.id === id)).toMatchObject({
      date: "2026-10-24",
      slot: "evening",
      expiresAt: now + 900_000,
    });
  });

  it("builds deterministic scenario seeds", () => {
    expect(scenarioSeed("capacity", now).merchants.every((m) => m.capacity === 0)).toBe(true);
    expect(
      scenarioSeed("no-availability", now).merchants.every((m) => m.status === "unavailable"),
    ).toBe(true);
    for (const name of ["competition", "decline"]) {
      const s = scenarioSeed(name, now);
      expect(s.scenario).toBe(name);
      expect(s.bookings.some((b) => b.status === "awaiting_response")).toBe(false);
    }
    expect(scenarioSeed("normal", now).bookings).toHaveLength(12);
  });
});

describe("location display helpers", () => {
  it("formats addresses per locale and swaps known place names only for Telugu", () => {
    const s = seed(now);
    const address = {
      ...addressRecord("home-1"),
      landmark: "PREVIEW landmark",
    } as never;
    expect(formattedAddress(address, s, "en-IN")).toContain("Tanuku, Tanuku");
    expect(formattedAddress(address, s, "en-IN")).toContain("Andhra Pradesh, 534211");
    expect(formattedAddress(address, s, "te-IN")).toContain("ఆంధ్రప్రదేశ్");
    expect(placeLabel("Tanuku Center", "en-IN")).toBe("Tanuku Center");
    expect(placeLabel("", "te-IN")).toBe("");
    expect(placeLabel("Eluru Center to Tanuku", "te-IN")).toBe("ఏలూరు కేంద్రం to తణుకు");
  });
});
