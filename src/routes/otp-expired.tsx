import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/fixhub24/public";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/otp-expired")({
  head: () => meta("OTP Expired", false, "/otp-expired"),
  component: Screen,
});
function Screen() {
  return <AuthPage mode="otp-expired" />;
}
