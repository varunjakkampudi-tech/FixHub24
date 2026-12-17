import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/forgot-password")({
  head: () => meta("Forgot Password", false, "/forgot-password"),
  component: Screen,
});
function Screen() {
  return <AuthPage mode="forgot-password" />;
}
