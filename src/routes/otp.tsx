import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/otp")({
  head: () => meta("Otp", false, "/otp"),
  component: Screen,
});
function Screen() {
  return <AuthPage mode="otp" />;
}
