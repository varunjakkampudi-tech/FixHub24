import { createFileRoute } from "@tanstack/react-router";
import { PublicPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/cancellation-policy")({
  head: () => meta("Cancellation Policy", true),
  component: Screen,
});
function Screen() {
  return <PublicPage page="cancellation-policy" />;
}
