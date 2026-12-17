import { describe, expect, it } from "vitest";
import { categories, messages } from "@/features/fixhub24/locales";
import { demoCopy } from "@/features/fixhub24/demo-copy";
import { locationCopy } from "@/features/fixhub24/location-copy";
import { commCopy } from "@/features/fixhub24/communications-copy";

/**
 * EN/TE parity: every message key must carry a non-empty English and Telugu
 * string. Telugu copy still needs native-speaker review before launch; this
 * test only guarantees structural completeness, not translation quality.
 */
function expectParity(name: string, table: Record<string, readonly string[]>) {
  const keys = Object.keys(table);
  expect(keys.length, `${name} should not be empty`).toBeGreaterThan(0);
  for (const key of keys) {
    const pair = table[key];
    expect(pair, `${name}.${key}`).toHaveLength(2);
    expect(pair?.[0]?.trim(), `${name}.${key} English`).not.toBe("");
    expect(pair?.[1]?.trim(), `${name}.${key} Telugu`).not.toBe("");
  }
  return keys.length;
}

describe("EN/TE locale parity", () => {
  it("every core message has English and Telugu text", () => {
    expect(expectParity("messages", messages)).toBeGreaterThan(250);
  });

  it("demo, location and communications copy are bilingual", () => {
    expectParity("demoCopy", demoCopy);
    expectParity("locationCopy", locationCopy);
    expectParity("commCopy", commCopy);
  });

  it("service categories are bilingual", () => {
    for (const category of categories) {
      expect(category.en.trim()).not.toBe("");
      expect(category.te.trim()).not.toBe("");
      expect(category.desc.trim()).not.toBe("");
      expect(category.teDesc.trim()).not.toBe("");
    }
  });
});
