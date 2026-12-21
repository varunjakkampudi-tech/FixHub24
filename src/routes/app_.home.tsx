import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/features/fixhub24/context";
import { AppHome } from "@/features/fixhub24/app-screens";
export const Route = createFileRoute("/app_/home")({
  head: () => meta("Home", true),

  component: Screen,
});
function Screen() {
  return <AppHome />;
}
