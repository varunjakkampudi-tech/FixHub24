import { createFileRoute } from "@tanstack/react-router";
import { ServicesPage } from "@/features/fixhub24/services";
import { meta } from "@/features/fixhub24/context";
import {
  breadcrumbSchema,
  canonicalLaunchServiceId,
  launchService,
  serviceSchema,
} from "@/features/fixhub24/seo";
export const Route = createFileRoute("/services_/$category")({
  head: ({ params }) => {
    const service = launchService(params.category);
    // Singular "appliance" is an alias of the canonical "appliances" slug.
    const canonicalId = canonicalLaunchServiceId(params.category);
    const path = `/services/${params.category}`;
    // Same Tanuku service content as the location page: consolidate there.
    // Both /services/appliance and /services/appliances canonicalise to
    // /locations/tanuku/appliances (absolute once the domain is set).
    const canonicalPath = canonicalId ? `/locations/tanuku/${canonicalId}` : undefined;
    return meta(service ? `${service.en} · Tanuku` : "Services · Category", !service, path, {
      canonicalPath,
      description: service
        ? `తణుకులో ${service.te} · ${service.teDesc}. ${service.en} in Tanuku · ${service.desc}. Preparing to launch with verified providers; quote approved before work; cash on completion.`
        : undefined,
      schema: [
        serviceSchema(params.category, `/locations/tanuku/${canonicalId ?? params.category}`),
        breadcrumbSchema([
          { name: "FixHub24", path: "/" },
          { name: "Services", path: "/services" },
          { name: service?.en ?? "Category", path: canonicalPath ?? path },
        ]),
      ],
    });
  },
  component: Screen,
});
function Screen() {
  return <ServicesPage category={Route.useParams().category} />;
}
