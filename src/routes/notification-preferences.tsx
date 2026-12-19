import { createFileRoute } from "@tanstack/react-router";
import { PublicPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/notification-preferences")({
  head: () => meta("Notification Preferences", false, "/notification-preferences"),
  component: Screen,
});
function Screen() {
  return <PublicPage page="notification-preferences" />;
}
