import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/features/fixhub24/context";
import { AppTrack } from "@/features/fixhub24/app-screens";
export const Route = createFileRoute("/app_/track/$id")({
  head: () => meta("Service status", true),

  component: Screen,
});
function Screen() {
  return <AppTrack id={Route.useParams().id} />;
}
