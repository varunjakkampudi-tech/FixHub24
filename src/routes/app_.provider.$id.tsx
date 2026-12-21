import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/features/fixhub24/context";
import { AppProvider } from "@/features/fixhub24/app-screens";
export const Route = createFileRoute("/app_/provider/$id")({
  head: () => meta("Professional profile", true),

  component: Screen,
});
function Screen() {
  return <AppProvider id={Route.useParams().id} />;
}
