import { createFileRoute } from "@tanstack/react-router";
import { PublicPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/partners_/benefits")({
  head: () => meta("Partners \u00b7 Benefits", false, "/partners/benefits"),
  component: Screen,
});
function Screen() {
  return <PublicPage page="partners/benefits" />;
}
