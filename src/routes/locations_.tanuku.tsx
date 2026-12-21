import { createFileRoute } from "@tanstack/react-router";
import { PublicPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
import { breadcrumbSchema, localBusinessSchema } from "@/features/fixhub24/seo";
export const Route = createFileRoute("/locations_/tanuku")({
  head: () =>
    meta("Locations · Tanuku", false, "/locations/tanuku", {
      description:
        "తణుకులో ఎలక్ట్రీషియన్, ప్లంబింగ్, ఏసీ, గృహోపకరణాల సేవలు — ధృవీకరించిన నిపుణులతో ప్రారంభానికి సిద్ధం. Electrician, plumbing, AC and appliance services in Tanuku — preparing to launch with verified providers, quote approval and cash on completion.",
      schema: [
        localBusinessSchema(),
        breadcrumbSchema([
          { name: "FixHub24", path: "/" },
          { name: "Tanuku", path: "/locations/tanuku" },
        ]),
      ],
    }),
  component: Screen,
});
function Screen() {
  return <PublicPage page="locations/tanuku" />;
}
