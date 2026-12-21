import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/features/fixhub24/context";
import { AppService } from "@/features/fixhub24/app-screens";
export const Route = createFileRoute("/app_/service/$id")({
  head: () => meta("Service details", true),

  component: Screen,
});
function Screen() {
  return <AppService id={Route.useParams().id} />;
}
