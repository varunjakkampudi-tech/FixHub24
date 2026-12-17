import { createFileRoute } from "@tanstack/react-router";
import { PublicPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/refund-policy")({
  head: () => meta("Refund Policy", false, "/refund-policy"),
  component: Screen,
});
function Screen() {
  return <PublicPage page="refund-policy" />;
}
