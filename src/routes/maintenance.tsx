import { createFileRoute } from "@tanstack/react-router";
import { RecoveryPage } from "@/features/fixhub24/recovery";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/maintenance")({
  head: () => meta("Maintenance", true),
  component: Screen,
});
function Screen() {
  return <RecoveryPage mode="maintenance" />;
}
