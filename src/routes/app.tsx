import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/features/fixhub24/context";
import { AppWelcome } from "@/features/fixhub24/app-screens";
export const Route = createFileRoute("/app")({
  head: () => meta("Welcome", true),

  component: Screen,
});
function Screen() {
  return <AppWelcome />;
}
