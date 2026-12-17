import { createFileRoute } from "@tanstack/react-router";
import { RegistryAdmin } from "@/features/fixhub24/registry-admin";
import { AdminPage } from "@/features/fixhub24/workspaces";
import { DEMO_MODE_ENABLED } from "@/features/fixhub24/demo-mode";
import { meta } from "@/features/fixhub24/context";
export const Route = createFileRoute("/admin_/dashboard")({
  head: () => meta("FixHub24 demo dashboard", true),
  component: Screen,
});
function Screen() {
  if (!DEMO_MODE_ENABLED) return <AdminPage page="overview" />;
  return <RegistryAdmin page="dashboard" />;
}
