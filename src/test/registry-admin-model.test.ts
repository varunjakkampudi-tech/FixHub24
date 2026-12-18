import { describe, expect, it } from "vitest";
import {
  blankNames,
  freshRegistryRecord,
  isAdminPageAllowed,
  normalizeAdminPage,
  toggledRegistryRecord,
} from "@/features/fixhub24/registry-admin/model";

const defaults = {
  cityId: "tanuku",
  firstLocalityId: "tanuku-center",
  firstCategoryId: "electrician",
};

describe("registry-admin model", () => {
  it("builds a fresh record with entity-specific defaults", () => {
    expect(freshRegistryRecord("cities", defaults)).toMatchObject({
      id: "",
      names: blankNames,
      status: "coming-soon",
      launch: "future-demo",
      fixture: true,
    });
    expect(freshRegistryRecord("localities", defaults)).toMatchObject({
      cityId: "tanuku",
      status: "active",
      fixture: true,
    });
    expect(freshRegistryRecord("areas", defaults)).toMatchObject({
      cityId: "tanuku",
      localityId: "tanuku-center",
      active: true,
      serviceIds: [],
      radiusKm: 3,
    });
    expect(freshRegistryRecord("categories", defaults)).toMatchObject({ archived: false });
    expect(freshRegistryRecord("services", defaults)).toMatchObject({
      categoryId: "electrician",
      pricingCategory: "electrician",
      description: blankNames,
      cityIds: [],
      archived: false,
    });
    // Names objects are copies, so editing a draft cannot corrupt the blank template.
    const draft = freshRegistryRecord("cities", defaults);
    if (draft.names) draft.names["en-IN"] = "Edited";
    expect(blankNames["en-IN"]).toBe("");
  });

  it("toggles the active, archived or status flag without mutating the record", () => {
    const area = { id: "area-1", active: true };
    expect(toggledRegistryRecord("areas", area)).toEqual({ id: "area-1", active: false });
    expect(area.active).toBe(true);
    expect(toggledRegistryRecord("areas", { id: "area-2", active: false }).active).toBe(true);
    expect(toggledRegistryRecord("categories", { id: "c1", archived: false }).archived).toBe(true);
    expect(toggledRegistryRecord("services", { id: "s1", archived: true }).archived).toBe(false);
    expect(toggledRegistryRecord("cities", { id: "tanuku", status: "active" }).status).toBe(
      "paused",
    );
    expect(toggledRegistryRecord("cities", { id: "tanuku", status: "paused" }).status).toBe(
      "active",
    );
    expect(
      toggledRegistryRecord("localities", { id: "velpur", status: "coming-soon" }).status,
    ).toBe("active");
  });

  it("normalizes legacy admin page names", () => {
    expect(normalizeAdminPage("merchants")).toBe("merchants");
    expect(normalizeAdminPage("merchants/pending")).toBe("merchants");
    expect(normalizeAdminPage("overview")).toBe("dashboard");
    expect(normalizeAdminPage("bookings")).toBe("leads");
    expect(normalizeAdminPage("customers")).toBe("users");
    expect(normalizeAdminPage("areas")).toBe("cities");
    expect(normalizeAdminPage("locations")).toBe("cities");
    expect(normalizeAdminPage("pricing")).toBe("pricing");
  });

  it("allows admins everywhere and operations only on operations pages", () => {
    expect(isAdminPageAllowed("admin", "pricing")).toBe(true);
    expect(isAdminPageAllowed("operations", "leads")).toBe(true);
    expect(isAdminPageAllowed("operations", "dispatch")).toBe(true);
    expect(isAdminPageAllowed("operations", "pricing")).toBe(false);
    expect(isAdminPageAllowed("customer", "dashboard")).toBe(false);
    expect(isAdminPageAllowed(undefined, "dashboard")).toBe(false);
  });
});
