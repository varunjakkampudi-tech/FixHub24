import { createFileRoute } from "@tanstack/react-router";
import { PublicPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/cookies")({
  head: () => meta("Cookies", false, "/cookies"),
  component: Screen,
});
function Screen() {
  return <PublicPage page="cookies" />;
}
