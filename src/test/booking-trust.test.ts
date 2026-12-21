import { describe, expect, it } from "vitest";
import { signOffCode } from "@/features/fixhub24/real-booking/booking-trust";
import { messages } from "@/features/fixhub24/locales";

describe("booking trust", () => {
  it("sign-off code is stable 6 chars", () => {
    expect(signOffCode("123e4567-e89b-12d3-a456-426614174000")).toBe("174000");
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
