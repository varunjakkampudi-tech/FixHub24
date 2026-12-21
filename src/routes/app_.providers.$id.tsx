import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/features/fixhub24/context";
import { AppProviders } from "@/features/fixhub24/app-screens";
export const Route = createFileRoute("/app_/providers/$id")({
  head: () => meta("Available professionals", true),

  component: Screen,
});
function Screen() {
  return <AppProviders id={Route.useParams().id} />;
}
