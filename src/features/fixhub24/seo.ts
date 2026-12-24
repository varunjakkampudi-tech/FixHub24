import { categories } from "./locales";

/**
 * Canonical-ready SEO helpers.
 *
 * The production domain is not approved yet, so absolute URLs are emitted
 * only when VITE_FIXHUB24_SITE_URL is configured at build time. Relative
 * paths are used otherwise — never a guessed domain. Structured data is
 * honest pre-launch: no invented address, phone, ratings, reviews, prices
 * or opening hours. Add those fields only when they are real and approved.
 */
export const siteUrl = (import.meta.env.VITE_FIXHUB24_SITE_URL as string | undefined)?.replace(
  /\/$/,
  "",
);

export const LAUNCH_SERVICE_IDS = ["electrician", "plumbing", "ac", "appliances"] as const;
export type LaunchServiceId = (typeof LAUNCH_SERVICE_IDS)[number];

/**
 * Canonical launch-service id for a URL segment. The booking/category
 * model uses the singular "appliance" while the public SEO slug is the
 * plural "appliances"; both spellings must resolve to the same page and
 * canonicalise to /locations/tanuku/appliances, never split or noindex.
 */
export function canonicalLaunchServiceId(id: string): LaunchServiceId | undefined {
  const canonical = id === "appliance" ? "appliances" : id;
  return (LAUNCH_SERVICE_IDS as readonly string[]).includes(canonical)
    ? (canonical as LaunchServiceId)
    : undefined;
}

export function launchService(id: string) {
  const canonical = canonicalLaunchServiceId(id);
  if (!canonical) return undefined;
  return categories.find((c) => c.id === canonical);
}

export function absoluteUrl(path: string): string | undefined {
  return siteUrl ? `${siteUrl}${path.startsWith("/") ? path : `/${path}`}` : undefined;
}

const areaServed = {
  "@type": "City",
  name: "Tanuku",
  containedInPlace: { "@type": "State", name: "Andhra Pradesh" },
};

export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "FixHub24",
    alternateName: "FixHub24 by Viswatra",
    description:
      "English and Telugu local household services marketplace preparing to launch in Tanuku, Andhra Pradesh. Bookings open after verified providers are onboarded.",
    ...(siteUrl ? { url: siteUrl, logo: `${siteUrl}/icon-512.png` } : {}),
    parentOrganization: { "@type": "Organization", name: "Viswatra" },
    areaServed,
    knowsLanguage: ["en-IN", "te-IN"],
  };
}

export function localBusinessSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: "FixHub24",
    description:
      "Local household services in Tanuku — electrician, plumbing, AC service and appliance repair — preparing to launch with verified providers, quote approval before work, and cash on completion.",
    ...(siteUrl ? { url: siteUrl, image: `${siteUrl}/icon-512.png` } : {}),
    parentOrganization: { "@type": "Organization", name: "Viswatra" },
    areaServed,
    currenciesAccepted: "INR",
    paymentAccepted: "Cash on completion",
    knowsLanguage: ["en-IN", "te-IN"],
    makesOffer: LAUNCH_SERVICE_IDS.map((id) => {
      const service = launchService(id)!;
      return {
        "@type": "Offer",
        itemOffered: {
          "@type": "Service",
          name: `${service.en} in Tanuku`,
          serviceType: service.en,
          areaServed,
          ...(siteUrl ? { url: `${siteUrl}/locations/tanuku/${id}` } : {}),
        },
        // No price: merchant-set quotes are approved before work begins.
        availability: "https://schema.org/PreOrder",
      };
    }),
  };
}

export function serviceSchema(serviceId: string, path: string) {
  const service = launchService(serviceId);
  if (!service) return undefined;
  const url = absoluteUrl(path);
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: `${service.en} in Tanuku`,
    alternateName: `తణుకులో ${service.te}`,
    description: `${service.desc} in Tanuku, Andhra Pradesh. ${service.teDesc}. Preparing to launch with verified providers; quote approved before work begins; cash on completion.`,
    serviceType: service.en,
    provider: { "@type": "LocalBusiness", name: "FixHub24", areaServed },
    areaServed,
    ...(url ? { url } : {}),
    availableLanguage: ["en-IN", "te-IN"],
    offers: {
      "@type": "Offer",
      availability: "https://schema.org/PreOrder",
      priceCurrency: "INR",
      // Deliberately no price until verified merchants publish pricing.
    },
  };
}

export function breadcrumbSchema(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      ...(absoluteUrl(item.path) ? { item: absoluteUrl(item.path) } : {}),
    })),
  };
}

export function jsonLdScript(schema: object) {
  return { type: "application/ld+json", children: JSON.stringify(schema) };
}
