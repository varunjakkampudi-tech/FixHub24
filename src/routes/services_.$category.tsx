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
    return meta(service ? `${service.en} · Tanuku` : "Services · Category", !service, path, {
      // Same Tanuku service content as the location page: consolidate there.
      canonicalPath: canonicalId ? `/locations/tanuku/${canonicalId}` : undefined,
      description: service
        ? `తణుకులో ${service.te} · ${service.teDesc}. ${service.en} in Tanuku · ${service.desc}. Preparing to launch with verified providers; quote approved before work; cash on completion.`
        : undefined,
      schema: [
        serviceSchema(params.category, `/locations/tanuku/${canonicalId ?? params.category}`),
        breadcrumbSchema([
          { name: "FixHub24", path: "/" },
          { name: "Services", path: "/services" },
          { name: service?.en ?? "Category", path },
        ]),
      ],
    });
  },
  component: Screen,
});
function Screen() {
  return <ServicesPage category={Route.useParams().category} />;
}
