import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { meta } from "@/features/fixhub24/context";
import {
  LAUNCH_SERVICE_IDS,
  breadcrumbSchema,
  canonicalLaunchServiceId,
  launchService,
  localBusinessSchema,
  organizationSchema,
  serviceSchema,
} from "@/features/fixhub24/seo";

describe("SEO prep (canonical-ready, honest pre-launch)", () => {
  it("only launch categories are SEO service pages", () => {
    expect(LAUNCH_SERVICE_IDS).toEqual(["electrician", "plumbing", "ac", "appliances"]);
    expect(launchService("painting")).toBeUndefined();
    expect(serviceSchema("painting", "/locations/tanuku/painting")).toBeUndefined();
  });

  it("singular appliance alias canonicalises to appliances", () => {
    expect(canonicalLaunchServiceId("appliance")).toBe("appliances");
    expect(canonicalLaunchServiceId("appliances")).toBe("appliances");
    expect(canonicalLaunchServiceId("painting")).toBeUndefined();
    expect(launchService("appliance")?.id).toBe("appliances");
    expect(launchService("appliance")?.en).toBe("Appliances");
    const schema = serviceSchema("appliance", "/locations/tanuku/appliances");
    expect(schema?.name).toBe("Appliances in Tanuku");
    // Route heads must consolidate both spellings on the plural slug.
    for (const route of ["services_.$category.tsx", "locations_.tanuku_.$service.tsx"]) {
      const source = readFileSync(join(process.cwd(), "src/routes", route), "utf8");
      expect(source).toContain("canonicalLaunchServiceId");
      expect(source).toContain("/locations/tanuku/${canonical");
      // Breadcrumb schema must not re-publish the non-canonical alias URL.
      expect(source).not.toContain("path: `/services/${params.category}` },");
    }
  });

  it("LocalBusiness/Service schema invents no address, phone, rating or price", () => {
    const text = JSON.stringify([
      organizationSchema(),
      localBusinessSchema(),
      serviceSchema("ac", "/locations/tanuku/ac"),
    ]);
    for (const banned of [
      "aggregateRating",
      "reviewCount",
      "telephone",
      "streetAddress",
      "openingHours",
      '"price"',
    ])
      expect(text).not.toContain(banned);
    expect(text).toContain("Tanuku");
    expect(text).toContain("Cash on completion");
    expect(text).toContain("PreOrder");
  });

  it("meta syncs OG/Twitter and emits JSON-LD scripts", () => {
    const head = meta("Electrician · Tanuku", false, "/locations/tanuku/electrician", {
      schema: [
        serviceSchema("electrician", "/locations/tanuku/electrician"),
        breadcrumbSchema([{ name: "Tanuku", path: "/locations/tanuku" }]),
      ],
    }) as unknown as {
      meta: Record<string, string>[];
      scripts?: { type: string; children: string }[];
    };
    const byKey = new Map(
      head.meta.map((e) => [e.name ?? e.property ?? "title", e.content ?? e.title]),
    );
    expect(byKey.get("twitter:title")).toBe(byKey.get("og:title"));
    expect(byKey.get("twitter:description")).toBe(byKey.get("og:description"));
    expect(byKey.get("og:image:alt")).toContain("FixHub24");
    expect(head.scripts).toHaveLength(2);
    expect(JSON.parse(head.scripts![0]!.children)["@type"]).toBe("Service");
  });

  it("sitemap lists canonical Tanuku pages only; robots blocks private/search", () => {
    const sitemap = readFileSync(join(process.cwd(), "public/sitemap.xml"), "utf8");
    for (const id of LAUNCH_SERVICE_IDS) {
      expect(sitemap).toContain(`/locations/tanuku/${id}`);
      // /services/<id> canonicalises to the location page: not in sitemap.
      expect(sitemap).not.toContain(`<loc>/services/${id}</loc>`);
    }
    // Noindex auth/utility/legal-draft pages stay out of the sitemap.
    for (const excluded of ["/sign-in", "/privacy", "/terms", "/merchant-terms", "/categories"])
      expect(sitemap).not.toContain(`<loc>${excluded}</loc>`);
    const robots = readFileSync(join(process.cwd(), "public/robots.txt"), "utf8");
    for (const blocked of ["/admin", "/customer", "/merchant", "/search", "/api/"])
      expect(robots).toContain(`Disallow: ${blocked}`);
    // The /merchant prefix must not swallow the public merchant-terms page.
    expect(robots).toContain("Allow: /merchant-terms$");
    expect(robots).toContain("Sitemap:");
  });

  it("meta canonicalPath consolidates duplicate URLs", () => {
    const head = meta("Categories", false, "/categories", {
      canonicalPath: "/services",
    }) as unknown as { links?: { rel: string; href: string }[] };
    // Absolute canonical only once a site URL is configured; never guessed.
    if (head.links) expect(head.links[0]!.href).toMatch(/\/services$/);
  });
});
