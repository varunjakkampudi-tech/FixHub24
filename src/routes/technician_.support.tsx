import { createFileRoute } from "@tanstack/react-router";
import { SupportPage } from "@/features/fixhub24/support";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/technician_/support")({
  head: () => meta("Technician · Support", true),
  component: Screen,
});
function Screen() {
  return <SupportPage />;
}
