import { createFileRoute } from "@tanstack/react-router";
import { TanukuServicePage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
import {
  breadcrumbSchema,
  canonicalLaunchServiceId,
  launchService,
  serviceSchema,
} from "@/features/fixhub24/seo";

export const Route = createFileRoute("/locations_/tanuku_/$service")({
  head: ({ params }) => {
    const service = launchService(params.service);
    // Singular "appliance" canonicalises to the plural "appliances" page.
    const canonicalId = canonicalLaunchServiceId(params.service);
    const path = `/locations/tanuku/${params.service}`;
    const canonicalPath = canonicalId ? `/locations/tanuku/${canonicalId}` : path;
    return meta(service ? `${service.en} · Tanuku` : "Locations · Tanuku", !service, path, {
      canonicalPath,
      description: service
        ? `తణుకులో ${service.te} · ${service.teDesc}. ధృవీకరించిన నిపుణులతో ప్రారంభానికి సిద్ధం; పనికి ముందు ధర ఆమోదం, సేవ పూర్తయ్యాక నగదు. ${service.en} in Tanuku · ${service.desc}. Preparing to launch with verified providers; quote approved before work; cash on completion.`
        : undefined,
      schema: [
        serviceSchema(params.service, canonicalPath),
        breadcrumbSchema([
          { name: "FixHub24", path: "/" },
          { name: "Tanuku", path: "/locations/tanuku" },
          { name: service?.en ?? "Service", path: canonicalPath },
        ]),
      ],
    });
  },
  component: Screen,
});
function Screen() {
  return <TanukuServicePage serviceId={Route.useParams().service} />;
}
