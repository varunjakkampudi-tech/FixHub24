import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/sign-in")({
  head: () => meta("Sign In", false, "/sign-in"),
  component: Screen,
});
function Screen() {
  return <AuthPage mode="sign-in" />;
}
