import { describe, expect, it } from "vitest";
import * as bookingTrust from "@/features/fixhub24/real-booking/booking-trust";
import { messages } from "@/features/fixhub24/locales";

describe("booking trust", () => {
  it("shows no unverified sign-off code derived from the booking id", () => {
    expect("signOffCode" in bookingTrust).toBe(false);
    expect("trustSignOffCode" in messages).toBe(false);
    expect("trustSignOffHelp" in messages).toBe(false);
  });
  it("trust/slot keys have EN and TE", () => {
    for (const [k, v] of Object.entries(messages)) {
      if (k.startsWith("trust") || k.startsWith("slot")) {
        expect(v[0], k).toBeTruthy();
        expect(v[1], k).toMatch(/[\u0C00-\u0C7F]/);
      }
    }
  });
});
