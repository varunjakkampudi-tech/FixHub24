import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/register")({
  head: () => meta("Register", false, "/register"),
  component: Screen,
});
function Screen() {
  return <AuthPage mode="register" />;
}
