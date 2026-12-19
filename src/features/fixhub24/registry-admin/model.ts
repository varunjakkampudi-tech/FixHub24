import type { Entity, Names } from "../location-model";

export const adminLinks = [
  ["/admin/dashboard", "dashboard"],
  ["/admin/leads", "tracking"],
  ["/admin/analytics", "analytics"],
  ["/admin/audit", "logs"],
  ["/admin/health", "health"],
  ["/admin/communications", "communications"],
  ["/admin/cities", "cities"],
  ["/admin/categories", "categories"],
  ["/admin/services", "services"],
  ["/admin/merchants", "merchants"],
  ["/admin/leads", "leads"],
  ["/admin/dispatch", "dispatch"],
  ["/admin/users", "users"],
  ["/admin/technicians", "technicians"],
  ["/admin/operations", "operations"],
  ["/admin/pricing", "pricing"],
  ["/admin/notifications", "notifications"],
  ["/admin/support", "support"],
  ["/admin/audit", "audit"],
  ["/admin/settings", "settings"],
] as const;

export type RecordRow = { id: string; names?: Names; [key: string]: unknown };

export const blankNames = { "en-IN": "", "te-IN": "", "hi-IN": "" };

const operationsPages = [
  "leads",
  "dispatch",
  "support",
  "notifications",
  "dashboard",
  "audit",
  "tracking",
  "analytics",
  "logs",
];

export function isAdminPageAllowed(role: string | undefined, page: string) {
  return role === "admin" || (role === "operations" && operationsPages.includes(page));
}

export function normalizeAdminPage(page: string): string {
  return page.startsWith("merchants")
    ? "merchants"
    : page === "overview"
      ? "dashboard"
      : page === "bookings"
        ? "leads"
        : page === "customers"
          ? "users"
          : page === "areas" || page === "locations"
            ? "cities"
            : page;
}

export function freshRegistryRecord(
  which: Entity,
  defaults: { cityId: string; firstLocalityId: string; firstCategoryId: string },
): RecordRow {
  const base = { id: "", names: { ...blankNames } };
  if (which === "cities")
    return {
      ...base,
      status: "coming-soon",
      launch: "future-demo",
      center: [16.7, 81.5],
      fixture: true,
    };
  if (which === "localities")
    return {
      ...base,
      cityId: defaults.cityId,
      status: "active",
      center: [16.7, 81.5],
      fixture: true,
    };
  if (which === "areas")
    return {
      id: "",
      cityId: defaults.cityId,
      localityId: defaults.firstLocalityId,
      active: true,
      serviceIds: [],
      radiusKm: 3,
      center: [16.7, 81.5],
      fixture: true,
    };
  if (which === "categories") return { ...base, archived: false };
  return {
    ...base,
    categoryId: defaults.firstCategoryId,
    pricingCategory: "electrician",
    description: { ...blankNames },
    cityIds: [],
    archived: false,
  };
}

/** Copy of a registry record with its active/archived/status flag toggled. */
export function toggledRegistryRecord(which: Entity, record: RecordRow): RecordRow {
  const updated = { ...record };
  if (which === "areas") updated["active"] = !record["active"];
  else if ("archived" in record) updated["archived"] = !record["archived"];
  else updated["status"] = record["status"] === "active" ? "paused" : "active";
  return updated;
}
