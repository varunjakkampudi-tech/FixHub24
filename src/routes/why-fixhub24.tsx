import { createFileRoute } from "@tanstack/react-router";
import { PublicPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/why-fixhub24")({
  head: () => meta("Why FixHub24", false, "/why-fixhub24"),
  component: Screen,
});
function Screen() {
  return <PublicPage page="why-fixhub24" />;
}
