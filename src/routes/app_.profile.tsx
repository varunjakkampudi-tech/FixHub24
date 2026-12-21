import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/features/fixhub24/context";
import { AppProfile } from "@/features/fixhub24/app-screens";
export const Route = createFileRoute("/app_/profile")({
  head: () => meta("My profile", true),

  component: Screen,
});
function Screen() {
  return <AppProfile />;
}
