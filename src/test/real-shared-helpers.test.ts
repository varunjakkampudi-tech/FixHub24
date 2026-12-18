import { describe, expect, it } from "vitest";

import { ApiError } from "@/features/fixhub24/api-client";
import {
  asRecord,
  categoryLabel,
  dateTime,
  errorText,
  field,
  isNotFound,
  itemsOf,
  money,
  totalOf,
} from "@/features/fixhub24/real-shared";
import type { MessageKey } from "@/features/fixhub24/locales";

const t = (key: MessageKey) => `msg:${key}`;

describe("real-shared API record helpers", () => {
  it("coerces unknown values to records safely", () => {
    expect(asRecord({ a: 1 })).toEqual({ a: 1 });
    expect(asRecord(null)).toEqual({});
    expect(asRecord(undefined)).toEqual({});
    expect(asRecord([1, 2])).toEqual({});
    expect(asRecord("text")).toEqual({});
    expect(asRecord(42)).toEqual({});
  });

  it("extracts items from bare arrays and envelopes", () => {
    expect(itemsOf([1, 2])).toEqual([1, 2]);
    expect(itemsOf({ items: [{ id: 1 }] })).toEqual([{ id: 1 }]);
    expect(itemsOf({ bookings: [{ id: 2 }] }, "bookings")).toEqual([{ id: 2 }]);
    expect(itemsOf({ items: "nope" })).toEqual([]);
    expect(itemsOf(null)).toEqual([]);
    expect(itemsOf({ other: [] }, "bookings")).toEqual([]);
  });

  it("reads pagination totals with a fallback", () => {
    expect(totalOf({ pagination: { total: 42 } }, 0)).toBe(42);
    expect(totalOf({ pagination: { total: "7" } }, 0)).toBe(7);
    expect(totalOf({ pagination: {} }, 5)).toBe(5);
    expect(totalOf(null, 3)).toBe(3);
    expect(totalOf({ pagination: { total: "many" } }, 9)).toBe(9);
  });

  it("picks the first non-empty string or finite number field", () => {
    const record = { name: "  ", business_name: "Shop", rating: 4.5, count: Number.NaN };
    expect(field(record, "name", "business_name")).toBe("Shop");
    expect(field(record, "rating")).toBe("4.5");
    expect(field(record, "count", "missing")).toBe("");
    expect(field({}, "anything")).toBe("");
  });

  it("formats paise as rupees and rejects non-numeric amounts", () => {
    expect(money(55000, "en-IN")).toContain("550");
    expect(money("25000", "en-IN")).toContain("250");
    expect(money(0, "en-IN")).toContain("0");
    expect(money("not-a-number", "en-IN")).toBe("—");
    expect(money(undefined, "en-IN")).toBe("—");
    expect(money(Number.POSITIVE_INFINITY, "en-IN")).toBe("—");
  });

  it("formats valid dates and falls back for invalid values", () => {
    const formatted = dateTime("2026-10-15T10:30:00.000Z", "en-IN", "—");
    expect(formatted).not.toBe("—");
    expect(formatted).toContain("2026");
    expect(dateTime("not-a-date", "en-IN", "fallback")).toBe("fallback");
    expect(dateTime("", "en-IN", "fallback")).toBe("fallback");
    expect(dateTime(null, "en-IN", "fallback")).toBe("fallback");
    expect(dateTime(12345, "en-IN", "fallback")).toBe("fallback");
  });

  it("maps API errors to honest user-facing text", () => {
    expect(errorText(new ApiError(404, "NOT_FOUND", "missing"), t)).toBe("msg:featureUnavailable");
    expect(errorText(new ApiError(403, "ROLE_REQUIRED", "denied"), t)).toBe("msg:accessDeniedReal");
    expect(errorText(new ApiError(500, "INTERNAL", "Server exploded"), t)).toBe("Server exploded");
    expect(errorText(new Error("network down"), t)).toBe("network down");
    expect(errorText(new Error(""), t)).toBe("msg:loadFailed");
    expect(errorText("string failure", t)).toBe("msg:loadFailed");
    expect(errorText(null, t)).toBe("msg:loadFailed");
    expect(isNotFound(new ApiError(404, "NOT_FOUND", "missing"))).toBe(true);
    expect(isNotFound(new ApiError(403, "ROLE_REQUIRED", "denied"))).toBe(false);
    expect(isNotFound(new Error("missing"))).toBe(false);
  });

  it("labels known service categories and passes through unknown ones", () => {
    expect(categoryLabel("electrician", t)).toBe("msg:catElectrician");
    expect(categoryLabel("plumbing", t)).toBe("msg:catPlumbing");
    expect(categoryLabel("ac", t)).toBe("msg:catAc");
    expect(categoryLabel("appliance", t)).toBe("msg:catAppliance");
    expect(categoryLabel("carpentry", t)).toBe("carpentry");
  });
});
