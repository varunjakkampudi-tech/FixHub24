import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/reset-password")({
  head: () => meta("Reset Password", true),
  component: Screen,
});
function Screen() {
  return <AuthPage mode="reset-password" />;
}
