import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/session-expired")({
  head: () => meta("Session Expired", false, "/session-expired"),
  component: Screen,
});
function Screen() {
  return <AuthPage mode="session-expired" />;
}
