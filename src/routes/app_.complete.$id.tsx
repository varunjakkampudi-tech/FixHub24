import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/features/fixhub24/context";
import { AppComplete } from "@/features/fixhub24/app-screens";
export const Route = createFileRoute("/app_/complete/$id")({
  head: () => meta("Service completed", true),

  component: Screen,
});
function Screen() {
  return <AppComplete id={Route.useParams().id} />;
}
