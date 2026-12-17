// @vitest-environment node
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApiApp } from "../app";
import { calculateDistanceKm, defaultRepository, Repository } from "../db/repository";
import { defaultAuthService } from "../services/auth-service";

describe("Smart Dispatch & Atomic First Acceptance", () => {
  const app = createApiApp({ environment: "test", allowedOrigins: ["http://localhost:5173"] });

  beforeEach(() => {
    defaultRepository.reset();
  });

  it("keeps demo distance finite for coordinates on opposite sides of Earth", () => {
    expect(calculateDistanceKm(-87.5, 0, 87.5, 180)).toBeCloseTo(6371 * Math.PI);
    expect(calculateDistanceKm(16.7, 81.6, 16.7, 81.6)).toBe(0);
    expect(calculateDistanceKm(0, 0, 0, 0.01)).toBeCloseTo((6371 * Math.PI) / 18000);
  });

  it("broadcasts booking offers to eligible nearby merchants", async () => {
    const customer = defaultRepository.users.get("usr-cust-001")!;
    const token = defaultAuthService.generateToken(customer);

    const res = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${token}`)
      .send({
        category: "electrician",
        serviceTitle: "Ceiling Fan Regulator Repair",
        description: "Regulator knob broken and sparks when turned on.",
        address: "Near Sivalayam, Tanuku",
        latitude: 16.756,
        longitude: 81.681,
      })
      .expect(201);

    const booking = res.body.booking;
    expect(booking.status).toBe("offered");

    // Check offers created in repository
    const offers = Array.from(defaultRepository.bookingOffers.values()).filter(
      (o) => o.bookingId === booking.id,
    );
    expect(offers.length).toBeGreaterThanOrEqual(1);
    expect(offers[0].status).toBe("offered");
  });

  it.each([
    { label: "one millisecond before expiry", elapsed: -1, invalid: null, expected: 200 },
    { label: "at expiry", elapsed: 0, invalid: null, expected: 409 },
    { label: "after expiry", elapsed: 1, invalid: null, expected: 409 },
    { label: "explicitly expired", elapsed: -1, invalid: "expired", expected: 409 },
    { label: "malformed expiry", elapsed: -1, invalid: "malformed", expected: 409 },
  ])("checks demo offer acceptance $label", async ({ elapsed, invalid, expected }) => {
    const customer = defaultRepository.users.get("usr-cust-001")!;
    const merchant = defaultRepository.users.get("usr-merch-001")!;
    const token = defaultAuthService.generateToken(merchant);
    const created = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${defaultAuthService.generateToken(customer)}`)
      .send({
        category: "electrician",
        serviceTitle: "Synthetic fan inspection",
        description: "Check the demo appliance.",
        address: "Synthetic address, Tanuku",
        latitude: 16.756,
        longitude: 81.681,
      })
      .expect(201);
    const bookingId = created.body.booking.id;
    const offer = [...defaultRepository.bookingOffers.values()].find(
      (candidate) => candidate.bookingId === bookingId && candidate.merchantId === "mch-001",
    );
    expect(offer?.status).toBe("offered");
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse(offer!.expiresAt) + elapsed);
    if (invalid === "expired") offer!.status = "expired";
    if (invalid === "malformed") offer!.expiresAt = "invalid";
    const notificationCount = defaultRepository.notifications.size;
    const eventCount = defaultRepository.outboxEvents.size;
    try {
      const response = await request(app)
        .post(`/api/v1/bookings/${bookingId}/accept`)
        .set("Authorization", `Bearer ${token}`)
        .send({ merchantId: "mch-001" })
        .expect(expected);
      if (expected === 200) {
        expect(response.body.booking).toMatchObject({ status: "accepted", merchantId: "mch-001" });
        return;
      }
      expect(response.body.error.code).toBe("ACCEPTANCE_CONFLICT");
      expect(defaultRepository.bookings.get(bookingId)).toMatchObject({ status: "offered" });
      expect(defaultRepository.bookings.get(bookingId)?.merchantId).toBeUndefined();
      expect(defaultRepository.notifications.size).toBe(notificationCount);
      expect(defaultRepository.outboxEvents.size).toBe(eventCount);
    } finally {
      clock.mockRestore();
    }
  });

  it("ranks actual distance before rating even when the displayed distances tie", () => {
    const repo = new Repository();
    const seed = repo.merchants.get("mch-001")!;
    repo.merchants.clear();
    for (const [id, latitude, rating] of [
      ["farther-highest", 0.00002, 5],
      ["near-lower", 0.00001, 3],
      ["near-higher", -0.00001, 4],
    ] as const) {
      repo.merchants.set(id, { ...seed, id, latitude, longitude: 0, rating });
    }

    const candidates = repo.findMerchantsByCategoryAndLocation("electrician", 0, 0);
    expect(candidates.map((candidate) => candidate.id)).toEqual([
      "near-higher",
      "near-lower",
      "farther-highest",
    ]);
    expect(candidates.map((candidate) => candidate.distanceKm)).toEqual([0, 0, 0]);
  });

  it("prevents double-acceptance race condition when two merchants accept concurrently", async () => {
    const customer = defaultRepository.users.get("usr-cust-001")!;
    const custToken = defaultAuthService.generateToken(customer);

    // 1. Customer creates electrician booking
    const bookingRes = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${custToken}`)
      .send({
        category: "electrician",
        serviceTitle: "Switchboard Replacement",
        description: "Need main switchboard replaced with MCB.",
        address: "Clock Tower Center, Tanuku",
        latitude: 16.7565,
        longitude: 81.6812,
      })
      .expect(201);

    const bookingId = bookingRes.body.booking.id;

    // 2. Prepare tokens for two different merchants
    const merchantUser1 = defaultRepository.users.get("usr-merch-001")!;
    const token1 = defaultAuthService.generateToken(merchantUser1);

    // Create a second electrician merchant
    const merchantUser2 = defaultRepository.users.get("usr-merch-002")!;
    merchantUser2.role = "merchant";
    defaultRepository.merchants.get("mch-002")!.categories.push("electrician");
    const token2 = defaultAuthService.generateToken(merchantUser2);

    // 3. Fire concurrent acceptance requests simultaneously
    const [res1, res2] = await Promise.all([
      request(app)
        .post(`/api/v1/bookings/${bookingId}/accept`)
        .set("Authorization", `Bearer ${token1}`)
        .send({ merchantId: "mch-001" }),
      request(app)
        .post(`/api/v1/bookings/${bookingId}/accept`)
        .set("Authorization", `Bearer ${token2}`)
        .send({ merchantId: "mch-002" }),
    ]);

    const statuses = [res1.status, res2.status].sort();

    // Exactly ONE must succeed (200) and the other must be rejected (409 Conflict)
    expect(statuses).toEqual([200, 409]);

    const winnerRes = res1.status === 200 ? res1 : res2;
    const loserRes = res1.status === 409 ? res1 : res2;

    expect(winnerRes.body.booking.status).toBe("accepted");
    expect(loserRes.body.error.code).toBe("ACCEPTANCE_CONFLICT");

    // Verify booking in DB has only ONE assigned merchant
    const finalBooking = defaultRepository.bookings.get(bookingId)!;
    expect(finalBooking.merchantId).toBeDefined();
    expect(["mch-001", "mch-002"]).toContain(finalBooking.merchantId);
  });
});
